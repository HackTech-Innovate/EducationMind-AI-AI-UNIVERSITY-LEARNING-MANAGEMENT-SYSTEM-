"""FastAPI application factory with security middleware and routers."""
from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.routers import (
    admin,
    ai_chat,
    ai_exams,
    ai_notes,
    ai_viva,
    analytics,
    assignments,
    auth,
    documents,
    notifications,
    study_plans,
    subjects,
    teacher,
)
from app.core.config import settings
from app.core.database import SessionLocal, init_db

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("edumind")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    (settings.storage_dir / "documents").mkdir(parents=True, exist_ok=True)
    (settings.storage_dir / "avatars").mkdir(parents=True, exist_ok=True)
    init_db()
    logger.info("EduMind AI ready • environment=%s • AI=%s", settings.environment, "on" if settings.ai_configured else "off")
    yield


app = FastAPI(
    title="EduMind AI",
    version="1.0.0",
    description="AI-powered university learning management system",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
    expose_headers=["Content-Disposition"],
    max_age=600,
)

app.add_middleware(GZipMiddleware, minimum_size=800, compresslevel=5)


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int) -> bool:
        now = time.monotonic()
        bucket = self._hits[key]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= limit:
            return False
        bucket.append(now)
        return True


limiter = SlidingWindowLimiter()


@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next):
    path = request.url.path
    if request.method != "OPTIONS" and path.startswith("/api"):
        client = request.client.host if request.client else "unknown"
        is_ai = path.startswith("/api/ai") or path == "/api/analytics/advice"
        limit = settings.ai_rate_limit_per_minute if is_ai else settings.rate_limit_per_minute
        if not limiter.allow(f"{client}:{'ai' if is_ai else 'api'}", limit):
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={"detail": "Too many requests. Please wait a minute and retry."},
                headers={"Retry-After": "60"},
            )
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if not settings.debug:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.get("/api/health", tags=["system"])
def health():
    db_ok = True
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.app_name,
        "environment": settings.environment,
        "database": "ok" if db_ok else "error",
        "ai_configured": settings.ai_configured,
        "gemini_model": settings.gemini_model,
    }


@app.get("/api", tags=["system"])
def api_root():
    return {
        "name": settings.app_name,
        "docs": "/api/docs",
        "health": "/api/health",
        "version": "1.0.0",
    }


@app.exception_handler(Exception)
async def unhandled_exception(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please retry."},
    )


for router in (
    auth.router,
    subjects.router,
    documents.router,
    ai_notes.router,
    ai_chat.router,
    ai_exams.router,
    ai_viva.router,
    study_plans.router,
    analytics.router,
    assignments.router,
    teacher.router,
    admin.router,
    notifications.router,
):
    app.include_router(router, prefix=settings.api_prefix)
