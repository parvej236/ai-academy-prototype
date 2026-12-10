"""Live classes, the community forum and certificates."""

import secrets
from datetime import date

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, not_found
from app.deps import DB, CurrentUser, OptionalUser, PaidUser, Perm
from app.models import Certificate, Course, ForumGroup, GroupMember, LiveClass, LiveRegistration, Reply, Thread, ThreadVote, User
from app.schemas import (
    CertificateIssueIn,
    CertificateOut,
    GroupOut,
    LiveOut,
    Message,
    ReplyIn,
    ReplyOut,
    RevokeIn,
    ThreadDetail,
    ThreadIn,
    ThreadOut,
)
from app.services.notify import notify
from app.services.auth import audit

AdminUser = Perm("certificates")
router = APIRouter(tags=["community"])


def _role_label(user: User) -> str:
    return "Moderator" if user.can("community") else "Mentor" if user.has_mentor_panel else "Member"


# ---------- live classes ----------
@router.get("/live", response_model=list[LiveOut])
async def live(db: DB, user: OptionalUser) -> list[LiveOut]:
    rows = (await db.scalars(select(LiveClass).order_by(LiveClass.starts_at))).all()
    mine: set[str] = set()
    if user:
        mine = set((await db.scalars(select(LiveRegistration.live_id).where(LiveRegistration.user_id == user.id))).all())
    return [LiveOut.model_validate(x).model_copy(update={"is_registered": x.id in mine}) for x in rows]


@router.post("/live/{live_id}/register", response_model=LiveOut)
async def toggle_registration(live_id: str, user: PaidUser, db: DB) -> LiveOut:
    lc = await db.get(LiveClass, live_id, with_for_update=True)
    if not lc:
        raise not_found("Live class not found.")
    reg = await db.get(LiveRegistration, (user.id, live_id))
    if reg:
        await db.delete(reg)
        lc.registered = max(0, lc.registered - 1)
    else:
        db.add(LiveRegistration(user_id=user.id, live_id=live_id))
        lc.registered += 1
    await db.commit()
    return LiveOut.model_validate(lc).model_copy(update={"is_registered": not reg})


# ---------- community ----------
@router.get("/community/groups", response_model=list[GroupOut])
async def groups(db: DB, user: OptionalUser) -> list[GroupOut]:
    rows = (await db.scalars(select(ForumGroup).order_by(ForumGroup.members.desc()))).all()
    joined: set[str] = set()
    if user:
        joined = set((await db.scalars(select(GroupMember.group_id).where(GroupMember.user_id == user.id))).all())
    return [GroupOut.model_validate(g).model_copy(update={"joined": g.id in joined}) for g in rows]


@router.post("/community/groups/{group_id}/join", response_model=GroupOut)
async def toggle_join(group_id: str, user: PaidUser, db: DB) -> GroupOut:
    g = await db.get(ForumGroup, group_id, with_for_update=True)
    if not g:
        raise not_found("Group not found.")
    m = await db.get(GroupMember, (user.id, group_id))
    if m:
        await db.delete(m)
        g.members = max(0, g.members - 1)
    else:
        db.add(GroupMember(user_id=user.id, group_id=group_id))
        g.members += 1
    await db.commit()
    return GroupOut.model_validate(g).model_copy(update={"joined": not m})


@router.get("/community/threads", response_model=list[ThreadOut])
async def threads(db: DB, group: str | None = None, q: str | None = Query(default=None, max_length=100)) -> list[ThreadOut]:
    counts = select(Reply.thread_id, func.count().label("n")).group_by(Reply.thread_id).subquery()
    stmt = select(Thread, func.coalesce(counts.c.n, 0)).outerjoin(counts, counts.c.thread_id == Thread.id)
    if group:
        stmt = stmt.where(Thread.group_id == group)
    if q:
        stmt = stmt.where(func.lower(Thread.title).like(f"%{q.lower()}%"))
    rows = (await db.execute(stmt.order_by(Thread.pinned.desc(), Thread.created_at.desc()))).all()
    return [ThreadOut.model_validate(t).model_copy(update={"reply_count": n}) for t, n in rows]


async def _thread(db: DB, thread_id: str) -> Thread:
    t = await db.scalar(select(Thread).where(Thread.id == thread_id).options(selectinload(Thread.replies)))
    if not t:
        raise not_found("Thread not found.")
    return t


def _detail(t: Thread) -> ThreadDetail:
    return ThreadDetail(
        **ThreadOut.model_validate(t).model_dump(exclude={"reply_count"}),
        reply_count=len(t.replies),
        replies=[ReplyOut.model_validate(r) for r in t.replies],
    )


@router.get("/community/threads/{thread_id}", response_model=ThreadDetail)
async def thread(thread_id: str, db: DB) -> ThreadDetail:
    t = await _thread(db, thread_id)
    t.views += 1
    await db.commit()
    return _detail(await _thread(db, thread_id))


@router.post("/community/threads", response_model=ThreadDetail, status_code=201)
async def new_thread(body: ThreadIn, request: Request, user: PaidUser, db: DB) -> ThreadDetail:
    if not await db.get(ForumGroup, body.group_id):
        raise ApiError(422, "bad_group", "Pick a group.")
    t = Thread(
        id="t" + secrets.token_hex(6),
        group_id=body.group_id,
        author_id=user.id,
        author_name=user.name,
        author_role=_role_label(user),
        title=body.title.strip(),
        body=body.body.strip(),
        tags=[x.strip()[:24] for x in body.tags if x.strip()],
    )
    db.add(t)
    await audit(db, "community.thread_created", user, "thread", t.id, request=request)
    await db.commit()
    return _detail(await _thread(db, t.id))


@router.post("/community/threads/{thread_id}/replies", response_model=ReplyOut, status_code=201)
async def reply(thread_id: str, body: ReplyIn, user: PaidUser, db: DB) -> ReplyOut:
    await _thread(db, thread_id)
    r = Reply(id="r" + secrets.token_hex(6), thread_id=thread_id, author_id=user.id, author_name=user.name, author_role=_role_label(user), body=body.body.strip())
    db.add(r)
    await db.commit()
    return ReplyOut.model_validate(r)


@router.post("/community/threads/{thread_id}/vote", response_model=ThreadOut)
async def vote(thread_id: str, user: PaidUser, db: DB) -> ThreadOut:
    t = await db.get(Thread, thread_id, with_for_update=True)
    if not t:
        raise not_found("Thread not found.")
    if not await db.get(ThreadVote, (user.id, thread_id)):
        db.add(ThreadVote(user_id=user.id, thread_id=thread_id))
        t.votes += 1
        await db.commit()
    return ThreadOut.model_validate(t)


# ---------- certificates ----------
async def _cert_out(db: DB, c: Certificate) -> CertificateOut:
    title = await db.scalar(select(Course.title).where(Course.slug == c.course_slug))
    return CertificateOut.model_validate(c).model_copy(update={"course_title": title})


@router.get("/certificates/verify/{serial}", response_model=CertificateOut)
async def verify_certificate(serial: str, db: DB) -> CertificateOut:
    """Public check for employers. Shows the name, course, date and status."""
    c = await db.scalar(select(Certificate).where(func.upper(Certificate.serial) == serial.strip().upper()))
    if not c:
        raise not_found("No certificate with that serial number.")
    return await _cert_out(db, c)


@router.get("/me/certificates", response_model=list[CertificateOut])
async def my_certificates(user: CurrentUser, db: DB) -> list[CertificateOut]:
    rows = (await db.scalars(select(Certificate).where(Certificate.user_id == user.id).order_by(Certificate.issued.desc()))).all()
    return [await _cert_out(db, c) for c in rows]


@router.post("/admin/certificates", response_model=CertificateOut, status_code=201)
async def issue(body: CertificateIssueIn, request: Request, db: DB, admin: AdminUser) -> CertificateOut:
    user = await db.get(User, body.user_id)
    if not user:
        raise not_found("User not found.")
    if not await db.scalar(select(Course.id).where(Course.slug == body.course_slug)):
        raise not_found("Course not found.")
    year = date.today().year
    n = (await db.scalar(select(func.count()).select_from(Certificate))) or 0
    serial = f"AIA-{year}-{n + 1 + 4000:05d}"
    while await db.scalar(select(Certificate.id).where(Certificate.serial == serial)):
        n += 1
        serial = f"AIA-{year}-{n + 1 + 4000:05d}"
    c = Certificate(serial=serial, user_id=user.id, student_name=user.name, course_slug=body.course_slug, issued=date.today(), score=body.score, template=body.template)
    db.add(c)
    await audit(db, "admin.certificate_issued", admin, "certificate", serial, {"user": str(user.id)}, request)
    await notify(db, user, "certificate_issued", "You've earned a certificate", f"Certificate {serial} is in your account. Anyone can check it at /verify.", "/app/certificates")
    await db.commit()
    return await _cert_out(db, c)


@router.post("/admin/certificates/{serial}/revoke", response_model=Message)
async def revoke(serial: str, body: RevokeIn, request: Request, db: DB, admin: AdminUser) -> Message:
    c = await db.scalar(select(Certificate).where(Certificate.serial == serial))
    if not c:
        raise not_found("Certificate not found.")
    c.status = "revoked"
    c.revoked_reason = body.reason
    await audit(db, "admin.certificate_revoked", admin, "certificate", serial, {"reason": body.reason}, request)
    await db.commit()
    return Message(message=f"{serial} revoked. The verification page now shows it as revoked.")
