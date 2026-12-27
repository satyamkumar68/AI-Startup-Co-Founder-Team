## ❓ Troubleshooting & FAQ

### 1. Ollama connection refused (`Failed to connect to http://localhost:11434`)
- **Cause**: The local Ollama daemon is not running.
- **Solution**: Start Ollama by running `ollama serve` in a terminal or launching the Ollama desktop app. Verify by navigating to `http://localhost:11434` in your browser.

### 2. Port conflict (`Address already in use: 8000` or `5173`)
- **Solution**: Terminate existing processes on those ports or change the ports:
  - Backend: `uvicorn backend.app.main:app --port 8001`
  - Frontend: `npm run dev -- --port 5174`

### 3. Missing ReportLab or `python-pptx` dependencies
- **Solution**: Install all required export libraries via:
  ```bash
  pip install reportlab python-pptx
  ```

### 4. Direct download names saving as UUIDs
- **Solution**: Modern browsers honor the `Content-Disposition` header exposed via CORS. If downloading through API tools or custom frontends, use the direct endpoint:
  ```
  GET /api/v1/runs/{run_id}/download/Your_Startup_Pitch_Deck.pptx
  ```

---
