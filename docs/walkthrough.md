# Setup options

[Local model settings](configuration.md) · [Back to the project](../README.md)

The environment template selects cloud models. For a local run, set the provider and both model names before starting any service.

## Prerequisites

Ensure your development environment meets the following requirements:

1. **Python**: `3.11`, `3.12`, or `3.14` (`python --version`)
2. **Node.js**: `18.0` or higher & `npm` (`node --version`)
3. **LLM Provider (Choose at least one)**:
   - **Local / Free (Zero API Cost)**: [Ollama](https://ollama.com/) installed and running locally with `qwen2.5-coder:1.5b` or `qwen3:4b`.
   - **Cloud Provider**: Valid API key for OpenRouter, OpenAI, Google Gemini, or Anthropic.

---

## 🚀 Quick Start Guide

### Option 1: One-Click Startup (Windows)

The repository includes an instant development launcher:

```cmd
start_dev.bat
```

This batch script automatically:
1. Validates Python and Node.js dependencies.
2. Creates and activates a virtual environment if needed.
3. Launches the **FastAPI Backend** on `http://127.0.0.1:8000`.
4. Launches the **Vite React Frontend** on `http://localhost:5173`.

---

### Option 2: Step-by-Step Manual Setup

#### 1. Clone Repository & Setup Environment
```bash
git clone https://github.com/satyamkumar68/AI-Startup-Co-Founder-Team.git
cd "AI-Startup-Co-Founder-Team"

# Copy example environment configuration
copy .env.example .env     # Windows
# cp .env.example .env      # macOS/Linux
```

#### 2. Start the Backend API
```bash
# Create and activate Python virtual environment
python -m venv .venv
.venv\Scripts\activate      # Windows
# source .venv/bin/activate  # macOS/Linux

# Install dependencies
pip install -r backend/requirements.txt

# Start FastAPI development server
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```
* **Interactive API Documentation (Swagger)**: `http://127.0.0.1:8000/docs`
* **Backend Health Check**: `http://127.0.0.1:8000/health`

#### 3. Start the Frontend Dashboard
In a second terminal:
```bash
cd frontend

# Install npm packages
npm install

# Start Vite dev server
npm run dev
```
* **Interactive Web Dashboard**: `http://localhost:5173`

---

### Option 3: Containerized Stack (Docker Compose)

To spin up the complete production architecture with PostgreSQL, Redis, FastAPI backend, async worker, and React frontend served via Nginx:

```bash
docker compose up --build
```

Services exposed:
- **Frontend SPA**: `http://localhost:3000`
- **FastAPI Backend API**: `http://localhost:8000/docs`
- **PostgreSQL Database**: `localhost:5432`
- **Redis Cache**: `localhost:6379`

---

