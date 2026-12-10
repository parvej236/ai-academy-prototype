"""The Gemini key set from the admin panel: stored encrypted, never returned,
used by AI course writing, and testable."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.db import SessionLocal
from app.models import AppSetting
from app.routers import admin_ai
from app.services import course_ai
from app.services.ai_settings import CheckResult
from tests.conftest import signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

AI = f"{ADMIN}/ai/connection"
KEY = "AIzaSyTEST-not-a-real-key-1234567890abcd"


async def test_only_admins(client: AsyncClient) -> None:
    await signup_and_verify(client, "ai.student@example.com")
    assert (await client.get(AI)).status_code == 403
    assert (await client.put(AI, json={"api_key": KEY, "model": "gemini-2.5-flash"})).status_code == 403


async def test_save_test_use_and_remove_key(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    tested: list[tuple[str, str]] = []

    async def fake_test(key: str, model: str) -> CheckResult:
        tested.append((key, model))
        return CheckResult(key == KEY, "Connected." if key == KEY else "Google rejected this API key.", 120)

    monkeypatch.setattr(admin_ai, "test_gemini", fake_test)
    async with admin_client() as a:
        r = (await a.get(AI)).json()
        assert r["configured"] is False and r["source"] == "none"
        assert (await a.put(AI, json={"model": "gemini-2.5-flash"})).json()["detail"]["code"] == "key_required"

        # test a key before saving it
        r = await a.post(f"{AI}/test", json={"api_key": "x" * 30, "model": "gemini-2.5-pro"})
        assert r.status_code == 200 and r.json()["ok"] is False
        assert tested[-1] == ("x" * 30, "gemini-2.5-pro")

        r = await a.put(AI, json={"api_key": f"  {KEY}  ", "model": "gemini-2.5-pro"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["configured"] and body["source"] == "admin" and body["key_hint"] == "…abcd" and body["model"] == "gemini-2.5-pro"
        assert KEY not in r.text and KEY not in (await a.get(AI)).text
        assert body["updated_by"] == "Root Admin"

        # stored encrypted
        async with SessionLocal() as db:
            row = await db.scalar(select(AppSetting).where(AppSetting.key == "ai"))
            assert row and row.secret and KEY not in row.secret

        # the saved key is what gets tested and used
        assert (await a.post(f"{AI}/test", json={})).json()["ok"] is True
        assert tested[-1] == (KEY, "gemini-2.5-pro")

        # changing only the model keeps the key
        r = await a.put(AI, json={"api_key": "", "model": "gemini-2.5-flash"})
        assert r.json()["key_hint"] == "…abcd" and r.json()["model"] == "gemini-2.5-flash"

        used: list[str] = []

        async def fake_write(req: dict, dept_name: str, cfg: object, temperature: float = 0.5) -> tuple[course_ai._GenCourse, str]:
            used.append(cfg.api_key)  # type: ignore[attr-defined]
            raise RuntimeError("stop here")

        monkeypatch.setattr(course_ai, "_ask_gemini", fake_write)
        r = await a.post(f"{ADMIN}/courses/generate", json={"topic": "Bonded warehouses", "department_id": "customs", "category": "Procedures", "modules": 2, "lessons_per_module": 2})
        assert r.status_code == 202, r.text
        assert used == [KEY]

        r = await a.delete(f"{AI}/key")
        assert r.json()["configured"] is False
        assert (await a.post(f"{ADMIN}/courses/generate", json={"topic": "Bonded warehouses", "department_id": "customs", "category": "Procedures"})).status_code == 503
