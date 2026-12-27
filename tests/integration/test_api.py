import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.api.websocket import ws_manager


@pytest.fixture
def client():
    # Disable background workflow execution and DB connection attempts during unit API tests
    with patch("backend.app.api.routes.dispatch_run"), patch("backend.app.main.init_db"):
        with TestClient(app) as test_client:
            yield test_client


def test_health_endpoint(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data


def test_create_run_success(client):
    payload = {
        "idea": "An AI-powered tutor for CBSE Class 10 students in India.",
        "options": {
            "debate_rounds": 2,
            "score_threshold": 7.0
        }
    }
    response = client.post("/api/v1/runs", json=payload)
    assert response.status_code == 202
    data = response.json()
    assert "run_id" in data
    assert data["status"] == "queued"


def test_create_run_validation_error(client):
    # Idea too short (< 10 chars)
    payload = {"idea": "Tiny"}
    response = client.post("/api/v1/runs", json=payload)
    assert response.status_code == 400
    data = response.json()
    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_list_runs(client):
    # Create a run first
    client.post("/api/v1/runs", json={"idea": "Continuous compliance platform for startups."})
    
    response = client.get("/api/v1/runs?limit=10&offset=0")
    assert response.status_code == 200
    runs = response.json()
    assert isinstance(runs, list)


def test_get_run_detail(client):
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "Automated Cloud FinOps platform for YC startups."}
    )
    run_id = create_resp.json()["run_id"]

    detail_resp = client.get(f"/api/v1/runs/{run_id}")
    assert detail_resp.status_code == 200
    data = detail_resp.json()
    assert data["run_id"] == run_id
    assert "Automated Cloud FinOps" in data["idea"]


def test_cancel_run(client):
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "AI Legal Contract Risk Analyzer for Freelancers."}
    )
    run_id = create_resp.json()["run_id"]

    cancel_resp = client.post(f"/api/v1/runs/{run_id}/cancel")
    assert cancel_resp.status_code == 200
    data = cancel_resp.json()
    assert data["status"] == "cancelled"


def test_rerun_endpoint(client):
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "AI Voice Receptionist for Dental Clinics."}
    )
    original_run_id = create_resp.json()["run_id"]

    rerun_resp = client.post(
        f"/api/v1/runs/{original_run_id}/rerun",
        json={"idea": "AI Voice Receptionist for Veterinary Clinics."}
    )
    assert rerun_resp.status_code == 202
    data = rerun_resp.json()
    assert "run_id" in data
    assert data["run_id"] != original_run_id


def test_get_debate_transcript(client):
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "Personalized Recipe and Grocery Cart Generator."}
    )
    run_id = create_resp.json()["run_id"]

    debate_resp = client.get(f"/api/v1/runs/{run_id}/debate")
    assert debate_resp.status_code == 200
    data = debate_resp.json()
    assert data["run_id"] == run_id
    assert "messages" in data


def test_websocket_connection(client):
    run_id = "test-ws-run-123"
    with client.websocket_connect(f"/ws/runs/{run_id}") as websocket:
        # Send a ping message from client
        websocket.send_text("ping")
        assert websocket.receive_json()["type"] == "pong"


def test_export_clean_production_filename(client):
    """Verify that export endpoint returns clean TitleCase filename and proper headers."""
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "AI tool that scans Shopify product catalogs and automatically rewrites descriptions."}
    )
    run_id = create_resp.json()["run_id"]

    # Test PDF export
    resp_pdf = client.get(f"/api/v1/runs/{run_id}/export?format=pdf")
    assert resp_pdf.status_code == 200
    assert resp_pdf.headers["x-run-status"] == "queued"
    assert resp_pdf.headers["content-type"] == "application/pdf"
    disposition = resp_pdf.headers.get("content-disposition", "")
    assert "attachment" in disposition
    assert ".pdf" in disposition
    assert "Shopify" in disposition

    # Test PPTX export
    resp_pptx = client.get(f"/api/v1/runs/{run_id}/export?format=pptx")
    assert resp_pptx.status_code == 200
    assert "presentation" in resp_pptx.headers["content-type"]
    assert ".pptx" in resp_pptx.headers.get("content-disposition", "")

    # Test Markdown export
    resp_md = client.get(f"/api/v1/runs/{run_id}/export?format=md")
    assert resp_md.status_code == 200
    assert "text/markdown" in resp_md.headers["content-type"]
    assert ".md" in resp_md.headers.get("content-disposition", "")

    # Test CSV export
    resp_csv = client.get(f"/api/v1/runs/{run_id}/export?format=csv")
    assert resp_csv.status_code == 200
    assert "text/csv" in resp_csv.headers["content-type"]
    assert ".csv" in resp_csv.headers.get("content-disposition", "")


def test_direct_download_with_filename_in_url(client):
    """Verify that GET /runs/{run_id}/download/{filename} serves correct file and preserves extension."""
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "AI Tutor for CBSE Class 10 Students"}
    )
    run_id = create_resp.json()["run_id"]

    # Direct download for pitch deck
    direct_resp = client.get(f"/api/v1/runs/{run_id}/download/AI_Tutor_CBSE_Pitch_Deck.pptx")
    assert direct_resp.status_code == 200
    assert "presentation" in direct_resp.headers["content-type"]
    assert "AI_Tutor_CBSE_Pitch_Deck.pptx" in direct_resp.headers.get("content-disposition", "")
    assert len(direct_resp.content) > 0

    # Direct download for executive report PDF
    direct_pdf = client.get(f"/api/v1/runs/{run_id}/download/AI_Tutor_Executive_Report.pdf")
    assert direct_pdf.status_code == 200
    assert direct_pdf.headers["content-type"] == "application/pdf"
    assert "AI_Tutor_Executive_Report.pdf" in direct_pdf.headers.get("content-disposition", "")
    assert direct_pdf.content.startswith(b"%PDF")


def test_get_run_data_json_header(client):
    """Verify GET /runs/{run_id} includes Content-Disposition for browser and Swagger UI downloads."""
    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "Smart Inventory Management Platform"}
    )
    run_id = create_resp.json()["run_id"]

    get_resp = client.get(f"/api/v1/runs/{run_id}")
    assert get_resp.status_code == 200
    disposition = get_resp.headers.get("content-disposition", "")
    assert "inline" in disposition
    assert ".json" in disposition
    assert "Smart_Inventory" in disposition


def test_websocket_rejects_invalid_run_id_chars(client):
    """Verify WebSocket rejects unsafe run_id characters while allowing valid IDs."""
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with client.websocket_connect("/ws/runs/invalid!run$id"):
            pass
    assert exc_info.value.code == 4000


@pytest.mark.asyncio
async def test_persist_completion_syncs_verification_and_telemetry(client):
    """Verify final persistence maps workflow 'verification' -> 'fact_check' and 'telemetry' for UI retrieval."""
    from unittest.mock import AsyncMock
    from backend.app.worker import _persist_and_broadcast_run_completion

    create_resp = client.post(
        "/api/v1/runs",
        json={"idea": "AI Compliance Auditor for SaaS Teams"}
    )
    run_id = create_resp.json()["run_id"]

    final_state = {
        "run_id": run_id,
        "idea": "AI Compliance Auditor for SaaS Teams",
        "status": "needs_review",
        "market": {"tam": {"value": "$5B"}, "sam": {"value": "$1B"}, "som": {"value": "$50M"}, "competitors": [], "trends": [], "risks": [], "sources": []},
        "prd": None,
        "architecture": None,
        "pitch": None,
        "scores": {"market": [8.4]},
        "debate_log": [{"round": 1, "from_agent": "Tech Architect", "to_agent": "PM", "content": {"verdict": "Scoped"}}],
        "verification": {
            "verified_count": 2,
            "assumption_count": 1,
            "unverified_count": 0,
            "flagged_claims": [],
            "audit_records": [{"claim": "TAM", "value": "$5B", "source": "https://example.org", "status": "VERIFIED SOURCE", "date": "2026-11-12"}]
        },
        "telemetry": {
            "latency_sec": 12.5,
            "tokens": {"prompt": 100, "completion": 50, "total": 150},
            "cost_usd": 0.0025,
            "retries": 0,
            "schema_repairs": 0,
            "fallback_count": 0
        },
        "token_usage": {"total": 150}
    }

    broadcaster = AsyncMock()
    await _persist_and_broadcast_run_completion(run_id, final_state, {"score_threshold": 7.0}, broadcaster)

    get_resp = client.get(f"/api/v1/runs/{run_id}")
    assert get_resp.status_code == 200
    data = get_resp.json()
    assert data["status"] == "needs_review"
    assert data["fact_check"]["verified_count"] == 2
    assert data["telemetry"]["latency_sec"] == 12.5
    assert data["total_tokens"] == 150

    debate_resp = client.get(f"/api/v1/runs/{run_id}/debate")
    assert debate_resp.status_code == 200
    assert len(debate_resp.json()["messages"]) == 1


def test_rejected_review_has_distinct_reason_and_cancel_is_idempotent(client, monkeypatch):
    from backend.app.api.routes import _RUNS_MEM_STORE
    from backend.app.core.config import settings

    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)

    key = client.post("/api/v1/runs", json={"idea": "Simple test review idea"}).json()["run_id"]
    _RUNS_MEM_STORE[key]["status"] = "awaiting_approval"
    url = f"/api/v1/runs/{key}"
    with client.websocket_connect(f"/ws/runs/{key}") as socket:
        response = client.post(url + "/resume", json={"approved": False})
        assert response.json()["status"] == "cancelled"
        event = socket.receive_json()
        assert event["type"] == "run_cancelled"
        assert event["cancel_reason"] == "review_rejected"
        assert client.post(url + "/cancel").status_code == 200
        socket.send_text("ping")
        assert socket.receive_json()["type"] == "pong"
    detail = client.get(url).json()
    assert detail["completed_at"] and detail["status"] == "cancelled"
    assert detail["telemetry"]["cancel_reason"] == "review_rejected"
    assert client.post("/api/v1/runs/missing/cancel").status_code == 404


def test_readiness_separates_configuration_from_availability(client):
    import httpx
    from backend.app.core.config import settings

    with patch.object(settings, "OPENAI_API_KEY", "private-value"), patch.object(
        httpx.AsyncClient, "get", side_effect=httpx.ConnectTimeout("")
    ):
        info = client.get("/api/v1/health").json()
        assert "openai" in info["providers_configured"]
        assert not info["ollama_reachable"] and not info["providers_ready"]
        assert "private-value" not in str(info)
    for models in ([], [{"name": "dummy"}]):
        response = httpx.Response(200, request=httpx.Request("GET", "http://localhost"),
                                  json={"models": models})
        with patch.object(httpx.AsyncClient, "get", return_value=response):
            info = client.get("/health").json()
            assert info["ollama_reachable"]
            assert ("ollama" in info["providers_ready"]) == bool(models)

