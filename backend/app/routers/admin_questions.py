"""The question bank (/admin/questions): MCQ and written questions filed by
department and category, for quizzes, mock papers and exams.

Everything needs the "questions" permission. AI-written questions arrive as
drafts; `POST /bulk` with `approve` moves them to the live pool."""

import uuid

from fastapi import APIRouter, Query, Request
from pydantic import ValidationError
from sqlalchemy import Select, delete, func, or_, select, update

from app.core.errors import ApiError, not_found
from app.deps import DB, Perm
from app.models import BankQuestion, Department, User
from app.schemas import (
    BankBulkIn,
    BankBulkOut,
    BankGenerateIn,
    BankGenerateOut,
    BankImportError,
    BankImportIn,
    BankImportOut,
    BankPage,
    BankQuestionIn,
    BankQuestionOut,
    BankStats,
    Message,
)
from app.services import question_writer
from app.services.agents import agent_config, run_logged
from app.services.ai_settings import AiError
from app.services.auth import audit

router = APIRouter(prefix="/admin/questions", tags=["question bank"])
Staff = Perm("questions")


async def _out(db: DB, rows: list[BankQuestion]) -> list[BankQuestionOut]:
    ids = {r.created_by for r in rows if r.created_by}
    names = dict((await db.execute(select(User.id, User.name).where(User.id.in_(ids)))).all()) if ids else {}
    return [BankQuestionOut.model_validate(r).model_copy(update={"author": names.get(r.created_by, "")}) for r in rows]


async def _place(db: DB, department_id: str, category: str) -> Department:
    """The department must exist; the category must be one of its own."""
    d = await db.get(Department, department_id)
    if not d:
        raise ApiError(422, "bad_department", "Pick a department.", fields={"department_id": "Pick a department."})
    if category and category not in d.categories:
        raise ApiError(422, "bad_category", f"{d.name} has no category called {category}.", fields={"category": "Pick one of the department's categories."})
    return d


async def _get(db: DB, qid: uuid.UUID) -> BankQuestion:
    q = await db.get(BankQuestion, qid)
    if not q:
        raise not_found("Question not found.")
    return q


def _filter(
    stmt: Select,
    q: str,
    department: str,
    category: str,
    kind: str,
    difficulty: str,
    status: str,
    source: str,
) -> Select:
    if q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(BankQuestion.text).like(like), func.lower(BankQuestion.explanation).like(like), func.lower(BankQuestion.model_answer).like(like)))
    if department:
        stmt = stmt.where(BankQuestion.department_id == department)
    if category:
        # "-" = questions filed under the department only, without a category
        stmt = stmt.where(BankQuestion.category == ("" if category == "-" else category))
    for col, v in ((BankQuestion.kind, kind), (BankQuestion.difficulty, difficulty), (BankQuestion.status, status), (BankQuestion.source, source)):
        if v:
            stmt = stmt.where(col == v)
    return stmt


@router.get("", response_model=BankPage)
async def list_questions(
    db: DB,
    _: Staff,
    q: str = Query("", max_length=200),
    department: str = Query("", max_length=20),
    category: str = Query("", max_length=80),
    kind: str = Query("", pattern="^(|mcq|written)$"),
    difficulty: str = Query("", pattern="^(|easy|medium|hard)$"),
    status: str = Query("", pattern="^(|draft|live)$"),
    source: str = Query("", pattern="^(|manual|ai)$"),
    sort: str = Query("new", pattern="^(new|old|updated)$"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
) -> BankPage:
    args = (q, department, category, kind, difficulty, status, source)
    total = await db.scalar(_filter(select(func.count()).select_from(BankQuestion), *args)) or 0
    order = {"new": BankQuestion.created_at.desc(), "old": BankQuestion.created_at.asc(), "updated": BankQuestion.updated_at.desc()}[sort]
    rows = (await db.scalars(_filter(select(BankQuestion), *args).order_by(order, BankQuestion.id).offset((page - 1) * size).limit(size))).all()
    return BankPage(items=await _out(db, list(rows)), total=total, page=page, size=size)


@router.get("/stats", response_model=BankStats)
async def stats(db: DB, _: Staff) -> BankStats:
    by_status = dict((await db.execute(select(BankQuestion.status, func.count()).group_by(BankQuestion.status))).all())
    by_kind = dict((await db.execute(select(BankQuestion.kind, func.count()).group_by(BankQuestion.kind))).all())
    by_dept = dict((await db.execute(select(BankQuestion.department_id, func.count()).group_by(BankQuestion.department_id))).all())
    return BankStats(
        total=sum(by_status.values()),
        live=by_status.get("live", 0),
        drafts=by_status.get("draft", 0),
        mcq=by_kind.get("mcq", 0),
        written=by_kind.get("written", 0),
        by_department=by_dept,
    )


@router.post("", response_model=BankQuestionOut, status_code=201)
async def create_question(body: BankQuestionIn, db: DB, admin: Staff, request: Request) -> BankQuestionOut:
    await _place(db, body.department_id, body.category)
    row = BankQuestion(**body.model_dump(), source="manual", created_by=admin.id)
    db.add(row)
    await db.flush()
    await audit(db, "question.created", admin, "question", row.id, {"department": row.department_id, "kind": row.kind}, request)
    await db.commit()
    await db.refresh(row)
    return (await _out(db, [row]))[0]


@router.get("/{qid}", response_model=BankQuestionOut)
async def get_question(qid: uuid.UUID, db: DB, _: Staff) -> BankQuestionOut:
    return (await _out(db, [await _get(db, qid)]))[0]


@router.put("/{qid}", response_model=BankQuestionOut)
async def update_question(qid: uuid.UUID, body: BankQuestionIn, db: DB, admin: Staff, request: Request) -> BankQuestionOut:
    row = await _get(db, qid)
    await _place(db, body.department_id, body.category)
    for k, v in body.model_dump().items():
        setattr(row, k, v)
    await audit(db, "question.updated", admin, "question", row.id, {}, request)
    await db.commit()
    await db.refresh(row)
    return (await _out(db, [row]))[0]


@router.delete("/{qid}", response_model=Message)
async def delete_question(qid: uuid.UUID, db: DB, admin: Staff, request: Request) -> Message:
    row = await _get(db, qid)
    await db.delete(row)
    await audit(db, "question.deleted", admin, "question", qid, {}, request)
    await db.commit()
    return Message(message="Question deleted.")


@router.post("/bulk", response_model=BankBulkOut)
async def bulk(body: BankBulkIn, db: DB, admin: Staff, request: Request) -> BankBulkOut:
    where = BankQuestion.id.in_(body.ids)
    if body.action == "delete":
        r = await db.execute(delete(BankQuestion).where(where))
    elif body.action in ("approve", "draft"):
        r = await db.execute(update(BankQuestion).where(where).values(status="live" if body.action == "approve" else "draft"))
    else:
        if not body.department_id:
            raise ApiError(422, "bad_department", "Pick a department.", fields={"department_id": "Pick a department."})
        category = " ".join((body.category or "").split())
        await _place(db, body.department_id, category)
        r = await db.execute(update(BankQuestion).where(where).values(department_id=body.department_id, category=category))
    await audit(db, f"question.bulk_{body.action}", admin, "question", None, {"count": r.rowcount}, request)
    await db.commit()
    return BankBulkOut(done=r.rowcount or 0)


@router.post("/generate", response_model=BankGenerateOut)
async def generate(body: BankGenerateIn, db: DB, admin: Staff, request: Request) -> BankGenerateOut:
    """Draft questions with the question writer agent and save them as drafts."""
    body.category = " ".join(body.category.split())
    dept = await _place(db, body.department_id, body.category)
    ag = await agent_config(db, "question_writer", admin)
    try:
        async with run_logged(db, "question_writer", ag.ai.model, admin.id, f"{dept.name} {body.category} · {body.count} {body.kind}"[:200]):
            items, sources = await question_writer.generate(ag.ai, db, dept, body, ag.temperature)
    except AiError as e:
        raise ApiError(502, "ai_failed", str(e)) from e
    if not items:
        await db.commit()  # keep the run log
        raise ApiError(502, "ai_failed", "The AI didn't write any usable questions. Try again, or give it a focus.")
    rows = [BankQuestion(**i.model_dump(), source="ai", created_by=admin.id) for i in items]
    db.add_all(rows)
    await db.flush()
    await audit(db, "question.generated", admin, "question", None, {"department": dept.id, "category": body.category, "count": len(rows)}, request)
    await db.commit()
    for r in rows:
        await db.refresh(r)
    return BankGenerateOut(items=await _out(db, rows), sources=sources, model=ag.ai.model)


def _first_error(e: ValidationError) -> str:
    err = e.errors()[0]
    msg = str(err.get("msg", "Check this question.")).removeprefix("Value error, ")
    where = ".".join(str(x) for x in err.get("loc", ()) if not isinstance(x, int))
    return msg if err.get("type") == "value_error" or not where else f"{where.replace('_', ' ')}: {msg}"


@router.post("/import", response_model=BankImportOut)
async def import_questions(body: BankImportIn, db: DB, admin: Staff, request: Request) -> BankImportOut:
    """Bulk add. Rows that pass are saved (unless `dry_run`); the others are
    reported with their index and what's wrong, and nothing is saved for them."""
    depts = {d.id: d for d in (await db.scalars(select(Department))).all()}
    good: list[BankQuestionIn] = []
    errors: list[BankImportError] = []
    for i, raw in enumerate(body.rows):
        try:
            q = BankQuestionIn.model_validate(raw)
        except ValidationError as e:
            errors.append(BankImportError(row=i, message=_first_error(e)))
            continue
        d = depts.get(q.department_id)
        if not d:
            errors.append(BankImportError(row=i, message=f"No department called {q.department_id or '(blank)'}."))
        elif q.category and q.category not in d.categories:
            errors.append(BankImportError(row=i, message=f"{d.name} has no category called {q.category}."))
        else:
            good.append(q)
    created = 0
    if not body.dry_run and good:
        db.add_all([BankQuestion(**q.model_dump(), source="manual", created_by=admin.id) for q in good])
        created = len(good)
        await audit(db, "question.imported", admin, "question", None, {"count": created, "skipped": len(errors)}, request)
        await db.commit()
    return BankImportOut(valid=len(good), errors=errors, created=created)
