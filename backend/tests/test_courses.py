"""Course management: instructors, curriculum, publishing rules and AI drafts."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import Course, Enrolment, User
from app.services import course_ai
from tests.conftest import login, signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

BASE = {"title": "Rules of origin for exporters", "department_id": "customs", "category": "Origin", "summary": "s"}


@asynccontextmanager
async def as_user(email: str, password: str) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await login(c, email, password)
        yield c


async def make_mentor(a: AsyncClient, email: str, phone: str) -> tuple[str, str]:
    r = await a.post(f"{ADMIN}/users", json={"name": f"Mentor {email[:6]}", "email": email, "phone": phone, "role": "mentor"})
    assert r.status_code == 201, r.text
    return r.json()["user"]["id"], r.json()["temporary_password"]


def lessons(n: int, prefix: str = "L") -> list[dict]:
    return [{"title": f"{prefix}{i}", "kind": "reading", "minutes": 30, "body": f"body {i}"} for i in range(n)]


async def test_course_with_several_instructors(client: AsyncClient) -> None:
    async with admin_client() as a:
        m1, _ = await make_mentor(a, "lead.m@example.com", "01888000201")
        m2, _ = await make_mentor(a, "co.m@example.com", "01888000202")
        r = await a.post(f"{ADMIN}/courses", json={**BASE, "instructor_ids": [m1, m2]})
        assert r.status_code == 201, r.text
        c = r.json()
        assert [i["role"] for i in c["instructors"]] == ["lead", "co"]
        assert c["instructor"] == "Mentor lead.m" and c["status"] == "draft" and c["module_count"] == 1

        # swap the order: the other mentor becomes lead
        r = await a.put(f"{ADMIN}/courses/{c['slug']}", json={**BASE, "instructor_ids": [m2, m1]})
        assert r.status_code == 200, r.text
        assert r.json()["instructors"][0]["user_id"] == m2 and r.json()["instructor"] == "Mentor co.m@e"

        r = await a.get(f"{ADMIN}/courses", params={"instructor": m1})
        assert [x["slug"] for x in r.json()["items"]] == [c["slug"]]

        # duplicates and students are refused
        assert (await a.put(f"{ADMIN}/courses/{c['slug']}", json={**BASE, "instructor_ids": [m1, m1]})).status_code == 422
        student = await signup_and_verify(client, "not.teacher@example.com")
        r = await a.put(f"{ADMIN}/courses/{c['slug']}", json={**BASE, "instructor_ids": [student["id"]]})
        assert r.status_code == 422 and r.json()["detail"]["code"] == "bad_instructor"


async def test_curriculum_keeps_lesson_ids(client: AsyncClient) -> None:
    async with admin_client() as a:
        slug = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "Curriculum keeps ids"})).json()["slug"]
        r = await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "One", "lessons": lessons(2)}, {"title": "Two", "lessons": lessons(1, "M")}]})
        assert r.status_code == 200, r.text
        mods = r.json()["modules"]
        first, second, moved = mods[0]["lessons"][0], mods[0]["lessons"][1], mods[1]["lessons"][0]
        assert r.json()["hours"] == 1.5 and first["body"] == "body 0"

        # move a lesson between modules, drop one, rename one, drop module two
        body = {"modules": [{"title": "Only", "lessons": [{**moved, "title": "Moved"}, {**first, "title": "Renamed"}]}]}
        r = await a.put(f"{ADMIN}/courses/{slug}/curriculum", json=body)
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["module_count"] == 1 and out["lesson_count"] == 2
        assert [(lesson["id"], lesson["title"]) for lesson in out["modules"][0]["lessons"]] == [(moved["id"], "Moved"), (first["id"], "Renamed")]
        assert second["id"] not in {lesson["id"] for lesson in out["modules"][0]["lessons"]}


async def test_instructor_permissions_and_publishing(client: AsyncClient) -> None:
    async with admin_client() as a:
        mid, pw = await make_mentor(a, "teach.m@example.com", "01888000203")
        _, other_pw = await make_mentor(a, "other.m@example.com", "01888000204")
        mine = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "Taught by a mentor", "instructor_ids": [mid]})).json()["slug"]
        nobody = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "Nobody teaches this"})).json()["slug"]

        # empty courses can't go for review; unassigned ones can't be published
        assert (await a.patch(f"{ADMIN}/courses/{mine}/status", json={"status": "review"})).json()["detail"]["code"] == "empty_course"
        await a.put(f"{ADMIN}/courses/{nobody}/curriculum", json={"modules": [{"title": "M", "lessons": lessons(1)}]})
        assert (await a.patch(f"{ADMIN}/courses/{nobody}/status", json={"status": "published"})).json()["detail"]["code"] == "no_instructor"

    async with as_user("teach.m@example.com", pw) as m:
        r = await m.get(f"{ADMIN}/courses")
        assert [x["slug"] for x in r.json()["items"]] == [mine]
        assert (await m.get(f"{ADMIN}/courses/{nobody}")).status_code == 403
        r = await m.get(f"{ADMIN}/courses/{mine}")
        assert r.status_code == 200 and r.json()["can_manage"] is False
        assert (await m.put(f"{ADMIN}/courses/{mine}", json=BASE)).status_code == 403  # details are admin-only
        r = await m.put(f"{ADMIN}/courses/{mine}/curriculum", json={"modules": [{"title": "M", "lessons": lessons(2)}]})
        assert r.status_code == 200, r.text
        assert (await m.patch(f"{ADMIN}/courses/{mine}/status", json={"status": "published"})).status_code == 403
        assert (await m.patch(f"{ADMIN}/courses/{mine}/status", json={"status": "review"})).json()["status"] == "review"

    async with admin_client() as a:
        assert (await a.patch(f"{ADMIN}/courses/{mine}/status", json={"status": "published"})).json()["status"] == "published"

    async with as_user("teach.m@example.com", pw) as m:  # live courses are locked for instructors
        r = await m.put(f"{ADMIN}/courses/{mine}/curriculum", json={"modules": [{"title": "M", "lessons": lessons(1)}]})
        assert r.status_code == 409
    async with as_user("other.m@example.com", other_pw) as o:
        assert (await o.get(f"{ADMIN}/courses")).json()["total"] == 0


async def test_delete_blocked_with_learners(client: AsyncClient) -> None:
    async with admin_client() as a:
        await signup_and_verify(client, "learner.del@example.com")
        async with SessionLocal() as db:
            uid = await db.scalar(select(User.id).where(User.email == "learner.del@example.com"))
            cid = await db.scalar(select(Course.id).where(Course.slug == "hs-classification"))
            db.add(Enrolment(user_id=uid, course_id=cid))
            await db.commit()
        r = await a.delete(f"{ADMIN}/courses/hs-classification")
        assert r.status_code == 409 and r.json()["detail"]["code"] == "has_learners"

        slug = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "Throwaway course"})).json()["slug"]
        assert (await a.delete(f"{ADMIN}/courses/{slug}")).status_code == 200
        assert (await a.get(f"{ADMIN}/courses/{slug}")).status_code == 404


GEN = {"topic": "Bonded warehouse procedures", "department_id": "customs", "category": "Procedures", "modules": 2, "lessons_per_module": 2}


async def test_generate_needs_a_key(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    async with admin_client() as a:
        r = await a.post(f"{ADMIN}/courses/generate", json=GEN)
        assert r.status_code == 503 and r.json()["detail"]["code"] == "ai_unavailable"


async def test_generate_writes_a_draft(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    sent: list[dict] = []

    async def fake(req: dict, dept_name: str, cfg: object) -> tuple[course_ai._GenCourse, str]:
        sent.append(req)
        mods = [
            {"title": f"Module {m}", "lessons": [{"title": f"Lesson {m}.{i}", "kind": "quiz" if i == 2 else "reading", "minutes": 99, "body": "# Notes"} for i in range(3)]}
            for m in range(3)  # one more than asked: trimmed
        ]
        return course_ai._GenCourse.model_validate({"title": "Bonded warehouses in Bangladesh", "summary": "S", "audience": ["Importers"], "outcomes": ["Explain"], "modules": mods}), "fake-model"

    monkeypatch.setattr(course_ai, "_ask_gemini", fake)
    async with admin_client() as a:
        mid, _ = await make_mentor(a, "ai.m@example.com", "01888000205")
        r = await a.post(f"{ADMIN}/courses/generate", json={**GEN, "instructor_ids": [mid]})
        assert r.status_code == 202, r.text
        job = (await a.get(f"{ADMIN}/courses/generate/{r.json()['id']}")).json()
        assert job["status"] == "done", job
        assert job["model"] == "fake-model" and job["course_slug"]
        c = (await a.get(f"{ADMIN}/courses/{job['course_slug']}")).json()
        assert c["ai_generated"] and c["status"] == "draft"
        assert c["module_count"] == 2 and c["lesson_count"] == 4
        first = c["modules"][0]["lessons"][0]
        assert first["preview"] is True and first["minutes"] == 45 and first["body"] == "# Notes"
        assert c["instructors"][0]["user_id"] == mid
        assert (await a.get(f"{ADMIN}/courses", params={"ai": True})).json()["total"] >= 1
    assert sent and "email" not in str(sent[0])  # only the brief goes out


async def test_generation_failure_is_reported(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")

    async def boom(req: dict, dept_name: str, cfg: object):  # noqa: ANN202
        raise RuntimeError("Gemini answered HTTP 500.")

    monkeypatch.setattr(course_ai, "_ask_gemini", boom)
    async with admin_client() as a:
        r = await a.post(f"{ADMIN}/courses/generate", json=GEN)
        job = (await a.get(f"{ADMIN}/courses/generate/{r.json()['id']}")).json()
        assert job["status"] == "failed" and job["error"] == "Gemini answered HTTP 500." and job["course_slug"] is None
