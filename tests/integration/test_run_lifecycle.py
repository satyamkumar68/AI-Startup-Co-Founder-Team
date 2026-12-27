import asyncio
import uuid
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from backend.app import worker
from backend.app.api.routes import _RUNS_MEM_STORE
from backend.app.api.websocket import ConnectionManager
from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.models.db import AgentOutput, Base, Run


@pytest_asyncio.fixture
async def store(tmp_path, monkeypatch):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'runs.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(worker, "AsyncSessionLocal", sessions)
    monkeypatch.setattr(worker.ws_manager, "broadcast", AsyncMock())
    key = uuid.uuid4()
    async with sessions.begin() as db:
        db.add(Run(id=key, idea="Local sample", status="queued"))
    _RUNS_MEM_STORE[str(key)] = {"status": "queued"}
    try:
        yield str(key), sessions
    finally:
        _RUNS_MEM_STORE.pop(str(key), None)
        await engine.dispose()


@pytest.mark.asyncio
@pytest.mark.parametrize("scores,status", [
    ([5, 7, 9], "completed"), ([5, 7, 8], "completed"), ([5, 7, 7], "needs_review"),
    ([7], "needs_review"), ([], "completed"),
])
async def test_last_score_wins(scores, status):
    callback = AsyncMock()
    graph = CoFounderWorkflow(mode="multi_debate", event_callback=callback)
    state = {key: {"present": True} for key in ("market", "prd", "architecture", "pitch")}
    state.update(scores={"market": scores}, retries={"market": max(0, len(scores)-1)},
                 options={"score_threshold": 8}, run_id="example")
    assert (await graph.finalize_node(state))["status"] == status
    assert (await graph.finalize_node(dict(state, debate_round=1, _debate_resolved=False)))["status"] == "needs_review"
    state["pitch"] = None
    assert (await graph.finalize_node(state))["status"] == "needs_review"
    for outcome in ("cancelled", "budget_exceeded"):
        state["status"] = outcome
        assert (await graph.finalize_node(state))["status"] == outcome
    callback.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["completed", "needs_review", "budget_exceeded"])
async def test_commit_before_event_and_no_replay(store, status):
    key, sessions = store
    events = []

    async def publish(event):
        async with sessions() as db:
            run = await db.get(Run, uuid.UUID(key))
            assert run.status == status and run.completed_at
            assert (await db.scalar(select(AgentOutput))).output == {"value": 42}
        events.append(event)

    state = {"status": status, "market": {"value": 42}}
    finish = worker._persist_and_broadcast_run_completion
    await finish(key, state, {}, publish)
    await finish(key, state, {}, publish)
    assert not await worker.stop_run(key)
    assert len(events) == 1 and events[0]["type"] == "run_completed"


@pytest.mark.asyncio
async def test_failed_commit_cannot_publish_success(store):
    key, sessions = store
    publish = AsyncMock()
    with patch.object(sessions.class_, "commit", AsyncMock(side_effect=RuntimeError("write failed"))):
        with pytest.raises(RuntimeError):
            await worker._persist_and_broadcast_run_completion(
                key, {"status": "completed", "market": {"test": True}}, {}, publish)
    publish.assert_not_awaited()
    assert _RUNS_MEM_STORE[key]["status"] == "queued"
    async with sessions() as db:
        assert (await db.get(Run, uuid.UUID(key))).status == "queued"
        assert await db.scalar(select(AgentOutput)) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["queued", "running", "awaiting_approval"])
async def test_cancel_once_and_keep_partial_data(store, status):
    key, sessions = store
    if status != "queued":
        await worker._transition(key, ("queued",), status)
    async with sessions.begin() as db:
        db.add(AgentOutput(run_id=uuid.UUID(key), agent="pm", version=1, output={"saved": True}))
    task = asyncio.create_task(asyncio.sleep(60))
    worker.ACTIVE_RUN_TASKS[key] = task
    assert await worker.stop_run(key)
    assert not await worker.stop_run(key)
    with pytest.raises(asyncio.CancelledError):
        await task
    publish = AsyncMock()
    await worker._persist_and_broadcast_run_completion(key, {"status": "completed"}, {}, publish)
    publish.assert_not_awaited()
    worker.ws_manager.broadcast.assert_awaited_once()
    assert worker.ws_manager.broadcast.await_args.args[1]["type"] == "run_cancelled"
    async with sessions() as db:
        run = await db.get(Run, uuid.UUID(key))
        assert run.status == "cancelled" and run.completed_at
        assert (await db.scalar(select(AgentOutput).where(AgentOutput.agent == "pm"))).output["saved"]


@pytest.mark.asyncio
async def test_simultaneous_cancel_and_complete(store):
    key, sessions = store
    publish = AsyncMock()
    await asyncio.gather(worker.stop_run(key), worker._persist_and_broadcast_run_completion(
        key, {"status": "completed"}, {}, publish))
    assert worker.ws_manager.broadcast.await_count + publish.await_count == 1
    async with sessions() as db:
        run = await db.get(Run, uuid.UUID(key))
        assert run.status == _RUNS_MEM_STORE[key]["status"]
        assert run.completed_at


@pytest.mark.asyncio
async def test_failure_survives_refresh_without_raw_exception(store):
    key, sessions = store
    with patch.object(worker, "CoFounderWorkflow", side_effect=TimeoutError("private-content")):
        await worker.execute_run_pipeline(key, "sample idea", {})
    async with sessions() as db:
        run = await db.get(Run, uuid.UUID(key))
        assert run.status == "failed" and run.completed_at
        row = await db.scalar(select(AgentOutput).where(AgentOutput.agent == "telemetry"))
        assert row.output["failure"]["code"] == "TIMEOUT"
        assert row.output["failure"]["request_id"] == key
        assert "private-content" not in str(row.output)
    assert worker.ws_manager.broadcast.await_args.args[1]["type"] == "run_failed"


@pytest.mark.asyncio
async def test_stream_ids_and_multiple_tabs():
    manager = ConnectionManager()
    tabs = [AsyncMock(), AsyncMock()]
    manager.active_connections["sample"] = set(tabs)
    with patch.object(manager, "_publish_to_redis", AsyncMock()):
        for kind in ("run_started", "run_completed"):
            await manager.broadcast("sample", {"type": kind})
    for tab in tabs:
        events = [call.args[0] for call in tab.send_json.await_args_list]
        assert [ev["event_id"] for ev in events] == [1, 2]
        assert all(ev["run_id"] == "sample" for ev in events)


@pytest.mark.parametrize("err,code,retry", [
    (TimeoutError(), "TIMEOUT", True),
    (ValueError("JSON schema validation"), "INVALID_OUTPUT", True),
    (ConnectionError(), "PROVIDER_OFFLINE", True),
    (RuntimeError("HTTP 429"), "RATE_LIMIT", True),
    (RuntimeError("HTTP 404"), "MODEL_MISSING", False),
    (RuntimeError("HTTP 401"), "PROVIDER_AUTH", False),
])
def test_error_classification(err, code, retry):
    failure = worker._failure(err, "pm", "sample")
    assert failure["code"] == code
    assert failure["retryable"] is retry
    assert failure["stage"] == "pm" and failure["message"]

@pytest.mark.asyncio
async def test_restart_at_approval(store, monkeypatch):
    from test_human_in_the_loop import _mock_market, _mock_prd, _mock_review_pass, _mock_arch, _mock_pitch
    key, sessions = store
    options = {"enable_human_review": True, "debate_rounds": 0, "provider": "ollama",
               "model_override": "qwen3:4b", "_owner": "dev-user"}
    async with sessions.begin() as db:
        (await db.get(Run, uuid.UUID(key))).options = options
    graphs = []

    def factory(**kwargs):
        graph = CoFounderWorkflow(**kwargs)
        graphs.append(graph)
        for agent, fixture in [(graph.market_agent, _mock_market), (graph.pm_agent, _mock_prd),
                               (graph.architect_agent, _mock_arch), (graph.pitch_agent, _mock_pitch)]:
            agent.run = AsyncMock(return_value=(fixture(), {"tokens": 100}))
        graph.critic_agent.review = AsyncMock(return_value=(_mock_review_pass(), {"tokens": 10}))
        return graph

    monkeypatch.setattr(worker, "CoFounderWorkflow", factory)
    await worker.execute_run_pipeline(key, "Local sample", options)
    async with sessions() as db:
        assert (await db.get(Run, uuid.UUID(key))).status == "awaiting_approval"
    worker.ACTIVE_WORKFLOWS.pop(key)
    _RUNS_MEM_STORE.pop(key)
    await worker.resume_run_pipeline(key, {"approved": True, "edited_prd": _mock_prd().model_dump()})
    async with sessions() as db:
        assert (await db.get(Run, uuid.UUID(key))).status == "completed"
    graphs[1].pm_agent.run.assert_not_awaited()
    graphs[1].architect_agent.run.assert_awaited_once()
    assert graphs[1].critic_agent.review.await_count == 2

@pytest.mark.asyncio
async def test_expired_lease_does_not_replay(store):
    from datetime import datetime, timedelta, timezone
    from backend.app.models.db import RunLease
    key, sessions = store
    assert await worker._transition(key, ("queued",), "running")
    failure = worker._failure(TimeoutError(), "worker", key)
    assert not await worker.stop_run(key, error=failure, expired=True)
    async with sessions.begin() as db:
        lease = await db.get(RunLease, uuid.UUID(key))
        lease.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    assert await worker.stop_run(key, error=failure, expired=True)
    assert not await worker._transition(key, ("queued",), "running")

@pytest.mark.asyncio
async def test_retry_forks_after_market_without_repeating_it(store, monkeypatch):
    from backend.app.api import routes
    from backend.app.db import session
    from test_human_in_the_loop import _mock_market, _mock_prd, _mock_review_pass, _mock_arch, _mock_pitch
    from types import SimpleNamespace
    from fastapi import HTTPException
    from unittest.mock import Mock

    key, sessions = store
    options = {"_owner": "test-owner", "debate_rounds": 0, "mode": "multi_no_debate"}
    async with sessions.begin() as db:
        (await db.get(Run, uuid.UUID(key))).options = options
    graphs = []

    def factory(**kwargs):
        graph = CoFounderWorkflow(**kwargs)
        graphs.append(graph)
        graph.market_agent.run = AsyncMock(return_value=(_mock_market(), {"tokens": 100}))
        graph.pm_agent.run = (AsyncMock(side_effect=TimeoutError()) if len(graphs) == 1
                              else AsyncMock(return_value=(_mock_prd(), {"tokens": 20})))
        graph.architect_agent.run = AsyncMock(return_value=(_mock_arch(), {"tokens": 20}))
        graph.pitch_agent.run = AsyncMock(return_value=(_mock_pitch(), {"tokens": 20}))
        graph.critic_agent.review = AsyncMock(return_value=(_mock_review_pass(), {"tokens": 10}))
        return graph

    monkeypatch.setattr(worker, "CoFounderWorkflow", factory)
    monkeypatch.setattr(session, "AsyncSessionLocal", sessions)
    dispatch = Mock()
    monkeypatch.setattr(routes, "dispatch_run", dispatch)
    await worker.execute_run_pipeline(key, "Local sample", options)
    async with sessions() as db:
        request = SimpleNamespace(headers={})
        with pytest.raises(HTTPException) as err:
            await routes.retry_stage(uuid.UUID(key), request, db, {"id": "other", "explicit": True})
        assert err.value.status_code == 403
        owner = {"id": "test-owner", "explicit": True}
        result = await routes.retry_stage(uuid.UUID(key), request, db, owner)
        assert result == await routes.retry_stage(uuid.UUID(key), request, db, owner)
    dispatch.assert_called_once()
    await worker.execute_run_pipeline(*dispatch.call_args.args)
    try:
        async with sessions() as db:
            assert (await db.get(Run, uuid.UUID(key))).status == "failed"
            child = await db.get(Run, uuid.UUID(result.run_id))
            assert child.status == "completed"
            assert child.total_tokens >= 200
        graphs[1].market_agent.run.assert_not_awaited()
    finally:
        _RUNS_MEM_STORE.pop(result.run_id, None)
