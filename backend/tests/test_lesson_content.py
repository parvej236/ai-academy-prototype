"""Lesson types: quizzes, reading files, AI help, and the public preview."""

from pathlib import Path

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import ai_assist
from tests.test_admin_and_store import ADMIN, admin_client
from tests.test_lesson_videos import MP4

PDF = b"%PDF-1.4\n" + b"0" * 2000
BASE = {"department_id": "customs", "category": "Origin"}

QUIZ = {
    "pass_mark": 50,
    "questions": [
        {"id": "q1", "type": "single", "prompt": "Which act governs customs?", "options": [{"id": "a", "text": "Customs Act 2023"}, {"id": "b", "text": "VAT Act"}], "correct": ["a"], "explanation": "It replaced the 1969 Act."},
        {"id": "q2", "type": "multiple", "prompt": "Which are import documents?", "options": [{"id": "a", "text": "Bill of Entry"}, {"id": "b", "text": "Invoice"}, {"id": "c", "text": "Passport"}], "correct": ["a", "b"]},
        {"id": "q3", "type": "text", "prompt": "Explain GIR 1.", "model_answer": "Headings and notes decide.", "points": 5},
    ],
}


@pytest.fixture(autouse=True)
def media_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(settings, "MEDIA_DIR", str(tmp_path))
    return tmp_path


async def make(a: AsyncClient, title: str, lessons: list[dict]) -> str:
    slug = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": title})).json()["slug"]
    r = await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": lessons}]})
    assert r.status_code == 200, r.text
    return slug


async def test_quiz_rules_and_type_specific_content(client: AsyncClient) -> None:
    async with admin_client() as a:
        slug = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "Quiz rules course"})).json()["slug"]
        put = lambda lessons: a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": lessons}]})  # noqa: E731

        no_answer = {**QUIZ, "questions": [{**QUIZ["questions"][0], "correct": []}]}
        r = await put([{"title": "Q", "kind": "quiz", "quiz": no_answer}])
        assert r.status_code == 422 and "right answer" in r.json()["detail"]["message"]
        two_right = {**QUIZ, "questions": [{**QUIZ["questions"][0], "correct": ["a", "b"]}]}
        assert (await put([{"title": "Q", "kind": "quiz", "quiz": two_right}])).status_code == 422

        # a lesson has no type: it keeps a video, notes, resources and a quiz
        # together, and its icon kind is worked out from what it holds
        link = {"kind": "link", "url": "https://nbr.gov.bd/sro", "name": "The SRO on NBR"}
        lessons = [
            {"title": "All in one", "kind": "lab", "body": "# Notes", "video_url": "https://youtu.be/abcdefghijk", "quiz": QUIZ, "attachments": [link]},
            {"title": "Just a quiz", "quiz": QUIZ},
            {"title": "Notes", "body": "# Notes", "quiz": {**QUIZ, "questions": []}},
        ]
        r = await put(lessons)
        assert r.status_code == 200, r.text
        full, quiz, notes = r.json()["modules"][0]["lessons"]
        assert full["kind"] == "video" and full["video_url"] and full["body"] == "# Notes"
        assert len(full["quiz"]["questions"]) == 3 and full["attachments"][0]["kind"] == "link"
        assert quiz["kind"] == "quiz" and quiz["quiz"]["questions"][2]["options"] == []
        assert notes["kind"] == "reading" and notes["quiz"] == {}
        bad = {"kind": "link", "url": "javascript:alert(1)", "name": "x"}
        assert (await put([{"title": "Bad link", "attachments": [bad]}])).status_code == 422


async def test_reading_files_upload_and_cleanup(client: AsyncClient, media_dir: Path) -> None:
    async with admin_client() as a:
        assert (await a.post(f"{ADMIN}/uploads/file", files={"file": ("x.pdf", b"not a pdf", "application/pdf")})).status_code == 415
        assert (await a.post(f"{ADMIN}/uploads/file", files={"file": ("x.exe", b"MZ....", "application/octet-stream")})).status_code == 415
        up = (await a.post(f"{ADMIN}/uploads/file", files={"file": ("Valuation rules.pdf", PDF, "application/pdf")})).json()
        assert up["name"] == "Valuation rules.pdf"
        r = await a.get(up["url"], params={"download": up["name"]})
        assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and "inline" in r.headers["content-disposition"]

        slug = await make(a, "Reading files course", [{"title": "Read", "kind": "reading", "attachments": [up]}])
        assert len(list((media_dir / "files").iterdir())) == 1
        await a.put(f"{ADMIN}/courses/{slug}/curriculum", json={"modules": [{"title": "M", "lessons": [{"title": "Read", "kind": "reading"}]}]})
        assert list((media_dir / "files").iterdir()) == []


async def test_public_preview_lessons_and_quiz_check(client: AsyncClient) -> None:
    async with admin_client() as a:
        mentor = (await a.get(f"{ADMIN}/instructors")).json()[0]["id"]
        video = (await a.post(f"{ADMIN}/uploads/video", files={"file": ("v.mp4", MP4, "video/mp4")})).json()
        slug = await make(
            a,
            "Public preview course",
            [
                {"title": "Free video", "kind": "video", "preview": True, "video_source": "upload", "video_url": video["url"], "video_name": "v.mp4"},
                {"title": "Free quiz", "kind": "quiz", "preview": True, "quiz": QUIZ},
                {"title": "Paid reading", "kind": "reading", "body": "secret"},
            ],
        )
        ids = [l["id"] for l in (await a.get(f"{ADMIN}/courses/{slug}")).json()["modules"][0]["lessons"]]

        # drafts: staff can preview, the public can't
        assert (await a.get(f"/api/v1/courses/{slug}")).status_code == 200
        assert (await client.get(f"/api/v1/courses/{slug}")).status_code == 404
        await a.put(f"{ADMIN}/courses/{slug}", json={**BASE, "title": "Public preview course", "instructor_ids": [mentor]})
        assert (await a.patch(f"{ADMIN}/courses/{slug}/status", json={"status": "published"})).status_code == 200

    r = await client.get(f"/api/v1/courses/{slug}")
    assert r.status_code == 200 and r.json()["lesson_count"] == 3
    assert r.json()["modules"][0]["lessons"][0]["has_video"] is True
    assert any(c["slug"] == slug for c in (await client.get("/api/v1/courses")).json())

    # free preview: open to everyone, video included; paid lesson locked
    assert (await client.get(f"/api/v1/courses/{slug}/lessons/{ids[0]}")).json()["video_url"] == video["url"]
    assert (await client.get(video["url"], headers={"Range": "bytes=0-9"})).status_code == 206
    assert (await client.get(f"/api/v1/courses/{slug}/lessons/{ids[2]}")).status_code == 403

    # quiz: answers aren't sent out, checking marks them
    q = (await client.get(f"/api/v1/courses/{slug}/lessons/{ids[1]}")).json()
    assert "correct" not in str(q["questions"]) and len(q["questions"]) == 3
    r = await client.post(f"/api/v1/courses/{slug}/lessons/{ids[1]}/check", json={"answers": {"q1": "a", "q2": ["a"], "q3": "my answer"}})
    out = r.json()
    assert (out["score"], out["total"], out["percent"], out["passed"]) == (1, 2, 50, True)
    assert [x["correct"] for x in out["results"]] == [True, False, None]
    assert out["results"][2]["model_answer"] == "Headings and notes decide."


async def test_ai_assist(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    calls: list[str] = []

    async def fake(cfg, system, prompt, schema, **kw):  # noqa: ANN001, ANN003, ANN202
        calls.append(prompt)
        if "questions" in schema["properties"]:
            return {
                "questions": [
                    {"type": "single", "prompt": "Pick one", "options": ["A", "B", "C", "D"], "correct": [2], "explanation": "C is right."},
                    {"type": "single", "prompt": "Two right", "options": ["A", "B", "C"], "correct": [0, 1]},
                    {"type": "text", "prompt": "Explain", "model_answer": "Because."},
                    {"type": "single", "prompt": "Broken", "options": ["only one"], "correct": [0]},
                ]
            }
        return {"text": "## Notes\\nWritten by AI"}

    monkeypatch.setattr(ai_assist, "gemini_json", fake)
    async with admin_client() as a:
        slug = (await a.post(f"{ADMIN}/courses", json={**BASE, "title": "AI assist course"})).json()["slug"]
        body = {"course_slug": slug, "lesson_title": "Rules of origin", "kind": "quiz", "action": "quiz", "single": 3, "written": 1, "text": "Lesson notes here"}
        r = await a.post(f"{ADMIN}/ai/assist", json=body)
        assert r.status_code == 200, r.text
        qs = r.json()["questions"]
        assert [q["type"] for q in qs] == ["single", "multiple", "text"]  # the broken one is dropped
        assert qs[0]["correct"] == ["c"] and qs[1]["correct"] == ["a", "b"]
        assert "Lesson notes here" in calls[-1]

        r = await a.post(f"{ADMIN}/ai/assist", json={**body, "kind": "reading", "action": "write"})
        assert r.json()["text"].startswith("## Notes")
        assert (await a.post(f"{ADMIN}/ai/assist", json={**body, "kind": "reading", "action": "improve", "text": ""})).status_code == 422

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    async with admin_client() as a:
        assert (await a.post(f"{ADMIN}/ai/assist", json={**body, "action": "write", "kind": "reading"})).status_code == 503


async def test_learners_ask_the_lesson_tutor(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Ask AI on the learning page: enrolled learners only, logged as the lesson tutor."""
    from app.services import agents, lesson_tutor
    from app.services.ai_settings import AiConfig
    from tests.conftest import signup_and_verify

    async def ready(_db):
        return AiConfig(api_key="test-key", model="gemini-test", source="admin")

    seen: dict = {}

    async def fake(cfg, system, prompt, schema, **kw):
        seen.update(prompt=prompt, history=kw.get("history"))
        return {"answer": "Use GIR 2(a): the essential character decides."}

    monkeypatch.setattr(agents, "get_ai_config", ready)
    monkeypatch.setattr(lesson_tutor, "gemini_json", fake)

    me = await signup_and_verify(client, "tutor.learner@example.com")
    course = (await client.get("/api/v1/courses/hs-classification")).json()
    lesson = course["modules"][0]["lessons"][0]
    url = f"/api/v1/courses/hs-classification/lessons/{lesson['id']}/ask"
    body = {"question": "Why does a missing battery not matter?", "history": [{"role": "user", "text": "Hi"}, {"role": "tutor", "text": "Hello"}]}

    r = await client.post(url, json=body)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "locked"
    assert (await client.get("/api/v1/courses/hs-classification/resources")).status_code == 403
    async with admin_client() as a:
        assert (await a.post(f"{ADMIN}/courses/hs-classification/enrolments", json={"user_ids": [me["id"]]})).status_code == 201

    r = await client.post(url, json=body)
    assert r.status_code == 200, r.text
    assert r.json()["answer"].startswith("Use GIR 2(a)")
    res = await client.get("/api/v1/courses/hs-classification/resources")
    assert res.status_code == 200 and all(x["attachments"] for x in res.json())
    assert lesson["title"] in seen["prompt"] and len(seen["history"]) == 2
    assert (await client.post(url, json={"question": "   "})).status_code == 422

    async with admin_client() as a:
        runs = (await a.get(f"{ADMIN}/ai/runs", params={"agent": "lesson_tutor"})).json()["items"]
        assert runs and runs[0]["agent_name"] == "Lesson tutor"
        # switched off, the tutor says so and calls nothing
        await a.put(f"{ADMIN}/ai/agents/lesson_tutor", json={"enabled": False, "model": "", "temperature": 0.3})
    r = await client.post(url, json=body)
    assert r.status_code == 503 and r.json()["detail"]["code"] == "agent_off"
    async with admin_client() as a:
        await a.put(f"{ADMIN}/ai/agents/lesson_tutor", json={"enabled": True, "model": "", "temperature": 0.3})


async def test_editor_chat_changes_only_the_open_step(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The chat beside the course editor: checked changes for the open step;
    it can add lessons but never drop one."""
    from app.services import agents, course_editor_chat
    from app.services.ai_settings import AiConfig

    async def ready(_db):
        return AiConfig(api_key="test-key", model="gemini-test", source="admin")

    answer: dict = {}

    async def fake(cfg, system, prompt, schema, **kw):
        return answer

    monkeypatch.setattr(agents, "get_ai_config", ready)
    monkeypatch.setattr(course_editor_chat, "gemini_json", fake)
    url = f"{ADMIN}/courses/hs-classification/assistant"
    outline = [
        {"title": "Basics", "lessons": [{"ref": "k1", "title": "Reading the tariff", "minutes": 12}, {"ref": "k2", "title": "GIR 1", "minutes": 15}]},
    ]
    form = {"step": "details", "title": "HS classification", "department_id": "customs", "category": "Tariff & classification", "level": "Foundation", "language": "English", "outline": outline}
    msgs = [{"role": "user", "text": "make it intermediate and add outcomes"}]

    async with admin_client() as a:
        answer.update(
            reply="Done.",
            details={"level": "Intermediate", "outcomes": "Classify goods with the GIRs", "category": "Not a category", "title": "HS"},
            lesson={"body": "ignored on Details"},
            suggestions=["Write the summary"],
            reply_lang="en",
            go_to="none",
            open_lesson="",
        )
        r = await a.post(url, json={"messages": msgs, "form": form})
        assert r.status_code == 200, r.text
        u = r.json()["updates"]
        # a bad category and a too-short title are dropped; nothing lesson-side on Details
        assert u == {"level": "Intermediate", "outcomes": "Classify goods with the GIRs"}

        # on Lessons: the AI drops k2 and adds a lesson; k2 comes back, notes and questions land on the open lesson
        answer.clear()
        answer.update(
            reply="Added a lesson and wrote the notes.",
            outline=[{"title": "Basics", "lessons": [{"ref": "k1", "title": "Reading the tariff", "minutes": 12}, {"ref": "", "title": "GIR 2 to 6", "minutes": 20}]}],
            lesson={"body": "## Reading the tariff\nSections, chapters, headings.", "minutes": 0},
            new_questions=[{"type": "single", "prompt": "How many digits is a heading?", "options": ["2", "4", "6", "8"], "correct": [1], "explanation": "Headings have four digits.", "model_answer": ""}],
            suggestions=[],
            reply_lang="en",
            go_to="none",
            open_lesson="k2",
        )
        r = await a.post(url, json={"messages": msgs, "form": {**form, "step": "content", "lesson_ref": "k1", "lesson_title": "Reading the tariff", "lesson_minutes": 12}})
        assert r.status_code == 200, r.text
        out = r.json()
        lessons = out["updates"]["outline"][0]["lessons"]
        assert [ls["ref"] for ls in lessons] == ["k1", "", "k2"] and lessons[1]["title"] == "GIR 2 to 6"
        assert out["updates"]["lesson_body"].startswith("## Reading") and "lesson_minutes" not in out["updates"]
        assert out["updates"]["lesson_ref"] == "k1" and len(out["updates"]["lesson_quiz"]) == 1
        assert out["open_lesson"] == "k2"

        runs = (await a.get(f"{ADMIN}/ai/runs", params={"agent": "course_writer"})).json()["items"]
        assert runs and runs[0]["task"].startswith("Editor chat")
