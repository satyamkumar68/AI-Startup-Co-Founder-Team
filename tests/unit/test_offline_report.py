import json
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError

from backend.app.agents.llm import MultiProviderLLM
from backend.app.agents.local_report import LocalProduct, LocalDesign, LocalReview
from backend.app.agents.local_report import LocalReading, LocalResearch, LocalChallenge, LocalReply, LocalVerdict, LocalPitch
from backend.app.agents.llm import LLMResponse
from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.models.schemas import PitchSlide, MonthlyCostEstimate, RunOptions
from backend.app.tools import search

OPTIONS = dict(provider="ollama", model_override="ollama/qwen3:4b",
               source_notes=[dict(url="https://publisher.test/report?utm_source=ads",
                                  excerpt="The clinic interviewed ten receptionists.")])


@pytest.mark.parametrize("override", [
    {"web_search": True}, {"provider": "openai"}, {"model_override": "openrouter/model"},
    {"mode": "single_agent"}, {"enable_human_review": True}, {"profile": "deep"},
    {"fallback_models": ["openrouter/model"]}, {"source_notes": OPTIONS["source_notes"] * 2},
    {"source_notes": [dict(**OPTIONS["source_notes"][0], kind="page")]},
])
def test_note_privacy(override):
    with pytest.raises(ValidationError):
        RunOptions(**{**OPTIONS, **override})


@pytest.mark.asyncio
async def test_offline_graph_with_notes():
    options = RunOptions(**OPTIONS).model_dump()
    assert MultiProviderLLM(model=options["model_override"]).model == "qwen3:4b"
    graph = CoFounderWorkflow(provider="ollama", model_default="qwen3:4b", mode="multi_debate")
    graph.market_agent.search_tool.search = AsyncMock(side_effect=AssertionError)
    options["debate_rounds"] = 1
    reading = LocalReading(relevant=True, quote="interviewed ten receptionists", implication="Pilot interviews",
                           limitation="one clinic")
    scan = LocalResearch(current_alternative="Voicemail", contrary_case="Insufficient demand", unknowns=["price", "volume"],
                       opportunity="Fewer missed calls", risks=["adoption", "privacy", "cost"],
                       experiment="Compare missed calls with a manual pilot")
    graph.market_agent.execute_structured = AsyncMock(side_effect=[(reading, {}), (scan, {})])
    product = LocalProduct(problem="Missed calls", buyer="owner", buyer_pain="lost sales",
        buyer_goal="book visits", user="receptionist", user_pain="overload", user_goal="save time",
        scope="Inbound only", essentials=["log calls", "book visits"], later="review reports",
        stories=["schedule callback", "cancel", "reschedule"], metrics=["missed calls", "bookings"])
    graph.pm_agent.execute_structured = AsyncMock(return_value=(product, {}))
    design = LocalDesign(layers=[dict(component="API", technology="Go", responsibility="Log calls", rationale="low overhead"),
                                dict(component="storage", technology="SQLite", responsibility="save calls", rationale="small pilot")],
                         diagram="flowchart LR\\nAPI --> DB", hosting=["web_service"], cost_limitations="voice fees excluded",
                         data_model="calls(id)",
                         scaling="queue calls", risks=["load", "privacy"])
    graph.architect_agent.execute_structured = AsyncMock(return_value=(design, {}))
    review = LocalReview(evidence=4, feasibility=4, specificity=4, consistency=4, strength="testable", weakness="pilot pending", required_changes=[])
    graph.critic_agent.execute_structured = AsyncMock(return_value=(review, {}))
    pitch = LocalPitch(slides=[dict(title=f"Independent slide {i}", bullets=[f"alpha {i}", f"beta {i}"], speaker_notes=f"comment {i}")
                               for i in range(10)])
    graph.pitch_agent.execute_structured = AsyncMock(return_value=(pitch, {"tokens": 1500}))
    async def peer(messages, schema):
        parsed = {LocalChallenge: LocalChallenge(issue="no time limit", suggestion="limit pilot to a week"),
                  LocalReply: LocalReply(accept=True, reason="limit risk", replacement="one week pilot"),
                  LocalVerdict: LocalVerdict(resolved=True, summary="pilot bounded")}[schema]
        return LLMResponse(content="", parsed=parsed, total_tokens=50)
    graph.debate_engine.llm.generate_structured = AsyncMock(side_effect=peer)
    state = await graph.graph.ainvoke(dict(run_id="offline", idea="Dental call booking", options=options),
                                     {"configurable": {"thread_id": "offline"}})
    assert state["status"] == "completed"
    assert graph.critic_agent.execute_structured.await_count == 4
    assert state["verification"]["verified_count"] == 0
    note = state["verification"]["evidence"][0]
    assert note["url"] == "https://publisher.test/report" and note["kind"] == "user_note"
    assert note["excerpt"] == json.loads(graph.market_agent.execute_structured.await_args_list[0].kwargs["user_content"])["excerpt"]
    assert state["market"]["research"]["readings"][0]["matched"]
    assert state["architecture"]["stack"][0]["technology"] == "Go"
    assert graph.debate_engine.llm.generate_structured.await_count == 7
    assert state["prd"]["mvp_scope"] == "one week pilot"
    assert state["pitch"]["slides"][3]["title"] == "Independent slide 3"
    graph.pitch_agent.execute_structured.assert_awaited_once()
    assert "pilot bounded" in graph.pitch_agent.execute_structured.await_args.kwargs["user_content"]
    state["prd"]["personas"][1]["role"] = " OWNER "
    final = await graph.finalize_node(state)
    assert final["status"] == "needs_review"
    assert "buyer and user" in final["telemetry"]["quality_flags"][0]
    costs = state["architecture"]["monthly_cost_estimate"]
    assert costs["total_usd"] == sum(costs["breakdown"].values()) > 0


def test_missing_inputs_do_not_become_evidence():
    with pytest.raises(ValidationError):
        PitchSlide(slide_number=1, title="Problem", bullets=["one"], speaker_notes="notes")
    with pytest.raises(ValidationError):
        MonthlyCostEstimate(total_usd="unknown", breakdown={})


@pytest.mark.asyncio
async def test_failed_debate_judge_is_unresolved():
    engine = CoFounderWorkflow().debate_engine
    engine.llm.generate = AsyncMock(side_effect=TimeoutError)
    resolved, summary = await engine._ceo_judge_resolution(2, [], 7)
    assert not resolved and "unavailable" in summary


@pytest.mark.asyncio
async def test_empty_cached_links_are_not_success(monkeypatch):
    tool = search.WebSearchTool(provider="duckduckgo")
    tool._get_from_cache = AsyncMock(return_value=[None, {"url": "http://example.org"}])
    tool._execute_search = AsyncMock(return_value=[])
    result = await tool.search("local test")
    assert result["low_confidence"] and not result["cached"]
    tool._execute_search.assert_awaited_once()


@pytest.mark.asyncio
async def test_redis_retries_after_cooldown(monkeypatch):
    import sys
    from types import ModuleType
    package, redis = ModuleType("redis"), ModuleType("redis.asyncio")
    package.asyncio = redis
    monkeypatch.setitem(sys.modules, "redis", package)
    monkeypatch.setitem(sys.modules, "redis.asyncio", redis)
    monkeypatch.setenv("TESTING", "false")
    monkeypatch.setattr(search.settings, "REDIS_URL", "redis://localhost:6379")
    monkeypatch.setattr(search, "_REDIS_RETRY_AT", 0)
    monkeypatch.setattr(search, "_REDIS_FAIL_COUNT", 4)
    cache = AsyncMock()
    cache.get.side_effect = [ConnectionError, '[{"url":"https://publisher.test/"}]']
    redis.from_url = lambda *a, **k: cache
    tool = search.WebSearchTool()
    assert await tool._get_from_cache("probe") is None
    assert await tool._get_from_cache("probe") is None
    assert cache.get.await_count == 1
    monkeypatch.setattr(search, "_REDIS_RETRY_AT", search.time.monotonic() - 1)
    assert await tool._get_from_cache("probe") and search._REDIS_FAIL_COUNT == 0
