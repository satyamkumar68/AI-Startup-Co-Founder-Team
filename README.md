![AI Startup Co-Founder Team](docs/cover.svg)

Give five AI agents a product idea and follow it from market research to a pitch. A critic reviews the work, and an optional debate lets the agents challenge each other’s assumptions.

[Sample run](examples/01_b2b_saas_dental_receptionist.json) · [Local setup](#run-locally) · [Architecture](docs/architecture.md) · [Evaluation](docs/evaluation.md) · [CI](.github/workflows/ci.yml)

![Startup planning workspace from the local React build](docs/workspace.jpg)

## Follow a decision

The [dental receptionist example](examples/01_b2b_saas_dental_receptionist.json) starts with a proposal to handle calls and book appointments. Trace one requirement, calendar integration, from the product brief into the technical plan. Then check whether the pitch acknowledges the integration work.

| Stage | What to inspect |
| --- | --- |
| Market analyst | Which claims have a source? Which are assumptions? |
| Product manager | Which user actions belong in the first release? |
| Technical architect | Which external services could delay delivery? |
| Pitch writer | Does the pitch match the proposed scope? |
| CEO critic | Which outputs need revision or human review? |

```mermaid
flowchart LR
  I[Idea] --> M[Market] --> P[Product] --> A[Architecture]
  A --> D{Debate?}
  D -->|Yes| R[Peer review] --> W[Pitch]
  D -->|No| W
  W --> C[Critic] --> F[Plan or review]
```

The diagram summarizes the main stages. The [workflow implementation](backend/app/graph/workflow.py) also includes intermediate reviews and retry limits.

## Run locally

Install Python 3.11, Node.js 22.12+ and Ollama. From the repository root, copy `.env.example` to `.env`, choose the Ollama provider and pull the configured model. 

For local inference, override the cloud settings in the copied [.env.example](.env.example). Set all three values together.

```dotenv
LLM_PROVIDER=ollama
MODEL_DEFAULT=qwen2.5-coder:1.5b
MODEL_CRITIC=qwen2.5-coder:1.5b
```

Start Ollama and run these commands in an activated Python virtual environment.

```sh
ollama pull qwen2.5-coder:1.5b
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal run `cd frontend`, `npm ci` and `npm run dev`. Open [the dashboard](http://localhost:5173) and try a fictional idea. Check [API health](http://127.0.0.1:8000/health) if the dashboard cannot connect.

## What the evaluation shows

The [comparison report](eval/results/ABLATION.md) identifies its five-idea run as an **offline simulation**. Use it to inspect the scoring process. Measuring the benefit of debate requires live runs under comparable conditions. Validate generated research before relying on it.

[Setup options](docs/walkthrough.md) · [Configuration](docs/configuration.md) · [REST and WebSocket API](docs/api.md) · [Troubleshooting](docs/troubleshooting.md) · [Design decisions](docs/DECISIONS.md) · [License](LICENSE)
