## 🏗️ System Architecture & Workflow Pipeline

```mermaid
flowchart TD
    User["👤 Founder / Investor Input"] --> Intake["Idea Intake & Security Sanitization<br/>Prompt Injection Neutralization"]
    Intake --> Router{"Run Mode Selector"}

    Router -->|Single Agent| SA["SingleAgent Baseline<br/>1-Pass Venture Synthesis"]

    subgraph Pipeline["Multi-Agent Co-Founder Pipeline"]
        Router -->|Multi Agent| MA["🔍 Market Analyst Agent"]
        MA --> CEO1{"⚖️ CEO Gate 1"}
        CEO1 -->|Pass / Cap| PM["📋 Product Manager Agent"]
        CEO1 -->|Score Below 7.0| MA

        PM --> CEO2{"⚖️ CEO Gate 2"}
        CEO2 -->|Pass| HITL{"🧑‍💼 Human-in-the-Loop Review<br/>Interrupt Checkpoint"}
        CEO2 -->|Score Below 7.0| PM

        HITL -->|Approved / Edited PRD| TA["🏛️ Tech Architect Agent"]
        TA --> CEO3{"⚖️ CEO Gate 3"}
        CEO3 -->|Pass| DebateRouter{"Debate Check"}
        CEO3 -->|Score Below 7.0| TA

        DebateRouter -->|With Debate| Debate["⚔️ Peer Debate Protocol<br/>Round 1: Critiques → Round 2: Rebuttals"]
        DebateRouter -->|No Debate| PW["🎯 Pitch Writer Agent<br/>10-12 Slides + Speaker Notes"]
        Debate --> PW
        PW --> FinalCEO{"⚖️ Final CEO Review"}
    end

    SA --> FactCheck["🔎 FactCheck & Grounding Verification<br/>Pinned Cloud Pricing + Citation Audit"]
    FinalCEO --> FactCheck
    FactCheck --> Finalize["🏁 Finalize & Telemetry Accumulator<br/>Latency, Cost USD, Tokens, Schema Repairs"]

    Finalize --> StateStore[("Database & Memory State<br/>SQLite / Postgres")]
    StateStore --> WS["⚡ WebSocket Broadcast Server"]
    StateStore --> Export["📦 In-Memory Exporter Engine"]

    WS --> UI["💻 React 18 + Vite Dashboard"]
    Export --> UI
```

---

## 🛠️ Complete Technology Stack

| Layer | Component | Version / Tech | Description |
|:---|:---|:---|:---|
| **Backend API** | Framework | FastAPI 0.115+ | High-performance asynchronous REST API and WebSocket routing |
| | ASGI Server | Uvicorn 0.32+ | Asynchronous server implementation |
| | Validation | Pydantic v2 | Strict JSON schema parsing, constraints, and auto-repair |
| | Database ORM | SQLAlchemy 2.0 (Async) | Unified async persistence across SQLite and PostgreSQL |
| | Migrations | Alembic | Production database schema versioning |
| **Agent Core** | Orchestration | LangGraph | State machine managing cyclic execution, gates, and debate |
| | LLM Adapter | MultiProviderLLM | Unified interface for Ollama, OpenRouter, OpenAI, Gemini, Anthropic |
| | Model Catalog | Dynamic Catalog | Auto-discovers free OpenRouter models and local Ollama models |
| | Resiliency | Failover Engine | Automatic retry on JSON parse failures and HTTP model failover |
| **Tools** | Web Search | DuckDuckGo / Tavily | Competitor search and market data verification with TTL cache |
| | Cost Estimator | Rule Engine | Deterministic cloud run-rate calculation based on architecture stack |
| | Diagram Tool | Mermaid Validator | Syntax validation, node arrow cleanup, and tag sanitization |
| **Exporters** | PDF Generator | ReportLab 4.2+ | Memory-buffered executive document synthesis |
| | Presentation | python-pptx 1.0+ | 16:9 widescreen presentation builder with speaker notes |
| | Spreadsheet | Standard CSV + BOM | Formula-escaped tabular financial exports |
| **Frontend** | UI Library | React 18 + TypeScript | Component-based interactive dashboard |
| | Bundler | Vite 5+ | Instant HMR development server and optimized production build |
| | Styling | Vanilla CSS Design System | Curated theme tokens (Midnight, Slate, Classic) with zero UI bloat |
| | Icons | Lucide React | Modern, lightweight iconography |
| | Diagramming | Mermaid.js 11+ | Client-side diagram rendering with strict CSP |
| **DevOps** | Containers | Docker & Compose | Multi-container setup (Postgres, Redis, API, Worker, Nginx) |

---
