import logging
import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, JSONResponse

from backend.app.core.config import settings
from backend.app.core.observability import setup_observability
from backend.app.api.routes import router as api_router
from backend.app.api.websocket import ws_manager
from backend.app.db.session import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
# HTTP request URLs can contain private query text or provider credentials.
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager to initialize DB tables and background resources."""
    logger.info("Initializing AI Startup Co-Founder Team backend...")
    settings.JWT_SECRET = settings.validate_non_empty_jwt_secret(settings.JWT_SECRET, settings.ENVIRONMENT)
    setup_observability()
    try:
        await init_db()
        logger.info("Database initialized successfully.")
    except Exception as e:
        logger.warning(f"Database initialization skipped or deferred: {e}")
    from backend.app.worker import reconcile_runs
    monitor = None if os.getenv("TESTING") == "true" else asyncio.create_task(reconcile_runs())
    try:
        yield
    finally:
        if monitor:
            monitor.cancel()
            await asyncio.gather(monitor, return_exceptions=True)
    logger.info("Shutting down backend services...")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Multi-agent co-founder system turning one-line ideas into market analysis, PRD, architecture, and pitch deck.",
    lifespan=lifespan
)

from backend.app.models.schemas import HealthResponse

_IS_PRODUCTION = (settings.ENVIRONMENT or "").strip().lower() == "production"


# Security headers middleware
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    origin = request.headers.get("origin")
    if _IS_PRODUCTION and request.method in {"POST", "PATCH", "PUT", "DELETE"}:
        if origin and origin not in cors_origins:
            return JSONResponse(status_code=403, content={"detail": "Origin not allowed"})
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if _IS_PRODUCTION:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

# CORS configuration (ARCHITECTURE.md, SECURITY.md)
cors_origins = settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else [settings.CORS_ORIGINS]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?$" if not _IS_PRODUCTION else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

# Root health check endpoint (API_SPEC.md)
@app.get("/health", response_model=HealthResponse)
async def root_health_check():
    """Healthcheck endpoint."""
    from backend.app.api.routes import health_check
    return await health_check()

# Include API Router
app.include_router(api_router)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Format validation errors matching API_SPEC.md § Errors (HTTP 400)."""
    error_msg = "; ".join([f"{err.get('loc', [''])[ -1]}: {err.get('msg', '')}" for err in exc.errors()])
    return JSONResponse(
        status_code=400,
        content={"error": {"code": "VALIDATION_ERROR", "message": error_msg}}
    )


# WebSocket Streaming Endpoint (API_SPEC.md § WebSocket)
@app.websocket("/ws/runs/{run_id}")
async def websocket_run_endpoint(websocket: WebSocket, run_id: str):
    """Real-time event streaming for an active run (API_SPEC.md § WebSocket)."""
    import re
    import uuid
    from fastapi import HTTPException
    from sqlalchemy import select
    from backend.app.api.routes import _resolve_jwt_or_apikey, _assert_run_owner, _RUNS_MEM_STORE
    from backend.app.db.session import AsyncSessionLocal
    from backend.app.models.db import Run

    # Enforce WebSocket Origin allowlist in production to prevent Cross-Site WebSocket Hijacking
    if _IS_PRODUCTION:
        origin = websocket.headers.get("origin")
        if not origin or origin not in cors_origins:
            await websocket.close(code=4003, reason="Origin not allowed")
            return

    # Sanitize and validate run_id (allow UUIDs and safe test/custom IDs, reject path traversal)
    if not run_id or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", run_id):
        await websocket.close(code=4000, reason="Invalid run_id format")
        return

    # Browser sessions use the HttpOnly cookie. Keep credentials out of URLs.
    auth_header = websocket.headers.get("authorization")
    try:
        current_user = _resolve_jwt_or_apikey(
            auth_header=auth_header,
            api_key_header=websocket.headers.get("x-api-key"),
            cookie_token=websocket.cookies.get("venture_session"),
        )
    except HTTPException:
        await websocket.close(code=4401, reason="Unauthorized")
        return

    # Verify tenant ownership of the run before accepting the stream
    owner_id = None
    run_found = False
    if run_id in _RUNS_MEM_STORE:
        owner_id = _RUNS_MEM_STORE[run_id].get("_owner")
        run_found = True
    else:
        try:
            run_uuid = uuid.UUID(run_id)
            async with AsyncSessionLocal() as db:
                run_rec = (await db.execute(select(Run).where(Run.id == run_uuid))).scalar_one_or_none()
                if run_rec:
                    owner_id = (run_rec.options or {}).get("_owner") or (str(run_rec.user_id) if run_rec.user_id else None)
                    run_found = True
        except Exception:
            pass

    try:
        if run_found:
            _assert_run_owner(owner_id, current_user)
        elif _IS_PRODUCTION and current_user.get("id") != "service-user":
            await websocket.close(code=4403, reason="Forbidden")
            return
    except HTTPException:
        await websocket.close(code=4403, reason="Forbidden")
        return

    await ws_manager.connect(run_id, websocket)
    try:
        while True:
            # Keep socket alive and accept ping/pong or client commands
            if await websocket.receive_text() == "ping":
                status = _RUNS_MEM_STORE.get(run_id, {}).get("status")
                if _IS_PRODUCTION:
                    async with AsyncSessionLocal() as db:
                        status = await db.scalar(select(Run.status).where(Run.id == run_id))
                await websocket.send_json({"type": "pong", "run_id": run_id, "status": status})
    except WebSocketDisconnect:
        ws_manager.disconnect(run_id, websocket)
    except Exception as e:
        logger.warning(f"WebSocket error for {run_id}: {e}")
        ws_manager.disconnect(run_id, websocket)


@app.get("/", include_in_schema=False)
async def root_redirect():
    """Redirect root path to interactive Swagger documentation."""
    return RedirectResponse(url="/docs")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
