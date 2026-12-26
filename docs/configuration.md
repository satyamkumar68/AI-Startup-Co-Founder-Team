## ⚙️ Configuration & Environment Variables

The [environment template](../.env.example) selects OpenRouter, GPT-4o and Gemini for the critic. The table below shows an **alternative local configuration**. Put these settings in an untracked `.env` file.

| Variable | Example value | Description |
|:---|:---|:---|
| `LLM_PROVIDER` | `ollama` | Provider selection: `ollama`, `openrouter`, `openai`, `gemini`, `anthropic` |
| `MODEL_DEFAULT` | `qwen2.5-coder:1.5b` | Model used for primary agents (Market Analyst, PM, Architect, Pitch) |
| `MODEL_CRITIC` | `qwen2.5-coder:1.5b` | Model used for CEO Critic evaluation |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Base endpoint URL for local Ollama instances |
| `OPENROUTER_API_KEY` | *(empty)* | API key for OpenRouter models |
| `OPENAI_API_KEY` | *(empty)* | API key for OpenAI (`gpt-4o`, `gpt-4o-mini`) |
| `GEMINI_API_KEY` | *(empty)* | API key for Google Gemini (`gemini-2.0-flash`) |
| `ANTHROPIC_API_KEY` | *(empty)* | API key for Anthropic Claude (`claude-3.5-sonnet`) |
| `SEARCH_PROVIDER` | `duckduckgo` | Web search provider: `duckduckgo`, `tavily`, or `serpapi` |
| `DATABASE_URL` | `sqlite+aiosqlite:///./cofounder.db` | Async SQLAlchemy connection string (SQLite or PostgreSQL) |
| `SCORE_THRESHOLD` | `7.0` | Minimum CEO rubric score (1.0–10.0) required to pass quality gates |
| `DEBATE_MAX_ROUNDS` | `2` | Number of critique and rebuttal debate rounds |
| `MAX_RETRIES_PER_AGENT`| `2` | Maximum retry attempts when CEO score falls below threshold |
| `MAX_TOKENS_PER_RUN` | `80000` | Safety ceiling for cumulative token expenditure per run |
| `EXPORTS_DIR` | `./exports_storage` | Local directory for persistent export archiving |

---

## 🧠 Model Ecosystem & Dynamic Fallback Engine

The platform features a **multi-provider LLM adapter** designed for zero-vendor lock-in, low latency, and automatic failover:

### 1. Zero-Cost Local Mode (Ollama)
Run entirely offline without API keys or token costs.
```bash
# Pull recommended local model
ollama pull qwen2.5-coder:1.5b
# or larger high-capability model
ollama pull qwen2.5-coder:7b
```
Configure `.env`:
```ini
LLM_PROVIDER=ollama
MODEL_DEFAULT=qwen2.5-coder:1.5b
```

### 2. OpenRouter Dynamic Catalog & Free Models
The system automatically queries OpenRouter's live catalog on startup to discover available free and flagship models:
- `openrouter/meta-llama/llama-3.3-70b-instruct:free`
- `openrouter/google/gemini-2.0-flash-exp:free`
- `openrouter/deepseek/deepseek-r1:free`
- `openrouter/qwen/qwen-2.5-coder-32b-instruct:free`
- Flagships: `anthropic/claude-3.5-sonnet`, `openai/gpt-4o`, `google/gemini-2.0-flash`

### 3. Self-Healing JSON Repair & HTTP Failover
- **Schema Repair Retries**: If an LLM generates invalid JSON, the adapter isolates the validation error and triggers an immediate targeted repair prompt.
- **Provider Failover**: If an upstream provider returns HTTP 429 (Rate Limit) or 503 (Overloaded), the engine gracefully falls back to secondary models without crashing the pipeline.

---
