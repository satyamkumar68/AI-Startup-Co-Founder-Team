## 📡 REST API & WebSocket Specification

### REST API Endpoints

| Method | Endpoint | Description | Request / Query Parameters |
|:---|:---|:---|:---|
| `GET` | `/health` | Root system healthcheck | None |
| `GET` | `/api/v1/health` | API v1 healthcheck | None |
| `GET` | `/api/v1/models` | List available models & providers | `?refresh=true` |
| `POST` | `/api/v1/runs` | Submit a startup idea for analysis | `{"idea": "...", "options": {"debate_rounds": 2, "score_threshold": 7.0}}` |
| `GET` | `/api/v1/runs` | List historical runs (paginated) | `?limit=20&offset=0` |
| `GET` | `/api/v1/runs/{run_id}` | Fetch full deliverables & scores | None |
| `POST` | `/api/v1/runs/{run_id}/cancel` | Cancel an active run | None |
| `POST` | `/api/v1/runs/{run_id}/rerun` | Rerun with modified assumptions | `{"idea": "...", "options": {...}}` |
| `GET` | `/api/v1/runs/{run_id}/debate` | Retrieve debate critique transcript | None |
| `GET` | `/api/v1/runs/{run_id}/export` | Download in-memory export | `?format=pdf` (`pdf`, `pptx`, `md`, `csv`) |
| `GET` | `/api/v1/runs/{run_id}/download/{filename}` | Direct URL download with clean TitleCase filename | Embedded in path |

### WebSocket Event Protocol

Connect to `ws://localhost:8000/ws/runs/{run_id}` to subscribe to real-time execution streams:

```json
// 1. Agent Started
{ "type": "agent_start", "agent": "market_analyst", "timestamp": "2026-10-23T22:00:00Z" }

// 2. Token Streaming (Chunk)
{ "type": "agent_token", "agent": "market_analyst", "token": "TAM is estimated at $12.4B..." }

// 3. Agent Completed
{ "type": "agent_completed", "agent": "market_analyst", "data": { ... } }

// 4. CEO Rubric Quality Gate
{ "type": "ceo_score", "target_agent": "market_analyst", "score": 8.5, "passed": true, "critique": "..." }

// 5. Peer Debate Exchange
{ "type": "debate_round", "round": 1, "from": "architect", "to": "pm", "critique": "..." }

// 6. Run Completed
{ "type": "run_completed", "run_id": "...", "total_tokens": 16500, "status": "completed" }
```

---
