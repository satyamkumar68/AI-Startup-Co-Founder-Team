from collections import Counter
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from backend.app.graph.workflow import CoFounderWorkflow
from backend.app.graph.fact_check import FactCheckEngine
from backend.app.models.schemas import MarketAnalystOutput
from backend.app.tools.search import WebSearchTool
from eval.run_ablation import arm_options, load_dataset
from eval.rubric_v2 import WEIGHTS, score


def test_experiment_controls():
    ideas = load_dataset(Path("eval/holdout-v1.jsonl"))
    assert len({r["idea"] for r in ideas}) == 30
    assert list(Counter(r["sector"] for r in ideas).values()) == [5] * 6
    assert score(dict.fromkeys(WEIGHTS, 4)) == 4
    with pytest.raises(ValueError):
        score({})
    control = arm_options("multi_no_debate")
    treatment = arm_options("multi_debate")
    assert {k for k in control if control[k] != treatment[k]} == {"mode", "debate_rounds"}
    assert arm_options("multi_no_review") == {**control, "skip_review": True}
    for mode in ("multi_no_debate", "multi_debate"):
        graph = CoFounderWorkflow(mode=mode)
        state = {"mode": mode, "options": arm_options(mode), "_last_review_retry": True}
        assert graph.should_retry_architect(state) == "tech_architect"
        state["_last_review_retry"] = False
        assert graph.should_retry_architect(state) == ("pitch_writer" if mode == "multi_no_debate" else "debate_round")


@pytest.mark.asyncio
async def test_quick_is_one_call_without_search():
    graph = CoFounderWorkflow(mode="multi_debate")
    from backend.app.agents.market_analyst import OfflineScan
    market = OfflineScan(opportunity="Test the buyer pain", experiment="Interview five buyers", risks=["a", "b", "c"])
    graph.market_agent.execute_structured = AsyncMock(return_value=(market, {"tokens": 80}))
    graph.market_agent.search_tool.search = AsyncMock(side_effect=AssertionError)
    graph.critic_agent.review = AsyncMock(side_effect=AssertionError)
    result = await graph.graph.ainvoke({"idea": "Local example startup", "run_id": "quick",
        "options": {"profile": "quick"}}, {"configurable": {"thread_id": "quick"}})
    assert result["status"] == "completed"
    assert result["verification"]["assumption_count"] == 3
    assert result["market"]["experiment"] == market.experiment
    assert result["telemetry"]["stages"][0]["query_count"] == 0
    assert not result.get("prd")
    graph.market_agent.execute_structured.assert_awaited_once()


@pytest.mark.asyncio
async def test_deep_keeps_retrieved_evidence_separate():
    agent = CoFounderWorkflow().market_agent
    agent.research_options = {"web_search": True, "profile": "deep"}
    url = "https://publisher.test/article"
    agent.search_tool.search = AsyncMock(return_value={"results": [{"url": url, "snippet": "headline"}]})
    agent.search_tool.fetch_page_excerpt = AsyncMock(return_value="Other market worth $50M")
    market = MarketAnalystOutput(tam={"value": "$50M", "source_url": url}, sam={}, som={}, risks=["a","b","c"])
    agent.execute_structured = AsyncMock(return_value=(market, {}))
    report, meta = await agent.run("test idea")
    assert agent.search_tool.search.await_count == 4
    assert report.sources == [url]
    audit = FactCheckEngine().verify({"market": report.model_dump(), "evidence": meta["evidence"]})
    assert audit["verified_count"] == 0
    assert "REVIEW SCOPE" in audit["audit_records"][0]["status"]
    assert audit["audit_records"][0]["evidence_id"] == "E1"


@pytest.mark.asyncio
async def test_empty_search_and_cache_partition(monkeypatch):
    tool = WebSearchTool()
    tool._get_from_cache = AsyncMock(return_value=None)
    tool._execute_search = AsyncMock(return_value=[])
    for count in (2, 3):
        assert (await tool.search("example", count))["results"] == []
    assert len({call.args[0] for call in tool._get_from_cache.await_args_list}) == 2
    for url in ("https://127.0.0.1/", "https://[::1]/", "https://user@domain.test/", "https://localhost:8080"):
        assert not await tool.fetch_page_excerpt(url)

def test_isolated_checkpoint_migration_round_trip():
    import importlib
    import sqlalchemy as sa
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    migration = importlib.import_module("backend.alembic.versions.003_durable_runs")
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.exec_driver_sql("create table runs (id char(36) primary key)")
        conn.exec_driver_sql("insert into runs values ('historical')")
        with Operations.context(MigrationContext.configure(conn)):
            migration.upgrade()
            assert set(sa.inspect(conn).get_table_names()) == {"run_leases", "run_checkpoints", "runs"}
            migration.downgrade()
            assert sa.inspect(conn).get_table_names() == ["runs"]
            assert conn.exec_driver_sql("select id from runs").scalar_one() == "historical"

@pytest.mark.asyncio
async def test_memory_cache_expiry_and_owner(monkeypatch):
    from backend.app.tools import search
    monkeypatch.setattr(search, "_REDIS_RETRY_AT", float("inf"))
    monkeypatch.setattr(search, "_IN_MEMORY_CACHE", {})
    tool = WebSearchTool()
    tool._execute_search = AsyncMock(return_value=[{"url": "https://publisher.test/item"}])
    tool.owner_scope = "one"
    await tool.search("topic")
    assert (await tool.search(" TOPIC "))["cached"]
    tool.owner_scope = "two"
    assert not (await tool.search("topic"))["cached"]
    for entry in search._IN_MEMORY_CACHE.values():
        entry["expires_at"] = 0
    assert not (await tool.search("topic"))["cached"]

@pytest.mark.parametrize("line, kind, expected", [
    ("Dental TAM in India for 2025 was INR 12 million.", "page", "VERIFIED SOURCE"),
    ("Dental TAM in India for 2025 was INR 13 million.", "page", "CONTRADICTED"),
    ("Dental TAM in India for 2025 was INR 12 million.", "snippet", "SOURCE DOES NOT SHOW VALUE"),
    ("Dental TAM in France for 2025 was INR 12M.", "page", "TEXT MATCH · REVIEW SCOPE"),
    ("Dental TAM in India for 2024 was INR 12M.", "page", "TEXT MATCH · REVIEW SCOPE"),
    ("Dental TAM in India for 2025 was USD 12M.", "page", "TEXT MATCH · REVIEW SCOPE"),
    ("Dental TAM in India for 2025 was INR 12M or less.", "page", "TEXT MATCH · REVIEW SCOPE"),
])
def test_scope_sensitive_source_matching(line, kind, expected):
    url = "https://publisher.test/report"
    metric = dict(segment="Dental", geography="India", period="2025", unit="INR", value="12M", source_url=url)
    state = {"market": {"tam": metric}, "evidence": [
        dict(id="E1", url=url, kind=kind, retrieved_at="2026-01-01", excerpt=line)]}
    report = FactCheckEngine().verify(state)
    assert report["audit_records"][0]["status"] == expected
    assert report["verified_count"] == int(expected == "VERIFIED SOURCE")
    state["options"] = {"geography": "France"}
    assert FactCheckEngine().verify(state)["verified_count"] == 0
    metric["estimated"] = True
    assert FactCheckEngine().verify(state)["assumption_count"] == 1


def test_revision_history_is_validated():
    from backend.app.graph.debate import apply_revisions
    from backend.app.models.schemas import RebuttalResponse
    original = MarketAnalystOutput(tam={}, sam={}, som={}, risks=["a", "b", "c"]).model_dump()
    reply = RebuttalResponse(target="market", accepted=[
        {"field": "risks", "value": ["x", "y", "z"], "resolution": "New constraint"},
        {"field": "sources", "value": ["made-up"], "resolution": "Ignore"},
        {"field": "risks", "value": ["invalid"], "resolution": "Too short"},
        "no structured replacement",
    ])
    edited = apply_revisions("market_analyst", original, reply)
    assert edited["risks"] == ["x", "y", "z"]
    assert original["risks"] == reply.accepted[0]["before"] == ["a", "b", "c"]
    assert reply.output_updated and len(reply.rejected) == 3
    assert not edited["sources"]


def test_paired_statistics_reject_heuristics_and_ignore_unrelated_failures():
    from eval.analysis import summarize
    def rating(value, method="model"):
        return {"status": "completed", "judge_method": method, "rubric": {"composite_10": value}}

    rows = [{"modes": {"multi_debate": rating(7), "single_agent": {"status": "failed"},
                       "multi_no_debate": rating(value, method)}}
            for value, method in [(6, "model"), (7, "model"), (8, "heuristic")]]
    stats = summarize(rows)
    assert stats["debate_vs_single"]["n"] == 0
    control = stats["debate_vs_no_debate"]
    assert control["n"] == 2 and control["mean"] == 0.5
    assert control["exclusions"] == {"heuristic": 1}
    assert control["bootstrap_95"] == [0, 1]


@pytest.mark.asyncio
async def test_spent_budget_stops_before_critic():
    graph = CoFounderWorkflow()
    graph.critic_agent.review = AsyncMock(side_effect=AssertionError)
    result = await graph.review_market_node({"options": {"max_tokens": 10}, "token_usage": {"total": 10}})
    assert result["status"] == "budget_exceeded"

def test_blind_packet_omits_model_and_rejects_simulation(tmp_path):
    import json
    from eval.blind_review import prepare
    row = {"status": "completed", "judge_model": "hidden-model",
           "deliverables": dict.fromkeys(["market", "architecture", "prd", "pitch"], {})}
    data = {"metadata": {"offline_simulated": True}, "runs": [
        {"id": "v1-1", "modes": {"multi_debate": row, "multi_no_debate": row}}]}
    dest = tmp_path / "packet"
    with pytest.raises(ValueError):
        prepare(data, dest)
    data["metadata"]["offline_simulated"] = False
    assert prepare(data, dest) == 1
    public = (dest / "review/pairs.json").read_text(encoding="utf8")
    assert "hidden-model" not in public and "multi_debate" not in public
    assert json.loads((dest / "private/key.json").read_text())["P001"]["idea_id"] == "v1-1"


@pytest.mark.asyncio
async def test_frozen_evidence_never_searches():
    agent = CoFounderWorkflow().market_agent
    url = "https://fixture.test/market"
    snapshot = [{"id": "E1", "url": url, "excerpt": "Illustration", "kind": "snippet"}]
    agent.research_options = {"frozen_evidence": snapshot}
    agent.search_tool.search = AsyncMock(side_effect=AssertionError)
    market = MarketAnalystOutput(tam={}, sam={}, som={}, risks=["a", "b", "c"])
    agent.execute_structured = AsyncMock(return_value=(market, {}))
    result, meta = await agent.run("A test idea")
    assert meta["evidence"] == snapshot
    assert result.sources == [url]
    assert "Illustration" in agent.execute_structured.await_args.kwargs["user_content"]

@pytest.mark.asyncio
async def test_no_usable_links_is_low_confidence():
    tool = WebSearchTool()
    tool._get_from_cache = AsyncMock(return_value=None)
    tool._save_to_cache = AsyncMock()
    tool._execute_search = AsyncMock(return_value=[{"href": "http://invalid.example"}, {"url": "https://u@invalid.example/"}])
    assert (await tool.search("example"))["low_confidence"]
    tool._save_to_cache.assert_not_awaited()


def test_tracking_and_syndicated_results_are_deduplicated():
    from backend.app.tools.search import usable_results
    rows = list(usable_results([
        {"url": "https://SITE.example/report?utm_source=feed&year=2025#fig", "snippet": "same " * 30},
        {"url": "https://site.example/report?year=2025"},
        {"url": "https://copy.example/post", "body": "same " * 30},
    ]))
    assert [r["url"] for r in rows] == ["https://site.example/report?year=2025"]


@pytest.mark.asyncio
async def test_native_quick_scan(monkeypatch):
    import httpx
    import json
    from backend.app.agents.llm import MultiProviderLLM
    from backend.app.agents.market_analyst import OfflineScan

    llm = MultiProviderLLM(provider="ollama", model="qwen3:4b", fallback_models=[])
    data = dict(opportunity="Test buyer pain", risks=["a", "b", "c"], experiment="Invite five buyers")
    send = AsyncMock(return_value=httpx.Response(200, request=httpx.Request("POST", "http://local.test"),
        json={"message": {"content": json.dumps(data)}, "prompt_eval_count": 30, "eval_count": 20}))
    monkeypatch.setattr(httpx.AsyncClient, "post", send)
    result = await llm.generate_structured([{"role": "user", "content": "public sample"}], OfflineScan)
    assert result.parsed.model_dump() == data
    assert send.await_args.args[0].endswith("/api/chat")
    payload = send.await_args.kwargs["json"]
    assert payload["think"] is False and payload["format"] == OfflineScan.model_json_schema()


@pytest.mark.asyncio
async def test_lite_results_attribute_order(monkeypatch):
    import httpx
    html = """<a class="other result-link" href="/?uddg=https%3A%2F%2Fexample.org">A &amp; <b>B</b></a>
              <a href="http://example.org" class="result-link">Unsafe</a>
              <a href="https://example.org/nav">Next</a>"""
    response = httpx.Response(200, request=httpx.Request("GET", "https://example.test"), text=html)
    monkeypatch.setattr(httpx.AsyncClient, "get", AsyncMock(return_value=response))
    rows = await WebSearchTool(provider="duckduckgo")._search_ddg_lite_html("test", 2)
    assert rows == [{"url": "https://example.org", "snippet": "A & B"}]
