"""Time actual local Quick scans on the same public example, bypassing search and storage."""
import asyncio
import json
import logging
import os
from pathlib import Path
from time import perf_counter
from uuid import uuid4


async def measure(models):
    os.environ.update(OLLAMA_BASE_URL="http://127.0.0.1:11434", LLM_PROVIDER="ollama", TESTING="true")
    from backend.app.graph.workflow import CoFounderWorkflow
    idea = json.loads(Path("examples/01_b2b_saas_dental_receptionist.json").read_text(encoding="utf8"))["idea"]
    for model in models:
        graph = CoFounderWorkflow(provider="ollama", model_default=model, model_critic=model, fallback_models=[])
        for trial in range(1, 4):
            run = str(uuid4())
            start = perf_counter()
            record = dict(model=model, trial=trial, timeout_s=45, profile="quick", web_search=False)
            try:
                result = await asyncio.wait_for(graph.graph.ainvoke(
                    {"run_id": run, "idea": idea, "options": {"profile": "quick", "web_search": False}},
                    {"configurable": {"thread_id": run}}), 45)
                record.update(status=result["status"], tokens=result["telemetry"]["tokens"]["total"],
                              repairs=result["telemetry"]["schema_repairs"], first_ms=result["telemetry"]["first_content_ms"],
                              risks=len(result["market"]["risks"]), assumptions=result["verification"]["assumption_count"])
            except Exception as exc:
                record.update(status=type(exc).__name__)
            record.update(elapsed_s=round(perf_counter() - start, 3))
            print(json.dumps(record), flush=True)


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", choices=["qwen2.5-coder:1.5b", "qwen3:4b"])
    args = parser.parse_args()
    asyncio.run(measure([args.model] if args.model else ["qwen2.5-coder:1.5b", "qwen3:4b"]))
