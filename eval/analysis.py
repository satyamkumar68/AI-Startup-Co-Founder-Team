"""Reconstruct paired summaries from saved ratings, without additional inference."""
import json
import random
import statistics
from collections import Counter
from pathlib import Path


def paired_summary(runs, control):
    delta = []
    reasons = Counter()
    for run in runs:
        treatment, baseline = (run["modes"][m] for m in ("multi_debate", control))
        failed = [r for r in (treatment, baseline) if r["status"] != "completed"]
        if failed:
            reasons["incomplete"] += 1
        elif any(r.get("judge_method") == "heuristic" for r in (treatment, baseline)):
            reasons["heuristic"] += 1
        else:
            delta.append(treatment["rubric"]["composite_10"] - baseline["rubric"]["composite_10"])
    result = dict(n=len(delta), exclusions=dict(reasons), mean=None, sd=None, bootstrap_95=None,
                  wins=sum(d >= 0.2 for d in delta), losses=sum(d <= -0.2 for d in delta),
                  ties=sum(abs(d) < 0.2 for d in delta))
    if delta:
        result["mean"] = round(statistics.mean(delta), 4)
    if len(delta) > 1:
        result["sd"] = round(statistics.stdev(delta), 4)
        rng = random.Random(42)
        means = sorted(statistics.mean(rng.choices(delta, k=len(delta))) for _ in range(2000))
        result["bootstrap_95"] = [round(means[i], 4) for i in (49, 1949)]
    return result


def summarize(runs):
    return {label: paired_summary(runs, mode) for label, mode in
            (("debate_vs_single", "single_agent"), ("debate_vs_no_debate", "multi_no_debate"))}


if __name__ == "__main__":
    import sys
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print(json.dumps({"offline_simulated": data["metadata"]["offline_simulated"],
                      "paired": summarize(data["runs"])}, indent=2))
