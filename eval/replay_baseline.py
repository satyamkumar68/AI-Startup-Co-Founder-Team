"""Measure in-process API, persistence and export work using saved example sections."""
import json
import os
from pathlib import Path
from time import perf_counter
from unittest.mock import AsyncMock, patch


def main():
    # Set these before engine construction. Run only as a standalone process.
    os.environ.update(ENVIRONMENT="testing", TESTING="true",
                      DATABASE_URL="sqlite+aiosqlite:///:memory:", DATABASE_SYNC_URL="sqlite:///:memory:")
    from fastapi.testclient import TestClient
    from backend.app.main import app
    from backend.app.graph.fact_check import FactCheckEngine
    from backend.app.worker import _persist_and_broadcast_run_completion

    with patch("backend.app.api.routes.dispatch_run"), TestClient(app) as client:
        for path in sorted(Path("examples").glob("*.json")):
            fixture = json.loads(path.read_text(encoding="utf-8"))
            row = {"fixture": path.stem, "mode": "replay", "timing_ms": {}}
            times = row["timing_ms"]

            def measure(label, action, *args, **kwargs):
                start = perf_counter()
                result = action(*args, **kwargs)
                times[label] = round((perf_counter() - start) * 1000, 2)
                return result

            created = measure("create", client.post, "/api/v1/runs", json={"idea": fixture["idea"]})
            created.raise_for_status()
            run_id = created.json()["run_id"]
            url = f"/api/v1/runs/{run_id}"
            state = dict(fixture, run_id=run_id, status="completed", scores={})
            state["verification"] = FactCheckEngine().verify(state)
            measure("persist", client.portal.call, _persist_and_broadcast_run_completion,
                    run_id, state, {}, AsyncMock())
            detail = measure("read", client.get, url)
            detail.raise_for_status()
            if detail.json()["status"] != "completed" or not detail.json()["market"]:
                raise RuntimeError("Replay missing report")
            if detail.json()["fact_check"]["audit_version"] != 2:
                raise RuntimeError("Missing evidence audit")
            for fmt in ("md", "csv", "pdf", "pptx"):
                response = measure(fmt, client.get, f"{url}/export?format={fmt}")
                response.raise_for_status()
                if fmt == "md" and "Verification & Sourcing Appendix" not in response.text:
                    raise RuntimeError("Missing audit in Markdown")
                if not response.content:
                    raise RuntimeError(f"Empty {fmt} export")
            print(json.dumps(row))


if __name__ == "__main__":
    main()
