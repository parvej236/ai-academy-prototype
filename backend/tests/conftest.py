"""Tests run against TEST_DATABASE_URL with a fresh schema per session."""

import os

os.environ["APP_ENV"] = "test"  # before the app is imported: test DB, no pooling, codes echoed

from collections.abc import AsyncIterator  # noqa: E402

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.core.security import hash_password, now  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Book, Course, CourseModule, Department, Lesson, Plan, User, UserStatus  # noqa: E402
from app.services.roles import ensure_system_roles, grant  # noqa: E402

PASSWORD = "Correct-horse-1"


@pytest.fixture(scope="session", autouse=True)
async def schema() -> AsyncIterator[None]:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with SessionLocal() as db:
        db.add(Department(id="customs", name="Customs", name_bn="কাস্টমস", tagline="t", description="d", hue=190, categories=["Classification"], for_who=[]))
        db.add(Plan(id="monthly", name="Monthly", price=1500, period="month", months=1, features=[], position=0))
        db.add(Plan(id="firm", name="Firm", price=2900, period="seat / quarter", months=3, features=[], min_seats=5, position=1))
        await db.flush()  # departments before the rows that point at them
        course = Course(slug="hs-classification", code="HS", title="HS classification in practice", department_id="customs", category="Classification", type="Video course", language="Bilingual", level="Foundation", instructor="X", status="published")
        mod = CourseModule(title="M1", position=0)
        mod.lessons = [Lesson(id="hs-1", title="L1", kind="video", minutes=10, position=0), Lesson(id="hs-2", title="L2", kind="video", minutes=10, position=1)]
        course.modules = [mod]
        db.add(course)
        db.add(Book(id="paper-book", sku="T-001", title="Paper book", title_bn="বই", author="A", department_id="customs", category="Classification", format="Paperback", language="English", edition="1st", year=2026, pages=10, isbn="978-0", publisher="P", price=500, mrp=600, stock=2, status="published"))
        db.add(Book(id="ebook", sku="T-002", title="An eBook", title_bn="ই", author="A", department_id="customs", category="Classification", format="eBook (PDF)", language="English", edition="1st", year=2026, pages=10, isbn="978-1", publisher="P", price=300, mrp=300, stock=0, status="published"))
        root = User(name="Root Admin", email="root@example.com", status=UserStatus.active, email_verified_at=now(), password_hash=hash_password(PASSWORD))
        db.add(root)
        await db.flush()
        await ensure_system_roles(db)
        await grant(db, root, "super_admin")
        await db.commit()
    yield
    await engine.dispose()


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


_phones = iter(range(10_000_000, 99_999_999, 7919))


def next_phone() -> str:
    """A fresh valid mobile number (sign-up requires one)."""
    return f"019{next(_phones):08d}"


async def signup_and_verify(c: AsyncClient, email: str, phone: str | None = None, password: str = PASSWORD) -> dict:
    r = await c.post("/api/v1/auth/signup", json={"name": "Test Person", "email": email, "phone": phone or next_phone(), "password": password})
    assert r.status_code == 201, r.text
    code = r.json()["dev_code"]
    r = await c.post("/api/v1/auth/verify-email", json={"email": email, "code": code})
    assert r.status_code == 200, r.text
    return r.json()


async def role_id(c: AsyncClient, key: str) -> str:
    """Id of a role by key; `c` must be signed in with users or roles access."""
    r = await c.get("/api/v1/admin/roles")
    assert r.status_code == 200, r.text
    return next(x["id"] for x in r.json() if x["key"] == key)


async def login(c: AsyncClient, identifier: str, password: str = PASSWORD) -> dict:
    r = await c.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(autouse=True)
async def default_settings() -> AsyncIterator[None]:
    """Admin-panel settings (security, AI agents, notification rules) start
    from their defaults in every test."""
    from sqlalchemy import delete

    from app.models import AppSetting
    from app.services.platform import clear_cache

    yield
    async with SessionLocal() as db:
        await db.execute(delete(AppSetting).where(AppSetting.key.in_(("security", "ai_agents", "notification_rules"))))
        await db.commit()
    clear_cache()
