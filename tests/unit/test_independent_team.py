from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from backend.app.agents.llm import MultiProviderLLM
from backend.app.agents.local_report import LocalReading, LocalResearch, LocalReview
from backend.app.api.routes import _saved_options
from backend.app.core.config import settings
from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.services.model_catalog import ModelCatalogService
from backend.app.tools.search import WebSearchTool


@pytest.mark.asyncio
async def test_local_mode_excludes_remote_services(monkeypatch):
    monkeypatch.setattr(settings, "LOCAL_ONLY", True)
    service = ModelCatalogService()
    service._fetch_ollama_models = AsyncMock(return_value=[])
    service._fetch_openrouter_free_models = AsyncMock(side_effect=AssertionError)
    catalog = await service.get_models()
    assert catalog["local_only"] and not catalog["free_openrouter"] and not catalog["flagship"]
    service._fetch_openrouter_free_models.assert_not_awaited()
    tool = WebSearchTool()
    tool._execute_search = AsyncMock(side_effect=AssertionError)
    assert (await tool.search("test"))["low_confidence"]
    tool._execute_search.assert_not_awaited()
    assert not await tool.fetch_page_excerpt("https://example.org")
    for provider, name in [("openai", "gpt-4o"), ("ollama", "remote:cloud")]:
        with pytest.raises(ValueError, match="Local mode"):
            await MultiProviderLLM(provider=provider, model=name).generate([])
    with pytest.raises(HTTPException) as exc:
        _saved_options(dict(provider="ollama", web_search=True), "local", None)
    assert exc.value.status_code == 422


@pytest.mark.asyncio
async def test_unmatched_quote_excluded_from_synthesis():
    graph = CoFounderWorkflow(provider="ollama", model_default="qwen3:4b")
    analyst = graph.market_agent
    analyst.research_options = {"_compact": True, "source_notes": [
        dict(url="https://clinic.test/interview", excerpt="Front desk staff return calls the next day.")]}
    analyst.execute_structured = AsyncMock(side_effect=[
        (LocalReading(relevant=True, quote="Invented quote", implication="unsubstantiated", limitation="unknown"), {}),
        (LocalResearch(opportunity="help staff", current_alternative="phone", contrary_case="no demand",
                       risks=["x","y","z"], unknowns=["speed","price"], experiment="try pilot"), {})])
    market, meta = await analyst.run("test")
    assert not market.research["readings"][0]["matched"]
    assert "unsubstantiated" not in analyst.execute_structured.await_args.kwargs["user_content"]
    assert meta["low_confidence"] and meta["query_count"] == 0


@pytest.mark.asyncio
async def test_critic_blocker_retries_once_even_when_score_passes():
    graph = CoFounderWorkflow(provider="ollama", model_default="qwen3:4b", mode="multi_debate")
    graph.critic_agent.execute_structured = AsyncMock(return_value=(LocalReview(
        evidence=3, feasibility=5, specificity=4, consistency=5, strength="costed",
        weakness="duplicate roles", required_changes=[]), {}))
    state = {"run_id":"test", "options":{"profile":"standard"}, "market":{},
             "prd":{"personas":[{"role":"Buyer"},{"role":"buyer"}]}}
    first = await graph.review_pm_node(state)
    assert first["scores"]["prd"] == [8.5] and first["_last_review_retry"]
    assert not first["_last_review"]["pass_"]
    second = await graph.review_pm_node({**state, **first})
    assert not second["_last_review_retry"]
    assert second["telemetry"]["stages"][1]["review"]["required_changes"]


def test_strong_review_does_not_bypass_requested_debate():
    graph = CoFounderWorkflow(mode="multi_debate")
    state = dict(options=dict(profile="standard", debate_rounds=1),
                 _last_review=dict(score=10, required_changes=[]), _last_review_retry=False)
    assert graph.should_retry_architect(state) == "debate_round"
    state["options"]["debate_rounds"] = 0
    assert graph.should_retry_architect(state) == "pitch_writer"


def test_recorded_local_run_cannot_pass_with_empty_reply_or_recycled_pitch():
    import json
    from pathlib import Path
    from backend.app.agents.local_report import quality_issues
    from backend.app.graph.debate import apply_revisions, has_unanswered_reply
    from backend.app.models.schemas import RebuttalResponse

    run = json.loads((Path(__file__).resolve().parents[2] / "docs/local-team-run.json").read_text(encoding="utf8"))
    replies = [RebuttalResponse.model_validate(m["content"]) for m in run["messages"][3:6]]
    assert has_unanswered_reply(replies)
    reply = replies[0]
    reply.accepted = [dict(field="mvp_scope", value=run["prd"]["mvp_scope"], resolution="already included")]
    assert apply_revisions("product_manager", run["prd"], reply) == run["prd"]
    assert "unchanged" in reply.rejected[0]["reason"]
    assert has_unanswered_reply([reply])
    assert not has_unanswered_reply([replies[1]])
    issues = quality_issues("pitch", run["pitch"])
    assert any("markup" in issue for issue in issues)
    assert any("bullets" in issue for issue in issues)
    assert quality_issues("architecture", run["architecture"])
