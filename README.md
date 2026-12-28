![AI Startup Co-Founder Team](docs/cover.svg)

# AI Startup Co-Founder Team

[![CI](https://github.com/satyamkumar68/AI-Startup-Co-Founder-Team/actions/workflows/ci.yml/badge.svg)](https://github.com/satyamkumar68/AI-Startup-Co-Founder-Team/actions/workflows/ci.yml)

[Try Startup Studio](https://satyam-startup-studio.vercel.app/) · [Local setup](#run-locally-with-inference) · [Architecture](#how-a-run-works) · [Validation](docs/VALIDATION.md) · [Roadmap](plan.md) · [Contributing](CONTRIBUTING.md)

**Try the sample report** to explore all five roles without using a generation. Change customer count and churn in Financials, then export the report as Markdown or a PowerPoint deck. The hosted demo runs a smaller workflow than the local application.

![Hosted Startup Studio workspace](docs/guest-workspace.jpg)


![Startup planning workspace from the local React build](docs/workspace.jpg)

The [public demo](public_demo/) offers a live Quick brief, a five-step LangGraph review and a saved financial example. Try fictional ideas only. The full local studio below adds persistent runs, peer debate and richer exports.

Which assumption should a founder test before building an MVP? This project takes a startup idea, drafts a market assessment and shows the evidence gaps alongside an editable financial scenario. Longer runs add product requirements, technical architecture, a cost estimate and a pitch.

**Try the sample** with Node 24. From the repository root run the following commands, open the Vite URL and select **Explore a sample report**. The dental receptionist example works without login, model keys or a running backend. Its scores and financial figures are illustrative.

```powershell
npm ci --prefix frontend
npm run dev --prefix frontend
```

Expand **Test market size and break-even**. Change price or reach and compare annual revenue with monthly cash burn. Open the 30-day plan to see the next customer experiment. Select **New idea** to choose a research profile.

| Profile | Work performed |
|---|---|
| Quick | With search off, one compact opportunity hypothesis, three risks and a buyer experiment. With search on, a market draft and evidence audit. |
| Standard (default) | Separate local analyst, product manager, architect and pitch writer calls. Four critic gates and a peer debate when enabled. |
| Deep | Uses the full team. In local-only mode it shares Standard’s offline evidence limits. Online retrieval is a separate opt-in configuration. |

## Follow a decision

The [dental receptionist example](examples/01_b2b_saas_dental_receptionist.json) starts with a proposal to handle calls and book appointments. Trace one requirement, calendar integration, from the product brief into the technical plan. Then check whether the pitch acknowledges the integration work.

| Stage | What to inspect |
| --- | --- |
| Market analyst | Which claims have a source? Which are assumptions? |
| Product manager | Which user actions belong in the first release? |
| Technical architect | Which external services could delay delivery? |
| Pitch writer | Does the pitch match the proposed scope? |
| CEO critic | Which outputs need revision or human review? |


## Run locally with inference

Use a separate PowerShell terminal at the repository root. Install Python 3.12 and Ollama first. The model download is optional for the sample and requires disk space. These development settings share one local identity. Keep the API bound to loopback.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt pytest pytest-asyncio
ollama pull qwen2.5-coder:1.5b
$env:ENVIRONMENT = "development"
$env:DATABASE_URL = "sqlite+aiosqlite:///./cofounder-local.db"
$env:DATABASE_SYNC_URL = "sqlite:///./cofounder-local.db"
$env:LLM_PROVIDER = "ollama"
$env:LOCAL_ONLY = "true"
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
$env:MODEL_DEFAULT = "qwen2.5-coder:1.5b"
$env:MODEL_CRITIC = "qwen2.5-coder:1.5b"
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Vite proxies API and WebSocket calls to port 8000. If a model is missing, run `ollama list`, check that Ollama is running on port 11434 and use **Sync models**. If the dashboard is offline, check the backend startup logs and database settings. The [API explorer](http://127.0.0.1:8000/docs) is available when the API runs locally.

For a free local report, select **Standard**, choose `qwen2.5-coder:1.5b` if installed or another local model, and leave web search and the approval pause off. Under **Use your own sources offline**, optionally paste up to three public links with excerpts. The app saves notes with the run, includes them in exports and labels them unverified. It does not fetch them. Leave sensitive data out. Keep debate enabled for peer review. Standard and Deep both generate original architecture and slides locally.

**For the full team**, choose Standard and **Specialists with debate**. Use one round locally. Each role makes its own request to the same Ollama model. The product manager writes user stories and the architect chooses the stack. The critic evaluates evidence, feasibility, specificity and consistency, with one bounded revision per stage. Three agents challenge each other, defend or change their work and send all six messages to a separate judge call. The pitch writer then creates ten slides with its own titles, bullets and notes. Arithmetic, schema validation and the claim audit are deterministic.

To ground the report, add short excerpts from public sources. The analyst reads each note separately. Only relevant, matched quotations can enter the market synthesis. An exact quotation proves text overlap, not the truth of the source. Without local evidence, expect hypotheses and a validation experiment. Check **Activity** for reviewer concerns and the debate transcript. A report can finish with open issues.

To reproduce the isolated integration test, run `python -m eval.local_team` with Ollama running. It uses synthetic notes, creates a temporary SQLite database and exercises the API, worker, storage, debate and four downloads. Allow several minutes on CPU.

For cloud inference in a separate configuration, disable local-only mode and configure an appropriate provider, model and server key in a private environment or enter a supported key in the studio. Cloud inference sends inputs to that provider and may incur charges. Search is separately opt-in and sends the idea and research context to the search provider. DuckDuckGo is the default. Tavily requires `SEARCH_PROVIDER=tavily` and `SEARCH_API_KEY`. Local inference can be slow on CPU. See the [baseline](docs/BASELINE.md) for timeout history.

## How a run works

```mermaid
flowchart LR
    UI[React and TypeScript] -->|HTTP| API[FastAPI]
    API --> SQL[(SQLite or PostgreSQL)]
    API --> W[Async worker]
    W --> G[LangGraph]
    G --> L[Ollama or cloud model]
    G -->|optional| S[Search and evidence]
    W -->|leases and outputs| SQL
    G -->|checkpoints| SQL
    W -->|WebSocket events| UI
    SQL --> X[Markdown, CSV, PDF and PowerPoint]
```

```mermaid
flowchart TD
    Idea --> Market
    Market -->|Quick| Audit
    Market -->|Full| Product
    Product -->|optional approval| Architecture
    Architecture -->|unresolved changes| Debate
    Architecture --> Pitch
    Debate --> Pitch
    Pitch --> Audit
    Audit --> Persist
```

Specialist outputs pass through structured schemas. Reviews can trigger bounded revisions. An approval pause saves graph state. After a restart, the worker loads that state instead of manually selecting downstream agents. A failed stage can create one retry child while the original remains inspectable. See [run lifecycle](docs/RUN_LIFECYCLE.md) and the [recovery and rollback guide](docs/VALIDATION.md).

**Evidence example.** If a retrieved passage contains “$50M” for another region, the audit labels the overlap for manual review. A link alone earns no verification credit. The audit inventories selected numeric claims and assumptions. It cannot establish entailment or resolve conflicting publications. Search failures yield no artificial citations. Inspect the date, publisher and scope yourself. A scenario with 100,000 accounts, INR 24,000 annual spend, 30% reach and 2% adoption produces INR 14.4 million in hypothetical annual revenue. The calculator runs in the browser and leaves saved reports unchanged.

## Repository guide

| Directory | Purpose |
|---|---|
| `backend/app/` | FastAPI routes, agent workflows, storage and report exports |
| `backend/alembic/` | Database migrations |
| `frontend/` | React studio, sample report and browser client tests |
| `prompts/` | Role instructions |
| `tests/` | Python unit and integration tests |
| `eval/` | Evaluation datasets, offline comparisons and local model trials |
| `docs/` | Design decisions, run recovery and benchmark limitations |

## Verification

Run in the configured virtual environment. The following checks use isolated test databases, recorded examples and simulated evaluation data.

```powershell
$env:DATABASE_URL = "sqlite+aiosqlite:///:memory:"
$env:DATABASE_SYNC_URL = "sqlite:///:memory:"
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe -m eval.replay_baseline
.\.venv\Scripts\python.exe -m eval.run_ablation --dataset eval/holdout-v1.jsonl --ideas 30 --offline
npm run lint --prefix frontend
npm run build --prefix frontend
node --test frontend/tests/*.test.mjs
```

One [full local team trial](docs/VALIDATION.md#local-team-trial) took 13 minutes 42 seconds and required review. The latest checks passed 176 backend and nine frontend tests.

Local checks on 21 December 2026 passed 171 backend tests, six frontend tests and 12 replay downloads. The [validation log](docs/VALIDATION.md) explains measurement scope and the four-arm evaluation. The 120 offline cases exercise report generation with scripted values. A disposable PostgreSQL 16 and Redis 7 rehearsal passed migration, restore and two-account isolation checks. For one public dental example, local Quick scans with search off took a median of **6.68 s on Qwen2.5 Coder 1.5B** and **12.96 s on Qwen3 4B** over three trials each. These graph timings exclude storage and UI. The earlier [Standard timings](docs/VALIDATION.md#standard-report-trials) used a template and skipped debate. They do not measure the current team. See the [current plan](plan.md) for test results, limitations and the proposed UI changes.

## Privacy and deployment limits

Ideas, options, graph state, excerpts and reports persist in the database until an operator removes them. There is no automatic retention policy. Search caches can hold results for 24 hours. Provider keys entered in the studio are held in memory and must be supplied again after a restart. Avoid confidential data in demos.

Before hosting, set production authentication and a stable private JWT secret, restrict origins, rehearse migrations and restore, and test tenant separation and spending controls. The disposable database and cache drill still needs to be repeated with the intended deployment configuration. The default dispatcher uses local tasks and SQL reconciliation. Redis availability alone does not provide distributed event delivery. The [implementation plan](plan.md) tracks remaining release requirements.

[MIT license](LICENSE)

## Further reading

[Setup options](docs/walkthrough.md) · [Configuration](docs/configuration.md) · [REST and WebSocket API](docs/api.md) · [Troubleshooting](docs/troubleshooting.md) · [Design decisions](docs/DECISIONS.md) · [License](LICENSE)
