"""Local component diagnostics. No web search, cloud fallback or database writes."""
import argparse
import asyncio
import json
import logging
import os
from pathlib import Path
from time import perf_counter
from unittest.mock import AsyncMock, patch

from backend.app.agents.llm import MultiProviderLLM
from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.tools.search import WebSearchTool


STAGES = ("fact_check", "review_market", "product_manager", "market_analyst",
          "tech_architect", "pitch_writer", "debate_round", "single_agent")


async def diagnose(model, timeout):
    sample = json.loads(Path("examples/01_b2b_saas_dental_receptionist.json").read_text(encoding="utf8"))
    graph = CoFounderWorkflow(provider="ollama", model_default=model, model_critic=model)
    for stage in STAGES:
        state = {key: sample[key] for key in ("idea", "market", "prd", "architecture")}
        state.update(run_id="diagnostic", options={}, scores={}, retries={}, debate_round=0)
        row = dict(model=model, stage=stage, timeout_s=timeout)
        start = perf_counter()
        try:
            result = await asyncio.wait_for(getattr(graph, stage + "_node")(state), timeout)
            row["status"] = result.get("status", "returned")
            usage = result.get("telemetry", {})
            row.update(tokens=usage.get("tokens", {}).get("total"), repairs=usage.get("schema_repairs"))
        except Exception as exc:
            row["status"] = type(exc).__name__
        row["elapsed_s"] = round(perf_counter() - start, 3)
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timeout", type=float, default=60)
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    os.environ["OLLAMA_BASE_URL"] = "http://127.0.0.1:11434"
    empty_search = AsyncMock(return_value={"results": [], "low_confidence": True})
    with patch.object(WebSearchTool, "search", empty_search), patch.object(
        MultiProviderLLM, "_default_fallbacks", return_value=[]
    ):
        for name in ("qwen2.5-coder:1.5b", "qwen3:4b"):
            asyncio.run(diagnose(name, args.timeout))
