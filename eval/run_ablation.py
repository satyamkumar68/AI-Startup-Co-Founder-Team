import sys
import json
from hashlib import sha256
import time
import asyncio
import logging
import argparse
from pathlib import Path

# Ensure project root is in sys.path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from typing import Dict, Any, List, Optional
from datetime import datetime, timezone

from backend.app.core.config import settings
from backend.app.graph.workflow import CoFounderWorkflow
from eval.score import EvaluationJudge
from eval.analysis import summarize

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("eval.run_ablation")


def load_dataset(dataset_path: Path, limit: Optional[int] = None) -> List[Dict[str, Any]]:
    """Load curated startup ideas from JSONL dataset."""
    ideas: List[Dict[str, Any]] = []
    if not dataset_path.exists():
        raise FileNotFoundError(f"Idea dataset not found at {dataset_path}")

    with open(dataset_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                ideas.append(json.loads(line))

    if limit and limit > 0:
        return ideas[:limit]
    return ideas


def arm_options(mode):
    return dict(mode="multi_no_debate" if mode == "multi_no_review" else mode,
                enable_human_review=False, web_search=False, matched_retries=True,
                skip_review=mode == "multi_no_review", debate_rounds=2 if mode == "multi_debate" else 0)


async def run_single_idea_mode(
    idea_record: Dict[str, Any],
    mode: str,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    mock_offline: bool = False,
    judge_provider: Optional[str] = None,
    judge_model: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute one startup idea under a specific run mode and collect raw state + metrics."""
    idea_text = idea_record["idea"]
    idea_id = idea_record["id"]
    run_id = f"eval_{idea_id}_{mode}_{int(time.time())}"

    logger.info(f"Running idea '{idea_id}' under mode '{mode}'...")

    if mock_offline:
        # Deterministic simulation for tests and fast CI verification
        base_scores = {
            "single_agent": {"market": 3.4, "consistency": 3.2, "feasibility": 3.5, "specificity": 3.1, "risks": 3.0, "tokens": 3200, "cost": 0.016, "latency": 4.2},
            "multi_no_debate": {"market": 4.1, "consistency": 3.8, "feasibility": 4.0, "specificity": 3.9, "risks": 3.7, "tokens": 9800, "cost": 0.049, "latency": 14.5},
            "multi_debate": {"market": 4.4, "consistency": 4.3, "feasibility": 4.2, "specificity": 4.4, "risks": 4.2, "tokens": 15400, "cost": 0.077, "latency": 22.8}
        }
        base_scores["multi_no_review"] = base_scores["multi_no_debate"]
        cfg = base_scores[mode]
        return {
            "mode": mode,
            "status": "completed",
            "telemetry": {
                "latency_sec": cfg["latency"],
                "tokens": {"total": cfg["tokens"], "prompt": int(cfg["tokens"] * 0.7), "completion": int(cfg["tokens"] * 0.3)},
                "cost_usd": cfg["cost"],
                "schema_repairs": 0,
                "fallback_count": 0
            },
            "verification": {
                "verified_count": 3,
                "assumption_count": 1,
                "unverified_count": 0,
                "flagged_claims": []
            },
            "rubric": {
                "market_realism": cfg["market"],
                "internal_consistency": cfg["consistency"],
                "feasibility_cost": cfg["feasibility"],
                "specificity": cfg["specificity"],
                "risk_awareness": cfg["risks"],
                "composite_10": round(((cfg["market"] + cfg["consistency"] + cfg["feasibility"] + cfg["specificity"] + cfg["risks"]) / 5.0) * 2.0, 2)
            },
            "deliverables": {"market": {}, "prd": {}, "architecture": {}, "pitch": {}}
        }

    # Capture only event metadata. Never persist prompts or model output in traces.
    trace = []
    start_time = time.perf_counter()

    async def record_event(event):
        safe = {key: event[key] for key in (
            "type", "agent", "target", "round", "previous_model", "new_model"
        ) if key in event}
        trace.append({**safe, "elapsed_s": round(time.perf_counter() - start_time, 4)})

    workflow = CoFounderWorkflow(
        provider=provider or settings.LLM_PROVIDER,
        model_default=model or settings.MODEL_DEFAULT,
        mode=arm_options(mode)["mode"],
        model_critic=model or settings.MODEL_DEFAULT,
        fallback_models=[],
        event_callback=record_event,
    )

    initial_state = {
        "run_id": run_id,
        "idea": idea_text,
        "mode": arm_options(mode)["mode"],
        "status": "pending",
        "scores": {},
        "retries": {},
        "token_usage": {},
        "evidence": idea_record.get("evidence", []),
        "options": {**arm_options(mode), "frozen_evidence": idea_record.get("evidence", [])}
    }

    try:
        final_state = await workflow.graph.ainvoke(
            initial_state,
            config={"configurable": {"thread_id": run_id}}
        )
    except Exception as e:
        logger.error("Run %s failed (%s)", run_id, type(e).__name__)
        return {
            "mode": mode,
            "status": "failed",
            "error": type(e).__name__,
            "trace": trace,
            "telemetry": {"latency_sec": round(time.perf_counter() - start_time, 2)}
        }

    if final_state.get("status") != "completed":
        return {
            "mode": mode,
            "status": final_state.get("status", "unknown"),
            "trace": trace,
            "telemetry": final_state.get("telemetry") or {},
        }

    # Evaluate outputs with Rubric
    judge = EvaluationJudge(provider=judge_provider or provider, judge_model=judge_model or model)
    deliverables = {
        "market": final_state.get("market") or {},
        "prd": final_state.get("prd") or {},
        "architecture": final_state.get("architecture") or {},
        "pitch": final_state.get("pitch") or {}
    }
    rubric = await judge.score_deliverables(deliverables, idea_text)

    telemetry = final_state.get("telemetry") or {}
    verification = final_state.get("verification") or final_state.get("fact_check") or {}

    return {
        "mode": mode,
        "status": final_state.get("status", "completed"),
        "telemetry": telemetry,
        "verification": verification,
        "judge_method": judge.method,
        "judge_model": judge.llm.model,
        "trace": trace,
        "rubric": {
            "market_realism": rubric.market_realism,
            "internal_consistency": rubric.internal_consistency,
            "feasibility_cost": rubric.feasibility_cost,
            "specificity": rubric.specificity,
            "risk_awareness": rubric.risk_awareness,
            "composite_10": rubric.composite_10
        },
        "deliverables": deliverables
    }


async def run_ablation_study(
    ideas: List[Dict[str, Any]],
    output_dir: Path,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    mock_offline: bool = False,
    judge_provider: Optional[str] = None,
    judge_model: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute complete four-arm ablation study across ideas and compile results."""
    if not ideas:
        raise ValueError("The dataset contains no ideas")
    import random
    order = random.Random(42)
    modes = ["single_agent", "multi_no_review", "multi_no_debate", "multi_debate"]
    study_results: Dict[str, Any] = {
        "metadata": {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "ideas_count": len(ideas),
            "modes_evaluated": modes, "order_seed": 42,
            "arms": {mode: arm_options(mode) for mode in modes}, "evidence": "frozen per idea (search disabled)",
            "offline_simulated": mock_offline,
            "provider": None if mock_offline else provider or settings.LLM_PROVIDER,
            "model": None if mock_offline else model or settings.MODEL_DEFAULT
        },
        "runs": [],
        "aggregates": {},
        "pairwise": {
            "debate_vs_single": {"wins": 0, "losses": 0, "ties": 0},
            "debate_vs_no_debate": {"wins": 0, "losses": 0, "ties": 0}
        }
    }

    if not mock_offline:
        judge = EvaluationJudge(provider=judge_provider or provider, judge_model=judge_model or model)
        study_results["metadata"].update(judge_provider=judge.provider, judge_model=judge.model,
            same_model=judge.model == study_results["metadata"]["model"])

    for idea in ideas:
        idea_run_data = {
            "id": idea.get("id", "idea"),
            "title": idea.get("title", "Startup Idea"),
            "evidence_sha256": sha256(json.dumps(idea.get("evidence", []), sort_keys=True).encode()).hexdigest(),
            "tier": idea.get("quality_tier", idea.get("tier", "good")),
            "sector": idea.get("sector", "Tech"),
            "modes": {}
        }

        for mode in order.sample(modes, len(modes)):
            result = await run_single_idea_mode(
                idea_record=idea,
                mode=mode,
                provider=provider,
                model=model,
                judge_provider=judge_provider, judge_model=judge_model,
                mock_offline=mock_offline
            )
            idea_run_data["modes"][mode] = result

        study_results["runs"].append(idea_run_data)

    study_results["paired_statistics"] = summarize(study_results["runs"])
    study_results["pairwise"] = {
        name: {k: row[k] for k in ("wins", "losses", "ties")}
        for name, row in study_results["paired_statistics"].items()
    }

    def average(values):
        known = [value for value in values if value is not None]
        return round(sum(known) / len(known), 4) if known else None

    for mode in modes:
        rows = [run["modes"][mode] for run in study_results["runs"]]
        complete = [row for row in rows if row["status"] == "completed"]
        rated = [r for r in complete if r.get("judge_method") != "heuristic"]
        metrics = [row["telemetry"] for row in complete]
        study_results["aggregates"][mode] = {
            "completed": len(complete),
            "rated": len(rated),
            "avg_composite_score": average(row["rubric"]["composite_10"] for row in rated),
            "avg_latency_sec": average(m.get("latency_sec") for m in metrics),
            "avg_tokens": average(m.get("tokens", {}).get("total") for m in metrics),
            "avg_cost_usd": average(m.get("cost_usd") for m in metrics),
            "dimensions": {
                key: average(row["rubric"].get(key) for row in rated)
                for key in ("market_realism", "internal_consistency", "feasibility_cost",
                            "specificity", "risk_awareness")
            },
        }

    # Save JSON results
    kind = "offline" if mock_offline else "live"
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    output_dir = output_dir / kind / run_id
    output_dir.mkdir(parents=True, exist_ok=False)
    json_path = output_dir / "ablation_results.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(study_results, f, indent=2)

    # Generate Markdown Report
    md_content = generate_markdown_report(study_results)
    md_path = output_dir / "ABLATION.md"
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_content)

    logger.info(f"Ablation results successfully written to {json_path} and {md_path}")
    return study_results


def generate_markdown_report(results: Dict[str, Any]) -> str:
    """Render the recorded outcomes without inferring causality or independence."""
    meta = results["metadata"]
    simulated = meta["offline_simulated"]
    label = "Offline simulation" if simulated else "Live execution"
    notice = (
        "All scores, wins, costs, tokens and timings are scripted fixtures. No model or judge ran."
        if simulated else
        "Exploratory only. Search disabled. Legacy judge rubric. The judge may share the generator model. "
        "Heuristic fallbacks are excluded from scores. Costs are estimates."
    )
    lines = [
        f"# {label} — workflow comparison", "", notice, "",
        f"{meta['timestamp']} · {meta['ideas_count']} ideas", "",
    ]
    if not simulated:
        lines.extend([
            f"Configured generator: {meta['provider']} / {meta['model']}",
            f"Configured judge: {meta['judge_provider']} / {meta['judge_model']}", "",
        ])
    lines.extend([
        f"## {label} averages", "",
        "Averages use available values for completed runs. Missing values appear as None.", "",
        "| Mode | Completed | Composite Score / 10 | Tokens | Cost USD | Seconds |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ])
    for mode, data in results["aggregates"].items():
        lines.append(
            f"| {mode} | {data['completed']}/{meta['ideas_count']} | {data['avg_composite_score']} | {data['avg_tokens']} "
            f"| {data['avg_cost_usd']} | {data['avg_latency_sec']} |"
        )
    lines.extend(["", f"## {label} pairwise counts", "", "Each pair uses its two completed ratings. Heuristic fallbacks are excluded. Differences below 0.2 are ties.", ""])
    for pair, counts in results["pairwise"].items():
        lines.append(f"- {pair}: {counts['wins']} wins, {counts['ties']} ties, {counts['losses']} losses")
    for pair, stats in results.get("paired_statistics", {}).items():
        lines.append(f"- {pair} · n={stats['n']} · mean difference {stats['mean']} · bootstrap 95% interval {stats['bootstrap_95']} · exclusions {stats['exclusions']}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compare workflow modes across CoFounder run modes")
    parser.add_argument("--dataset", type=Path, default=PROJECT_ROOT / "eval" / "ideas.jsonl")
    parser.add_argument("--ideas", type=int, default=5, help="Number of ideas to evaluate from eval/ideas.jsonl (default: 5)")
    parser.add_argument("--provider", type=str, default=None, help="LLM Provider override")
    parser.add_argument("--model", type=str, default=None, help="LLM Model override")
    parser.add_argument("--judge-provider")
    parser.add_argument("--judge-model")
    parser.add_argument("--offline", action="store_true", help="Run in offline deterministic simulation mode (for tests and CI)")
    parser.add_argument("--output-dir", type=str, default="eval/results", help="Directory for output files")

    args = parser.parse_args()

    if args.ideas < 1:
        parser.error("--ideas must be positive")
    project_root = Path(__file__).parent.parent
    dataset_file = args.dataset
    out_directory = project_root / args.output_dir

    ideas_list = load_dataset(dataset_file, limit=args.ideas)
    logger.info(f"Loaded {len(ideas_list)} ideas for ablation study.")

    asyncio.run(run_ablation_study(
        ideas=ideas_list,
        output_dir=out_directory,
        provider=args.provider,
        model=args.model,
        judge_provider=args.judge_provider, judge_model=args.judge_model,
        mock_offline=args.offline
    ))
