from httpx import AsyncClient

from app.core.config import settings
from app.db import SessionLocal
from app.services.bootstrap import ensure_initial_accounts

A = "/api/v1/auth"


def configure(monkeypatch, **values: str) -> None:  # type: ignore[no-untyped-def]
    for k, v in values.items():
        monkeypatch.setattr(settings, k, v)


async def test_creates_admin_mentor_student_once(client: AsyncClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    configure(
        monkeypatch,
        INIT_ADMIN_EMAIL="init.admin@example.com", INIT_ADMIN_PASSWORD="Init-admin-1",
        INIT_MENTOR_EMAIL="init.mentor@example.com", INIT_MENTOR_PASSWORD="Init-mentor-1",
        INIT_STUDENT_EMAIL="init.student@example.com", INIT_STUDENT_PASSWORD="Init-student-1", INIT_STUDENT_PLAN="monthly",
    )
    async with SessionLocal() as db:
        created = await ensure_initial_accounts(db)
    assert sorted(c.split()[0] for c in created) == ["admin", "mentor", "student"]

    panels = {"admin": ["student", "mentor", "admin"], "mentor": ["student", "mentor"], "student": ["student"]}
    for role in ("admin", "mentor", "student"):
        r = await client.post(f"{A}/login", json={"identifier": f"init.{role}@example.com", "password": f"Init-{role}-1"})
        assert r.status_code == 200, r.text
        assert r.json()["panels"] == panels[role]
        if role == "student":
            assert r.json()["plan"] == "monthly"
        await client.post(f"{A}/logout")

    # a password changed later survives a restart
    await client.post(f"{A}/login", json={"identifier": "init.admin@example.com", "password": "Init-admin-1"})
    assert (await client.post("/api/v1/users/me/password", json={"current_password": "Init-admin-1", "new_password": "Changed-pass-2"})).status_code == 200
    async with SessionLocal() as db:
        assert await ensure_initial_accounts(db) == []
    await client.post(f"{A}/logout")
    r = await client.post(f"{A}/login", json={"identifier": "init.admin@example.com", "password": "Changed-pass-2"})
    assert r.status_code == 200


async def test_skips_weak_password_and_empty_email(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    configure(monkeypatch, INIT_ADMIN_EMAIL="weak.admin@example.com", INIT_ADMIN_PASSWORD="short", INIT_MENTOR_EMAIL="", INIT_STUDENT_EMAIL="")
    async with SessionLocal() as db:
        assert await ensure_initial_accounts(db) == []
