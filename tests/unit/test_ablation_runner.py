import pytest
from pathlib import Path
from eval.run_ablation import load_dataset, run_ablation_study


def test_load_dataset():
    dataset_path = Path("eval/ideas.jsonl")
    ideas = load_dataset(dataset_path, limit=3)
    assert len(ideas) == 3
    assert "idea" in ideas[0]
    assert "quality_tier" in ideas[0]


@pytest.mark.asyncio
async def test_run_ablation_study_offline(tmp_path):
    dataset_path = Path("eval/ideas.jsonl")
    ideas = load_dataset(dataset_path, limit=2)
    
    results = await run_ablation_study(
        ideas=ideas,
        output_dir=tmp_path,
        mock_offline=True
    )

    assert "metadata" in results
    assert "aggregates" in results
    assert "single_agent" in results["aggregates"]
    assert "multi_debate" in results["aggregates"]
    assert results["aggregates"]["multi_debate"]["avg_composite_score"] > results["aggregates"]["single_agent"]["avg_composite_score"]

    assert results["metadata"]["model"] is None
    folder, = (tmp_path / "offline").iterdir()
    assert (folder / "ablation_results.json").exists()
    report = (folder / "ABLATION.md").read_text(encoding="utf-8")
    assert "Offline simulation" in report
    assert "scripted fixtures" in report
    assert "Composite Score" in report
    assert "Empirical" not in report


@pytest.mark.asyncio
async def test_offline_runs_preserve_live_and_historical_files(tmp_path):
    live = tmp_path / "live" / "previous"
    live.mkdir(parents=True)
    for folder in (tmp_path, live):
        (folder / "ABLATION.md").write_text("original")
    for _ in range(2):
        await run_ablation_study(load_dataset(Path("eval/ideas.jsonl"), 1), tmp_path, mock_offline=True)
    assert len(list((tmp_path / "offline").iterdir())) == 2
    for folder in (tmp_path, live):
        assert (folder / "ABLATION.md").read_text() == "original"


@pytest.mark.asyncio
async def test_live_report_excludes_failed_runs_and_unknown_costs(tmp_path, monkeypatch):
    async def fake_run(mode, **kwargs):
        if mode == "multi_debate":
            return {"status": "failed", "telemetry": {"latency_sec": 60}}
        return {"status": "completed", "telemetry": {}, "rubric": {"composite_10": 7}}

    monkeypatch.setattr("eval.run_ablation.run_single_idea_mode", fake_run)
    ideas = load_dataset(Path("eval/baseline.jsonl"))
    assert len(ideas) == 5
    result = await run_ablation_study(ideas, tmp_path, provider="ollama", model="test")
    assert result["aggregates"]["multi_debate"]["avg_composite_score"] is None
    assert result["aggregates"]["single_agent"]["avg_cost_usd"] is None
    assert sum(result["pairwise"]["debate_vs_single"].values()) == 0
    report, = (tmp_path / "live").glob("*/ABLATION.md")
    assert "Live execution" in report.read_text(encoding="utf-8")
    assert not (tmp_path / "offline").exists()


@pytest.mark.asyncio
async def test_failed_trace_records_stage_without_raw_content(monkeypatch):
    from eval.run_ablation import run_single_idea_mode

    class FailingWorkflow:
        def __init__(self, event_callback, **kwargs):
            self.graph = self
            self.record = event_callback

        async def ainvoke(self, state, config):
            await self.record({"type": "agent_started", "agent": "pm", "idea": "private"})
            raise TimeoutError("private provider error")

    monkeypatch.setattr("eval.run_ablation.CoFounderWorkflow", FailingWorkflow)
    row = await run_single_idea_mode({"id": "abc", "idea": "private"}, "multi_debate")
    assert row["status"] == "failed"
    assert row["error"] == "TimeoutError"
    assert row["trace"][0]["agent"] == "pm"
    assert row["trace"][0]["elapsed_s"] >= 0
    assert "private" not in str(row)
    assert "cost_usd" not in row["telemetry"]
