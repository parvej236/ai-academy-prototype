"""AI Academy API (FastAPI).

Run:   uvicorn app.main:app --reload --port 8000      (from backend/)
Docs:  http://localhost:8000/api/docs
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.db import SessionLocal
from app.routers import admin_ai, admin_billing, admin_courses, admin_drive, admin_live, admin_questions, admin_roles, admin_security, admin_settings, admin_users, api_keys, auth, billing, books, catalog, community, media, notifications, users
from app.services.bootstrap import ensure_initial_accounts

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("ai_academy")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """On start-up: create the initial admin, mentor and student if missing."""
    if settings.APP_ENV != "test":
        try:
            async with SessionLocal() as db:
                await ensure_initial_accounts(db)
        except Exception:  # noqa: BLE001 - e.g. tables not migrated yet; the API should still start
            log.exception("Initial accounts were not created (has `alembic upgrade head` run?)")
    yield

app = FastAPI(
    title="AI Academy API",
    version="1.0.0",
    description="Backend for AI Academy (Module 13 of Tradevics AI): accounts, catalogue, book stall, plans, learning and community.",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def check_origin(request: Request, call_next):  # type: ignore[no-untyped-def]
    """Cookies carry the session, so a state-changing request from another
    site is refused (CSRF), on top of SameSite=Lax cookies."""
    origin = request.headers.get("origin")
    if request.method in UNSAFE and origin and origin not in settings.allowed_origins:
        return JSONResponse({"detail": {"code": "bad_origin", "message": "Request refused."}}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith("/api/v1/auth") or request.url.path.startswith("/api/v1/users/me"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    """One message per field, in words a person can act on."""
    fields: dict[str, str] = {}
    for err in exc.errors():
        loc = [str(p) for p in err["loc"] if p not in ("body", "query", "path")]
        key = ".".join(loc) or "request"
        msg = str(err.get("msg", "Invalid value"))
        fields.setdefault(key, msg.removeprefix("Value error, "))
    first = next(iter(fields.values()), "Check the form and try again.")
    return JSONResponse(status_code=422, content={"detail": {"code": "validation_error", "message": first, "fields": fields}})


for r in (
    auth.router, users.router, admin_users.router, admin_roles.router, admin_settings.router, admin_security.router, admin_billing.router, admin_courses.router, admin_drive.router, admin_live.router, admin_questions.router,
    admin_ai.router, api_keys.router, notifications.router, media.router, catalog.router, billing.router, books.router, community.router,
):
    app.include_router(r, prefix="/api/v1")


@app.get("/api/v1/health", tags=["health"])
async def health() -> dict:
    async with SessionLocal() as db:
        await db.execute(text("select 1"))
    return {"status": "ok", "env": settings.APP_ENV}
