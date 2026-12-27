# ==============================================================================
# Dockerfile for AI Startup Co-Founder Team Backend (FastAPI API & Worker)
# Production-Hardened Non-Root Container
# ==============================================================================

FROM python:3.11-slim

# Prevent Python from writing .pyc files & enable unbuffered stdout/stderr
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

WORKDIR /app

# Install system dependencies (Cairo/Pango for PDF rendering, curl for healthcheck)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libgdk-pixbuf-2.0-0 \
    libffi-dev \
    shared-mime-info \
    && rm -rf /var/lib/apt/lists/*

# Install production Python requirements
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /app/requirements.txt

# Create non-root system user and app directories
RUN groupadd -g 10001 appuser && \
    useradd -u 10001 -g appuser -s /bin/bash -m appuser && \
    mkdir -p /app/exports /app/data && \
    chown -R appuser:appuser /app

# Copy application source code (excluding tests and evaluation suites)
COPY --chown=appuser:appuser backend /app/backend
COPY --chown=appuser:appuser prompts /app/prompts
COPY --chown=appuser:appuser data /app/data
COPY --chown=appuser:appuser alembic.ini /app/alembic.ini

# Run as non-root user
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Default command starts FastAPI with production server
CMD ["sh", "-c", "alembic -c /app/alembic.ini upgrade head && uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=172.16.0.0/12,10.0.0.0/8,127.0.0.1"]
