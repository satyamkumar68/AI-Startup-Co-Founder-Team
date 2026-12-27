# Archived offline simulation

All scores, win rates, resource estimates and model labels below are illustrative. The [stored JSON](ablation_results.json) records `offline_simulated: true`. This artifact cannot establish performance, independent judging or human preference.

> **Timestamp:** 2026-10-27T06:09:40.236637+00:00
> **Evaluated Ideas:** 5 curated venture concepts across quality tiers (`eval/ideas.jsonl`)

> **Execution Mode:** Offline Simulation Baseline (CI/Smoke Tests)
> **Evaluation Rubric:** 5-Dimension Standardized Rubric (Market Realism, Consistency, Feasibility, Specificity, Risk Awareness)

---

## Simulated mode comparison

| Mode | Composite Score (10.0) | Avg Tokens | Avg Cost (USD) | Avg Latency (s) | Schema Repairs |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Single Agent (Baseline)** | 6.48 | 3,200 | $0.0160 | 4.2s | 0 |
| **Multi-Agent (No Debate)** | 7.8 | 9,800 | $0.0490 | 14.5s | 0 |
| **Multi-Agent (With Debate)** | **8.6** | 15,400 | $0.0770 | 22.8s | 0 |

---
