# Run lifecycle and Phase 2 verification

The run detail endpoint is the source of truth for the studio. Each rerun receives a new ID. Previous records remain readable, including historical records without an end time.

| Status | Meaning | Next state or event |
|---|---|---|
| queued | The request was accepted | running, cancelled or failed |
| running | A worker is executing | awaiting_approval or a terminal outcome |
| awaiting_approval | The founder can approve, edit or reject the PRD | running, cancelled or failed |
| completed | All required sections are present and applicable review gates passed | Terminal, run_completed |
| needs_review | A section is missing, a final score missed its threshold, or debate remains unresolved | Terminal, run_completed |
| budget_exceeded | The budget gate stopped processing | Terminal, run_completed |
| cancelled | The user cancelled or rejected the review | Terminal, run_cancelled |
| failed | An execution error prevented completion | Terminal, run_failed |

## Persistence and delivery

The first terminal transaction wins. The worker updates the database conditionally and commits final output versions, scores, debate, usage and end time together before broadcasting completion. A repeated cancellation returns the same status. Cancellation after a different outcome returns HTTP 409. Failure and cancellation preserve existing sections. The failure object in telemetry contains a safe message, code, stage, retryability and the run ID as a correlation ID. Review rejection has its own cancellation reason.

History uses the stored status. The studio enables report exports when sections exist. Both export routes expose X-Run-Status for partial results. Downloading an artifact does not imply completion. Availability of individual sections depends on the last successful save.

Event IDs increase within a server process, identified by stream_id. The server ignores its own Redis echoes. The studio reconciles with HTTP on connection and disconnection and ignores duplicate IDs and stale run responses. After 20 seconds without activity it sends a ping. A missing pong after 10 seconds triggers reconnect. Retries back off from one to 15 seconds. A terminal snapshot stops the connection. These IDs are ephemeral. Durable replay, multi-worker cancellation and restart recovery remain Phase 3 work.

Health reports configured cloud providers separately from local reachability. Ollama enters providers_ready only when its tags endpoint returns models. Cloud key presence does not guarantee validity or service availability. The studio checks production authentication before launch and forced model refresh, retaining the draft in application state through sign-in.

## Verification on 21 December 2026

Working tree based on 5d605b8, using the [Phase 1 environment](BASELINE.md). No user database migration or live provider generation was performed for this phase.

- Backend suite passed 126 tests. [Lifecycle integration tests](../tests/integration/test_run_lifecycle.py) use isolated SQLite transactions for failed commits, fresh reads, cancellation races and preserved partial results. [API tests](../tests/integration/test_api.py) include review rejection, duplicate cancellation, health readiness and heartbeat responses.
- Three [socket tests](../frontend/tests/runSocket.test.mjs) passed using controlled timers and sockets under Node 24. Lint passed without warnings. TypeScript and Vite built successfully with the existing large-chunk warning.
- Browser checks used the built frontend, real worker and API, SQLite in memory and a simulated workflow on loopback. A cancelled run stayed cancelled after refresh without a failure notification. The completed dental fixture restored market and product sections through its run URL.
- A live Redis cluster, PostgreSQL, real provider credentials and the full production login journey were not exercised. The dependency mismatches recorded in Phase 1 still apply.

### Repeat from the repository root in PowerShell

```powershell
$env:DATABASE_URL = 'sqlite+aiosqlite:///:memory:'
$env:DATABASE_SYNC_URL = 'sqlite:///:memory:'
python -m pytest tests -q --disable-warnings --tb=short
node --test frontend/tests/runSocket.test.mjs
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```
