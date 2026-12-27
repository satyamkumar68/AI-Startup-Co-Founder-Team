import copy
import logging
import time
from typing import Dict, Any, List, Optional, Callable, Awaitable, Literal
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import interrupt

from backend.app.models.state import RunState
from backend.app.models.schemas import MarketAnalystOutput, ProductManagerOutput, TechArchitectOutput, PitchWriterOutput, CEOCriticReview
from backend.app.agents.market_analyst import MarketAnalystAgent
from backend.app.agents.product_manager import ProductManagerAgent
from backend.app.agents.tech_architect import TechArchitectAgent
from backend.app.agents.pitch_writer import PitchWriterAgent
from backend.app.agents.ceo_critic import CEOCriticAgent
from backend.app.agents.single_agent import SingleAgent
from backend.app.graph.debate import DebateEngine
from backend.app.graph.fact_check import FactCheckEngine
from backend.app.core.config import settings
from backend.app.core.security import sanitize_idea_input, strip_prompt_delimiters

logger = logging.getLogger(__name__)

# Type for optional real-time event dispatcher callback
EventCallback = Callable[[Dict[str, Any]], Awaitable[None]]


class CoFounderWorkflow:
    """Multi-Agent LangGraph Workflow Orchestrator (ARCHITECTURE.md §2).
    
    Coordinates sequential execution with CEO quality review gates,
    rejection loops (max 2 retries), peer debate protocol, and final pitch deck generation.
    Supports single_agent, multi_no_debate, and multi_debate run modes for ablation studies.
    """

    def __init__(
        self,
        provider: Optional[str] = None,
        model_default: Optional[str] = None,
        model_critic: Optional[str] = None,
        fallback_models: Optional[List[str]] = None,
        event_callback: Optional[EventCallback] = None,
        checkpointer: Optional[Any] = None,
        mode: Optional[Literal["single_agent", "multi_no_debate", "multi_debate"]] = None,
        llm_api_key: Optional[str] = None,
    ):
        self.provider = provider or settings.LLM_PROVIDER
        self.model_default = model_default or settings.MODEL_DEFAULT
        self.mode = mode or settings.MODE
        if model_critic:
            self.model_critic = model_critic
        elif self.provider == "ollama" or self.model_default.startswith("ollama:") or (":" in self.model_default and "/" not in self.model_default):
            self.model_critic = self.model_default
        else:
            self.model_critic = settings.MODEL_CRITIC
        self.fallback_models = fallback_models
        self.event_callback = event_callback
        self.checkpointer = checkpointer or MemorySaver()

        async def _on_model_switch(previous_model: str, new_model: str, reason: str):
            await self._emit_event(
                "model_switched",
                previous_model=previous_model,
                new_model=new_model,
                reason=reason
            )

        agent_kwargs = {
            "fallback_models": self.fallback_models,
            "on_switch_callback": _on_model_switch if self.event_callback else None,
            "api_key_override": llm_api_key,
        }

        # Initialize agents
        self.market_agent = MarketAnalystAgent(model=self.model_default, provider=self.provider, **agent_kwargs)
        self.pm_agent = ProductManagerAgent(model=self.model_default, provider=self.provider, **agent_kwargs)
        self.architect_agent = TechArchitectAgent(model=self.model_default, provider=self.provider, **agent_kwargs)
        self.pitch_agent = PitchWriterAgent(model=self.model_default, provider=self.provider, **agent_kwargs)
        self.critic_agent = CEOCriticAgent(model=self.model_critic, provider=self.provider, **agent_kwargs)
        self.debate_engine = DebateEngine(provider=self.provider, model=self.model_default, **agent_kwargs)
        self.single_agent = SingleAgent(model=self.model_default, provider=self.provider, **agent_kwargs)
        self.fact_check_engine = FactCheckEngine()

        # Build compiled graph
        self.graph = self._build_graph()

    async def _emit_event(self, event_type: str, **kwargs) -> None:
        """Helper to emit real-time event if subscriber callback is registered."""
        if self.event_callback:
            try:
                event = {"type": event_type, **kwargs}
                await self.event_callback(event)
            except Exception as e:
                logger.warning(f"Failed to emit workflow event '{event_type}': {e}")

    def _accumulate_telemetry(self, state: RunState, meta: Dict[str, Any]) -> Dict[str, Any]:
        """Helper to accumulate execution metrics (tokens, cost, repairs, fallbacks)."""
        telemetry = copy.deepcopy(state.get("telemetry") or {})
        tokens = telemetry.setdefault("tokens", {"prompt": 0, "completion": 0, "total": 0})
        tokens["total"] = tokens.get("total", 0) + meta.get("tokens", 0)
        tokens["prompt"] = tokens.get("prompt", 0) + meta.get("prompt_tokens", 0)
        tokens["completion"] = tokens.get("completion", 0) + meta.get("completion_tokens", 0)
        telemetry["cost_usd"] = round(telemetry.get("cost_usd", 0.0) + meta.get("cost_usd", 0.0), 4)
        telemetry["schema_repairs"] = telemetry.get("schema_repairs", 0) + meta.get("schema_repairs", 0)
        telemetry["fallback_count"] = max(telemetry.get("fallback_count", 0), meta.get("fallback_count", 0))
        stage = {key: meta[key] for key in (
            "agent", "model", "provider", "tokens", "cost_usd", "latency_ms", "repair_ms",
            "validation_ms", "search_ms", "cache_hits", "query_count", "source_count", "schema_repairs",
            "fallback_count", "low_confidence", "calls", "readings", "rubric") if key in meta}
        telemetry.setdefault("stages", []).append(stage)
        telemetry["cost_basis"] = "local inference" if self.provider == "ollama" else "estimated"
        return telemetry

    def _finalize_review_step(
        self,
        state: RunState,
        stage: str,
        review: Any,
        meta: Dict[str, Any],
        threshold: float,
    ) -> Dict[str, Any]:
        """Accumulate review telemetry, persist retry increments, and flag budget exceeded."""
        scores = copy.deepcopy(state.get("scores", {}))
        scores.setdefault(stage, []).append(review.score)
        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, meta)

        telemetry["stages"][-1].update(target=stage, review=review.model_dump())
        out: Dict[str, Any] = {
            "scores": scores,
            "token_usage": token_usage,
            "telemetry": telemetry,
            "_last_review": review.model_dump(),
        }

        probe_state = {**state, "token_usage": token_usage, "telemetry": telemetry}
        if self._is_budget_exceeded(probe_state):  # type: ignore[arg-type]
            out["status"] = "budget_exceeded"
            out["_last_review_retry"] = False
            return out

        mode = state.get("mode") or self.mode
        retries = copy.deepcopy(state.get("retries", {}))
        current_retries = retries.get(stage, 0)
        will_retry = (
            (mode != "multi_no_debate" or state.get("options", {}).get("matched_retries"))
            and review.score < threshold
            and current_retries < settings.MAX_RETRIES_PER_AGENT
        )
        if self._local_standard(state):
            will_retry = (review.score < threshold or bool(review.required_changes)) and current_retries < min(1, settings.MAX_RETRIES_PER_AGENT)
        if stage == "prd" and not will_retry and state.get("options", {}).get("enable_human_review"):
            telemetry["pause_started"] = time.time()
        if will_retry:
            retries[stage] = current_retries + 1
        out["retries"] = retries
        out["_last_review_retry"] = will_retry
        return out

    # ==========================================================================
    # Graph Nodes
    # ==========================================================================

    def _is_budget_exceeded(self, state: RunState) -> bool:
        """Check if total tokens or USD cost exceed configured budget caps."""
        options = state.get("options") or {}
        max_tokens = options.get("max_tokens", settings.MAX_TOKENS_PER_RUN)
        max_budget = options.get("max_budget_usd", settings.MAX_BUDGET_USD_PER_RUN)

        telemetry = state.get("telemetry") or {}
        total_tokens = telemetry.get("tokens", {}).get("total", 0) or state.get("token_usage", {}).get("total", 0)
        total_cost = telemetry.get("cost_usd", 0.0)

        if total_tokens >= max_tokens or total_cost >= max_budget:
            logger.warning(
                f"Budget cap triggered: tokens={total_tokens}/{max_tokens}, "
                f"cost=${total_cost:.4f}/${max_budget:.2f}"
            )
            return True
        return False

    async def intake_node(self, state: RunState) -> Dict[str, Any]:
        """Validate input, sanitize prompt injection attempts, and initialize state structures."""
        raw_idea = state.get("idea", "")
        clean_idea, is_injection, detected_patterns = sanitize_idea_input(raw_idea)

        await self._emit_event("run_started", run_id=state["run_id"], idea=clean_idea)
        
        errors = list(state.get("errors") or [])
        if is_injection:
            errors.append(f"Prompt injection pattern detected and neutralized: {detected_patterns}")
            await self._emit_event("security_warning", detected=detected_patterns)

        context = state.get("options") or {}
        for field in ("industry", "customer", "problem", "business_model", "geography", "constraints"):
            if context.get(field):
                clean_idea += f"\n{field}: {strip_prompt_delimiters(context[field])}"
        run_mode = state.get("mode") or state.get("options", {}).get("mode") or self.mode
        telemetry = state.get("telemetry") or {
            "start_time": time.time(),
            "tokens": {"prompt": 0, "completion": 0, "total": 0},
            "cost_usd": 0.0,
            "latency_sec": 0.0,
            "retries": 0,
            "schema_repairs": 0,
            "fallback_count": 0
        }
        if "start_time" not in telemetry:
            telemetry["start_time"] = time.time()

        return {
            "idea": clean_idea,
            "status": "running",
            "mode": run_mode,
            "telemetry": telemetry,
            "errors": errors,
            "scores": state.get("scores") or {"market": [], "prd": [], "architecture": [], "pitch": []},
            "retries": state.get("retries") or {"market": 0, "prd": 0, "architecture": 0, "pitch": 0},
            "token_usage": state.get("token_usage") or {"total": 0, "prompt": 0, "completion": 0},
            "debate_log": state.get("debate_log") or [],
            "debate_round": 0
        }

    async def single_agent_node(self, state: RunState) -> Dict[str, Any]:
        """Execute Single Agent baseline generating all 4 deliverables in one pass."""
        await self._emit_event("agent_started", agent="single_agent", run_id=state["run_id"])
        self.single_agent.frozen_evidence = state.get("options", {}).get("frozen_evidence", [])
        deliverables, meta = await self.single_agent.run(state["idea"])

        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        token_usage["prompt"] = token_usage.get("prompt", 0) + meta.get("prompt_tokens", 0)
        token_usage["completion"] = token_usage.get("completion", 0) + meta.get("completion_tokens", 0)

        telemetry = self._accumulate_telemetry(state, meta)

        # Single-agent runs have no critic. Leave scores empty instead of inventing a pass.
        scores = {}

        deliverables_dict = {
            "market": deliverables.market.model_dump(),
            "prd": deliverables.prd.model_dump(),
            "architecture": deliverables.architecture.model_dump(),
            "pitch": deliverables.pitch.model_dump()
        }

        await self._emit_event("agent_completed", agent="single_agent", output=deliverables_dict)
        return {
            **deliverables_dict,
            "evidence": self.single_agent.frozen_evidence,
            "token_usage": token_usage,
            "telemetry": telemetry,
            "scores": scores,
            "current_agent": "single_agent"
        }

    def _local_standard(self, state):
        options = state.get("options") or {}
        return (self.provider == "ollama" and options.get("profile") in ("standard", "deep")
                and not options.get("web_search") and "frozen_evidence" not in options
                and state.get("mode", self.mode) != "single_agent")

    @staticmethod
    def _revision_context(state, target):
        if not state.get("_last_review_retry"):
            return []
        return {"required_changes": (state.get("_last_review") or {}).get("required_changes", []),
                "previous_draft": state.get(target)}

    async def market_analyst_node(self, state: RunState) -> Dict[str, Any]:
        """Execute Market Analyst agent."""
        await self._emit_event("agent_started", agent="market_analyst", run_id=state["run_id"])
        options = state.get("options", {})
        self.market_agent.research_options = {**options, "_compact": self._local_standard(state),
            "_feedback": self._revision_context(state, "market")}
        output, meta = await self.market_agent.run(state["idea"])
        
        # Accumulate tokens
        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, meta)

        telemetry.setdefault("first_content_ms", round(1000 * (time.time() - telemetry.get("start_time", time.time()))))
        await self._emit_event("agent_completed", agent="market_analyst", output=output.model_dump(),
                               source_count=len(meta.get("evidence", [])))
        return {
            "market": output.model_dump(),
            "evidence": meta.get("evidence", []),
            "token_usage": token_usage,
            "telemetry": telemetry,
            "current_agent": "market_analyst"
        }

    async def review_market_node(self, state: RunState) -> Dict[str, Any]:
        """CEO / Critic review of Market deliverable."""
        if self._is_budget_exceeded(state):
            return {"status": "budget_exceeded", "_last_review_retry": False}
        if state.get("options", {}).get("skip_review"):
            return {"_last_review_retry": False}
        version = len(state.get("scores", {}).get("market", [])) + 1
        current_threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
        self.critic_agent.compact = self._local_standard(state)
        await self._emit_event("agent_started", agent="critic", run_id=state["run_id"])
        self.critic_agent.score_threshold = current_threshold

        review, meta = await self.critic_agent.review(
            target_agent="market",
            deliverable_content=state["market"],
            version=version
        )
        
        await self._emit_event(
            "score_posted",
            target="market",
            score=review.score,
            pass_=review.pass_,
            required_changes=review.required_changes
        )
        return self._finalize_review_step(state, "market", review, meta, current_threshold)

    async def product_manager_node(self, state: RunState) -> Dict[str, Any]:
        """Execute Product Manager agent."""
        await self._emit_event("agent_started", agent="pm", run_id=state["run_id"])
        self.pm_agent.compact = self._local_standard(state)
        self.pm_agent.feedback = self._revision_context(state, "prd")
        output, meta = await self.pm_agent.run(state["idea"], state["market"])

        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, meta)

        await self._emit_event("agent_completed", agent="pm", output=output.model_dump())
        return {
            "prd": output.model_dump(),
            "token_usage": token_usage,
            "telemetry": telemetry,
            "current_agent": "pm"
        }

    async def review_pm_node(self, state: RunState) -> Dict[str, Any]:
        """CEO / Critic review of PRD deliverable."""
        if self._is_budget_exceeded(state):
            return {"status": "budget_exceeded", "_last_review_retry": False}
        if state.get("options", {}).get("skip_review"):
            return {"_last_review_retry": False}
        version = len(state.get("scores", {}).get("prd", [])) + 1
        current_threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
        self.critic_agent.compact = self._local_standard(state)
        await self._emit_event("agent_started", agent="critic", run_id=state["run_id"])
        self.critic_agent.score_threshold = current_threshold

        review, meta = await self.critic_agent.review(
            target_agent="prd",
            deliverable_content=state["prd"],
            version=version,
            prior_context={"market": state["market"]}
        )

        await self._emit_event(
            "score_posted",
            target="prd",
            score=review.score,
            pass_=review.pass_,
            required_changes=review.required_changes
        )
        return self._finalize_review_step(state, "prd", review, meta, current_threshold)

    async def human_review_node(self, state: RunState) -> Dict[str, Any]:
        """Optional Human-in-the-Loop review interrupt before technical architecture."""
        enable_human = state.get("options", {}).get("enable_human_review", False)
        if not enable_human:
            return {}

        user_feedback = interrupt({
            "type": "human_review",
            "target": "prd",
            "content": state.get("prd"),
            "message": "Review and approve or edit the PRD deliverable before technical architecture."
        })

        updates: Dict[str, Any] = {}
        telemetry = copy.deepcopy(state.get("telemetry") or {})
        paused = telemetry.pop("pause_started", None)
        if paused:
            telemetry["human_pause_sec"] = round(max(0, time.time() - paused), 3)
            updates["telemetry"] = telemetry
        if isinstance(user_feedback, dict):
            # Handle explicit rejection
            if not user_feedback.get("approved", True):
                errors = list(state.get("errors") or [])
                errors.append("Human reviewer rejected PRD deliverable.")
                if user_feedback.get("feedback"):
                    errors.append(f"Rejection reason: {str(user_feedback['feedback'])[:2000]}")
                updates["errors"] = errors
                updates["status"] = "cancelled"
                await self._emit_event("human_review_completed", feedback=user_feedback, approved=False)
                return updates

            if user_feedback.get("edited_prd"):
                edited = user_feedback["edited_prd"]
                if isinstance(edited, dict):
                    try:
                        updates["prd"] = ProductManagerOutput.model_validate(edited).model_dump()
                    except Exception:
                        errors = list(state.get("errors") or [])
                        errors.append("Human reviewer provided edited_prd that failed ProductManagerOutput schema validation.")
                        updates["errors"] = errors
                else:
                    errors = list(state.get("errors") or [])
                    errors.append("Human reviewer provided invalid edited_prd (expected JSON object).")
                    updates["errors"] = errors
            if user_feedback.get("feedback"):
                errors = list(state.get("errors") or [])
                clean_feedback = strip_prompt_delimiters(str(user_feedback["feedback"])[:2000])
                errors.append(f"Human reviewer feedback: {clean_feedback}")
                updates["errors"] = errors

        await self._emit_event("human_review_completed", feedback=user_feedback)
        return updates

    async def tech_architect_node(self, state: RunState) -> Dict[str, Any]:
        """Execute Tech Architect agent."""
        await self._emit_event("agent_started", agent="architect", run_id=state["run_id"])
        founder_notes = [e for e in state.get("errors", []) if "Human reviewer feedback:" in e]
        founder_guidance = "\n".join(founder_notes) if founder_notes else None

        self.architect_agent.compact = self._local_standard(state)
        self.architect_agent.feedback = self._revision_context(state, "architecture")
        output, meta = await self.architect_agent.run(
            state["idea"],
            state["market"],
            state["prd"],
            founder_guidance=founder_guidance
        )

        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, meta)

        await self._emit_event("agent_completed", agent="architect", output=output.model_dump())
        return {
            "architecture": output.model_dump(),
            "token_usage": token_usage,
            "telemetry": telemetry,
            "current_agent": "architect"
        }

    async def review_architect_node(self, state: RunState) -> Dict[str, Any]:
        """CEO / Critic review of Architecture deliverable."""
        if self._is_budget_exceeded(state):
            return {"status": "budget_exceeded", "_last_review_retry": False}
        if state.get("options", {}).get("skip_review"):
            return {"_last_review_retry": False}
        version = len(state.get("scores", {}).get("architecture", [])) + 1
        current_threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
        self.critic_agent.compact = self._local_standard(state)
        await self._emit_event("agent_started", agent="critic", run_id=state["run_id"])
        self.critic_agent.score_threshold = current_threshold

        review, meta = await self.critic_agent.review(
            target_agent="architecture",
            deliverable_content=state["architecture"],
            version=version,
            prior_context={"market": state["market"], "prd": state["prd"]}
        )

        await self._emit_event(
            "score_posted",
            target="architecture",
            score=review.score,
            pass_=review.pass_,
            required_changes=review.required_changes
        )
        return self._finalize_review_step(state, "architecture", review, meta, current_threshold)

    async def debate_round_node(self, state: RunState) -> Dict[str, Any]:
        """Execute one debate round between Analyst, PM, and Architect."""
        current_round = state.get("debate_round", 0) + 1
        threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)

        await self._emit_event("debate_started", round=current_round, run_id=state["run_id"])

        debate_started = time.perf_counter()
        self.debate_engine.local_team = self._local_standard(state)
        messages, updated_market, updated_prd, updated_arch, is_resolved = await self.debate_engine.run_round(
            current_round=current_round,
            market=state["market"],
            prd=state["prd"],
            architecture=state["architecture"],
            score_threshold=threshold
        )

        for msg in messages:
            await self._emit_event(
                "debate_message",
                round=msg["round"],
                from_=msg["from_agent"],
                to=msg["to_agent"],
                content=msg["content"]
            )

        debate_log = list(state.get("debate_log", [])) + messages
        debate_meta = dict(getattr(self.debate_engine, "last_round_meta", {}) or {})
        debate_meta.update(agent="debate", latency_ms=round((time.perf_counter() - debate_started)*1000))
        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + debate_meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, debate_meta)

        out: Dict[str, Any] = {
            "market": updated_market,
            "prd": updated_prd,
            "architecture": updated_arch,
            "debate_log": debate_log,
            "debate_round": current_round,
            "token_usage": token_usage,
            "telemetry": telemetry,
            "_debate_resolved": is_resolved
        }
        if self._is_budget_exceeded({**state, "token_usage": token_usage, "telemetry": telemetry}):  # type: ignore[arg-type]
            out["status"] = "budget_exceeded"
        return out

    async def pitch_writer_node(self, state: RunState) -> Dict[str, Any]:
        """Execute Pitch Writer agent."""
        await self._emit_event("agent_started", agent="pitch_writer", run_id=state["run_id"])

        # Collect debate resolution notes to inform the pitch
        debate_notes = None
        debate_log = state.get("debate_log", [])
        if debate_log:
            ceo_verdicts = [
                msg.get("content", {}).get("summary", "")
                for msg in debate_log
                if msg.get("type") == "ceo_verdict" and msg.get("content", {}).get("summary")
            ]
            if ceo_verdicts:
                debate_notes = "CEO Debate Resolution Notes:\n" + "\n".join(f"- {v}" for v in ceo_verdicts[-3:])

        # Collect CEO required_changes from last pitch review for retry context
        last_review = state.get("_last_review")
        ceo_feedback = None
        if last_review and state.get("retries", {}).get("pitch", 0) > 0:
            changes = last_review.get("required_changes")
            if changes:
                ceo_feedback = f"CEO Required Changes: {'; '.join(changes) if isinstance(changes, list) else str(changes)}"

        self.pitch_agent.compact = self._local_standard(state)
        if self.pitch_agent.compact and state.get("_last_review_retry"):
            import json
            ceo_feedback = json.dumps(self._revision_context(state, "pitch"), separators=(",", ":"))
        output, meta = await self.pitch_agent.run(
            idea=state["idea"],
            market=state["market"],
            prd=state["prd"],
            architecture=state["architecture"],
            debate_notes=debate_notes,
            ceo_feedback=ceo_feedback,
        )

        token_usage = copy.deepcopy(state.get("token_usage", {}))
        token_usage["total"] = token_usage.get("total", 0) + meta.get("tokens", 0)
        telemetry = self._accumulate_telemetry(state, meta)

        await self._emit_event("agent_completed", agent="pitch_writer", output=output.model_dump())
        return {
            "pitch": output.model_dump(),
            "token_usage": token_usage,
            "telemetry": telemetry,
            "current_agent": "pitch_writer"
        }

    async def review_pitch_node(self, state: RunState) -> Dict[str, Any]:
        """CEO / Critic review of Pitch Deck."""
        if self._is_budget_exceeded(state):
            return {"status": "budget_exceeded", "_last_review_retry": False}
        if state.get("options", {}).get("skip_review"):
            return {"_last_review_retry": False}
        version = len(state.get("scores", {}).get("pitch", [])) + 1
        current_threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
        self.critic_agent.compact = self._local_standard(state)
        await self._emit_event("agent_started", agent="critic", run_id=state["run_id"])
        self.critic_agent.score_threshold = current_threshold

        review, meta = await self.critic_agent.review(
            target_agent="pitch",
            deliverable_content=state["pitch"],
            prior_context={k: state.get(k) for k in ("market", "prd", "architecture")} if self._local_standard(state) else None,
            version=version
        )

        await self._emit_event(
            "score_posted",
            target="pitch",
            score=review.score,
            pass_=review.pass_,
            required_changes=review.required_changes
        )
        return self._finalize_review_step(state, "pitch", review, meta, current_threshold)

    async def fact_check_node(self, state: RunState) -> Dict[str, Any]:
        """Execute FactCheck verification node scanning claims and building verification appendix."""
        await self._emit_event("agent_started", agent="fact_check", run_id=state["run_id"])
        verification = self.fact_check_engine.verify(state)
        audit_records = verification.get("audit_records", [])
        await self._emit_event(
            "fact_check_completed",
            verified_count=verification.get("verified_count", 0),
            assumption_count=verification.get("assumption_count", 0),
            unverified_count=verification.get("unverified_count", 0),
            audit_records=audit_records,
            flagged_claims=verification.get("flagged_claims", [])
        )
        out: Dict[str, Any] = {"verification": verification}
        if self._is_budget_exceeded(state) or state.get("status") == "budget_exceeded":
            out["status"] = "budget_exceeded"
        return out

    async def finalize_node(self, state: RunState) -> Dict[str, Any]:
        """Finalize workflow and mark completion status."""
        final_status = "completed"
        if state.get("status") == "cancelled":
            final_status = "cancelled"
        elif state.get("status") == "budget_exceeded":
            final_status = "budget_exceeded"
        else:
            threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
            reviewed = (state.get("mode") or self.mode) != "single_agent"
            below_target = reviewed and any(
                scores and scores[-1] < threshold for scores in state.get("scores", {}).values()
            )
            required = ("market",) if state.get("options", {}).get("profile") == "quick" else ("market", "prd", "architecture", "pitch")
            missing = any(not state.get(key) for key in required)
            unresolved = state.get("debate_round", 0) > 0 and state.get("_debate_resolved") is False
            if below_target or missing or unresolved or state.get("status") == "needs_review":
                final_status = "needs_review"

        telemetry = copy.deepcopy(state.get("telemetry") or {})
        if self._local_standard(state) and final_status in ("completed", "needs_review"):
            latest = {s["target"]: s["review"] for s in telemetry.get("stages", []) if s.get("review")}
            quality_flags = [f"{target}: {change}" for target, review in latest.items()
                             for change in review.get("required_changes", [])]
            prd = state.get("prd") or {}
            for items, label in [
                ([p.get("role") for p in prd.get("personas", [])], "buyer and user roles"),
                ([f.get("name") for f in prd.get("features", [])], "product features"),
                (prd.get("success_metrics", []), "pilot metrics"),
                ((state.get("market") or {}).get("risks", []), "market risks"),
            ]:
                normalized = [" ".join(str(value or "").casefold().split()) for value in items]
                if items and ("" in normalized or len(set(normalized)) < len(items)):
                    quality_flags.append(f"Review repeated or empty {label}.")
            telemetry["quality_flags"] = quality_flags
            if quality_flags:
                final_status = "needs_review"
        start_time = telemetry.get("start_time", time.time())
        telemetry["latency_sec"] = round(time.time() - start_time, 2)
        telemetry["active_sec"] = round(max(0, telemetry["latency_sec"] - telemetry.get("human_pause_sec", 0)), 3)
        telemetry["retries"] = sum(state.get("retries", {}).values())
        tokens = telemetry.setdefault("tokens", {"prompt": 0, "completion": 0, "total": 0})
        if tokens.get("total", 0) == 0 and state.get("token_usage", {}).get("total", 0) > 0:
            tokens["total"] = state["token_usage"]["total"]

        return {"status": final_status, "telemetry": telemetry}

    # ==========================================================================
    # Conditional Edge Routers (AGENTS.md & ARCHITECTURE.md §2)
    # ==========================================================================

    def route_after_intake(self, state: RunState) -> str:
        """Route workflow after intake depending on execution mode."""
        mode = state.get("mode") or self.mode
        if mode == "single_agent":
            return "single_agent"
        return "market_analyst"

    def _should_retry_stage(self, state: RunState, stage: str) -> bool:
        """Use node-persisted _last_review_retry in graph runs; fall back to score/retries for standalone unit calls."""
        if "_last_review_retry" in state:
            return bool(state.get("_last_review_retry"))
        scores = state.get("scores", {}).get(stage, [])
        score = scores[-1] if scores else state.get("_last_review", {}).get("score", 0.0)
        retries = state.get("retries", {}).get(stage, 0)
        threshold = state.get("options", {}).get("score_threshold", settings.SCORE_THRESHOLD)
        if score < threshold and retries < settings.MAX_RETRIES_PER_AGENT:
            state.setdefault("retries", {})[stage] = retries + 1
            return True
        return False

    def should_retry_market(self, state: RunState) -> str:
        """Route Market Analyst after CEO review."""
        if state.get("status") == "budget_exceeded":
            return "fact_check"
        if self._is_budget_exceeded(state):
            state["status"] = "budget_exceeded"
            return "fact_check"
        mode = state.get("mode") or self.mode
        if mode == "multi_no_debate" and not state.get("options", {}).get("matched_retries"):
            return "product_manager"
        if self._should_retry_stage(state, "market"):
            return "market_analyst"
        return "product_manager"

    def should_retry_pm(self, state: RunState) -> str:
        """Route Product Manager after CEO review."""
        if state.get("status") == "budget_exceeded":
            return "fact_check"
        if self._is_budget_exceeded(state):
            state["status"] = "budget_exceeded"
            return "fact_check"

        enable_human = state.get("options", {}).get("enable_human_review", False)
        advance_target = "human_review" if enable_human else "tech_architect"

        mode = state.get("mode") or self.mode
        if mode == "multi_no_debate" and not state.get("options", {}).get("matched_retries"):
            return advance_target
        if self._should_retry_stage(state, "prd"):
            return "product_manager"
        return advance_target

    def route_after_human_review(self, state: RunState) -> str:
        """Halt pipeline immediately if human reviewer rejected the PRD."""
        if state.get("status") == "cancelled":
            return "finalize"
        return "tech_architect"

    def should_retry_architect(self, state: RunState) -> str:
        """Route Tech Architect after CEO review."""
        if state.get("status") == "budget_exceeded":
            return "fact_check"
        if self._is_budget_exceeded(state):
            state["status"] = "budget_exceeded"
            return "fact_check"
        mode = state.get("mode") or self.mode
        if mode == "multi_no_debate" and not state.get("options", {}).get("matched_retries"):
            return "pitch_writer"
        max_rounds = 0 if mode == "multi_no_debate" else state.get("options", {}).get("debate_rounds", settings.DEBATE_MAX_ROUNDS)
        if self._should_retry_stage(state, "architecture"):
            return "tech_architect"
        if max_rounds <= 0:
            return "pitch_writer"
        return "debate_round"

    def should_continue_debate(self, state: RunState) -> str:
        """Route Debate Round (max rounds, resolved, or budget exceeded)."""
        if state.get("status") == "budget_exceeded":
            return "fact_check"
        if self._is_budget_exceeded(state):
            state["status"] = "budget_exceeded"
            return "fact_check"
        current_round = state.get("debate_round", 0)
        max_rounds = state.get("options", {}).get("debate_rounds", settings.DEBATE_MAX_ROUNDS)
        is_resolved = state.get("_debate_resolved", False)

        if is_resolved or current_round >= max_rounds:
            return "pitch_writer"
        return "debate_round"

    def should_retry_pitch(self, state: RunState) -> str:
        """Route Pitch Writer after CEO final review."""
        if state.get("status") == "budget_exceeded":
            return "fact_check"
        if self._is_budget_exceeded(state):
            state["status"] = "budget_exceeded"
            return "fact_check"
        mode = state.get("mode") or self.mode
        if mode == "multi_no_debate" and not state.get("options", {}).get("matched_retries"):
            return "fact_check"
        if self._should_retry_stage(state, "pitch"):
            return "pitch_writer"
        return "fact_check"

    # ==========================================================================
    # Graph Construction
    # ==========================================================================

    def _build_graph(self):
        """Construct and compile the LangGraph workflow."""
        builder = StateGraph(RunState)

        # 1. Register nodes
        builder.add_node("intake", self.intake_node)
        builder.add_node("single_agent", self.single_agent_node)
        builder.add_node("market_analyst", self.market_analyst_node)
        builder.add_node("review_market", self.review_market_node)
        builder.add_node("product_manager", self.product_manager_node)
        builder.add_node("review_pm", self.review_pm_node)
        builder.add_node("human_review", self.human_review_node)
        builder.add_node("tech_architect", self.tech_architect_node)
        builder.add_node("review_architect", self.review_architect_node)
        builder.add_node("debate_round", self.debate_round_node)
        builder.add_node("pitch_writer", self.pitch_writer_node)
        builder.add_node("review_pitch", self.review_pitch_node)
        builder.add_node("fact_check", self.fact_check_node)
        builder.add_node("finalize", self.finalize_node)

        # 2. Add edges
        builder.add_edge(START, "intake")
        builder.add_conditional_edges(
            "intake",
            self.route_after_intake,
            {
                "single_agent": "single_agent",
                "market_analyst": "market_analyst"
            }
        )
        builder.add_edge("single_agent", "fact_check")
        builder.add_conditional_edges("market_analyst", lambda state:
            "fact_check" if state["options"].get("profile") == "quick" else "review_market",
            ["fact_check", "review_market"])

        builder.add_conditional_edges(
            "review_market",
            self.should_retry_market,
            {
                "product_manager": "product_manager",
                "market_analyst": "market_analyst",
                "fact_check": "fact_check"
            }
        )

        builder.add_edge("product_manager", "review_pm")
        builder.add_conditional_edges(
            "review_pm",
            self.should_retry_pm,
            {
                "human_review": "human_review",
                "tech_architect": "tech_architect",
                "product_manager": "product_manager",
                "fact_check": "fact_check"
            }
        )
        builder.add_conditional_edges(
            "human_review",
            self.route_after_human_review,
            {
                "tech_architect": "tech_architect",
                "finalize": "finalize",
            }
        )

        builder.add_edge("tech_architect", "review_architect")
        builder.add_conditional_edges(
            "review_architect",
            self.should_retry_architect,
            {
                "debate_round": "debate_round",
                "pitch_writer": "pitch_writer",
                "tech_architect": "tech_architect",
                "fact_check": "fact_check"
            }
        )

        builder.add_conditional_edges(
            "debate_round",
            self.should_continue_debate,
            {
                "pitch_writer": "pitch_writer",
                "debate_round": "debate_round",
                "fact_check": "fact_check"
            }
        )

        builder.add_edge("pitch_writer", "review_pitch")
        builder.add_conditional_edges(
            "review_pitch",
            self.should_retry_pitch,
            {
                "fact_check": "fact_check",
                "pitch_writer": "pitch_writer"
            }
        )

        builder.add_edge("fact_check", "finalize")
        builder.add_edge("finalize", END)

        return builder.compile(checkpointer=self.checkpointer)
