# Phase 1 baseline — 20 December 2026

This baseline separates application checks, fixture replay, simulated comparisons and real local model requests. No controlled experiment establishes that debate improves quality.

## Reproduce from the repository root

Observed environment — Windows, Intel family 6 model 154, Python 3.14.5, Node 24.14.0, Ollama 0.34.4. The working tree started at `5d605b8` with 90 changed or untracked entries. A checkout of that commit alone will differ. Record the eventual commit before comparing results.

Use the backend development requirements and frontend lockfile. Run the following in PowerShell with test-only configuration. The integration suite may attempt search. For local diagnostics, install the two named Ollama models and start Ollama on loopback port 11434.

```powershell
$env:DATABASE_URL = 'sqlite+aiosqlite:///:memory:'
$env:DATABASE_SYNC_URL = 'sqlite:///:memory:'
python -m pytest tests -q --disable-warnings --durations=3
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
python -m eval.run_ablation --dataset eval/baseline.jsonl --ideas 5 --offline
python -m eval.run_evals --mock --limit 1
python -m eval.replay_baseline
python -m eval.local_baseline --timeout 60
```

### Environment differences

The active Python installation has LangGraph 1.2.12 and langchain-core 1.6.4 while both declared ranges require versions below 1.0. Package metadata was missing for python-multipart, redis, python-jose, passlib, pytest-cov, ruff and mypy. The global environment also has unrelated dependencies. The local test results do not establish that the declared dependency set works. Reconcile in a fresh virtual environment and exercise migrations and Redis before deployment. The installed Vite package requires Node ^20.19.0 or >=22.12.0.

### Checkout inventory

- Verify inclusion of the untracked studio, shell, telemetry, fixture and service files under `frontend/src`. The old component tree was being replaced before this work. The build succeeded with installed dependencies. A fresh install and CI on a clean checkout remain unverified.
- Include `backend/requirements-dev.txt`, `pytest.ini`, the relocated niche helper under `tests/integration/`, new tests, evaluation files and [plan](../plan.md). The previous Windows batch launcher and root niche helper are absent. The three [examples](../examples/) replace reliance on deleted historical sample exports.
- Alembic revision `002_expand_run_status` depends on `001_initial_schema`. The second migration is untracked. No migrations were applied to user data. Eight prompt files are under [prompts](../prompts/). The prompt-loading test passed.
- Use the [five fixed ideas](../eval/baseline.jsonl) in order. The first three copy the saved ideas. The last two test vague input and a weak value proposition. Keep model IDs, timeout, search snapshot, cache state and concurrency consistent in any comparison.

## Checks and observed issues

| Scope | Observation | Interpretation |
|---|---|---|
| Backend | 100 tests before changes, 103 after, final run 7.56 s | Local suite only. Some tests replace dispatch and database dependencies |
| Frontend | TypeScript and Vite built. Vite reported 3.09 s | Largest observed chunk 1,462.82 kB minified, 455.83 kB gzip. Check actual loading before optimizing |
| Lint | 8 warnings | Two effect state updates, two early handler references and four dependency warnings. Inspect App and VentureStudio in Phase 6 |
| Browser | Landing page → dental idea → workspace → Run → report sections → Markdown download, HTTP 200 | Built UI and API with SQLite in memory, empty model catalog and delayed dental fixture in place of model dispatch. The fixture lacks pitch slides. No live inference was timed here |
| Offline runs | Five ideas × three modes and one legacy mock idea | Scripted smoke tests only. No independent model judgment or claim verification |

## Isolated API replay

[Replay harness](../eval/replay_baseline.py) uses a test client and the application completion helper. These are milliseconds from one serial run in the order shown while Ollama diagnostics were active. Database and memory fallback can both serve reads. A successful response does not prove durable recovery. Export checks cover HTTP success and nonempty payloads, with no visual grading.

| Saved sections | Create | Persist helper | Read | Markdown | CSV | PDF | PPTX |
|---|---:|---:|---:|---:|---:|---:|---:|
| Dental | 71.28 | 29.65 | 23.77 | 372.58 | 100.17 | 634.69 | 371.35 |
| Invoice | 12.42 | 15.10 | 10.01 | 124.45 | 56.57 | 152.40 | 207.57 |
| Maintenance | 8.41 | 11.51 | 9.15 | 226.16 | 89.88 | 95.54 | 182.51 |

## Sanitized local component trace

[Diagnostic harness](../eval/local_baseline.py) called each workflow node separately against saved dental inputs. One attempt per component, no live retrieval, empty low-confidence search results, model fallback disabled and no deliberate warm-up. Ollama models were qwen2.5-coder:1.5b (`d7372fd82851`) and qwen3:4b (`359d7dd4bcda`). The first sandboxed attempt had connection timeouts and was excluded. The table records the retry with working local access.

| Component | 1.5B seconds | 4B seconds |
|---|---:|---:|
| Fact check, no LLM | <0.001 returned | <0.001 returned |
| CEO market review | 25.158 returned | 60.012 timeout |
| Product manager | 60.003 timeout | 60.008 timeout |
| Market analyst | 54.015 returned | 60.019 timeout |
| Tech architect | 60.018 timeout | 60.014 timeout |
| Pitch writer | 60.015 timeout | 60.008 timeout |
| Debate round | 60.015 timeout | 60.006 timeout |
| Single agent | 60.012 timeout | 60.017 timeout |

The 1.5B review reported 1,235 tokens and the market analyst 1,476. Each reported zero repairs. A returned result only means the node returned. No factual quality or rubric threshold is implied. Timed-out calls have unknown usage. The timeout is a lower bound on completion time. A cancelled client request can leave work queued in Ollama. Repeat with isolated warm and cold runs before attributing the difference to model size.

## Database investigation

The read-only local SQLite snapshot had 22 runs. All lacked completion timestamps and recorded zero total tokens. Nine failures and six cancellations specified Ollama. Eight failures had no linked outputs and the ninth had market, PM and architect records. Four running records included two with market output. The other two had no linked output. Two records were queued. The only completed run had four linked sections and its pitch record showed 134,973 ms. The runs table has no failure reason or revision fields. There was no Alembic version table. Historical roots of failure and whether active statuses are abandoned remain unknown. These counts cannot estimate current reliability.

## Evidence rules and follow-up

- **BUG-01** — The historical JSON identifies an offline simulation. The old human summary has one rating each for single agent and debate, none for no-debate. The historical mapping is tracked alongside the sheet. Reviewer access is unknown. Keep old files as historical artifacts and use [new private batches](../eval/human_scoring/README.md).
- **BUG-07** — The no-debate path also changes retries. The judge can reuse the generator and can fall back to heuristics. Phase 7 must isolate retry policy, track actual judge provenance and compare matched budgets.
- **BUG-03 and BUG-05** — The worker catches database errors before updating memory and broadcasting. In Phase 2, test a failed commit and compare a fresh database read against the emitted status. Test cancellation and final-attempt review separately. Exercise restart recovery in Phase 3.
- **Missing measurements** — No configured OpenRouter, Gemini or OpenAI key was available. No cloud benchmark or successful live end-to-end timing was recorded. Real queue wait, search latency, first useful rendered content, pausing, model retries, cache effects and cost remain unmeasured. The live comparison runner now records elapsed workflow events without copying prompts into the event trace. Generated reports still contain deliverables and should remain private until reviewed.
- **Next measurement** — Repeat with a bounded workload after lifecycle fixes. Record request acceptance, worker start, search start/end, validated section arrival, browser render, approval wait, final commit and export separately. Compare the same workload and hardware. Do not use simulated numbers, replay timings or a single local sample for résumé gains.
