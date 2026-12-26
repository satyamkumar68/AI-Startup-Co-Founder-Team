# Evaluating the debate workflow

The [five inputs](../eval/ideas.jsonl) cover different product ideas. The [comparison](../eval/results/ABLATION.md) labels its execution mode **Offline Simulation Baseline (CI/Smoke Tests)**. Its scores illustrate how the reporting pipeline compares modes. They cannot establish a quality improvement in live use.

| Mode | Question to ask |
| --- | --- |
| Single agent | What can one pass produce? |
| Multiple agents | Does separating tasks improve consistency? |
| Multiple agents with debate | Which assumptions change after peer review? |

Inspect the [runner](../eval/run_ablation.py), [scoring code](../eval/score.py) and [saved outputs](../eval/results). Before running a provider-backed experiment, check model settings, usage limits and costs. Keep inputs fixed, record model versions and archive raw responses with their scores. Review factual claims against their sources separately.

For the local test suite, install the backend requirements and run `python -m pytest tests -v` from the root with pytest and pytest-asyncio installed. [CI configuration](../.github/workflows/ci.yml).
