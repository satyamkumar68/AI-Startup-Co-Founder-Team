from functools import wraps
import json
import uuid
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from langgraph.types import Command
from backend.app.db.checkpoints import RunSaver
from backend.app.models.db import RunLease
from typing import Dict, Any, Optional

from sqlalchemy import select, update, delete

from backend.app.core.config import settings
from backend.app.db.session import AsyncSessionLocal
from backend.app.models.db import Run, AgentOutput, Score, DebateMessage
from backend.app.models.state import RunState
from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.api.websocket import ws_manager

logger = logging.getLogger(__name__)

# Registry of active asyncio tasks for cancellation support (FR-12)
ACTIVE_RUN_TASKS: Dict[str, asyncio.Task] = {}
# Registry of active workflows awaiting human review approval
ACTIVE_WORKFLOWS: Dict[str, Dict[str, Any]] = {}


ACTIVE_STATES = ("queued", "running", "awaiting_approval")


def _snapshot(run_id):
    from backend.app.api.routes import _RUNS_MEM_STORE
    return _RUNS_MEM_STORE.get(run_id, {})


async def _transition(run_id, expected, status):
    """Claim an allowed transition once, including in explicit memory-only tests."""
    snapshot = _snapshot(run_id)
    if snapshot.get("_memory_only"):
        if snapshot["status"] not in expected:
            return False
    else:
        async with AsyncSessionLocal() as session:
            changed = await session.execute(
                update(Run).where(Run.id == uuid.UUID(run_id), Run.status.in_(expected))
                .values(status=status)
            )
            if not changed.rowcount:
                return False
            if status == "running":
                await session.merge(RunLease(run_id=run_id, expires_at=_expiry()))
            else:
                await session.execute(delete(RunLease).where(RunLease.run_id == run_id))
            await session.commit()
    snapshot["status"] = status
    return True


def _failure(err, stage, run_id):
    text = f"{type(err).__name__} {err}".lower()
    if stage == "persistence":
        code, advice = "STORAGE_FAILED", "Could not save the report. Check storage and retry."
    elif "timeout" in text or "timed out" in text:
        code, advice = "TIMEOUT", "The request timed out. Retry or select a faster model."
    elif "429" in text or "rate limit" in text:
        code, advice = "RATE_LIMIT", "Provider rate limit reached. Wait before retrying."
    elif any(x in text for x in ("401", "403", "unauthorized", "api key", "api_key")):
        code, advice = "PROVIDER_AUTH", "Provider authentication failed. Check the provider key."
    elif "404" in text or "model not found" in text:
        code, advice = "MODEL_MISSING", "Model unavailable. Refresh models and select an installed model."
    elif any(x in text for x in ("validation", "schema", "json")):
        code, advice = "INVALID_OUTPUT", "Invalid model output. Retry with another model."
    elif "connect" in text or "503" in text:
        code, advice = "PROVIDER_OFFLINE", "Provider unreachable. Check the service and retry."
    else:
        code, advice = "RUN_FAILED", "Run interrupted. Check saved sections and retry."
    return {"code": code, "stage": stage, "request_id": run_id, "message": advice,
            "retryable": code not in ("PROVIDER_AUTH", "MODEL_MISSING")}


async def stop_run(run_id, *, error=None, reason="user_cancelled", expired=False):
    """The first terminal write wins. Preserve any already saved sections."""
    status = "failed" if error else "cancelled"
    details = {"failure": error} if error else {"cancel_reason": reason}
    telemetry = {**(_snapshot(run_id).get("telemetry") or {}), **details}
    # Store terminal details with the status so a disconnected reader can recover them.
    snapshot = _snapshot(run_id)
    if snapshot.get("status") in ("cancelled", "failed", "completed", "budget_exceeded", "needs_review"):
        return False
    when = datetime.now(timezone.utc)
    if snapshot.get("_memory_only"):
        if snapshot["status"] not in ACTIVE_STATES:
            return False
    else:
        async with AsyncSessionLocal() as session:
            uid = uuid.UUID(run_id)
            if expired:
                claimed = await session.execute(delete(RunLease).where(
                    RunLease.run_id == uid, RunLease.expires_at < datetime.now(timezone.utc)))
                if not claimed.rowcount:
                    return False
            changed = await session.execute(
                update(Run).where(Run.id == uid, Run.status.in_(ACTIVE_STATES))
                .values(status=status, completed_at=when)
            )
            if not changed.rowcount:
                return False
            await session.execute(delete(RunLease).where(RunLease.run_id == uid))
            session.add(AgentOutput(run_id=uid, agent="telemetry", version=1, output=telemetry))
            await session.commit()
    snapshot.update(status=status, completed_at=when.isoformat(), telemetry=telemetry)
    ACTIVE_WORKFLOWS.pop(run_id, None)
    task = ACTIVE_RUN_TASKS.get(run_id)
    if task and task is not asyncio.current_task() and not task.done():
        ACTIVE_RUN_TASKS.pop(run_id, None)
        task.cancel()
    event = {"type": "run_failed" if error else "run_cancelled", "status": status,
             "ts": when.isoformat(), **details}
    if error:
        event["error"] = error["message"]
    await ws_manager.broadcast(run_id, event)
    return True


def _guard_pipeline(fn):
    @wraps(fn)
    async def guarded(run_id, *args, **kwargs):
        try:
            return await fn(run_id, *args, **kwargs)
        except asyncio.CancelledError:
            await stop_run(run_id)
            raise
        except Exception as err:
            stage = _snapshot(run_id).get("_stage", "startup")
            error = _failure(err, stage, run_id)
            logger.error("Run %s failed at %s (%s)", run_id, stage, error["code"])
            try:
                await stop_run(run_id, error=error)
            except Exception:
                logger.error("Could not persist failure for %s", run_id)
                await ws_manager.broadcast(run_id, {
                    "type": "sync_error", "error": "Storage unavailable. Refresh to check run status."
                })
        finally:
            if ACTIVE_RUN_TASKS.get(run_id) is asyncio.current_task():
                ACTIVE_RUN_TASKS.pop(run_id, None)
    return guarded


async def _persist_and_broadcast_run_completion(
    run_id: str,
    final_state: RunState,
    options: Dict[str, Any],
    event_broadcaster: Any
) -> None:
    """Helper to persist all final deliverables to DB and broadcast run completion."""
    final_status = final_state.get("status")
    fact_check_data = final_state.get("fact_check") or final_state.get("verification")
    telemetry_data = final_state.get("telemetry")
    total_tokens = (
        (telemetry_data or {}).get("tokens", {}).get("total", 0)
        or final_state.get("token_usage", {}).get("total", 0)
    )
    total_cost = (telemetry_data or {}).get("cost_usd")
    if total_cost is None and options.get("provider") == "ollama":
        total_cost = 0.0

    when = datetime.now(timezone.utc)
    snapshot = _snapshot(run_id)
    snapshot["_stage"] = "persistence"
    if final_status == "cancelled":
        await stop_run(run_id, reason="review_rejected")
        return
    if final_status not in ("completed", "needs_review", "budget_exceeded"):
        raise ValueError("Unexpected final workflow status")
    if snapshot.get("_memory_only"):
        if snapshot["status"] not in ACTIVE_STATES:
            return
    else:
        async with AsyncSessionLocal() as session:
            run_uuid = uuid.UUID(run_id)
            changed = await session.execute(
                update(Run).where(Run.id == run_uuid, Run.status.in_(ACTIVE_STATES))
                .values(status=final_status, total_tokens=total_tokens,
                        total_cost_usd=total_cost, completed_at=when)
            )
            if not changed.rowcount:
                return
            await session.execute(delete(RunLease).where(RunLease.run_id == run_uuid))
            # Persist Final Agent Outputs (increment version if incremental output already exists)
            for agent_name, data in [
                ("market_analyst", final_state.get("market")),
                ("pm", final_state.get("prd")),
                ("architect", final_state.get("architecture")),
                ("pitch_writer", final_state.get("pitch")),
                ("fact_check", fact_check_data),
                ("telemetry", telemetry_data),
            ]:
                if data:
                    existing_vers = (await session.execute(
                        select(AgentOutput.version).where(
                            AgentOutput.run_id == run_uuid,
                            AgentOutput.agent == agent_name
                        )
                    )).scalars().all()
                    next_ver = (max(existing_vers) + 1) if existing_vers else 1
                    out_rec = AgentOutput(
                        run_id=run_uuid,
                        agent=agent_name,
                        version=next_ver,
                        output=data
                    )
                    session.add(out_rec)

            # Replace incremental Scores with final authoritative list (idempotent)
            await session.execute(delete(Score).where(Score.run_id == run_uuid))
            review_results = {(stage["target"], stage["review"]["version"]): stage["review"]["pass_"]
                              for stage in (telemetry_data or {}).get("stages", [])
                              if stage.get("target") and "pass_" in (stage.get("review") or {})}
            for target, score_vals in final_state.get("scores", {}).items():
                for v_idx, sc in enumerate(score_vals):
                    score_rec = Score(
                        run_id=run_uuid,
                        target_agent=target,
                        version=v_idx + 1,
                        score=sc,
                        passed=review_results.get((target, v_idx + 1), sc >= options.get("score_threshold", settings.SCORE_THRESHOLD))
                    )
                    session.add(score_rec)

            # Replace incremental Debate Messages with final authoritative log (idempotent)
            await session.execute(delete(DebateMessage).where(DebateMessage.run_id == run_uuid))
            for msg in final_state.get("debate_log", []):
                d_rec = DebateMessage(
                    run_id=run_uuid,
                    round=msg.get("round", 1),
                    from_agent=msg.get("from_agent", ""),
                    to_agent=msg.get("to_agent", ""),
                    content=msg.get("content", {})
                )
                session.add(d_rec)

            await session.commit()

    snapshot.update(
        status=final_status, market=final_state.get("market"), prd=final_state.get("prd"),
        architecture=final_state.get("architecture"), pitch=final_state.get("pitch"),
        fact_check=fact_check_data, telemetry=telemetry_data, scores=final_state.get("scores", {}),
        debate_messages=final_state.get("debate_log", []), total_tokens=total_tokens,
        total_cost_usd=total_cost, completed_at=when.isoformat(),
    )
    export_results = {
        fmt: f"/api/v1/runs/{run_id}/export?format={fmt}"
        for fmt in ["pdf", "pptx", "md", "csv"]
    }

    # Broadcast run completed event
    await event_broadcaster({
        "type": "run_completed", "run_id": run_id,
        "status": final_status,
        "exports": export_results
    })


def _expiry():
    return datetime.now(timezone.utc) + timedelta(seconds=90)


async def _heartbeat(run_id, task):
    while True:
        await asyncio.sleep(20)
        try:
            async with AsyncSessionLocal.begin() as db:
                result = await db.execute(update(RunLease).where(RunLease.run_id == run_id)
                                          .values(expires_at=_expiry()))
                if not result.rowcount:
                    record = await db.get(Run, run_id)
                    if record and record.status == "cancelled":
                        task.cancel()
                    return
        except Exception:
            logger.warning("Heartbeat unavailable for %s", run_id)


async def reconcile_runs():
    """Only start never-claimed jobs. A lost model call requires an explicit retry."""
    while True:
        await asyncio.sleep(15)
        try:
            async with AsyncSessionLocal() as db:
                queued = (await db.scalars(select(Run).where(Run.status == "queued")
                                           .order_by(Run.created_at).limit(10))).all()
                stale = (await db.scalars(select(RunLease.run_id).where(
                    RunLease.expires_at < datetime.now(timezone.utc)))).all()
            for run in queued:
                options = run.options or {}
                if options.get("_version") != 1 or str(run.id) in ACTIVE_RUN_TASKS:
                    continue
                if options.get("_requires_key"):
                    await stop_run(str(run.id), error=_failure(ValueError("api_key"), "dispatch", str(run.id)))
                else:
                    dispatch_run(str(run.id), run.idea, options)
            for key in stale:
                await stop_run(str(key), error=_failure(TimeoutError(), "worker", str(key)), expired=True)
        except Exception:
            logger.warning("Run reconciliation unavailable. Will retry.")


async def resume_run_pipeline(run_id, feedback_data, llm_api_key=None):
    async with AsyncSessionLocal() as db:
        record = await db.get(Run, run_id)
        if not record or record.status != "awaiting_approval":
            return
        return_options, idea = record.options, record.idea
    return await execute_run_pipeline(run_id, idea, return_options, llm_api_key, feedback=feedback_data)


@_guard_pipeline
async def execute_run_pipeline(
    run_id: str,
    idea: str,
    options: Dict[str, Any],
    llm_api_key: Optional[str] = None,
    feedback=None,
) -> None:
    """Execute the full multi-agent pipeline for a run, broadcasting events and persisting outputs."""
    logger.info("Starting execution for run %s", run_id)


    async def event_broadcaster(event: Dict[str, Any]) -> None:
        """Forward pipeline events to connected WebSocket clients and persist intermediate outputs."""
        snapshot = _snapshot(run_id)
        if event.get("type") == "agent_started":
            snapshot["_stage"] = event.get("agent")
        elif event.get("type") == "debate_started":
            snapshot["_stage"] = "debate"
        elif event.get("type") == "agent_completed":
            snapshot["_stage"] = "review_" + str(event.get("agent"))
        event["run_id"] = run_id
        event["ts"] = datetime.now(timezone.utc).isoformat()
        await ws_manager.broadcast(run_id, event)

        # Real-time incremental persistence to DB & in-memory store
        ev_type = event.get("type")
        from backend.app.api.routes import _RUNS_MEM_STORE

        if ev_type == "agent_completed":
            agent = event.get("agent")
            output_data = event.get("output")
            key_map = {"market_analyst": "market", "pm": "prd", "architect": "architecture", "pitch_writer": "pitch"}
            state_key = key_map.get(agent)

            if agent == "single_agent" and isinstance(output_data, dict):
                for k in ["market", "prd", "architecture", "pitch"]:
                    if k in output_data and run_id in _RUNS_MEM_STORE:
                        _RUNS_MEM_STORE[run_id][k] = output_data[k]
                try:
                    run_uuid = uuid.UUID(run_id)
                    async with AsyncSessionLocal() as session:
                        for k, aname in [("market", "market_analyst"), ("prd", "pm"), ("architecture", "architect"), ("pitch", "pitch_writer")]:
                            if k in output_data:
                                session.add(AgentOutput(run_id=run_uuid, agent=aname, version=1, output=output_data[k]))
                        await session.commit()
                except Exception as e:
                    logger.debug(f"Incremental single_agent agent_output write: {e}")

            elif state_key and run_id in _RUNS_MEM_STORE:
                _RUNS_MEM_STORE[run_id][state_key] = output_data
                try:
                    run_uuid = uuid.UUID(run_id)
                    async with AsyncSessionLocal() as session:
                        existing = (await session.execute(
                            select(AgentOutput).where(AgentOutput.run_id == run_uuid, AgentOutput.agent == agent)
                        )).scalars().all()
                        rec = AgentOutput(run_id=run_uuid, agent=agent, version=len(existing) + 1, output=output_data)
                        session.add(rec)
                        await session.commit()
                except Exception as e:
                    logger.debug(f"Incremental agent_output write: {e}")

        elif ev_type == "score_posted":
            target = event.get("target")
            score_val = event.get("score")
            if target and score_val is not None and run_id in _RUNS_MEM_STORE:
                _RUNS_MEM_STORE[run_id].setdefault("scores", {}).setdefault(target, []).append(float(score_val))

            try:
                run_uuid = uuid.UUID(run_id)
                async with AsyncSessionLocal() as session:
                    existing_sc = (await session.execute(
                        select(Score).where(Score.run_id == run_uuid, Score.target_agent == target)
                    )).scalars().all()
                    rec = Score(run_id=run_uuid, target_agent=target, version=len(existing_sc) + 1, score=float(score_val), passed=event.get("pass_", True))
                    session.add(rec)
                    await session.commit()
            except Exception as e:
                logger.debug(f"Incremental score write: {e}")

        elif ev_type == "debate_message":
            if run_id in _RUNS_MEM_STORE:
                _RUNS_MEM_STORE[run_id].setdefault("debate_messages", []).append({
                    "round": event.get("round", 1),
                    "from_agent": event.get("from_agent") or event.get("from_") or event.get("from") or "",
                    "to_agent": event.get("to_agent") or event.get("to") or "",
                    "content": event.get("content", {}),
                    "created_at": event.get("ts", "")
                })
            try:
                run_uuid = uuid.UUID(run_id)
                async with AsyncSessionLocal() as session:
                    rec = DebateMessage(
                        run_id=run_uuid,
                        round=event.get("round", 1),
                        from_agent=event.get("from_agent") or event.get("from_") or event.get("from") or "",
                        to_agent=event.get("to_agent") or event.get("to") or "",
                        content=event.get("content", {})
                    )
                    session.add(rec)
                    await session.commit()
            except Exception as e:
                logger.debug(f"Incremental debate write: {e}")

        elif ev_type == "fact_check_completed":
            if run_id in _RUNS_MEM_STORE:
                _RUNS_MEM_STORE[run_id]["fact_check"] = {
                    "verified_count": event.get("verified_count", 0),
                    "assumption_count": event.get("assumption_count", 0),
                    "unverified_count": event.get("unverified_count", 0),
                    "flagged_claims": event.get("flagged_claims", []),
                    "audit_records": event.get("audit_records", []),
                    "appendix_markdown": event.get("appendix_markdown", ""),
                }

    previous = "awaiting_approval" if feedback is not None else "queued"
    if not await _transition(run_id, (previous,), "running"):
        return
    ACTIVE_WORKFLOWS.pop(run_id, None)
    from backend.app.api.routes import _RUNS_MEM_STORE
    _RUNS_MEM_STORE.setdefault(run_id, {
        "run_id": run_id, "idea": idea, "_owner": options.get("_owner"), "options": options,
        "status": "running", "created_at": datetime.now(timezone.utc).isoformat(),
    })
    memory_only = _snapshot(run_id).get("_memory_only")
    saver = None if memory_only else RunSaver(run_id, AsyncSessionLocal)

    # 2. Build and execute workflow
    allowed_providers = {"ollama", "openrouter", "openai", "gemini"}
    provider = (options.get("provider") or settings.LLM_PROVIDER).strip().lower()
    if provider not in allowed_providers:
        provider = settings.LLM_PROVIDER
    model_override = options.get("model_override") or settings.MODEL_DEFAULT
    if model_override:
        model_override = str(model_override).strip()[:128]
        if any(ord(c) < 32 for c in model_override):
            model_override = settings.MODEL_DEFAULT

    if model_override:
        if model_override.startswith("ollama:") or model_override.startswith("ollama/"):
            provider = "ollama"
            model_override = model_override[7:]
        elif ":" in model_override and "/" not in model_override:
            provider = "ollama"
        elif model_override.startswith("openrouter/"):
            provider = "openrouter"
            model_override = model_override.replace("openrouter/", "", 1)
        elif options.get("provider"):
            req_provider = str(options.get("provider")).strip().lower()
            if req_provider in allowed_providers:
                provider = req_provider

    fallback_models = options.get("fallback_models")
    if provider == "ollama":
        fallback_models = [name for name in fallback_models or [] if name.startswith(("ollama:", "ollama/"))]
        options = {**options, "debate_rounds": min(1, options.get("debate_rounds", 1))}

    workflow = CoFounderWorkflow(
        provider=provider,
        model_default=model_override,
        model_critic=model_override,
        fallback_models=fallback_models,
        event_callback=event_broadcaster,
        llm_api_key=llm_api_key,
        checkpointer=saver,
    )

    initial_state: RunState = {
        "run_id": run_id,
        "idea": idea,
        "market": None,
        "prd": None,
        "architecture": None,
        "pitch": None,
        "scores": {"market": [], "prd": [], "architecture": [], "pitch": []},
        "debate_log": [],
        "retries": {"market": 0, "prd": 0, "architecture": 0, "pitch": 0},
        "token_usage": {"total": 0, "prompt": 0, "completion": 0},
        "status": "running",
        "telemetry": ({"queue_ms": max(0, round((datetime.now(timezone.utc).timestamp() - options["_queued_at"]) * 1000))}
                      if options.get("_queued_at") else {}),
        "options": options,
        "current_agent": None,
        "errors": [],
        "debate_round": 0,
        "user_id": None,
        "mode": options.get("mode") or settings.MODE,
    }

    config = {"configurable": {"thread_id": run_id}, "recursion_limit": 48}
    heartbeat = None if memory_only else asyncio.create_task(_heartbeat(run_id, asyncio.current_task()))
    try:
        graph_input = initial_state
        if feedback is not None:
            if not saver or not await saver.aget_tuple(config):
                raise ValueError("Missing approval checkpoint")
            graph_input = Command(resume=feedback)
        elif options.get("_retry"):
            graph_input = None
        final_state = await workflow.graph.ainvoke(graph_input, config=config)
    finally:
        if heartbeat:
            heartbeat.cancel()
            await asyncio.gather(heartbeat, return_exceptions=True)

    if final_state.get("__interrupt__"):
        if not await _transition(run_id, ("running",), "awaiting_approval"):
            return
        logger.info(f"Run {run_id} paused at human review interrupt.")
        from backend.app.api.routes import _RUNS_MEM_STORE
        run_owner = (_RUNS_MEM_STORE.get(run_id) or {}).get("_owner")
        ACTIVE_WORKFLOWS[run_id] = {
            "workflow": workflow,
            "options": options,
            "event_broadcaster": event_broadcaster,
            "state": final_state,
            "_owner": run_owner,
        }
        if run_id in _RUNS_MEM_STORE:
            _RUNS_MEM_STORE[run_id]["prd"] = final_state.get("prd")
            _RUNS_MEM_STORE[run_id]["market"] = final_state.get("market")

        # Permit an immediate approval even while the notification is in flight.
        if ACTIVE_RUN_TASKS.get(run_id) is asyncio.current_task():
            ACTIVE_RUN_TASKS.pop(run_id, None)
        await event_broadcaster({
            "type": "awaiting_human_review",
            "deliverable": "prd",
            "content": final_state.get("prd")
        })
        return

    await _persist_and_broadcast_run_completion(run_id, final_state, options, event_broadcaster)


def dispatch_run(
    run_id: str,
    idea: str,
    options: Dict[str, Any],
    llm_api_key: Optional[str] = None,
) -> None:
    """Dispatch run execution in background task."""
    task = asyncio.create_task(execute_run_pipeline(run_id, idea, options, llm_api_key=llm_api_key))
    ACTIVE_RUN_TASKS[run_id] = task


async def start_redis_worker() -> None:
    """Standalone worker loop listening to Redis job queue: queue:runs (ADR-003)."""
    logger.info("Starting Redis background worker loop...")
    r = None
    try:
        import redis.asyncio as aioredis
        r = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
        while True:
            # BLPOP waits for items in queue:runs
            item = await r.blpop("queue:runs", timeout=5)
            if item:
                _, payload_str = item
                try:
                    data = json.loads(payload_str)
                    await execute_run_pipeline(
                        run_id=data["run_id"],
                        idea=data["idea"],
                        options=data.get("options", {})
                    )
                except asyncio.CancelledError:
                    raise
                except Exception as item_err:
                    logger.error(f"Worker failed processing queued job: {item_err}", exc_info=True)
    except asyncio.CancelledError:
        pass
    except Exception as e:
        logger.warning(f"Redis worker loop exited: {e}")
    finally:
        if r is not None:
            try:
                await r.aclose()
            except Exception:
                pass


if __name__ == "__main__":
    # When run directly, start worker process
    asyncio.run(start_redis_worker())
