"""The planning chat beside New course: checked form updates, logging, limits."""

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services.ai_settings import AiError
from app.services import course_chat
from tests.test_admin_and_store import ADMIN, admin_client

FORM = {"title": "", "department_id": "", "category": "", "type": "Video course", "level": "Foundation", "language": "Bilingual", "modules": 5, "lessons_per_module": 4}


async def test_chat_returns_checked_updates(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    sent: list[dict] = []

    async def fake(cfg: object, system: str, prompt: str, schema: dict, **kw: object) -> dict:
        sent.append({"system": system, "prompt": prompt, "history": kw.get("history")})
        return {
            "reply": "Who is it for?",
            "form": {
                "title": "HS classification in practice",
                "department_id": "customs",
                "category": "classification",  # wrong case: matched to the real one
                "level": "Expert",  # not on the list: dropped
                "modules": 40,  # clamped to 12
                "language": "Bilingual",  # unchanged: left out
            },
            "suggestions": ["New C&F staff", "Importers", "", "Auditors", "Students"],
            "ready": True,
            "action": "write",
            "reply_lang": "banglish",
        }

    monkeypatch.setattr(course_chat, "gemini_json", fake)
    async with admin_client() as a:
        r = await a.post(
            f"{ADMIN}/courses/assistant",
            json={"messages": [{"role": "assistant", "text": "Hi! What should it teach?"}, {"role": "user", "text": "HS classification for customs staff"}], "form": FORM},
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["updates"] == {"title": "HS classification in practice", "department_id": "customs", "category": "Classification", "modules": 12}
        assert d["suggestions"] == ["New C&F staff", "Importers", "Auditors", "Students"]
        assert d["ready"] is True and d["reply"] == "Who is it for?"
        assert d["action"] == "write" and d["reply_lang"] == "banglish"
        # the opening greeting is dropped so Gemini sees the user first
        assert sent[0]["history"] == [] and "HS classification for customs staff" in sent[0]["prompt"]
        assert "customs: Customs" in sent[0]["system"]
        runs = (await a.get(f"{ADMIN}/ai/runs", params={"agent": "course_writer"})).json()
        assert runs["items"][0]["task"].startswith("Planning chat")


async def test_chat_not_ready_without_basics(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")

    async def fake(*a: object, **kw: object) -> dict:
        return {"reply": "Which department?", "form": {"department_id": "nowhere"}, "suggestions": [], "ready": True, "action": "write"}

    monkeypatch.setattr(course_chat, "gemini_json", fake)
    async with admin_client() as a:
        d = (await a.post(f"{ADMIN}/courses/assistant", json={"messages": [{"role": "user", "text": "A course"}], "form": FORM})).json()
        assert d["updates"] == {} and d["ready"] is False
        assert d["action"] == "none"  # can't write before the basics are in
        assert d["reply_lang"] == "en"  # falls back to the page language


async def test_chat_needs_a_key_and_a_user_turn(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    async with admin_client() as a:
        r = await a.post(f"{ADMIN}/courses/assistant", json={"messages": [{"role": "user", "text": "Hi"}]})
        assert r.status_code == 503 and r.json()["detail"]["code"] == "ai_unavailable"
        r = await a.post(f"{ADMIN}/courses/assistant", json={"messages": [{"role": "assistant", "text": "Hi"}]})
        assert r.status_code == 422


async def test_chat_reports_ai_errors(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")

    async def fail(*a: object, **kw: object) -> dict:
        raise AiError("Gemini took too long to answer.")

    monkeypatch.setattr(course_chat, "gemini_json", fail)
    async with admin_client() as a:
        r = await a.post(f"{ADMIN}/courses/assistant", json={"messages": [{"role": "user", "text": "Hi"}]})
        assert r.status_code == 502 and "too long" in r.json()["detail"]["message"]
        runs = (await a.get(f"{ADMIN}/ai/runs", params={"agent": "course_writer", "status": "failed"})).json()
        assert runs["total"] >= 1


async def test_gemini_retries_then_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    """Google's 503 "overloaded": retry, then try the lighter model once."""
    import httpx

    from app.services import ai_settings

    calls: list[str] = []

    async def fake_post(self: httpx.AsyncClient, url: str, **kw: object) -> httpx.Response:
        calls.append(url.rsplit("/", 1)[1].split(":")[0])
        if "lite" in url:
            return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}]})
        return httpx.Response(503, json={})

    async def no_sleep(_: float) -> None:
        return None

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    monkeypatch.setattr(ai_settings.asyncio, "sleep", no_sleep)
    cfg = ai_settings.AiConfig(api_key="k", model="gemini-2.5-flash", source="admin")
    assert await ai_settings.gemini_json(cfg, "s", "p", {}) == {"ok": True}
    assert calls == ["gemini-2.5-flash"] * 3 + ["gemini-flash-lite-latest"]

    # the fallback refusing too (e.g. a retired model) still reads as "busy"
    async def refuse(self: httpx.AsyncClient, url: str, **kw: object) -> httpx.Response:
        return httpx.Response(404 if "lite" in url else 503, json={})

    monkeypatch.setattr(httpx.AsyncClient, "post", refuse)
    with pytest.raises(AiError, match="busy"):
        await ai_settings.gemini_json(cfg, "s", "p", {})


async def test_course_writer_uses_the_same_retry(monkeypatch: pytest.MonkeyPatch) -> None:
    """Write with AI rides out a 503 too, and a lasting overload reads as busy."""
    import httpx

    from app.services import ai_settings, course_ai

    calls: list[str] = []

    async def busy(self: httpx.AsyncClient, url: str, **kw: object) -> httpx.Response:
        calls.append(url.rsplit("/", 1)[1].split(":")[0])
        return httpx.Response(503, json={})

    async def no_sleep(_: float) -> None:
        return None

    monkeypatch.setattr(httpx.AsyncClient, "post", busy)
    monkeypatch.setattr(ai_settings.asyncio, "sleep", no_sleep)
    cfg = ai_settings.AiConfig(api_key="k", model="gemini-2.5-flash", source="admin")
    req = {"topic": "HS codes", "category": "Tariff", "type": "video", "level": "beginner", "language": "English", "modules": 2, "lessons_per_module": 2}
    with pytest.raises(RuntimeError, match="busy"):
        await course_ai._ask_gemini(req, "Customs", cfg)
    assert calls == ["gemini-2.5-flash"] * 3 + ["gemini-flash-lite-latest"]
