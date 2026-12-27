from __future__ import annotations

import os
import re
import hmac
import json
import time
import uuid
import asyncio
import logging
from typing import Any, Dict, List, Optional
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Depends, Query, status, WebSocket, WebSocketDisconnect, Response, Request
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from backend.app.core.config import settings
from backend.app.core.security import (
    decode_hs256_jwt,
    encode_hs256_jwt,
    hash_password,
    strip_prompt_delimiters,
    verify_password,
)
from backend.app.db.session import get_async_db
from backend.app.models.db import RunCheckpoint, Run, AgentOutput, Score, DebateMessage, Export, User
from backend.app.models.schemas import (
    RunCreateRequest,
    RunCreateResponse,
    RunDetailResponse,
    RunRerunRequest,
    HealthResponse,
    DebateTranscriptResponse,
    RunResumeRequest,
    RunResumeResponse,
    RunPendingResponse,
)
from backend.app.api.websocket import ws_manager
from backend.app.worker import dispatch_run, stop_run, ACTIVE_WORKFLOWS, ACTIVE_RUN_TASKS, resume_run_pipeline

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1")

# In-memory runs fallback store when database is not connected
_RUNS_MEM_STORE: dict[str, dict] = {}


# Rate limit tracking store
_RATE_LIMIT_STORE: dict[str, list[float]] = {}
_LAST_MODEL_REFRESH_TS: float = 0.0


def _resolve_jwt_or_apikey(
    auth_header: Optional[str],
    api_key_header: Optional[str],
    cookie_token: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Verify Bearer JWT, HttpOnly session cookie, or X-API-Key."""
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"
    token: Optional[str] = None
    if auth_header:
        if not auth_header.startswith("Bearer "):
            raise HTTPException(status_code=401, detail={"error": {"code": "INVALID_TOKEN", "message": "Invalid authentication header"}})
        token = auth_header.split(" ", 1)[1].strip()
    elif cookie_token:
        token = cookie_token.strip()

    if token:
        try:
            payload = decode_hs256_jwt(token, settings.JWT_SECRET)
            return {
                "id": str(payload["sub"]),
                "email": str(payload.get("email", "user@example.com")),
                "authenticated": True,
                "explicit": True,
            }
        except Exception:
            raise HTTPException(status_code=401, detail={"error": {"code": "INVALID_TOKEN", "message": "Invalid authentication token"}})

    if api_key_header is not None:
        if settings.API_KEY and hmac.compare_digest(api_key_header, settings.API_KEY):
            return {"id": "service-user", "email": "service@internal", "authenticated": True, "explicit": True}
        if is_prod or settings.API_KEY:
            raise HTTPException(status_code=401, detail={"error": {"code": "INVALID_API_KEY", "message": "Invalid API key"}})

    if not is_prod:
        return {"id": "dev-user", "email": "dev@example.com", "authenticated": True, "explicit": False}

    raise HTTPException(status_code=401, detail={"error": {"code": "UNAUTHORIZED", "message": "Authentication required in production"}})


def _resolve_authenticated_user(request: Request) -> Optional[Dict[str, Any]]:
    """Verify Bearer JWT, session cookie, or X-API-Key. Returns identity dict, or dev identity outside production."""
    return _resolve_jwt_or_apikey(
        auth_header=request.headers.get("Authorization"),
        api_key_header=request.headers.get("X-API-Key"),
        cookie_token=request.cookies.get("venture_session"),
    )


async def require_auth(request: Request) -> Dict[str, Any]:
    """FastAPI dependency returning verified caller identity."""
    return _resolve_authenticated_user(request)


def _assert_run_owner(owner_id: Optional[str], current_user: Dict[str, Any]) -> None:
    """Enforce tenant ownership when caller is authenticated in production or via explicit credentials."""
    if not current_user:
        return
    is_prod = (settings.ENVIRONMENT or "").lower() == "production"
    if not is_prod and not current_user.get("explicit"):
        return
    if owner_id and owner_id != current_user.get("id") and current_user.get("id") != "service-user":
        raise HTTPException(status_code=403, detail={"error": {"code": "FORBIDDEN", "message": "Access denied for this run"}})
    if is_prod and not owner_id and current_user.get("id") != "service-user":
        raise HTTPException(status_code=403, detail={"error": {"code": "FORBIDDEN", "message": "Access denied for this run"}})


def check_rate_limit(client_id: str, limit: int = 10, window_seconds: int = 3600) -> bool:
    """Sliding window rate limit checker."""
    now = time.time()
    history = _RATE_LIMIT_STORE.get(client_id, [])
    valid_history = [t for t in history if now - t < window_seconds]
    if len(valid_history) >= limit:
        _RATE_LIMIT_STORE[client_id] = valid_history
        return False
    valid_history.append(now)
    _RATE_LIMIT_STORE[client_id] = valid_history
    return True


@router.get("/health", response_model=HealthResponse)
async def health_check():
    """Healthcheck endpoint (API_SPEC.md § GET /health)."""
    import httpx

    configured = ["ollama"]
    for name in (() if settings.LOCAL_ONLY else ("openrouter", "openai", "gemini")):
        key = getattr(settings, f"{name.upper()}_API_KEY")
        if key.strip() or (settings.LLM_PROVIDER == name and settings.LLM_API_KEY.strip()):
            configured.append(name)
    reachable = False
    ready = []
    try:
        async with httpx.AsyncClient(timeout=1.0, trust_env=not settings.LOCAL_ONLY) as client:
            response = await client.get(settings.OLLAMA_BASE_URL.rstrip("/") + "/api/tags")
            response.raise_for_status()
            models = response.json().get("models")
            reachable = isinstance(models, list)
            if reachable and models:
                ready.append("ollama")
    except (httpx.HTTPError, ValueError, AttributeError):
        pass
    return HealthResponse(
        status="ok",
        version=settings.APP_VERSION,
        auth_required=(settings.ENVIRONMENT or "").lower() == "production",
        providers_ready=ready,
        providers_configured=configured,
        ollama_reachable=reachable,
        default_provider=settings.LLM_PROVIDER,
    )


from pydantic import BaseModel, Field

_USERS_MEM_STORE: dict[str, dict[str, str]] = {}
_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


class AuthCredentialsRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)


def _set_session_cookie(response: Response, token: str) -> None:
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"
    response.set_cookie(
        key="venture_session",
        value=token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        max_age=86400,
        path="/",
    )


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
async def register_user(
    req: AuthCredentialsRequest,
    request: Request,
    response: Response,
    db: Optional[AsyncSession] = Depends(get_async_db),
):
    """Register a new user account and return a signed HS256 JWT."""
    client_ip = request.client.host if request.client else "unknown"
    if settings.RATE_LIMIT_ENABLED and not check_rate_limit(f"auth:{client_ip}", limit=20, window_seconds=900):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": {"code": "RATE_LIMIT_EXCEEDED", "message": "Too many auth attempts. Try again later."}},
        )

    email = req.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(
            status_code=400,
            detail={"error": {"code": "VALIDATION_ERROR", "message": "Please enter a valid email address."}},
        )

    pw_hash = hash_password(req.password)
    user_id = str(uuid.uuid4())
    saved_to_db = False
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"

    if db is not None:
        try:
            existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={"error": {"code": "EMAIL_EXISTS", "message": "An account with this email already exists."}},
                )
            new_user = User(id=uuid.UUID(user_id), email=email, password_hash=pw_hash)
            db.add(new_user)
            await db.commit()
            saved_to_db = True
        except HTTPException:
            raise
        except Exception as exc:
            if is_prod:
                logger.error(f"DB user registration failed in production: {exc}")
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={"error": {"code": "DATABASE_UNAVAILABLE", "message": "Authentication service temporarily unavailable."}},
                )
            logger.warning(f"DB user registration fallback to memory (non-prod): {exc}")

    if not saved_to_db:
        if email in _USERS_MEM_STORE:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "EMAIL_EXISTS", "message": "An account with this email already exists."}},
            )
        _USERS_MEM_STORE[email] = {"id": user_id, "email": email, "password_hash": pw_hash}

    token = encode_hs256_jwt({"sub": user_id, "email": email}, settings.JWT_SECRET)
    _set_session_cookie(response, token)
    return {"access_token": token, "token_type": "bearer", "user": {"id": user_id, "email": email}}


@router.post("/auth/login")
async def login_user(
    req: AuthCredentialsRequest,
    request: Request,
    response: Response,
    db: Optional[AsyncSession] = Depends(get_async_db),
):
    """Authenticate an existing user with email + password and issue an HS256 JWT."""
    client_ip = request.client.host if request.client else "unknown"
    if settings.RATE_LIMIT_ENABLED and not check_rate_limit(f"auth:{client_ip}", limit=20, window_seconds=900):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": {"code": "RATE_LIMIT_EXCEEDED", "message": "Too many auth attempts. Try again later."}},
        )

    email = req.email.strip().lower()
    user_id: Optional[str] = None
    stored_hash: Optional[str] = None
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"

    if db is not None:
        try:
            rec = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if rec and rec.password_hash:
                user_id = str(rec.id)
                stored_hash = rec.password_hash
        except Exception as exc:
            if is_prod:
                logger.error(f"DB user login failed in production: {exc}")
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={"error": {"code": "DATABASE_UNAVAILABLE", "message": "Authentication service temporarily unavailable."}},
                )

    if not stored_hash and (db is None or not is_prod) and email in _USERS_MEM_STORE:
        mem = _USERS_MEM_STORE[email]
        user_id = mem["id"]
        stored_hash = mem["password_hash"]

    if not user_id or not stored_hash or not verify_password(req.password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."}},
        )

    token = encode_hs256_jwt({"sub": user_id, "email": email}, settings.JWT_SECRET)
    _set_session_cookie(response, token)
    return {"access_token": token, "token_type": "bearer", "user": {"id": user_id, "email": email}}


@router.post("/auth/logout")
async def logout_user(response: Response):
    """Clear the HttpOnly session cookie."""
    response.delete_cookie(key="venture_session", path="/")
    return {"authenticated": False}


@router.get("/auth/me")
async def auth_me(current_user: Dict[str, Any] = Depends(require_auth)):
    """Current authenticated user validation."""
    return {
        "id": current_user["id"],
        "email": current_user["email"],
        "authenticated": True,
    }


@router.get("/models")
async def list_available_models(
    refresh: bool = Query(default=False),
    request: Request = None,
):
    """Fetch dynamically discovered OpenRouter free models and local Ollama models."""
    global _LAST_MODEL_REFRESH_TS
    if refresh:
        if request is not None:
            _resolve_authenticated_user(request)
        now = time.time()
        if now - _LAST_MODEL_REFRESH_TS < 60:
            refresh = False
        else:
            _LAST_MODEL_REFRESH_TS = now
    from backend.app.services.model_catalog import model_catalog_service
    return await model_catalog_service.get_models(force_refresh=refresh)


def _saved_options(options, owner, request):
    if settings.LOCAL_ONLY:
        model = options.get("model_override") or settings.MODEL_DEFAULT
        if ((options.get("provider") or settings.LLM_PROVIDER) != "ollama" or options.get("web_search")
                or "cloud" in model.lower() or model.startswith("openrouter/") or options.get("fallback_models")):
            raise HTTPException(status_code=422, detail="Local mode requires Ollama with search and fallback off.")
    return {
        **options, "_owner": owner, "_version": 1, "_queued_at": time.time(),
        "_requires_key": bool(request.headers.get("X-LLM-API-Key", "").strip()),
        "provider": options.get("provider") or settings.LLM_PROVIDER,
        "model_override": options.get("model_override") or settings.MODEL_DEFAULT,
        "mode": options.get("mode") or settings.MODE,
    }


@router.post("/runs", response_model=RunCreateResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_run(
    req: RunCreateRequest,
    request: Request,
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """Create and enqueue a new co-founder analysis run with rate limiting (API_SPEC.md § POST /runs)."""
    client_ip = request.client.host if request.client else "unknown"
    if settings.RATE_LIMIT_ENABLED and not check_rate_limit(client_ip, limit=settings.RATE_LIMIT_RUNS_PER_HOUR):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": {"code": "RATE_LIMIT_EXCEEDED", "message": f"Rate limit exceeded. Maximum {settings.RATE_LIMIT_RUNS_PER_HOUR} runs per hour."}}
        )

    run_id = str(uuid.uuid4())
    run_uuid = uuid.UUID(run_id)
    options_dict = req.options.model_dump()
    owner_id = current_user.get("id")
    db_options = _saved_options(options_dict, owner_id, request)

    # Keep live hot cache in sync for real-time incremental reads during execution
    _RUNS_MEM_STORE[run_id] = {
        "run_id": run_id,
        "_owner": owner_id,
        "idea": req.idea,
        "status": "queued",
        "options": db_options,
        "market": None,
        "prd": None,
        "architecture": None,
        "pitch": None,
        "scores": {},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "debate_messages": [],
        "fact_check": None,
        "telemetry": None,
    }

    # 1. Store in DB
    try:
        new_run = Run(
            id=run_uuid,
            idea=req.idea,
            status="queued",
            options=db_options,
            total_tokens=0,
            total_cost_usd=0.0
        )
        db.add(new_run)
        await db.commit()
    except Exception as e:
        if db is not None or os.getenv("TESTING") != "true":
            _RUNS_MEM_STORE.pop(run_id, None)
            raise HTTPException(503, "Could not save run. Check database availability and retry.") from e
        _RUNS_MEM_STORE[run_id]["_memory_only"] = True

    # 2. Dispatch background execution (forward optional in-memory BYOK header, never persisted)
    llm_api_key = (request.headers.get("X-LLM-API-Key") or "").strip()[:256] or None
    dispatch_run(run_id, req.idea, db_options, llm_api_key=llm_api_key)

    return RunCreateResponse(run_id=run_id, status="queued")


@router.get("/runs", response_model=List[RunDetailResponse])
async def list_runs(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """List runs paginated (API_SPEC.md § GET /runs)."""
    runs_list = []
    enforce_owner = (settings.ENVIRONMENT or "").lower() == "production" or bool(current_user.get("explicit"))
    caller_id = current_user.get("id")
    try:
        stmt = select(Run).order_by(desc(Run.created_at))
        if not enforce_owner or caller_id == "service-user":
            stmt = stmt.offset(offset).limit(limit)
        result = await db.execute(stmt)
        records = result.scalars().all()
        if enforce_owner and caller_id != "service-user":
            records = [
                r for r in records
                if isinstance(r.options, dict) and r.options.get("_owner") == caller_id
            ][offset : offset + limit]
        for r in records:
            runs_list.append(RunDetailResponse(
                run_id=str(r.id),
                idea=r.idea,
                status=r.status,
                created_at=r.created_at.isoformat() if r.created_at else "",
                completed_at=r.completed_at.isoformat() if r.completed_at else None,
                total_tokens=r.total_tokens or 0,
                total_cost_usd=float(r.total_cost_usd or 0.0)
            ))
        return runs_list
    except Exception:
        # Fallback to memory sorted newest first
        mem_vals = list(_RUNS_MEM_STORE.values())
        if enforce_owner and caller_id != "service-user":
            mem_vals = [item for item in mem_vals if item.get("_owner") == caller_id]
        mem_items = sorted(
            mem_vals,
            key=lambda item: item.get("created_at", ""),
            reverse=True,
        )[offset : offset + limit]
        return [RunDetailResponse(**item) for item in mem_items]


ACRONYMS = {
    "ai", "seo", "ehr", "cbse", "b2b", "b2c", "saas", "crm", "api", "ml", "llm", "ui", "ux", "ar", "vr", "iot", "erp", "hr", "nlp"
}


def clean_production_title(idea: str, fallback_id: str = "") -> str:
    """Extract a professional, concise TitleCase startup brand title from raw prompt text.
    
    Transforms raw user prompts like:
      - 'AI tool that scans Shopify product catalogs and automatically rewrites descriptions...'
        -> 'Shopify_Product_Catalogs'
      - 'Voice AI assistant that answers after-hours phone calls for dental clinics...'
        -> 'Dental_Clinics_Voice_AI'
      - 'AI Tutor for CBSE Class 10 Students'
        -> 'AI_Tutor_CBSE_Class'
    """
    if not idea or not str(idea).strip():
        short_id = fallback_id[:8] if fallback_id else "Venture"
        return f"Startup_{short_id}"

    text = strip_prompt_delimiters(str(idea).strip())

    lead_patterns = [
        r"^(a|an|the)\s+",
        r"^(build|create|design|develop|make|launch)\s+(a|an|the)?\s*",
        r"^(an?\s+)?(ai|voice\s+ai|autonomous|smart|automated)\s+(tool|assistant|agent|platform|copilot|system|app|service|solution)\s+(that|to|for|which)?\s*",
        r"^(platform|tool|app|software|system|service|solution)\s+(that|to|for|which)\s+",
        r"^(scans|answers|automates|provides|enables|helps|generates)\s+",
    ]
    cleaned = text
    for bp in lead_patterns:
        cleaned = re.sub(bp, "", cleaned, flags=re.IGNORECASE).strip()

    words = re.findall(r"[A-Za-z0-9]+", cleaned)
    if not words or len(words) < 2:
        words = re.findall(r"[A-Za-z0-9]+", text)
    if not words:
        short_id = fallback_id[:8] if fallback_id else "Venture"
        return f"Startup_{short_id}"

    stop_words = {
        "that", "this", "and", "or", "for", "to", "in", "on", "with", "by", "at",
        "from", "into", "an", "a", "the", "is", "are", "using", "used", "of",
        "automatically", "directly"
    }

    meaningful = []
    for w in words:
        low = w.lower()
        if low in stop_words and len(meaningful) > 0:
            continue
        if low in ACRONYMS:
            meaningful.append(w.upper())
        else:
            meaningful.append(w.capitalize())
        if len(meaningful) == 4:
            break

    if not meaningful:
        meaningful = [w.capitalize() for w in words[:3]]

    title = "_".join(meaningful)
    title = re.sub(r"[^A-Za-z0-9_]+", "", title).strip("_")
    return title if title else "Startup_Venture"


@router.get("/runs/{run_id}", response_model=RunDetailResponse)
async def get_run(
    run_id: str,
    response: Response,
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """Retrieve full run details, outputs, and scores (API_SPEC.md § GET /runs/{run_id})."""
    try:
        run_uuid = uuid.UUID(run_id)
        stmt = select(Run).where(Run.id == run_uuid)
        res = await db.execute(stmt)
        run_rec = res.scalar_one_or_none()

        if not run_rec:
            if run_id in _RUNS_MEM_STORE:
                _assert_run_owner(_RUNS_MEM_STORE[run_id].get("_owner"), current_user)
                title = clean_production_title(_RUNS_MEM_STORE[run_id].get("idea", ""), run_id)
                json_filename = f"{title}_Run_Data.json"
                response.headers["Content-Disposition"] = f'inline; filename="{json_filename}"; filename*=UTF-8\'\'{json_filename}'
                response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
                return RunDetailResponse(**_RUNS_MEM_STORE[run_id])
            raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND", "message": "Run not found"}})

        owner_id = run_rec.options.get("_owner") if isinstance(run_rec.options, dict) else None
        _assert_run_owner(owner_id, current_user)

        # Fetch outputs ordered newest version first so post-debate revisions take precedence
        out_stmt = select(AgentOutput).where(AgentOutput.run_id == run_uuid).order_by(desc(AgentOutput.version))
        out_res = await db.execute(out_stmt)
        outputs = out_res.scalars().all()

        market_data = next((o.output for o in outputs if o.agent == "market_analyst"), None)
        prd_data = next((o.output for o in outputs if o.agent == "pm"), None)
        arch_data = next((o.output for o in outputs if o.agent == "architect"), None)
        pitch_data = next((o.output for o in outputs if o.agent == "pitch_writer"), None)
        fact_check_data = next((o.output for o in outputs if o.agent == "fact_check"), None)
        telemetry_data = next((o.output for o in outputs if o.agent == "telemetry"), None)

        # Fallback to in-memory hot store for live in-progress fields
        if run_id in _RUNS_MEM_STORE:
            mem = _RUNS_MEM_STORE[run_id]
            market_data = market_data or mem.get("market")
            prd_data = prd_data or mem.get("prd")
            arch_data = arch_data or mem.get("architecture")
            pitch_data = pitch_data or mem.get("pitch")
            if not fact_check_data:
                fact_check_data = mem.get("fact_check")
            if not telemetry_data:
                telemetry_data = mem.get("telemetry")

        # Fetch scores
        sc_stmt = select(Score).where(Score.run_id == run_uuid).order_by(Score.created_at)
        sc_res = await db.execute(sc_stmt)
        scores_map: dict[str, list[float]] = {}
        for s in sc_res.scalars().all():
            scores_map.setdefault(s.target_agent, []).append(float(s.score))

        title = clean_production_title(run_rec.idea, run_id)
        json_filename = f"{title}_Run_Data.json"
        response.headers["Content-Disposition"] = f'inline; filename="{json_filename}"; filename*=UTF-8\'\'{json_filename}'
        response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"

        return RunDetailResponse(
            run_id=str(run_rec.id),
            idea=run_rec.idea,
            status=run_rec.status,
            market=market_data,
            prd=prd_data,
            architecture=arch_data,
            pitch=pitch_data,
            scores=scores_map,
            created_at=run_rec.created_at.isoformat() if run_rec.created_at else "",
            completed_at=run_rec.completed_at.isoformat() if run_rec.completed_at else None,
            total_tokens=run_rec.total_tokens or 0,
            total_cost_usd=float(run_rec.total_cost_usd or 0.0),
            options={k: v for k, v in (run_rec.options or {}).items() if not k.startswith("_")},
            parent_run_id=(run_rec.options or {}).get("_parent"),
            fact_check=fact_check_data,
            telemetry=telemetry_data
        )
    except HTTPException:
        raise
    except Exception as e:
        if run_id in _RUNS_MEM_STORE:
            _assert_run_owner(_RUNS_MEM_STORE[run_id].get("_owner"), current_user)
            title = clean_production_title(_RUNS_MEM_STORE[run_id].get("idea", ""), run_id)
            json_filename = f"{title}_Run_Data.json"
            response.headers["Content-Disposition"] = f'inline; filename="{json_filename}"; filename*=UTF-8\'\'{json_filename}'
            response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
            return RunDetailResponse(**_RUNS_MEM_STORE[run_id])
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND", "message": "Run not found"}})


@router.post("/runs/{run_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_run_endpoint(
    run_id: str,
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    snapshot = _RUNS_MEM_STORE.get(run_id)
    try:
        uid = uuid.UUID(run_id)
    except ValueError:
        raise HTTPException(404, "Run not found")
    if snapshot is not None:
        _assert_run_owner(snapshot.get("_owner"), current_user)
    if snapshot is None or not snapshot.get("_memory_only"):
        if db is None:
            raise HTTPException(404, "Run not found")
        record = await db.get(Run, uid)
        if record is None:
            raise HTTPException(404, "Run not found")
        _assert_run_owner((record.options or {}).get("_owner"), current_user)
        await db.rollback()  # Release the read transaction before the worker claims cancellation.

    try:
        changed = await stop_run(run_id)
    except Exception as exc:
        raise HTTPException(503, "Cancellation unconfirmed. Refresh and retry.") from exc
    if not changed:
        outcome = (snapshot or {}).get("status")
        if db is not None and not (snapshot or {}).get("_memory_only"):
            outcome = await db.scalar(select(Run.status).where(Run.id == uid))
        if outcome != "cancelled":
            raise HTTPException(409, "This run has already finished. Refresh to see its result.")
    return {"message": "Run cancelled", "run_id": run_id, "status": "cancelled"}


async def _assert_hitl_run_owner(
    run_id: str,
    current_user: Dict[str, Any],
    db: Optional[AsyncSession],
) -> None:
    """Enforce run ownership across _RUNS_MEM_STORE and DB for HITL endpoints."""
    if run_id in _RUNS_MEM_STORE:
        _assert_run_owner(_RUNS_MEM_STORE[run_id].get("_owner"), current_user)
        return
    if db is not None:
        try:
            run_uuid = uuid.UUID(run_id)
            run_rec = (await db.execute(select(Run).where(Run.id == run_uuid))).scalar_one_or_none()
            if run_rec:
                _assert_run_owner((run_rec.options or {}).get("_owner") or (str(run_rec.user_id) if run_rec.user_id else None), current_user)
                return
        except HTTPException:
            raise
        except Exception:
            pass
    wf_entry = ACTIVE_WORKFLOWS.get(run_id)
    if wf_entry:
        _assert_run_owner(wf_entry.get("_owner"), current_user)


@router.get("/runs/{run_id}/pending", response_model=RunPendingResponse)
async def get_run_pending_approval(
    run_id: str,
    current_user: Dict[str, Any] = Depends(require_auth),
    db: Optional[AsyncSession] = Depends(get_async_db),
):
    """Check if a run is currently awaiting human review approval (API HITL)."""
    await _assert_hitl_run_owner(run_id, current_user, db)
    wf_entry = ACTIVE_WORKFLOWS.get(run_id)
    if db is not None:
        try:
            uid = uuid.UUID(run_id)
        except ValueError:
            raise HTTPException(404, "Run not found")
        record = await db.get(Run, uid)
        if not record or record.status != "awaiting_approval":
            return RunPendingResponse(run_id=run_id, awaiting_approval=False)
        _assert_run_owner((record.options or {}).get("_owner"), current_user)
    if not wf_entry:
        if db is not None:
            prd = await db.scalar(select(AgentOutput.output).where(
                AgentOutput.run_id == uid, AgentOutput.agent == "pm"
            ).order_by(AgentOutput.version.desc()).limit(1))
            return RunPendingResponse(run_id=run_id, awaiting_approval=True, prd=prd)
        if run_id in _RUNS_MEM_STORE and _RUNS_MEM_STORE[run_id].get("status") == "awaiting_approval":
            return RunPendingResponse(
                run_id=run_id,
                awaiting_approval=True,
                prd=_RUNS_MEM_STORE[run_id].get("prd")
            )
        return RunPendingResponse(run_id=run_id, awaiting_approval=False)

    state = wf_entry.get("state", {})
    interrupt_info = state.get("__interrupt__")
    payload = interrupt_info[0].value if interrupt_info else None
    return RunPendingResponse(
        run_id=run_id,
        awaiting_approval=True,
        interrupt_payload=payload if isinstance(payload, dict) else {"details": str(payload)},
        prd=state.get("prd")
    )


@router.post("/runs/{run_id}/resume", response_model=RunResumeResponse)
async def resume_run_endpoint(
    run_id: str,
    req: RunResumeRequest,
    request: Request,
    current_user: Dict[str, Any] = Depends(require_auth),
    db: Optional[AsyncSession] = Depends(get_async_db),
):
    """Resume execution of a run paused at human review interrupt (API HITL)."""
    await _assert_hitl_run_owner(run_id, current_user, db)
    # Also allow DB/mem-store based resume after process restart (handled inside resume_run_pipeline)
    is_paused_in_wf = run_id in ACTIVE_WORKFLOWS
    is_paused_in_mem = run_id in _RUNS_MEM_STORE and _RUNS_MEM_STORE[run_id].get("status") == "awaiting_approval"
    key = request.headers.get("X-LLM-API-Key", "").strip()[:256] or None
    if db is not None:
        record = await db.get(Run, run_id)
        if not record or record.status != "awaiting_approval":
            raise HTTPException(409, "Review is no longer pending.")
        _assert_run_owner((record.options or {}).get("_owner"), current_user)
        if req.approved and (record.options or {}).get("_requires_key") and not key:
            raise HTTPException(409, "Re-enter your provider key to resume.")
        if req.approved and not await db.scalar(select(RunCheckpoint.checkpoint_id).where(
                RunCheckpoint.run_id == run_id).limit(1)):
            raise HTTPException(409, "Legacy run has no checkpoint. Start a new run.")
        await db.rollback()
    elif not is_paused_in_wf and not is_paused_in_mem:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Run {run_id} is not currently awaiting review approval."
        )

    # Validate edited_prd if provided
    if req.edited_prd is not None and not isinstance(req.edited_prd, dict):
        raise HTTPException(
            status_code=400,
            detail={"error": {"code": "VALIDATION_ERROR", "message": "edited_prd must be a valid JSON object."}}
        )

    # Sanitize feedback text
    feedback_dump = req.model_dump()
    if feedback_dump.get("feedback"):
        feedback_dump["feedback"] = str(feedback_dump["feedback"])[:2000]

    if not req.approved:
        if not await stop_run(run_id, reason="review_rejected"):
            raise HTTPException(409, "Run already finished. Refresh the report.")
        return RunResumeResponse(run_id=run_id, status="cancelled", message="Review rejected.")
    existing = ACTIVE_RUN_TASKS.get(run_id)
    if existing and not existing.done():
        raise HTTPException(409, "Review is already being processed.")
    task = asyncio.create_task(resume_run_pipeline(run_id, feedback_dump, key))
    ACTIVE_RUN_TASKS[run_id] = task

    msg = "Workflow execution resumed with human reviewer input." if req.approved else "Run rejected by human reviewer."
    return RunResumeResponse(
        run_id=run_id,
        status="running" if req.approved else "cancelled",
        message=msg,
    )


@router.post("/runs/{run_id}/retry", response_model=RunCreateResponse, status_code=202)
async def retry_stage(run_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_async_db),
                      current_user: Dict[str, Any] = Depends(require_auth)):
    """Fork the last durable checkpoint. Never change the original terminal outcome."""
    from backend.app.db.checkpoints import RunSaver
    from backend.app.db.session import AsyncSessionLocal

    record = await db.get(Run, run_id)
    if not record:
        raise HTTPException(404, "Run not found")
    options = record.options or {}
    _assert_run_owner(options.get("_owner"), current_user)
    if record.status != "failed" or options.get("_retry"):
        raise HTTPException(409, "Only an original failed run can be retried.")
    key = request.headers.get("X-LLM-API-Key", "").strip()[:256] or None
    if options.get("_requires_key") and not key:
        raise HTTPException(409, "Re-enter your provider key to retry.")
    if settings.RATE_LIMIT_ENABLED and not check_rate_limit(
            "retry:" + str(current_user["id"]), settings.RATE_LIMIT_RUNS_PER_HOUR):
        raise HTTPException(429, "Retry limit reached.")
    checkpoint = await RunSaver(str(run_id), AsyncSessionLocal).aget_tuple(
        {"configurable": {"thread_id": str(run_id)}})
    if not checkpoint or any(channel == "__interrupt__" for _, channel, _ in checkpoint.pending_writes):
        raise HTTPException(409, "No retryable checkpoint. Start a new run.")
    child = uuid.uuid5(run_id, "retry-v1")
    existing = await db.get(Run, child)
    if existing:
        return RunCreateResponse(run_id=str(child), status=existing.status)
    data = checkpoint.checkpoint
    values = data["channel_values"]
    values["run_id"] = str(child)
    if values.get("status") not in ("completed", "needs_review", "budget_exceeded"):
        values["status"] = "running"
    options = {**options, "_retry": True, "_parent": str(run_id)}
    idea = record.idea
    from sqlalchemy.exc import IntegrityError
    db.add(Run(id=child, status="queued", idea=idea, options=options))
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        existing = await db.get(Run, child)
        if not existing:
            raise
        return RunCreateResponse(run_id=str(child), status=existing.status)
    saver = RunSaver(str(child), AsyncSessionLocal)
    db.add(RunCheckpoint(run_id=child, checkpoint_id=data["id"], payload={
        "parent": None, "metadata": saver._encode(checkpoint.metadata), "state": saver._encode(data)
    }))
    await db.commit()
    dispatch_run(str(child), idea, options, llm_api_key=key)
    return RunCreateResponse(run_id=str(child), status="queued")


@router.post("/runs/{run_id}/rerun", response_model=RunCreateResponse, status_code=status.HTTP_202_ACCEPTED)
async def rerun_endpoint(
    run_id: str,
    req: RunRerunRequest,
    request: Request,
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """Rerun with modified inputs/assumptions (API_SPEC.md § POST /runs/{run_id}/rerun)."""
    # Rate-limit reruns to prevent abuse
    client_ip = request.client.host if request.client else "unknown"
    rerun_key = f"rerun:{client_ip}"
    if settings.RATE_LIMIT_ENABLED and not check_rate_limit(rerun_key, limit=settings.RATE_LIMIT_RUNS_PER_HOUR):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"error": {"code": "RATE_LIMIT_EXCEEDED", "message": f"Rate limit exceeded. Maximum {settings.RATE_LIMIT_RUNS_PER_HOUR} reruns per hour."}}
        )

    # Look up original run
    original_idea = None
    original_options = {}

    try:
        run_uuid = uuid.UUID(run_id)
        stmt = select(Run).where(Run.id == run_uuid)
        res = await db.execute(stmt)
        run_rec = res.scalar_one_or_none()
        if run_rec:
            owner_id = run_rec.options.get("_owner") if isinstance(run_rec.options, dict) else None
            _assert_run_owner(owner_id, current_user)
            original_idea = run_rec.idea
            original_options = run_rec.options or {}
    except HTTPException:
        raise
    except Exception:
        pass

    if not original_idea and run_id in _RUNS_MEM_STORE:
        _assert_run_owner(_RUNS_MEM_STORE[run_id].get("_owner"), current_user)
        original_idea = _RUNS_MEM_STORE[run_id]["idea"]
        original_options = _RUNS_MEM_STORE[run_id].get("options", {})

    if not original_idea:
        raise HTTPException(status_code=404, detail={"error": {"code": "NOT_FOUND", "message": "Source run not found"}})

    new_idea = req.idea or original_idea
    base_options = req.options.model_dump() if req.options else {k: v for k, v in original_options.items() if not k.startswith("_")}
    owner_id = current_user.get("id")
    db_options = {**_saved_options(base_options, owner_id, request), "_parent": run_id}

    new_run_id = str(uuid.uuid4())
    new_run_uuid = uuid.UUID(new_run_id)

    _RUNS_MEM_STORE[new_run_id] = {
        "run_id": new_run_id,
        "_owner": owner_id,
        "idea": new_idea,
        "status": "queued",
        "options": db_options,
        "market": None,
        "prd": None,
        "architecture": None,
        "pitch": None,
        "scores": {},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "debate_messages": [],
        "fact_check": None,
        "telemetry": None,
    }

    try:
        new_run = Run(
            id=new_run_uuid,
            idea=new_idea,
            status="queued",
            options=db_options
        )
        db.add(new_run)
        await db.commit()
    except Exception as exc:
        if db is not None or os.getenv("TESTING") != "true":
            _RUNS_MEM_STORE.pop(new_run_id, None)
            raise HTTPException(503, "Could not save rerun. Check database availability and retry.") from exc
        _RUNS_MEM_STORE[new_run_id]["_memory_only"] = True

    llm_api_key = (request.headers.get("X-LLM-API-Key") or "").strip()[:256] or None
    dispatch_run(new_run_id, new_idea, db_options, llm_api_key=llm_api_key)
    return RunCreateResponse(run_id=new_run_id, status="queued")


@router.get("/runs/{run_id}/debate", response_model=DebateTranscriptResponse)
async def get_debate_transcript(
    run_id: str,
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """Retrieve debate transcript for run (API_SPEC.md § GET /runs/{run_id}/debate)."""
    if run_id in _RUNS_MEM_STORE:
        _assert_run_owner(_RUNS_MEM_STORE[run_id].get("_owner"), current_user)
    messages = []
    try:
        run_uuid = uuid.UUID(run_id)
        r_rec = (await db.execute(select(Run).where(Run.id == run_uuid))).scalar_one_or_none()
        if r_rec:
            owner_id = r_rec.options.get("_owner") if isinstance(r_rec.options, dict) else None
            _assert_run_owner(owner_id, current_user)
        stmt = select(DebateMessage).where(DebateMessage.run_id == run_uuid).order_by(DebateMessage.round, DebateMessage.created_at)
        res = await db.execute(stmt)
        for msg in res.scalars().all():
            messages.append({
                "round": msg.round,
                "from_agent": msg.from_agent,
                "to_agent": msg.to_agent,
                "content": msg.content,
                "created_at": msg.created_at.isoformat() if msg.created_at else ""
            })
    except HTTPException:
        raise
    except Exception:
        pass

    if not messages and run_id in _RUNS_MEM_STORE:
        messages = _RUNS_MEM_STORE[run_id].get("debate_messages", [])

    return DebateTranscriptResponse(run_id=run_id, messages=messages)


def get_production_export_filename(idea: str, run_id: str, fmt: str) -> tuple[str, str]:
    """Returns (media_type, canonical_filename) with executive TitleCase branding and guaranteed extensions.
    
    Examples:
      - idea: 'AI tool that scans Shopify product catalogs...'
        -> 'Shopify_Product_Catalogs_Executive_Report.pdf'
        -> 'Shopify_Product_Catalogs_Pitch_Deck.pptx'
        -> 'Shopify_Product_Catalogs_Venture_Plan.md'
        -> 'Shopify_Product_Catalogs_Financial_Model.csv'
    """
    fmt_clean = "md" if fmt.lower() in ("md", "markdown") else fmt.lower()
    title = clean_production_title(idea, run_id)

    media_map = {
        "md": ("text/markdown; charset=utf-8", f"{title}_Venture_Plan.md"),
        "pptx": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", f"{title}_Pitch_Deck.pptx"),
        "pdf": ("application/pdf", f"{title}_Executive_Report.pdf"),
        "csv": ("text/csv; charset=utf-8", f"{title}_Financial_Model.csv"),
    }

    if fmt_clean not in media_map:
        raise HTTPException(
            status_code=400,
            detail={"error": {"code": "UNSUPPORTED_FORMAT", "message": f"Export format '{fmt}' is not supported. Use pdf, pptx, md, or csv."}}
        )

    return media_map[fmt_clean]


async def _get_run_state(
    run_id: str,
    db: Optional[AsyncSession] = None,
    current_user: Optional[Dict[str, Any]] = None,
) -> dict[str, Any]:
    """Retrieve deliverables and score data for export generation from DB or fallback memory store."""
    run_rec = None
    outputs = []
    scores_map: dict[str, list[float]] = {}
    debate_log = []

    if db:
        try:
            run_uuid = uuid.UUID(run_id)
            r_stmt = select(Run).where(Run.id == run_uuid)
            r_res = await db.execute(r_stmt)
            run_rec = r_res.scalar_one_or_none()
            if run_rec and current_user is not None:
                owner_id = run_rec.options.get("_owner") if isinstance(run_rec.options, dict) else None
                _assert_run_owner(owner_id, current_user)

            out_stmt = select(AgentOutput).where(AgentOutput.run_id == run_uuid).order_by(desc(AgentOutput.version))
            out_res = await db.execute(out_stmt)
            outputs = out_res.scalars().all()

            sc_stmt = select(Score).where(Score.run_id == run_uuid).order_by(Score.created_at)
            sc_res = await db.execute(sc_stmt)
            for s in sc_res.scalars().all():
                scores_map.setdefault(s.target_agent, []).append(float(s.score))

            deb_stmt = select(DebateMessage).where(DebateMessage.run_id == run_uuid).order_by(DebateMessage.created_at)
            deb_res = await db.execute(deb_stmt)
            debate_log = [
                {
                    "round": d.round,
                    "from_agent": d.from_agent,
                    "to_agent": d.to_agent,
                    "type": "debate",
                    "content": d.content
                }
                for d in deb_res.scalars().all()
            ]
        except HTTPException:
            raise
        except Exception as e:
            logger.warning(f"Error querying DB for run state {run_id}: {e}")

    # Fallback to memory store if DB lookup did not yield run
    if not run_rec and run_id in _RUNS_MEM_STORE:
        mem_data = _RUNS_MEM_STORE[run_id]
        if current_user is not None:
            _assert_run_owner(mem_data.get("_owner"), current_user)
        return {
            "run_id": run_id,
            "idea": mem_data.get("idea", "Startup Package"),
            "status": mem_data.get("status", "completed"),
            "market": mem_data.get("market"),
            "prd": mem_data.get("prd"),
            "architecture": mem_data.get("architecture"),
            "pitch": mem_data.get("pitch"),
            "fact_check": mem_data.get("fact_check"),
            "telemetry": mem_data.get("telemetry"),
            "scores": mem_data.get("scores", {}),
            "debate_log": mem_data.get("debate_messages") or mem_data.get("debate_log", []),
            "token_usage": {"total": mem_data.get("total_tokens", 0)}
        }
    elif run_rec:
        def _parse_out(raw):
            if raw is None:
                return None
            if isinstance(raw, dict):
                return raw
            if isinstance(raw, str):
                try:
                    return json.loads(raw)
                except Exception:
                    return raw
            return raw

        market_data = _parse_out(next((o.output for o in outputs if o.agent == "market_analyst"), None))
        prd_data = _parse_out(next((o.output for o in outputs if o.agent == "pm"), None))
        arch_data = _parse_out(next((o.output for o in outputs if o.agent == "architect"), None))
        pitch_data = _parse_out(next((o.output for o in outputs if o.agent == "pitch_writer"), None))

        return {
            "run_id": run_id,
            "idea": run_rec.idea,
            "status": run_rec.status,
            "market": market_data,
            "prd": prd_data,
            "architecture": arch_data,
            "pitch": pitch_data,
            "fact_check": _parse_out(next((o.output for o in outputs if o.agent == "fact_check"), None)),
            "telemetry": _parse_out(next((o.output for o in outputs if o.agent == "telemetry"), None)),
            "scores": scores_map,
            "debate_log": debate_log,
            "token_usage": {"total": run_rec.total_tokens or 0}
        }
    else:
        raise HTTPException(
            status_code=404,
            detail={"error": {"code": "NOT_FOUND", "message": "Run not found or deliverables missing."}}
        )


@router.get("/runs/{run_id}/export")
async def export_file_endpoint(
    run_id: str,
    format: str = Query(default="md", pattern="^(pdf|pptx|md|markdown|csv)$"),
    db: Optional[AsyncSession] = Depends(get_async_db),
    current_user: Dict[str, Any] = Depends(require_auth),
):
    """Download exported package in PDF, PPTX, Markdown, or CSV format with clean production filenames."""
    state = await _get_run_state(run_id, db, current_user=current_user)
    fmt_clean = "md" if format.lower() == "markdown" else format.lower()
    media_type, filename = get_production_export_filename(state.get("idea", ""), run_id, fmt_clean)

    from backend.app.exporters.manager import ExportManager
    try:
        export_mgr = ExportManager()
        # Rendering PDF and slide decks must not stall heartbeats or other requests.
        stream = await asyncio.to_thread(export_mgr.export_in_memory, run_id, state, file_format=fmt_clean)
    except Exception as e:
        logger.error(f"Failed to generate in-memory export for {run_id} ({fmt_clean}): {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": {"code": "EXPORT_FAILED", "message": f"Failed to generate {fmt_clean} export. Retry or choose another format."}}
        )

    stream.seek(0)
    return StreamingResponse(
        stream,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"; filename*=UTF-8\'\'{filename}',
            "X-Run-Status": state["status"],
            "Access-Control-Expose-Headers": "Content-Disposition, X-Run-Status",
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0"
        }
    )


@router.get("/runs/{run_id}/download/{filename}")
async def direct_download_endpoint(
    run_id: str,
    filename: str,
    current_user: Dict[str, Any] = Depends(require_auth),
    db: Optional[AsyncSession] = Depends(get_async_db),
):
    """Direct URL download endpoint where the clean executive filename is embedded right in the URL path.
    
    Guarantees that direct browser navigation, Swagger UI, or download managers always
    save the file with the exact intended TitleCase name and correct file extension.
    Example: GET /api/v1/runs/{run_id}/download/Shopify_SEO_AI_Pitch_Deck.pptx
    """
    ext = os.path.splitext(filename)[1].lower().lstrip(".")
    if not ext:
        ext = "pdf"
    if ext == "markdown":
        ext = "md"

    valid_exts = {"pdf", "pptx", "md", "csv"}
    if ext not in valid_exts:
        raise HTTPException(
            status_code=400,
            detail={"error": {"code": "INVALID_FILENAME", "message": f"Unsupported file extension '{ext}'. Must be one of {valid_exts}"}}
        )

    state = await _get_run_state(run_id, db, current_user=current_user)
    media_type, canonical_filename = get_production_export_filename(state.get("idea", ""), run_id, ext)

    target_filename = filename if filename.lower().endswith(f".{ext}") else canonical_filename

    # Sanitize filename for Content-Disposition header injection
    safe_target = re.sub(r'["\\\r\n]', '_', target_filename)

    from backend.app.exporters.manager import ExportManager
    try:
        export_mgr = ExportManager()
        stream = export_mgr.export_in_memory(run_id, state, file_format=ext)
    except Exception as e:
        logger.error(f"Failed to generate direct download export for {run_id} ({ext}): {e}")
        raise HTTPException(
            status_code=500,
            detail={"error": {"code": "EXPORT_FAILED", "message": f"Failed to generate {ext} export."}}
        )

    stream.seek(0)
    return StreamingResponse(
        stream,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_target}"',
            "X-Run-Status": state["status"],
            "Access-Control-Expose-Headers": "Content-Disposition, X-Run-Status",
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0"
        }
    )


