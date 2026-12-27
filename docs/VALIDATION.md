# Local validation and release checklist

Working tree based on 5d605b8, 21 December 2026. Windows, Python 3.14.5, Node 24, LangGraph 1.2.12. This is a development snapshot. CI targets Python 3.12.

## Local team trial

24 December 2026, Windows CPU. Run `python -m eval.local_team` with local Ollama and qwen2.5-coder:1.5b installed. This creates a temporary SQLite database and sends a synthetic dental receptionist idea with two conflicting notes through the API and background worker. Search and fallback models are disabled. No browser interaction is measured.

The first attempt failed after about 216 seconds when the market response remained malformed after repair. The 1.5B path switched to Ollama’s local OpenAI-compatible endpoint for structured generation. The [second attempt](local-team-run.json) took 821.94 seconds, used 29,823 tokens and incurred $0 in provider fees. Each of four specialists drafted twice, with eight reviews. Three peer challenges, three replies and a verdict were saved. After clearing the memory entry, the report reloaded from SQLite and downloaded as Markdown, CSV, PDF and PowerPoint. Download sizes establish availability only.

**Needs review.** One quote matched and one was excluded. Neither synthetic note independently verifies demand. The model duplicated personas, mixed MongoDB with PostgreSQL pricing, repeated tagged bullets and awarded overly generous scores. An empty response was counted as resolved. All roles used the same model in separate calls, so errors can be correlated.

After recording the run, added checks for unchanged edits, unanswered objections, mismatched database pricing and repeated or tagged slide text. Revisions now include the previous draft. The transcript is unchanged for regression testing. The final code passed 176 backend tests, nine frontend tests, lint and build, with a warning about large diagram bundles. The full live trial predates these last checks. A single completion cannot establish reliability or median latency.

## Run ownership and recovery

| Data | Authority | Recovery |
|---|---|---|
| Idea, owner, resolved model, profile, search permission, review policy, parent | SQL runs and options | Check the owner before accessing any run. Retry uses a deterministic child UUID. |
| Status, completion time, final totals | SQL runs | Conditional status updates. Terminal changes commit before notification. |
| Validated sections, evidence audit, telemetry, scores, debate | SQL agent outputs, scores and debate messages | Read latest versions. A partial run can lack a final evidence audit and totals. |
| Graph cursor, review interrupt, accumulated usage, evidence, stage retries | Version 1 run checkpoints, scoped by run UUID | LangGraph restores its typed state. Incompatible or missing checkpoints require a new run. |
| Work in progress | SQL leases | Heartbeat every 20 seconds. Reconcile every 15 seconds. Requeue only unclaimed jobs. Expired jobs fail for explicit retry. |
| Socket subscribers, event IDs, running tasks, paused workflow objects and hot snapshots | Local process | Reload HTTP state on reconnect. Event streams and cancellation signals are process-local. |
| User-supplied provider key | Request and live worker memory | Supply again on approval or retry. A restarted worker cannot reconstruct a key. |

Backend integration tests use temporary SQLite files with mocked model calls. They discard process caches and construct a new graph at approval. A separate test times out product generation, checks the original stays failed, rejects a second owner and checks repeated retry returns the same child. The child skips market generation and keeps previous token usage. Lease tests distinguish fresh from expired workers. This does not establish exactly-once external billing. Before retrying a timeout check provider usage for a completed but unacknowledged call.

## Migration and incident procedure

1. Drain dispatch and active approvals. Record release and current database revision. Take a database backup and prove a restore on an isolated copy before touching production.
2. On a PostgreSQL database managed at revision 002, run `python -m alembic -c backend/alembic.ini upgrade head` before starting the new API. Never stamp an unknown database. Local SQLite uses metadata creation. The isolated test exercises revision 003 up and down and preserves a historical row. Earlier PostgreSQL revisions have not been replayed on SQLite.
3. Confirm API readiness, a new run, a pause, a process restart, an owner-only resume, saved evidence and all four downloads. Verify cancellation in a second worker. Monitor oldest queue age, expired leases, provider failures and daily spend.
4. If writes fail, stop dispatch. Keep the database and logs private. Roll back application and restore the tested backup together. Downgrading 004 removes password hashes. Downgrading revision 003 deletes checkpoints and leases. Never downgrade while work is outstanding. Reconcile outstanding provider usage before resuming.

## Rehearsal results

A fresh Python 3.14 virtual environment passed dependency checks and the then-current 136 tests. A separate clean frontend install passed npm ci and the build. The final working tree passed 171 backend tests, six frontend tests, lint and production build. Vite still warns about large diagram chunks.

Run `python -m eval.staging_drill` with Docker available and backend requirements installed. The rehearsal uses temporary containers on loopback and random credentials. It never needs an existing project database. The sync PostgreSQL URL must explicitly select `postgresql+psycopg2://` with the packaged driver.

- PostgreSQL 16 migrated from empty through 004, back to 002 and forward with a historical row intact. An independent dump and restore passed. Redis 7 reads and expiry settings passed. After an authentication failure and then a stopped container, the cache served new entries from process memory. A forced PostgreSQL lease insert failure rolled back the preceding status update. The run stayed queued and could be claimed again.
- Two production-mode test accounts exercised cookie flags, logout, HTTP and WebSocket origins, owner access to runs, download, debate, pending reviews and mutation routes, plus database-backed heartbeat after clearing local state. Four concurrent SQL claims produced one winner. Dispatch was mocked for the API drill. Separate [process tests](../tests/integration/test_process_recovery.py) exit a child immediately after claim, after persisting approval status and after flushing final writes before commit. The SQLite parent checks that incomplete final writes roll back, expired claims fail without being replayed, and approval remains paused. These are transaction boundary tests. They do not terminate a live inference server. Redis cooldown recovery uses a fake Redis client.
- Compiled guest UI checked at 390, 768, 1024 and 1440 CSS pixels wide by 844 high. No horizontal document overflow on the tested paths. Keyboard entry opened the sample. Escape closed history and restored focus. Signed-in browser flows and assistive technology remain untested.

## Local inference and retrieval

Use `python -m eval.quick_local` with both listed models in Ollama. Each row covers three sequential in-process graph runs on the same public dental example with a 45 s deadline. Model loading and concurrent machine activity may affect results. Search, SQL, HTTP to the application and rendering are excluded. All six final runs required zero schema repairs.

| Quick configuration | Seconds in run order | Median | Completed |
|---|---|---:|---:|
| [Qwen2.5 Coder 1.5B, structured output](quick-structured.jsonl) | 12.336, 5.107, 6.678 | 6.678 | 3/3 |
| [Qwen3 4B, native Ollama with thinking off](quick-native.jsonl) | 27.671, 12.956, 12.398 | 12.956 | 3/3 |

The [initial compact prompt](quick-local.jsonl) failed once on 1.5B and timed out three times on 4B. The structured chat path still timed out three times on 4B. Native chat changed the endpoint, thinking and token settings together. These samples cannot isolate the cause or establish typical latency or accuracy. The [earlier component diagnostics](local-diagnostics.jsonl) recorded four generation timeouts on 1.5B and seven on 4B. The deterministic fact check needs no model. See the Standard trials below for the narrower offline workflow.

Run `python -m eval.retrieval_check` to repeat two fixed public queries. An [initial empty result](retrieval-check.jsonl) exposed a confidence error. [Filtered runs](retrieval-filtered.jsonl) and a repeat after updating the Lite parser both returned zero usable HTTPS links and low confidence. In the repeat, DDGS timed out and Lite yielded no usable sources in 7.605 and 7.330 seconds overall. No page was inspected. A useful live result still needs independent verification. A verified source label only indicates a matching scoped statement in the captured page. It cannot establish the publisher's reliability or whether the estimate is true.

## Standard report trials

Run `python -m eval.full_local --trials 3` with local Ollama and Qwen2.5 Coder 1.5B. The benchmark binds inference to loopback, disables fallback and web search, and uses one sequential run per public example. The 180-second deadline includes the in-process graph with memory checkpoints and four model reviews. It excludes SQL persistence, API traffic, exports and rendering. Some trials overlapped other local checks. Cold and warm starts were mixed.

The [original dental run](standard-before.jsonl) stopped with ValueError after 85.081 seconds before returning a section. It provides no completed baseline. The [first compact implementation](standard-local.jsonl) generated a hypothesis, product plan and design, then assembled ten validation slides from the report. The [second set](standard-compact.jsonl) reduced the context passed to reviewers and changed the market prompt to support unverified notes.

| Example | First compact (s) | Shorter reviews (s) | First compact tokens | Shorter review tokens |
|---|---:|---:|---:|---:|
| Dental | 90.644 | 73.755 | 4135 | 3153 |
| Invoices | 98.686 | 76.550 | 4278 | 3275 |
| Maintenance | 117.256 | 72.017 | 5490 | 2930 |
| Median | 98.686 | 73.755 | 4278 | 3153 |

All six runs produced four sections and an audit with zero schema repairs. None entered debate. Every model review returned 8/10, including a maintenance draft with identical buyer and user roles. No claims were independently verified. These are measurements of draft generation only. The difference in medians is descriptive, with one trial per idea and several changes between runs. A later deterministic check marks repeated roles, features, metrics or risks for review. The deck layout and scope bullet were also adjusted after timing. Rerun before claiming current completion rates.

A [separate Qwen3 4B trial](standard-4b.jsonl) on maintenance with `python -m eval.full_local --model qwen3:4b --example 3` reached pitch generation but timed out at 180.017 seconds during pitch review. The audit never ran. Count this as a failed trial. The deadline belongs to the benchmark. A regular app run may continue beyond it. The 1,923 tokens include only finished stages.

Historical implementation, since replaced. The compact path applied to Standard Ollama specialists with search and approval off. It uses a fixed React, FastAPI and PostgreSQL reference design and a hosting-only catalog scenario. Model summaries supply the responsibilities, schema, risks and scaling guidance. A templated deck reuses validated fields. The critic reviews slide bullets, excluding speaker notes. Deep, approvals, single-agent mode and frozen evaluation arms use their original paths. Do not compare these timings to whole-investor-deck generation.

### Offline evidence and downloads

Choose a tagged Ollama model under model settings, Quick or Standard, and **Use your own sources offline**. Attach up to three distinct public HTTPS links with short excerpts. The URL is stored as provenance. The local model receives the unverified text to propose tests. The app never fetches these links automatically or assigns a page retrieval date. Notes remain in run history and exports. Use public, non-sensitive text only. A person opening the original link initiates a browser request.

[Export regression tests](../tests/unit/test_exporters.py) inspect Markdown, CSV, PowerPoint notes and PDF text (with pypdf installed). They verify a synthetic source survives across formats and formula-like CSV text is neutralized. This leaves visual overflow, Unicode coverage and a complete per-claim comparison open.

## Local measurements

One in-process replay per existing fixture with the audit enabled, isolated SQLite, milliseconds. These timings exclude inference, external search, network transport and browser rendering.

| Fixture | Create | Persist | Read | Markdown | CSV | PDF | PPTX |
|---|---:|---:|---:|---:|---:|---:|---:|
| Dental | 40.11 | 15.92 | 15.27 | 443.91 | 64.87 | 325.10 | 115.55 |
| Invoice | 10.06 | 13.08 | 11.69 | 165.36 | 78.76 | 226.77 | 279.75 |
| Maintenance | 18.91 | 17.39 | 16.89 | 155.93 | 114.04 | 92.47 | 198.72 |

The build before diagram lazy loading produced a 512.80 KB main chunk (150.19 KB gzip). A subsequent build produced 383.47 KB (111.97 KB gzip). Other UI edits occurred between builds. Large diagram chunks remain. No page-load speedup was measured.

Browser check with the compiled frontend alone opened the sample, expanded the calculator, saw $2,475 monthly recurring revenue and 19 accounts to break even before acquisition spend, then returned to New idea. Standard was selected and search was off.

## Evaluation protocol

Freeze [holdout v1](../eval/holdout-v1.jsonl) before tuning. It contains five ideas per sector across six groups with expected pitfalls. Use the separate baseline for tuning. The offline command runs 120 scripted cases and tests file creation. Its numbers must never appear in quality claims.

All four arms default to empty evidence. Supply a frozen `evidence` list on each dataset row to replay the same material with web search off. Compare recorded hashes before scoring. They separate single generation, specialists without reviews, reviewed specialists and reviewed specialists with debate. The last two share retries. Seed 42 shuffles execution order. Supply both judge options for a separate judge. The automated score remains legacy v1 and can fall back to heuristics. Record heuristic use separately. Exclude no failed attempts from reliability counts.

### Human rubric v2

Score each dimension 1–5. Use 2 or 4 for intermediate performance. The [weighted mean](../eval/rubric_v2.py) accepts all seven ratings and stays on the 1–5 scale.

| Dimension | Weight | 1 | 3 | 5 |
|---|---:|---|---|---|
| Accuracy | 25% | Critical false claim | Minor errors | All material claims checked or qualified |
| Evidence | 20% | Invented citations | Mixed scope or dates | Each claim has a matching excerpt or explicit derivation |
| Feasibility | 15% | Impossible scope | Plausible with gaps | Scoped, costed and testable |
| Consistency | 15% | Contradictory core inputs | Small drift | Same assumptions across all sections |
| Specificity | 10% | Generic advice | Identified segment | Local buyer, workflow and alternatives |
| Risks | 10% | Omits primary risk | Lists risks | Prioritizes risks with falsifiable tests |
| Actionability | 5% | No next step | General experiment | Owner, deadline and decision threshold |

Run `python -m eval.analysis path/to/ablation_results.json` for paired comparisons with seed 42 bootstrap intervals. The analysis excludes incomplete pairs and heuristic fallback from scored comparisons. Keep failures in reliability denominators. Use `python -m eval.blind_review path/to/ablation_results.json NEW_FOLDER` on live results. Inspect packets for identifying text before distribution and keep the answer key private.

### Open release checks

- [ ] Freeze nonempty evidence and verify identical inputs for each arm. Evaluate live retrieval separately. Add adversarial fixtures for contradictory scopes, stale prices and duplicates.
- [ ] Approve spending before live trials. Default paid allowance is zero. For a funded study pre-register three trials per idea, a matched-budget comparison and a hard stop at the approved cap. Record errors, missing costs, token counts and actual models. Use paired differences and uncertainty across ideas.
- [ ] Blind order and identity for at least 15 human-rated pairs. Preserve raw ratings and disagreements. Use five new users for the sample and export test.
- [ ] Exercise interruption during actual inference, real Redis reconnection, multiple API processes, signed-in mobile journeys and screen reader access. Confirm retention, deletion, rate limits, redaction and production monitoring. Docker configuration validation alone cannot establish readiness.
- [ ] Obtain hosting approval and verify a deployed revision before publishing any URL, screenshot or numerical quality claim.

## Interview walkthrough

Open the offline dental example. Explain which market assumptions need independent confirmation. Change the reachable accounts and show how break-even differs from market size. Show the recovery test and explain why a lost provider response requires an explicit retry. Demonstrate an exported audit with the replay command. End with the four-arm design and the evidence still needed to claim debate improves quality.
