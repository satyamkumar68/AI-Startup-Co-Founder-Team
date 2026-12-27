"""Prepare anonymous review packets for a live, public holdout study. Never distribute the key."""
import argparse
import csv
import json
from pathlib import Path
from secrets import SystemRandom

from eval.rubric_v2 import WEIGHTS


def prepare(data, target):
    if data["metadata"].get("offline_simulated") is not False:
        raise ValueError("Only real runs may be reviewed")
    holdout = Path(__file__).with_name("holdout-v1.jsonl")
    ideas = {row["id"]: row["idea"] for row in map(json.loads, holdout.read_text(encoding="utf8").splitlines())}
    rng = SystemRandom()
    pairs, key = [], {}
    runs = list(data["runs"])
    rng.shuffle(runs)
    for run in runs:
        arms = ["multi_debate", "multi_no_debate"]
        if run["id"] not in ideas or any(run["modes"][arm]["status"] != "completed" for arm in arms):
            continue
        rng.shuffle(arms)
        pair = f"P{len(pairs)+1:03}"
        key[pair] = {"idea_id": run["id"], "A": arms[0], "B": arms[1]}
        record = {"pair": pair, "idea": ideas[run["id"]]}
        for label, arm in zip("AB", arms):
            candidate = run["modes"][arm]
            record[label] = {section: candidate["deliverables"][section] for section in
                             ("market", "prd", "architecture", "pitch")}
            record[label]["evidence"] = candidate.get("verification", {}).get("evidence", [])
        pairs.append(record)
    if not pairs:
        raise ValueError("No completed holdout pairs")
    target.mkdir(parents=True, exist_ok=False)
    private = target / "private"
    private.mkdir()
    packet = target / "review"
    packet.mkdir()
    (private / "key.json").write_text(json.dumps(key, indent=2), encoding="utf8")
    (packet / "pairs.json").write_text(json.dumps(pairs, indent=2, ensure_ascii=False), encoding="utf8")
    with (packet / "ratings.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["pair", "candidate", *WEIGHTS, "notes"])
        for row in pairs:
            for label in "AB":
                writer.writerow([row["pair"], label, *([""] * (len(WEIGHTS)+1))])
    return len(pairs)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(prepare(json.loads(args.results.read_text(encoding="utf8")), args.destination), "pairs prepared")
