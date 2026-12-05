"""The Gemini connection, managed by admins from the admin panel.

The API key is write-only: it can be saved, replaced, removed and tested,
but it is never sent back; responses show only its last four characters."""

from fastapi import APIRouter, Request

from app.core.errors import ApiError, forbidden
from app.deps import DB, AdminUser, StaffUser
from app.models import Department, Role, User
from app.schemas import AiConnectionIn, AiConnectionOut, AiTestIn, AiTestOut, AssistIn, AssistOut
from app.services import ai_assist
from app.services.ai_settings import MODELS, AiError, get_ai_config, get_row, hint, remove_key, save_ai, test_gemini
from app.services.courses import is_instructor, load_course
from app.services.auth import audit

router = APIRouter(prefix="/admin/ai", tags=["ai connection"])


async def _out(db: DB) -> AiConnectionOut:
    cfg = await get_ai_config(db)
    row = await get_row(db)
    by = await db.get(User, row.updated_by) if row and row.updated_by else None
    return AiConnectionOut(
        configured=cfg.ready,
        source=cfg.source,
        key_hint=hint(cfg.api_key) if cfg.ready else "",
        model=cfg.model,
        models=[*MODELS, *([] if cfg.model in MODELS else [cfg.model])],
        unreadable=cfg.unreadable,
        updated_at=row.updated_at if row else None,
        updated_by=by.name if by else None,
    )


@router.get("/connection", response_model=AiConnectionOut)
async def get_connection(db: DB, _: AdminUser) -> AiConnectionOut:
    return await _out(db)


@router.put("/connection", response_model=AiConnectionOut)
async def save_connection(body: AiConnectionIn, request: Request, db: DB, admin: AdminUser) -> AiConnectionOut:
    if not body.api_key and not (await get_ai_config(db)).ready:
        raise ApiError(422, "key_required", "Paste a Gemini API key.", fields={"api_key": "Paste a Gemini API key."})
    await save_ai(db, admin, body.api_key, body.model)
    detail = {"model": body.model, **({"key": hint(body.api_key)} if body.api_key else {})}
    await audit(db, "admin.ai_key_saved" if body.api_key else "admin.ai_settings_saved", admin, "setting", "ai", detail, request)
    await db.commit()
    return await _out(db)


@router.delete("/connection/key", response_model=AiConnectionOut)
async def delete_key(request: Request, db: DB, admin: AdminUser) -> AiConnectionOut:
    await remove_key(db, admin)
    await audit(db, "admin.ai_key_removed", admin, "setting", "ai", {}, request)
    await db.commit()
    return await _out(db)


@router.post("/connection/test", response_model=AiTestOut)
async def test_connection(body: AiTestIn, request: Request, db: DB, admin: AdminUser) -> AiTestOut:
    cfg = await get_ai_config(db)
    key = body.api_key or cfg.api_key
    model = body.model or cfg.model
    if not key:
        raise ApiError(422, "key_required", "Paste a Gemini API key to test.", fields={"api_key": "Paste a Gemini API key."})
    r = await test_gemini(key, model)
    await audit(db, "admin.ai_tested", admin, "setting", "ai", {"model": model, "ok": r.ok, "new_key": bool(body.api_key)}, request)
    await db.commit()
    return AiTestOut(ok=r.ok, message=r.message, ms=r.ms, model=model)


@router.post("/assist", response_model=AssistOut)
async def assist(body: AssistIn, request: Request, db: DB, user: StaffUser) -> AssistOut:
    """AI help while editing a lesson. Admins, and instructors of the course."""
    course = await load_course(db, body.course_slug)
    if user.role != Role.admin and not is_instructor(course, user):
        raise forbidden("You don't teach this course.")
    cfg = await get_ai_config(db)
    if not cfg.ready:
        raise ApiError(503, "ai_unavailable", "AI isn't set up yet. An admin can add a Gemini API key in AI agents → Connection.")
    try:
        text, questions = await ai_assist.assist(cfg, body, course, await db.get(Department, course.department_id))
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    await audit(db, "course.ai_assist", user, "course", course.slug, {"action": body.action, "kind": body.kind, "questions": len(questions)}, request)
    await db.commit()
    return AssistOut(text=text, questions=questions, model=cfg.model)
