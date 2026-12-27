"""Real loopback Ollama + API worker smoke check with synthetic, conflicting notes."""
import json
import logging
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep


def run():
    from fastapi.testclient import TestClient
    from backend.app.main import app
    from backend.app.api.routes import _RUNS_MEM_STORE
    model = "qwen2.5-coder:1.5b"
    idea = "Dental receptionist for small clinics that records missed calls and schedules callbacks."
    options = dict(profile="standard", mode="multi_debate", debate_rounds=1,
                   web_search=False, provider="ollama", model_override=model, fallback_models=[],
                   source_notes=[
                       dict(url="https://clinic-a.test/interview", excerpt="Staff lose evening bookings because missed calls are never returned."),
                       dict(url="https://clinic-b.test/interview", excerpt="Our existing voicemail process works. Patients prefer a human callback.")])
    from backend.app.db.session import async_engine, sync_engine
    from contextlib import ExitStack
    with TestClient(app) as client, ExitStack() as cleanup:
        cleanup.callback(sync_engine.dispose)
        cleanup.callback(client.portal.call, async_engine.dispose)
        start = monotonic()
        created = client.post("/api/v1/runs", json=dict(idea=idea, options=options))
        created.raise_for_status()
        key = created.json()["run_id"]
        url = "/api/v1/runs/" + key
        previous = None
        while monotonic() - start < 1200:
            detail = client.get(url)
            detail.raise_for_status()
            result = detail.json()
            stage = (_RUNS_MEM_STORE.get(key) or {}).get("_stage")
            if stage != previous:
                print(round(monotonic()-start), stage, flush=True)
                previous = stage
            if result["status"] not in ("queued", "running"):
                break
            sleep(3)
        elapsed = round(monotonic() - start, 2)
        _RUNS_MEM_STORE.pop(key, None)
        result = client.get(url).json()
        telemetry = result.get("telemetry") or {}
        print(result["status"], elapsed, telemetry.get("failure"), flush=True)
        assert result["status"] in ("completed", "needs_review")
        messages = client.get(url + "/debate").json()
        if isinstance(messages, dict):
            messages = messages["messages"]
        stages = telemetry["stages"]
        for label in ("Market Analyst", "Product Manager", "Tech Architect", "Pitch Writer"):
            assert any(s["agent"] == label and s["tokens"] > 0 for s in stages), label
        assert all(result["scores"][target] for target in ("market", "prd", "architecture", "pitch"))
        assert len(messages) == 7 and any(s.get("calls") == 7 for s in stages)
        assert len(result["pitch"]["slides"]) == 10
        assert len(result["fact_check"]["evidence"]) == 2 and result["fact_check"]["verified_count"] == 0
        sizes = {}
        for fmt in ("md", "csv", "pdf", "pptx"):
            response = client.get(url + "/export?format=" + fmt)
            response.raise_for_status()
            sizes[fmt] = len(response.content)
            assert sizes[fmt] > 0
        data = dict(model=model, idea=idea, options=options, synthetic_notes=True, seconds=elapsed,
                    exports_bytes=sizes, messages=messages, **{k: result[k] for k in (
                        "status", "market", "prd", "architecture", "pitch", "scores", "telemetry", "fact_check")})
        print(json.dumps(data, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    logging.disable(logging.INFO)
    with TemporaryDirectory() as folder:
        db = (Path(folder) / "smoke.db").as_posix()
        os.environ.update(ENVIRONMENT="development", TESTING="true", LOCAL_ONLY="true", LLM_PROVIDER="ollama",
                          OLLAMA_BASE_URL="http://127.0.0.1:11434", REDIS_URL="", API_KEY="",
                          DATABASE_URL="sqlite+aiosqlite:///" + db, DATABASE_SYNC_URL="sqlite:///" + db)
        run()
