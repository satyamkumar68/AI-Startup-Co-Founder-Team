# AI Startup Co-Founder Team implementation plan

**Status — Local agent team and UI work, 24 December 2026.** The agent changes below supersede the earlier offline speed experiment. The 73.755 s median measured a template deck with no debate. It does not describe the current team. See [UI and motion plan](#phase-6a--simplify-the-interface-and-motion). See [Standard report results](docs/VALIDATION.md#standard-report-trials) and the local follow-up below. See [measurements and limitations](docs/BASELINE.md). Live timing gaps remain open in 1.6. Phase 2 is complete for the local lifecycle scope. See [verification and limits](docs/RUN_LIFECYCLE.md). Implementation now spans Phases 3–9. See the [local measurements, recovery drills and open release checks](docs/VALIDATION.md). Partial work is recorded below. Unchecked phase exits still require evidence. Existing functionality counts toward completion once verified. This plan covers the current working tree, including changes outside the last commit.

**Product goal** — A founder enters an idea, sees credible evidence and uncertainty, gets a practical next step and can inspect or export the reasoning. A recruiter can try a sample immediately and reproduce the engineering claims.

## Local team checkpoint · 24 December 2026

- [x] Run Standard and Deep offline with separate model requests for market analysis, product, architecture, pitch and critic. Generate the design, stories, argument and slide text for the idea. Keep schemas, export layout, pricing arithmetic and claim checks deterministic. Quick and single-agent runs deliberately have different coverage.
- [x] Read up to three supplied excerpts individually. Pass relevant matched quotes to synthesis, include counterarguments and unknowns, and distinguish matching from verification. Block cloud calls and search in local-only mode.
- [x] Give each specialist one revision opportunity with the prior draft and requested changes. Keep blockers visible even at 10/10. Run three objections, three replies and a verdict for a requested round. Record field changes and prevent an empty reply or unchanged replacement from settling a dispute.
- [x] Exercise Standard through the API, worker, database reload and four downloads with real Ollama. The [recorded run](docs/local-team-run.json) finished in 821.94 seconds with **Needs review**. See [validation notes](docs/VALIDATION.md#local-team-trial) for the failed first attempt and subsequent fixes. The final suite passed 176 backend and nine frontend tests, lint and build.
- [ ] Repeat the live trial after the final revision and quality checks. Compare at least three ideas with and without notes. Track loss of relevant quotes, review quality, unchanged drafts, per-stage time and full completion rates. Preserve every requested role and debate round when optimizing.
- [ ] Check that each pilot specifies a metric, time window and rejection threshold. Have a reviewer compare raw ratings to actual evidence, check omitted costs and examine whether an accepted revision invalidates downstream work. Compare a second installed model as judge before claiming independent evaluation.
- [ ] Complete Phase 6A in order, then test the entire browser journey on desktop and mobile with reduced motion enabled.

## How to work through the plan

1. Pick the first incomplete phase. Read its exit check before starting. Keep changes scoped to that phase and preserve unrelated work.
2. Reproduce each reported defect with a small test or trace. If it already passes, record the evidence and retain regression coverage. Mark an item inapplicable only with a reason.
3. For each change, run focused tests, then the relevant integration or browser journey. Use isolated test data. Keep original runs, historical benchmarks and user files intact.
4. Record the revision, environment, commands, results, remaining risks and evidence links in the phase log below. Redact credentials and private ideas. Tick the phase only after its exit check passes.
5. Record progress at each boundary. The current request covers all phases. Leave dependent checks open when blocked. Revisit earlier checks after changes to shared contracts.

| Done | Phase | Dependency | Deliverable |
|---|---|---|---|
| [ ] | 1. Baseline and claims | None | Reproducible starting measurements |
| [x] | 2. Run correctness | 1 | Trustworthy status, events and errors |
| [ ] | 3. Recovery and persistence | 2 | Restart-safe runs and approvals |
| [ ] | 4. Research and evidence | 3 | Traceable, auditable claims |
| [ ] | 5. Agent quality and speed | 4 | Measured execution profiles |
| [ ] | 6. Founder experience | 5 | Simple, accessible end-to-end workflow |
| [ ] | 7. Evaluation and release testing | 6 | Reproducible comparisons and quality checks |
| [ ] | 8. Deployment and portfolio | 7 | Public demo, documentation and verified claims |
| [ ] | 9. Optional expansion | 8 | Validated follow-up features |

Phases 1–8 define the proposed first release. Phase 9 is optional. The sequence follows dependencies, with no fixed delivery dates. Keep FastAPI, LangGraph, React and TypeScript. Introduce infrastructure only where a recovery or load test justifies it.

## Defect register

“Observed” refers to source inspection or historical records. User-visible effects still need regression tests. IDs follow the original audit. The earlier plan's P1–P6 were historical issue labels, separate from priority.

| ID | Observed problem | Reproduction and expected result | Phase |
|---|---|---|---|
| BUG-01 | Offline constants appear in empirical README claims and the report template asserts real measurements | Generate offline and live reports separately. Each states its actual mode and only live evidence supports performance claims | 1, 7 |
| BUG-02 | A URL prefix can earn verified status, even for an assumption. Audit coverage is narrower than the headline | Use an unrelated URL, unsupported figure, assumption with URL and missing cost. None becomes verified by default | 4 |
| BUG-03 | Local historical records contain failures, unfinished states and missing end times. Cause unknown | Reconcile records against logs and schema versions. Every new terminal run has an end time and outcome | 1–3 |
| BUG-04 | Recovered approval manually invokes selected nodes, skipping normal reviews, retries and debate | Compare deterministic uninterrupted and restarted stage traces with identical approval edits | 3 |
| BUG-05 | Graph and worker both emit completion, one before final persistence | Delay the commit. No early success, one visible terminal event and immediately readable outputs | 2 |
| BUG-06 | Exhausted retry count can flag an eventual pass | With threshold 8 and two retries, 5 → 7 → 9 passes and 5 → 7 → 7 needs review | 2 |
| BUG-07 | No-debate mode changes retry policy too. Judge settings may reuse the generator | Compare resolved configurations, hold retries fixed and record actual independent judge identity | 1, 7 |
| BUG-08 | Cancellation emits failure and the client displays a failure alert | Cancel queued, running and paused jobs. UI, API and history agree on cancelled without an error toast | 2, 3 |

## Phase 1 — Establish the baseline and correct claims

**Review areas.** Inspect [README](README.md), [evaluation runner](eval/run_ablation.py), [judge](eval/score.py), [reports](eval/results/), [worker](backend/app/worker.py) and [CI](.github/workflows/ci.yml).

- [x] **1.1 Inventory the actual revision.** Record tracked, modified and untracked inputs needed for a clean checkout. Check migration order, frontend imports, prompt paths, sample exports, test paths and setup commands. Identify missing dependencies before benchmarking.
- [x] **1.2 Address BUG-01 immediately.** Label simulations in summaries, tables, generated reports and résumé examples. Remove unsupported lift, win-rate, latency, cost, human validation and “100% passing” claims. Reconcile legacy report links, React 18 badge versus React 19 dependency, and Mermaid validation claims.
- [x] **1.3 Protect experiment records.** Separate offline fixtures from timestamped live runs and blinded human reviews. Preserve historical artifacts with provenance. Prevent offline execution from overwriting published live reports. Check whether the scoring key was visible to reviewers.
- [x] **1.4 Investigate BUG-03 read-only.** The audit snapshot contained 22 runs, with 1 completed, 9 failed, 6 cancelled, 4 running and 2 queued. All lacked completion times. Group by revision, provider, error and last stage where possible. Mark unavailable details unknown. Do not infer a present failure rate or invent timestamps.
- [x] **1.5 Establish a small repeatable workload.** Use the three ideas in [examples](examples/) plus one vague and one weak idea. Lock inputs, model versions, options, hardware, search snapshot and cache state. Run existing backend tests, frontend lint/build and a manual launch → report → export journey. Keep offline and paid live runs separate.
- [ ] **1.6 Capture timing and quality.** Measure queue wait, search time, first useful content, per-stage generation, validation, repairs, retries, debate, export, total time and human pause time separately. Record tokens, model switches, actual or estimated cost, cache hits, final state and failure class. Unknown usage remains unknown.
- [x] **1.7 Recheck historical local-model failures.** Earlier notes report a 60-second timeout for Market Analyst, Tech Architect, Pitch Writer, Debate and Single Agent on qwen2.5-coder:1.5b. Product Manager, CEO Critic and Fact Check passed. Repeat all eight individually on that model, qwen3:4b and an available cloud model. Record unavailable profiles explicitly. Confirm the diagnostic harness exists before referencing it.

**Remaining measurement work** — Reconcile dependency ranges in an isolated environment. Record queue, live search, first rendered result, human pause, retry, cache and complete workflow timings when a live run succeeds. Keep these separate from replay results.

**Exit check** — A clean reader can identify simulated data, reproduce the baseline procedure, inspect a sanitized run trace and see which defects still reproduce. Log unavailable live measurements as blockers to performance claims.

## Phase 2 — Make run outcomes reliable

**Work areas** — [workflow](backend/app/graph/workflow.py), [worker](backend/app/worker.py), [routes](backend/app/api/routes.py), [WebSocket](backend/app/api/websocket.py), [studio](frontend/src/components/VentureStudio.tsx), [API client](frontend/src/services/api.ts).

- [x] **2.1 Define the lifecycle.** Map queued, running, awaiting approval, completed, needs review, budget exceeded, cancelled and failed across database, schema, API, WebSocket, history and exports. Document allowed transitions, partial output rules and which states are terminal. Keep previous records readable.
- [x] **2.2 Fix BUG-05.** Give the persistence layer sole responsibility for publishing terminal outcomes. Store final outputs, scores, counters, status and timestamp atomically. Publish after commit with run ID and monotonic event ID. Dedupe replay on the client. Simulate failed commits and duplicate delivery.
- [x] **2.3 Fix BUG-06.** Evaluate the last accepted score per stage, unresolved review flags and missing required deliverables. Preserve cancellation and budget precedence. Test threshold equality, last-attempt pass, exhausted failure, zero retries and disabled review.
- [x] **2.4 Fix BUG-08.** Make cancellation idempotent. Stop new work, preserve finished sections and distinguish cancellation from rejection, timeout and provider failure. Test double cancel and completion racing with cancel.
- [x] **2.5 Standardize errors.** Include safe error code, affected stage, retryability, request ID and suggested user action. Handle empty HTTP exception messages, malformed output, missing model, provider outage, throttling, expired login and budget exhaustion. Replace silent catches on user actions with a visible recovery path.
- [x] **2.6 Correct synchronization.** Use WebSocket as the primary path. Replace unconditional 3.5-second run polling with bounded fallback after disconnect or stale heartbeat. Reconnect with backoff, reconcile missed events and stop polling on terminal state. Prevent stale responses from replacing another selected run. Handle refresh, deep links and multiple tabs.
- [x] **2.7 Verify launch readiness.** Health flags already exist. Distinguish configured from reachable providers, especially Ollama currently listed unconditionally. Verify production sign-in before Run or Sync Models, preserve the idea through login and expose only safe capability information.

**Exit check** — [Integration tests](tests/integration/) cover every terminal state and the register cases for BUG-05, BUG-06 and BUG-08. Reconnect and refresh show the same report as a fresh API read. No duplicate notices or false successes.

## Phase 3 — Preserve work through interruption

**Work areas** — [database models](backend/app/models/db.py), [migrations](backend/alembic/versions/), [worker](backend/app/worker.py), [workflow](backend/app/graph/workflow.py), [Compose](docker-compose.yml).

- [x] **3.1 Map authoritative state.** Inventory in-memory run stores, active tasks, approval records and workflow instances. Define durable ownership for inputs, options, model, graph version, checkpoints, outputs, evidence, scores, debate, budgets and events.
- [x] **3.2 Design migration and rollback.** Keep SQLite for local development and exercise PostgreSQL for deployment. Test forward migration, restore and compatibility on isolated copies. Preserve unknown historical values. Require a backup before changing real data.
- [x] **3.3 Fix BUG-04.** Persist LangGraph checkpoints keyed by run and owner. Resume through the same graph with saved settings, prior token and cost totals, retry counts and edited product requirements. Remove divergent manual recovery once parity tests pass.
- [ ] **3.4 Recover stranded jobs.** Test current execution against restart and multi-worker requirements. Use durable dispatch with worker leases, heartbeats, limited retries and idempotency keys. Evaluate Redis-backed workers with database reconciliation. Prevent the same job, approval or export from being applied twice.
- [ ] **3.5 Keep partial results.** Save validated sections after each stage. On pitch or debate timeout, retain market, product and architecture results with an incomplete label. Offer retry from the failed stage. Invalidate dependent sections when upstream inputs change.
- [ ] **3.6 Verify isolation and limits.** Check owner access on every read, event stream, approval, resume, cancellation, rerun and download. Enforce budgets across retries and restarts. Do not repeat ambiguous billable calls automatically without reconciliation.
- [ ] **3.7 Run recovery drills.** Stop a worker during research, approval and final persistence. Restart the API independently. Simulate unavailable Redis and database writes. Verify rejection, repeated approval and cancellation while offline.

**Exit check** — With deterministic inputs, resumed and uninterrupted runs have matching stage order, outputs and accounting. Every interrupted job resumes or ends with an actionable persisted state. No cross-user reads, duplicate completion or lost validated section.

## Phase 4 — Make research traceable and calculations inspectable

**Work areas** — [market analyst](backend/app/agents/market_analyst.py), [search](backend/app/tools/search.py), [competitors](backend/app/tools/competitor_lookup.py), [fact check](backend/app/graph/fact_check.py), [schemas](backend/app/models/schemas.py), [exporters](backend/app/exporters/).

- [ ] **4.1 Structure intake.** Extract industry, geography, target customer, problem, business model, constraints and unknowns. Show editable interpretations before expensive research. Ask only questions that materially change the analysis.
- [ ] **4.2 Plan focused queries.** Separate buyer population, adoption, willingness to pay, competitor alternatives, official pricing, customer complaints, operational cost, risks and contrary evidence. Use the dental receptionist example to test local geography, currency and language relevance.
- [ ] **4.3 Improve retrieval.** Run independent market and competitor lookups concurrently within provider limits. Verify existing Tavily, DDGS and HTML fallback paths under empty, throttled and unavailable responses. Bound retries and overall search time. Remove synthetic fallback snippets from evidence and return a clear insufficient-evidence result.
- [ ] **4.4 Verify page extraction.** Check the existing excerpt helper is actually used beyond 200-character snippets. Validate external destinations and redirects, apply size, type and timeout limits, respect access restrictions and treat page text as untrusted data. Keep discovery snippets distinct from inspected sources.
- [ ] **4.5 Build an evidence record.** Store claim ID, text, normalized value, unit, geography, period, URL, publisher, title, supporting excerpt, publication date, retrieval time, retrieval method and confidence rationale. Link derived values to their input IDs. Preserve unknown dates.
- [ ] **4.6 Rank and reconcile.** Prefer official datasets for population, company pages for pricing and independent reviews for customer pain. Deduplicate syndicated content. Score recency, independence and relevance. Seek independent corroboration for material figures and show unresolved ranges or conflicts.
- [ ] **4.7 Fix BUG-02.** Classify claims as verified, partially supported, assumption, contradicted or unverified. Require actual support for the value, scope, unit and period. A URL alone never verifies a figure. Mark derived estimates and assumptions explicitly even when some inputs have citations.
- [ ] **4.8 Expand audit coverage.** Check competitor claims, pricing, operating costs, product text, verdict and pitch as well as market size. Recheck after debate, edits or regeneration. Show audited and total claim counts. Missing architecture data cannot become a verified zero-dollar estimate.
- [x] **4.9 Calculate market size deterministically.** Define total addressable market as eligible customers × annual spend, then apply reachable and realistically obtainable shares with explicit denominators. Validate units, currencies, time periods and SOM ≤ SAM ≤ TAM. Test 100,000 × INR 24,000 × 30% × 2% = INR 14.4 million obtainable annually. Label inputs hypothetical.
- [ ] **4.10 Produce competitor intelligence.** Separate direct competitors, indirect alternatives and current manual workflows. Include official site, audience, prices, features, strengths, weaknesses, complaints, differentiation and citations. Return fewer entries when evidence is thin.
- [ ] **4.11 Validate consistency.** Build replay fixtures for unrelated pages, misleading snippets, broken URLs, contradictory reports, duplicated publishers, stale prices, missing values and offline mode. Compare evidence IDs and labels across API, UI, PDF, Markdown, CSV and pitch slides.

**Exit check** — A reviewer can trace every material figure in a sample report to supporting text, a calculation or an explicit uncertainty label. All BUG-02 cases pass. A search outage yields no fabricated evidence.

## Phase 5 — Improve agent quality, latency and cost

**Work areas** — [LLM adapter](backend/app/agents/llm.py), [agents](backend/app/agents/), [debate](backend/app/graph/debate.py), [workflow](backend/app/graph/workflow.py), [prompts](prompts/), [model catalog](backend/app/services/model_catalog.py).

| Proposed profile | Output | Review policy | Initial cloud median goal |
|---|---|---|---|
| Quick Scan | Opportunity, basic competitors, risks, next step | Basic evidence checks, no debate | ≤20 s |
| Standard, default | Market research, product scope, architecture and original pitch | Four reviews and peer debate when enabled | Rebaseline after complete local runs |
| Deep Research | Extended corroboration, pricing, financial scenarios and pitch | Full review and bounded debate | ≤180 s |

Keep these user presets separate from controlled experiment modes. Set local expectations from measurements. Show expected duration and cost only when a comparable baseline exists.

- [ ] **5.1 Profile the critical path.** Use Phase 1 traces to separate model loading, generation, serial dependencies, search, repairs and export. Repeat cold and warm runs. Optimize one variable at a time and compare quality as well as speed.
- [ ] **5.2 Tune small-model output.** Verify existing Ollama context, prediction and keep-alive settings against both local profiles. Set bounded provider and stage timeouts. Use field-level repair prompts and limited retries. Recheck the current three-competitor minimum and slide count constraints. Never pad missing research to satisfy a schema.
- [ ] **5.3 Reduce prompt and output size.** Pass relevant structured summaries and evidence IDs. Split long architecture and pitch generation into validated sections where beneficial. Benchmark the single-agent baseline separately and disclose any changes to its call count.
- [ ] **5.4 Route models deliberately.** Use smaller models for extraction when accuracy holds. Precheck credentials and availability, cap fallback attempts and record switches. Respect provider preferences and local-only privacy. Do not silently send private ideas to cloud providers.
- [ ] **5.5 Improve specialist outputs.** Product Manager ranks pain points and MVP features. Architect compares alternatives against workload and budget using dated catalog prices. Critic supplies actionable defects. Pitch Writer preserves verified facts and generates slides on demand outside Deep Research.
- [ ] **5.6 Run the requested debate.** Standard and Deep with debate enabled must execute a full round, even after a strong architecture review. Each peer challenges one decision, each author accepts with an edit or declines with reasons, then a judge resolves or records outstanding issues. Preserve explicit no-debate and zero-round selections. Check budget before each batch and avoid repeating inconclusive rounds.
- [ ] **5.7 Verify debate changes.** Merge accepted structured changes into the report, retain before/after fields and rationale, revalidate affected sections and show unresolved objections. Skip redundant reviews only when quality checks pass. Keep experimental retry controls independent.
- [ ] **5.8 Improve caching.** Include normalized query, provider, result count, locale, filters and freshness in search keys. Include model, prompt, schema, upstream input versions and owner scope for generated content. Test expiration, edits, cache isolation and outage recovery. Never cache fabricated or failed results as valid.
- [ ] **5.9 Stream useful progress.** Publish validated market results before later agents finish. Show stage changes and real source counts. Measure time to first useful content separately from the first spinner. Bound export latency and avoid loading diagrams until needed.
- [ ] **5.10 Compare profiles.** Repeat the original workload. Report median and p95 latency, cost per successful run, repair rate, cache hits, token use and evidence accuracy by provider. Revisit the prior goals of eight passing components and under 45 seconds per local component or 15 seconds per cloud component as separate diagnostic targets.

**Exit check** — Publish a before/after table with actual sample counts, comparable configurations and quality trade-offs. Show that each preset honors its budget and produces the promised sections. Record missed targets and remaining bottlenecks.

## Phase 6 — Simplify the founder experience

**Work areas** — [App](frontend/src/App.tsx), [landing page](frontend/src/components/LandingPage.tsx), [studio](frontend/src/components/VentureStudio.tsx), [studio views](frontend/src/components/studio/), [sample](frontend/src/fixtures/sampleRun.ts), [services](frontend/src/services/).

- [ ] **6.1 Separate responsibilities.** Isolate run lifecycle, WebSocket synchronization, history, approvals, model settings, exports and error handling from presentation. Add component tests around each transition before extracting it.
- [ ] **6.2 Simplify entry.** Use one idea field, one Analyze action, three editable examples and a guest sample report clearly marked as a sample. Wire the currently disconnected sample and rerun handlers. Verify guest preview does not start a paid job. Keep drafts private and recoverable through sign-in.
- [ ] **6.3 Simplify controls.** Default to Standard. Put provider, model, retry thresholds, debate rounds and approval controls in advanced settings. Explain missing providers, estimates, data destination and limitations before submission. Support a useful path for vague ideas.
- [ ] **6.4 Design running and recovery states.** Show completed sections, current task, remaining milestones, cancel, review and retry actions. Preserve edits at approval. Display partial results, missing evidence, expired session and disconnected status distinctly. Confirm rerun scope and cost before repeating paid work.
- [ ] **6.5 Lead with the decision.** Show a recommendation, reasons, biggest uncertainties, confidence and next three actions. Use a documented rubric for opportunity, pain, competition, feasibility, monetization and differentiation. Keep evidence confidence separate. Avoid implied probabilities of startup success.
- [ ] **6.6 Organize navigation.** Overview, Market, Product, Technology, Business, Sources and Activity. Explain TAM, SAM, SOM and product terminology in context. Keep agent traces, token totals, costs, debate changes and model switches in Activity.
- [ ] **6.7 Make evidence interactive.** Link figures to excerpts, dates and source pages. Add competitor comparisons, editable market inputs, reset and recalculation. Mark stale dependent conclusions after edits. Surface contradictory sources and missing evidence prominently.
- [x] **6.8 Add financial feasibility and founder actions.** Calculate monthly and annual recurring revenue, acquisition cost, lifetime value, gross margin, break-even and runway from editable assumptions. Define formulas, units and handling for zero churn, zero customers and nonpositive burn. Provide a 30-day plan covering interviews, pricing, prototype and pilot with measurable decision criteria.
- [ ] **6.9 Finish history and exports.** Autosave drafts with user isolation. Support search, rename, duplicate, rerun, compare and export by section or complete report. Check PDF layout, Markdown links, CSV values, slide overflow, diagrams, Unicode and citations. Provide visible feedback for failed copy and download actions.
- [ ] **6.10 Validate simplicity.** Test phone, tablet, laptop and desktop layouts, keyboard-only navigation, focus restoration, contrast, screen reader labels, reduced motion, loading and empty states. Ask five first-time users to explain the product after ten seconds, open a sample, find evidence and export without coaching. Record blockers and repeat after fixes.

**Exit check** — A guest can open a sample in one action. A signed-in user can submit, review, refresh, inspect a source, change an assumption and export without losing work. Capture browser results and resolve critical accessibility or navigation failures.

## Phase 6A — Simplify the interface and motion

The founder should be able to describe the problem, start one run, inspect the evidence behind a decision and export the result. Keep technical logs and scoring details available on demand. Complete each step before moving to the next.

### A1 · Start with one decision

- [ ] Keep a single idea field, one primary **Analyze idea** button and an **Explore sample** link. Offer three editable examples below the field. Use short inline errors and preserve drafts through errors and sign-in.
- [ ] Default to Standard and web search off. Show the chosen model, data destination and source count before submission. Keep provider keys, score threshold, debate settings and human approval inside **Advanced**. Explain Quick in one sentence so users understand it omits the full team.
- [ ] Make the optional source drawer support paste, remove, duplicate-link warnings and character counts. Distinguish sources the founder supplied from pages the app inspected. Never display an automatic verification badge for a note.
- [ ] **Exit check** · Start a local Standard run from the landing page without opening settings. A missing model should offer a clear recovery path without losing the idea.

### A2 · Show real progress

- [ ] Replace the overlapping diagrams and progress panels with one compact timeline showing the active task, last saved output and next step. Collapse finished stages on phones. Retain cancel and approval actions in view.
- [ ] Distinguish reading sources, drafting, critic review, revision, debate, pitch and claim audit. Show a retry as a new attempt. Show skipped work only when the run settings or recorded state confirm it. Keep elapsed time separate from model estimates.
- [ ] **Exit check** · Replay Quick, full team, no-debate, reconnection, approval, failed and cancelled fixtures. Check the timeline against persisted events after refresh. Empty runs must have no scores or fake progress.

### A3 · Lead with a usable decision

- [ ] Put buyer hypothesis, strongest objection, evidence gaps and first experiment together. Group the rest under **Report**, **Sources** and **Activity**. Open section details inline and preserve scroll position.
- [ ] Put each claim next to its excerpt, source type, date if known and verification status. Show accepted revisions as before and after, rejected proposals with reasons, and outstanding objections above the export button. Keep the latest critic finding visible and prior versions expandable.
- [ ] **Exit check** · Reach the source of a figure or an explicit unknown in two interactions from the overview. Download the reviewed report from the same screen.

### A4 · Use motion only to communicate state

- [ ] Use a 120 ms fade for button feedback, a 180 ms fade and 4 px movement for a new saved section, and a 200 ms drawer transition. Animate opacity and transforms only. Avoid looping decorative effects, simulated typing, staged delays and synthetic progress percentages.
- [ ] Respect reduced motion with immediate state changes. Keep text and icons meaningful without color. Announce stage changes once through a polite live region. Restore keyboard focus when closing drawers. Never move focus on background updates.
- [ ] **Exit check** · Test at 390, 768, 1024 and 1440 px, at 200% zoom and with reduced motion enabled. Check long titles and URLs, focus order, contrast and screen reader announcements. Keep layout stable during streamed updates.

### A5 · Validate simplicity before release

- [ ] Add local browser tests for launch, sample, approval, reconnect, review, source inspection and all four downloads. Record initial bundle size separately from lazy diagram imports and measure interaction latency during generation.
- [ ] Ask five first-time users to explain the product after ten seconds, start a run, locate a weak claim, explain a debate change and export without hints. Record completion, time, errors and requests for help. Aim for at least four of five completing each task independently. Fix blockers and repeat. Do not count scripted tests as human results.

## Phase 7 — Evaluate the system and test release candidates

**Work areas** — [evaluation](eval/), [tests](tests/), [frontend scripts](frontend/package.json), [CI](.github/workflows/ci.yml).

### Experiment design

- [x] **7.1 Freeze the dataset.** Use at least 30 ideas, five each across B2B SaaS, healthcare, fintech, education, consumer products and deliberately weak or ambiguous ideas. Keep tuning examples separate. Include different geographies and evidence availability. Record dataset version and expected pitfalls.
- [ ] **7.2 Fix BUG-07.** Compare single agent, multiple agents without review, multiple agents with review, and multiple agents with identical review plus debate. For the debate pair, hold model, prompts outside debate, retry rules, evidence snapshot, sampling and output requirements constant. Assert resolved settings in tests. Include a separate matched-budget comparison.
- [ ] **7.3 Isolate retrieval quality.** Replay frozen evidence for agent comparisons and run a separate live-search evaluation. Randomize configuration order. Predefine repeated trials, spending cap, stopping rules and treatment of failures. One pass across four arms and 30 ideas means 120 generation runs before repeats and judging.
- [ ] **7.4 Separate judgment from generation.** Configure generator and judge independently. Log actual model IDs and fallback changes. Flag same-model judgments. Blind output order and model identity. Collect independent human scores for at least 15 paired examples, keep answer keys separate, record disagreements and preserve raw anonymized ratings.
- [x] **7.5 Freeze the rubric before scoring.** Weight factual accuracy 25%, evidence quality 20%, feasibility 15%, consistency 15%, specificity 10%, risk identification 10% and actionability 5%. Define anchored scores and version the rubric. Keep earlier five-dimension results separate.
- [ ] **7.6 Publish auditable results.** Save sanitized inputs, outputs, citations, timing, costs, judge responses, human ratings and failure reasons. Report paired differences, variation, uncertainty, ties, sample counts, schema failures, supported claim rate and quality per dollar. Report failed runs separately and disclose exclusions. Rebuild summaries from raw records.

### Automated and manual test matrix

| Done | Layer | Required scenarios |
|---|---|---|
| [ ] | Backend unit / Pytest | Graph routing, score boundaries, schema repair, source classification, arithmetic, budget and cache invalidation |
| [ ] | API / HTTPX | Valid and incomplete ideas, authentication, ownership, approval edits, cancellation, retries, history, pagination and all exports |
| [ ] | Frontend / Vitest | Sample, presets, forms, state transitions, stale events, loading, errors, source links, calculations and export controls |
| [ ] | Browser / Playwright | Guest preview, login, live progress, refresh, disconnect, approval, rerun, partial results, downloads and mobile navigation |
| [ ] | Accessibility / axe plus manual checks | Focus order, keyboard access, semantic headings, contrast, error announcements and zoom |
| [ ] | Failure and recovery | Search outage, provider timeout, rate limit, invalid JSON, token cap, database interruption, worker restart, repeated events and queue recovery |
| [ ] | Load / Locust or k6 | Isolated environment with stubbed providers first. Compare 1, 5 and 10 concurrent users, queue delay, p95, memory, connection count and cross-user isolation |
| [ ] | CI | Backend tests, migrations, frontend lint, typecheck, build, component tests, browser smoke and offline evaluation. Separate opt-in live benchmarks with spending limits |

### Proposed acceptance targets

Targets are goals, never measured results. Set sample sizes and environment before testing. Report local and cloud data separately. Mark small samples inconclusive where appropriate.

| Measure | Definition | Target |
|---|---|---|
| Successful valid runs | Complete promised sections / eligible valid submissions. Report user cancellations, deliberate fault tests and partial outcomes separately | ≥95% |
| Unsupported factual claims | Unsupported or contradicted claims presented as facts / audited factual claims, independently checked | <5% |
| Figure traceability | Material figures with evidence, reproducible derivation or explicit assumption / all material figures | 100% |
| Cloud median | Submission to available persisted report, with human wait reported separately | Quick ≤20 s, Standard ≤60 s, Deep ≤180 s |
| First useful content | Submission to first substantive user-visible result, cloud median | ≤5 s |
| Recovery and critical journeys | Passed predefined scenarios / scenarios executed | 100%, no skipped critical cases |
| Critical backend coverage | Line coverage for declared workflow, worker, evidence and lifecycle modules | ≥85%, plus critical branch scenarios |
| Benchmark breadth | Distinct live ideas and human-reviewed pairs | ≥30 ideas and ≥15 pairs |
| Critical defects | Open blockers affecting data, access, evidence integrity or core user journeys | 0 |

- [ ] **7.7 Review misses.** Document actual versus target, sample size, failed cases, likely cause, owner and retest date. Return correctness defects to their owning phase. Publish limitations for performance misses and avoid unsupported claims.

**Exit check** — Reproduce a live summary from saved records, verify offline output cannot be mistaken for live output, and attach the integration, browser, accessibility and recovery reports. Do not claim gains unless the comparison supports them.

## Phase 8 — Secure, deploy and present the project

**Work areas** — [security](backend/app/core/security.py), [API](backend/app/api/), [deployment](docker-compose.yml), [security guide](SECURITY.md), [documentation](README.md).

### Defensive review before public access

- [ ] **8.1 Identity and privacy.** Verify session expiry, logout, cookie settings, origin restrictions, appropriate request protections and tenant isolation for all routes, WebSockets and files. Test with two isolated accounts. Document idea retention, deletion, draft cleanup and external model processing.
- [ ] **8.2 Secrets and spend.** Keep keys server-side, redact logs and traces, inspect example configuration, limit requests, concurrency and daily spend, cap per-run generation and restrict guest access to curated samples.
- [ ] **8.3 Untrusted content.** Review external fetch restrictions, retrieved-text isolation, safe link handling, Markdown and Mermaid rendering, CSV formula handling, file names and download scope. Verify with controlled test fixtures. Review dependency findings and resolve critical issues.
- [ ] **8.4 Operational safety.** Verify production database migrations and backup restoration, queue health, storage isolation, TLS, readiness checks, structured logs, tracing and alerts for queue age, failure spikes, latency and budget. Document incident response and rollback.

### Deployment and portfolio

- [ ] **8.5 Rehearse a fresh install.** Verify a documented one-command local startup with example configuration, sample access without paid keys, optional Ollama setup and cloud instructions. Exercise PostgreSQL and Redis together in staging. Confirm all required untracked source files and migrations are included before release.
- [ ] **8.6 Release deliberately.** Verify staging with a clean browser and second account. Record the release revision, deployment cost, rollback procedure and monitoring owner. Obtain hosting and spending approval before public deployment. Smoke-test guest sample, sign-in, generation and export after release.
- [ ] **8.7 Rewrite the portfolio README.** Lead with the founder problem, screenshot, short demo and quick start. Include architecture and workflow diagrams, evidence example, measured results with methodology links, local versus cloud trade-offs, limitations, privacy and troubleshooting. Align badges, paths and setup instructions with the released revision.
- [ ] **8.8 Prepare interview material.** Record a two-minute demo from idea through evidence, debate changes and export. Publish sanitized sample reports. Explain why multiple agents help or fail, how recovery works, what costs the most and what changed after measurement. Link every numerical résumé bullet to a reproducible report.

**Exit check** — A reviewer can try a sample without credentials, reproduce setup, inspect evidence and verify résumé claims. No critical access, privacy, data-loss or correctness issue remains open. If deployment is deferred, mark the public demo pending.

## Phase 9 — Optional expansion after the first release

- [ ] **9.1 Report questions.** Answer from the selected report with citation links, owner isolation and an explicit unknown response when evidence is missing.
- [ ] **9.2 Version history.** Extend side-by-side idea comparison with version snapshots, changed assumptions, evidence differences and rollback.
- [ ] **9.3 Team collaboration.** Validate demand before adding role-based sharing, comments, review history and revocation.
- [ ] **9.4 Additional agents.** Require a demonstrated gap and a controlled quality, latency and cost comparison before adding another specialist or infrastructure dependency.

**Exit check** — Each selected extension solves a documented user problem and passes the same privacy, cost and regression checks. Declined ideas can remain in the backlog.

## Phase completion log

Replace “Pending” with a dated entry including revision, environment, tests, results, links and remaining risks. Keep the top checklist aligned with this log.

| Phase | Evidence and outcome | Open risk or next action |
|---|---|---|
| 1 | 2026-12-20 · 5d605b8 plus working changes · [Baseline, commands and trace](docs/BASELINE.md) · 103 tests passed, build passed, 8 lint warnings, browser fixture and 12 replay exports checked | Clean installs and local Quick measurements recorded below. Cloud and full live profiles pending |
| 2 | 2026-12-21 · 5d605b8 plus working changes · [Lifecycle and tests](docs/RUN_LIFECYCLE.md) · 126 backend and 3 socket tests passed, lint clean, production build passed, browser cancellation and refresh verified with fixtures | Verify deployment auth and multi-worker behavior separately. Next implement durable recovery in Phase 3 |
| 3 | SQLite checkpoint migration round trip, fresh workflow after approval, lease expiry, timeout fork, repeated retry and owner denial passed | PostgreSQL restore and SQLite process exits passed. Test independent API processes during inference |
| 4 | Search failures return no invented sources. Deep inspects selected pages. Audit v2 distinguishes matching text from support. 12 replay exports passed. | Full scope, conflict and recency analysis, live provider and file layout checks pending |
| 5 | Quick skips expensive downstream calls. Standard now runs the selected debate even after a passing review. Local fallback regression and cache identity covered. Diagrams load on demand. | Quick and offline Standard timed. Deep timeouts, model review calibration and controlled quality comparisons remain open |
| 6 | Guest preview, profile defaults and calculator checked in browser. Six frontend tests passed. Added retry, comparison, founder actions and scenario controls. | Four browser widths and focus return checked. Screen reader, user study and authenticated browser coverage pending |
| 7 | [30 ideas](eval/holdout-v1.jsonl), four randomized arms with matched review retries, independent judge controls, [rubric](docs/VALIDATION.md). 120 simulated cases exercised. | Nonempty frozen evidence, matched budgets, blinded ratings, live trials and measured effects pending |
| 8 | [README](README.md), [validation guide](docs/VALIDATION.md), CI checks, Compose configuration and interview script updated | Clean install and two-account Docker rehearsal passed. Verify monitoring, recording and authorized release |
| 9 | Scoped citation lookup and two-run comparison implemented | Version rollback and broader report questions remain open. Sharing and extra specialists require demand and benefit evidence |

### Local implementation checklist · 21 December 2026

- [x] Preserve the original failure and create an idempotent retry child. Verify a second owner cannot retry it.
- [x] Remove invented amounts and synthetic search signals. Default web search off and distinguish page text from snippets.
- [x] Exercise a one-call Quick workflow and the four-arm comparison policy with deterministic tests.
- [x] Verify annual market sizing in INR, nonpositive margins, zero churn and zero burn. Confirm sample access without live inference.
- [x] Run the offline evaluation and document fixture timing separately from performance claims.
### Follow-up verification · 21 December 2026 · 5d605b8 plus working changes

See [commands, results and limitations](docs/VALIDATION.md) for the Windows development snapshot.

- [x] Phase 1 and 5. Instrument queue, first result, search, model, validation, repair, debate and human wait. Save [component failures](docs/local-diagnostics.jsonl) and time offline Quick on one example per model, three trials each. Median 6.678 s for [1.5B](docs/quick-structured.jsonl) and 12.956 s for [4B](docs/quick-native.jsonl).
- [x] Phase 3. Fix PostgreSQL driver selection and missing password column. Test upgrades through 004, rollback to 002, re-upgrade, dump and independent restore. Verify a failed lease write leaves the run queued, four competing claims yield one winner and cache fallback works after authentication failure and Redis shutdown.
- [x] Phase 4. Pass editable intake to specialists. Deduplicate retrieval, test conflicting pages, wrong geography and units, preserve assumptions and refuse invented single-agent sections. Two free [retrieval probes](docs/retrieval-filtered.jsonl) produced zero usable links. Both flagged low confidence.
- [x] Phase 5. Limit offline Quick to a hypothesis, risks and experiment. Validate accepted debate field changes and expose before and after values.
- [x] Phase 6. Group advanced settings, autosave signed-in drafts per session, confirm retries, restore drafts with search off and check guest paths at four widths.
- [x] Phase 7. Add frozen input support, paired analysis, heuristic exclusions and private review keys. Run 120 scripted cases. Keep these separate from research claims.
- [x] Phase 8. Rehearse clean installs and two-account API and WebSocket isolation. Verify 152 backend tests, six frontend tests, lint and build. Large diagram bundles remain.
### Free local follow-up · 21 December 2026

- [x] **Research reliability.** Add up to three user-provided HTTPS notes for Quick and Standard local specialists. Block web search, cloud selection, fallback and false page metadata on this path. Preserve source type, excerpt, publisher and URL. Flag snippets and notes for manual review. Reject invalid cached sources, deduplicate syndicated snippets across queries and avoid repeated empty searches.
- [x] **Full-report latency.** Record the [failed original run](docs/standard-before.jsonl), [first compact run set](docs/standard-local.jsonl) and [shorter reviews](docs/standard-compact.jsonl). On Qwen2.5 Coder 1.5B, one run per example across three examples gave medians of 98.686 s and 73.755 s respectively. All six produced four sections and audits with zero repairs. Local Standard assembles a validation deck from reviewed material and uses a reference architecture. See [scope and exclusions](docs/VALIDATION.md#standard-report-trials).
- [x] **Second model.** [Qwen3 4B](docs/standard-4b.jsonl) produced four sections but exceeded the 180 s deadline during pitch review. Audit missing. Count as a failure. Prefer 1.5B for offline Standard on this machine.
- [x] **Quality controls.** Reject invented slide padding, missing architecture risks and nonnumeric totals. Preserve unknown costs in exports. Treat incomplete debate verdicts as unresolved. All automated reviews returned 8/10 in the six runs. One maintenance draft duplicated a role. Added a subsequent deterministic check that marks repeated roles, metrics, features or risks for human review.
- [x] **Recovery.** Test abrupt child exits after claiming a run, at approval and during final persistence on disposable SQLite. Verify no partial terminal write and no replay of expired claims. Test a 30-second Redis retry cooldown using a fake client.
- [x] **Downloads and tests.** Inspect a synthetic source across Markdown, CSV, PDF text and PowerPoint notes. Recheck 12 fixture downloads. 171 backend tests, six frontend tests, lint and build passed. Large optional diagram bundles remain.
- [ ] **Next free local checks.** Repeat the final version on more ideas with blinded review. Improve discrimination of reviewer scores. Test signed-in browser recovery, live multi-process interruption, Redis restart, Deep latency, export overflow and assistive technology. Prior free search probes found no usable sources. No external queries were made in this local pass.
- [ ] Before external trials, agree on providers, spending ceiling, hosting destination and release authorization. Recruit five first-time users and independent reviewers for at least 15 paired ratings. Keep optional expansion behind the Phase 8 exit.
- [ ] Complete remaining product work and release checks in each phase before marking its overall exit complete.
