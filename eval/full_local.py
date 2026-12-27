"""Time the Standard graph with local inference only. Writes anonymized measurements to stdout."""
import argparse
import asyncio
import json
import logging
import os
from pathlib import Path
from time import perf_counter
from uuid import uuid4


async def measure(args):
    os.environ.update(TESTING="true", OLLAMA_BASE_URL="http://127.0.0.1:11434", LLM_PROVIDER="ollama")
    from backend.app.graph.workflow import CoFounderWorkflow
    for trial in range(args.trials):
        sample = sorted(Path("examples").glob("*.json"))[(args.example - 1 + trial) % 3]
        idea = json.loads(sample.read_text(encoding="utf8"))["idea"]
        graph = CoFounderWorkflow(provider="ollama", model_default=args.model, model_critic=args.model,
                                  mode="multi_debate", fallback_models=[])
        run = str(uuid4())
        state = {"run_id": run, "idea": idea, "mode": "multi_debate",
                 "options": {"profile": "standard", "web_search": False, "debate_rounds": 1}}
        record = dict(model=args.model, example=sample.stem, deadline=args.timeout, stages={})
        start = last = perf_counter()
        try:
            async with asyncio.timeout(args.timeout):
                async for update in graph.graph.astream(state, {"configurable": {"thread_id": run}}, stream_mode="updates"):
                    for name, changes in update.items():
                        now = perf_counter()
                        record["stages"].setdefault(name, []).append(round(now-last, 3))
                        last = now
                        state.update(changes or {})
            record["status"] = state.get("status")
        except Exception as exc:
            record["status"] = type(exc).__name__
        usage = state.get("telemetry", {})
        record.update(flags=usage.get("quality_flags", []), seconds=round(perf_counter()-start, 3), tokens=usage.get("tokens", {}).get("total"),
                      repairs=usage.get("schema_repairs"), scores=state.get("scores"),
                      sections=[k for k in ("market", "prd", "architecture", "pitch", "verification") if state.get(k)],
                      unique_risks=len(set((state.get("market") or {}).get("risks", []))),
                      unique_roles=len({p["role"] for p in (state.get("prd") or {}).get("personas", [])}),
                      unique_features=len({f["name"] for f in (state.get("prd") or {}).get("features", [])}),
                      verified=(state.get("verification") or {}).get("verified_count"),
                      slides=len((state.get("pitch") or {}).get("slides", [])))
        print(json.dumps(record), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=["qwen2.5-coder:1.5b", "qwen3:4b"], default="qwen2.5-coder:1.5b")
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--example", type=int, choices=[1, 2, 3], default=1)
    parser.add_argument("--trials", type=int, default=1)
    logging.disable(logging.CRITICAL)
    asyncio.run(measure(parser.parse_args()))
