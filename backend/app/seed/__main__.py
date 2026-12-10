"""Seed the database with the academy's content and demo accounts.

    python -m app.seed                # courses, books, live classes, community (safe to re-run)
    python -m app.seed --demo-users   # also sample learner accounts, for local testing only

Content comes from app/seed/data.json, exported from the frontend's dummy
data by tools/seed-export/export.mjs, so both start from the same courses,
books and community posts. Demo accounts use SEED_DEMO_PASSWORD and are
opt-in (--demo-users) and never created when APP_ENV=prod. Real staff
accounts are made with `python -m app.cli create-admin` and Admin → Users.
"""

import asyncio
import json
import logging
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password, now
from app.db import SessionLocal
from app.services.roles import ensure_system_roles, grant
from app.models import (
    Book,
    BookOrder,
    Certificate,
    Course,
    CourseModule,
    Department,
    Enrolment,
    ForumGroup,
    Lesson,
    LessonProgress,
    LiveClass,
    OrderItem,
    Plan,
    Reply,
    Subscription,
    Thread,
    User,
    UserStatus,
)

log = logging.getLogger("seed")
DATA = json.loads((Path(__file__).parent / "data.json").read_text())
MONTHS = {"monthly": 1, "professional": 3, "firm": 3}


def ts(s: str) -> datetime:
    d = datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=UTC)


async def seed_content(db: AsyncSession) -> None:
    for i, d in enumerate(DATA["departments"]):
        if not await db.get(Department, d["id"]):
            db.add(Department(id=d["id"], name=d["name"], name_bn=d["nameBn"], tagline=d["tagline"], description=d["description"], hue=d["hue"], learners=d["learners"], categories=d["categories"], for_who=d["forWho"], position=i))
    for i, p in enumerate(DATA["plans"]):
        if not await db.get(Plan, p["id"]):
            db.add(Plan(id=p["id"], name=p["name"], price=p["price"], period=p["period"], months=MONTHS.get(p["id"], 1), for_who=p["for"], features=p["features"], min_seats=5 if p["id"] == "firm" else 1, position=i))
    await db.flush()

    seen_lessons: set[str] = set((await db.scalars(select(Lesson.id))).all())
    for c in DATA["courses"]:
        if await db.scalar(select(Course.id).where(Course.slug == c["slug"])):
            continue
        course = Course(
            slug=c["slug"], code=c["code"], title=c["title"], summary=c["summary"], department_id=c["department"], category=c["category"],
            type=c["type"], language=c["language"], level=c["level"], hours=c["hours"], rating=c["rating"], learners=c["learners"],
            instructor=c["instructor"], instructor_title=c.get("instructorTitle", ""), audience=c.get("audience", []), outcomes=c.get("outcomes", []),
            hue=c["hue"], status=c["status"],
        )
        for mi, m in enumerate(c["modules"]):
            mod = CourseModule(title=m["title"], position=mi)
            for li, lesson in enumerate(m["lessons"]):
                lid = lesson["id"] if lesson["id"] not in seen_lessons else f"{c['slug']}:{lesson['id']}"
                seen_lessons.add(lid)
                mod.lessons.append(Lesson(id=lid, title=lesson["title"], kind=lesson["kind"], minutes=lesson["minutes"], preview=bool(lesson.get("preview")), position=li))
            course.modules.append(mod)
        db.add(course)

    for b in DATA["books"]:
        if not await db.get(Book, b["id"]):
            db.add(Book(
                id=b["id"], sku=b["sku"], title=b["title"], title_bn=b["titleBn"], author=b["author"], department_id=b["department"], category=b["category"],
                format=b["format"], language=b["language"], edition=b["edition"], year=b["year"], pages=b["pages"], isbn=b["isbn"], publisher=b["publisher"],
                price=b["price"], mrp=b["mrp"], stock=b["stock"], shelf=b["shelf"], hue=b["hue"], rating=b["rating"], sold=b["sold"], status=b["status"],
                featured=bool(b.get("featured")), summary=b["summary"], contents=b["contents"], course_slug=b.get("course"),
            ))
    await db.flush()

    titles = {b["id"]: b["title"] for b in DATA["books"]}
    for o in DATA["orders"]:
        if await db.get(BookOrder, o["id"]):
            continue
        sub = sum(i["qty"] * i["price"] for i in o["items"])
        order = BookOrder(id=o["id"], customer=o["customer"], phone=o["phone"].replace("-", ""), delivery=o["delivery"], address=o.get("address"), payment=o["payment"], status=o["status"], subtotal=sub, delivery_fee=o["total"] - sub, total=o["total"])
        order.items = [OrderItem(book_id=i["bookId"], title=titles.get(i["bookId"], i["bookId"]), qty=i["qty"], price=i["price"]) for i in o["items"]]
        order.created_at = ts(o["at"])
        db.add(order)

    for lc in DATA["liveClasses"]:
        if not await db.get(LiveClass, lc["id"]):
            db.add(LiveClass(id=lc["id"], title=lc["title"], expert=lc["expert"], expert_title=lc.get("expertTitle", ""), starts_at=ts(lc["start"]), minutes=lc["minutes"], course_slug=lc.get("course"), status=lc["status"], registered=lc.get("registered", 0)))
    for g in DATA["forumGroups"]:
        if not await db.get(ForumGroup, g["id"]):
            db.add(ForumGroup(id=g["id"], name=g["name"], description=g["description"], members=g["members"], hue=g["hue"], moderators=g.get("moderators", [])))
    await db.flush()
    for t in DATA["forumThreads"]:
        if await db.get(Thread, t["id"]):
            continue
        th = Thread(id=t["id"], group_id=t["group"], author_name=t["author"], author_role=t["role"], title=t["title"], body=t["body"], tags=t.get("tags", []), votes=t.get("votes", 0), views=t.get("views", 0), pinned=bool(t.get("pinned")), created_at=ts(t["at"]))
        th.replies = [Reply(id=f"{t['id']}-{r['id']}", author_name=r["author"], author_role=r["role"], body=r["body"], votes=r.get("votes", 0), created_at=ts(r["at"])) for r in t.get("replies", [])]
        db.add(th)


DEMO = [
    # name, email, phone, role key (None: a student), status, plan, org, group
    ("Academy Admin", "admin@example.com", None, "super_admin", UserStatus.active, None, "Tradevics AI", None),
    ("Shirin Akter", "shirin@example.com", "01811000222", "mentor", UserStatus.active, None, "AI Academy", "C&F Agent"),
    ("Nadia Karim", "nadia.k@example.com", "01711000111", None, UserStatus.active, "professional", "Karim Traders", "Importer"),
    ("Rashed Mahmud", "rashed.m@example.com", "01711234567", None, UserStatus.active, "monthly", "Mahmud Imports", "Importer"),
    ("Farzana Yeasmin", "farzana.y@example.com", "01819445566", None, UserStatus.active, "firm", "Benapole Clearing Ltd.", "C&F Agent"),
    ("Tanjila Akter", "tanjila.a@example.com", "01555102030", None, UserStatus.pending, None, "Independent", "Student / aspiring agent"),
    ("Shafiqul Islam", "shafiqul.i@example.com", "01611908070", None, UserStatus.active, None, "Islam Trading", "Exporter"),
    ("Imran Hossain", "imran.h@example.com", "01912778899", "mentor", UserStatus.active, None, "AI Academy", "Tax Practitioner"),
    ("Mehedi Hasan", "mehedi.h@example.com", "01313445500", None, UserStatus.suspended, "monthly", "Delta Logistics Ltd", "Freight Forwarder"),
    ("Sumaiya Rahman", "sumaiya.r@example.com", None, None, UserStatus.active, "professional", "Rahman & Co", "Tax Practitioner"),
]


async def seed_users(db: AsyncSession) -> None:
    if settings.APP_ENV == "prod":
        log.info("APP_ENV=prod: skipping demo accounts")
        return
    if not settings.SEED_DEMO_PASSWORD:
        log.warning("SEED_DEMO_PASSWORD is empty: skipping demo accounts")
        return
    pw = hash_password(settings.SEED_DEMO_PASSWORD)
    await ensure_system_roles(db)
    for i, (name, email, phone, role, status, plan, org, group) in enumerate(DEMO):
        if await db.scalar(select(User).where(func.lower(User.email) == email)):
            continue
        u = User(name=name, email=email, phone=phone, status=status, org=org, work_group=group, password_hash=pw, email_verified_at=None if status == UserStatus.pending else now())
        u.created_at = now() - timedelta(days=90 - i * 7)
        if status == UserStatus.active:
            u.last_login_at = now() - timedelta(hours=i * 9 + 1)
        db.add(u)
        await db.flush()
        if role:
            await grant(db, u, role)
        if plan:
            db.add(Subscription(user_id=u.id, plan_id=plan, status="active", seats=5 if plan == "firm" else 1, current_period_end=now() + timedelta(days=30 * MONTHS[plan])))

    # Nadia's enrolments and progress, as in the frontend demo
    nadia = await db.scalar(select(User).where(User.email == "nadia.k@example.com"))
    if nadia and not await db.scalar(select(Enrolment.id).where(Enrolment.user_id == nadia.id)):
        done = {
            "asycuda-world": ["aw-1", "aw-2", "aw-3", "aw-4", "aw-5", "aw-6"],
            "hs-classification": ["hs-1", "hs-2", "hs-3", "hs-4", "hs-5", "hs-6", "hs-7"],
            "customs-valuation": ["cv-1"],
        }
        for slug, lessons in done.items():
            cid = await db.scalar(select(Course.id).where(Course.slug == slug))
            if cid:
                db.add(Enrolment(user_id=nadia.id, course_id=cid))
                for lid in lessons:
                    if await db.get(Lesson, lid):
                        db.add(LessonProgress(user_id=nadia.id, lesson_id=lid))

    # certificates, linked to a demo account when the name matches
    for c in DATA["certificates"]:
        if await db.scalar(select(Certificate.id).where(Certificate.serial == c["serial"])):
            continue
        owner = await db.scalar(select(User.id).where(User.name == c["student"]))
        db.add(Certificate(serial=c["serial"], user_id=owner, student_name=c["student"], course_slug=c["course"], issued=date.fromisoformat(c["issued"]), score=c["score"], status=c["status"], template=c.get("template", "Standard")))


async def main(demo_users: bool) -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    async with SessionLocal() as db:
        await seed_content(db)
        if demo_users:
            await seed_users(db)
        await db.commit()
        # the initial admin, mentor and student from INIT_* settings
        from app.services.bootstrap import ensure_initial_accounts

        await ensure_initial_accounts(db)
        await db.commit()
        counts = {m.__tablename__: await db.scalar(select(func.count()).select_from(m)) for m in (User, Course, Lesson, Book, BookOrder, LiveClass, Thread, Certificate, Subscription)}
    log.info("seeded: %s", counts)


if __name__ == "__main__":
    import sys

    asyncio.run(main("--demo-users" in sys.argv[1:]))
