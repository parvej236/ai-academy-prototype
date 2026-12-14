"""The question bank: MCQ and written questions by department and category,
filters, bulk actions, AI drafts, and categories that carry their questions."""

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services import question_writer
from tests.conftest import signup_and_verify
from tests.test_admin_and_store import ADMIN, admin_client

Q = f"{ADMIN}/questions"
MCQ = {"department_id": "customs", "category": "Classification", "kind": "mcq", "difficulty": "easy", "text": "Which GRI is applied first?", "options": ["GRI 1", "GRI 3", "GRI 6"], "answers": [0], "explanation": "Headings and notes first."}
WRITTEN = {
    "department_id": "customs",
    "category": "",
    "kind": "written",
    "difficulty": "hard",
    "text": "Explain how you would dispute a reclassification by the assessing officer.",
    "model_answer": "Ask for the reasons in writing, cite the headings and notes, then appeal.",
    "marking_points": ["Reasons in writing", " ", "Headings and notes", "Appeal route"],
    "word_limit": 250,
    "marks": 8,
}


async def test_question_bank_round_trip(client: AsyncClient) -> None:
    async with admin_client() as a:
        r = await a.post(Q, json=MCQ)
        assert r.status_code == 201, r.text
        mcq = r.json()
        assert mcq["status"] == "live" and mcq["source"] == "manual" and mcq["author"] == "Root Admin"

        w = (await a.post(Q, json=WRITTEN)).json()
        assert w["marking_points"] == ["Reasons in writing", "Headings and notes", "Appeal route"] and w["options"] == [] and w["word_limit"] == 250

        # several right answers are fine; checks on bad input
        multi = (await a.post(Q, json={**MCQ, "text": "Which are GRIs?", "answers": [2, 0, 0]})).json()
        assert multi["answers"] == [0, 2]
        assert (await a.post(Q, json={**MCQ, "answers": []})).status_code == 422
        assert (await a.post(Q, json={**MCQ, "options": ["Same", "same"]})).status_code == 422
        assert (await a.post(Q, json={**MCQ, "options": ["Only one"]})).status_code == 422
        assert (await a.post(Q, json={**WRITTEN, "model_answer": "", "marking_points": []})).status_code == 422
        assert (await a.post(Q, json={**MCQ, "category": "Not a category"})).status_code == 422
        assert (await a.post(Q, json={**MCQ, "department_id": "nowhere"})).status_code == 422

        # filters
        assert (await a.get(Q, params={"kind": "written"})).json()["total"] == 1
        assert (await a.get(Q, params={"category": "-"})).json()["items"][0]["id"] == w["id"]
        assert (await a.get(Q, params={"q": "reclassification"})).json()["total"] == 1
        page = (await a.get(Q, params={"size": 2})).json()
        assert page["total"] == 3 and len(page["items"]) == 2

        # edit: switching an MCQ to written drops the options
        r = await a.put(f"{Q}/{mcq['id']}", json={**WRITTEN, "text": "Now a written one"})
        assert r.status_code == 200 and r.json()["kind"] == "written" and r.json()["options"] == []

        # bulk: back to draft, approve, move, delete
        ids = [mcq["id"], w["id"]]
        assert (await a.post(f"{Q}/bulk", json={"action": "draft", "ids": ids})).json()["done"] == 2
        s = (await a.get(f"{Q}/stats")).json()
        assert (s["total"], s["drafts"], s["live"], s["written"], s["mcq"]) == (3, 2, 1, 2, 1)
        assert (await a.post(f"{Q}/bulk", json={"action": "approve", "ids": ids})).json()["done"] == 2
        assert (await a.post(f"{Q}/bulk", json={"action": "move", "ids": ids, "department_id": "customs", "category": "Classification"})).json()["done"] == 2
        assert (await a.get(Q, params={"category": "Classification"})).json()["total"] == 3
        assert (await a.post(f"{Q}/bulk", json={"action": "delete", "ids": [multi["id"]]})).json()["done"] == 1
        assert (await a.delete(f"{Q}/{w['id']}")).status_code == 200
        assert (await a.get(f"{Q}/{w['id']}")).status_code == 404
        await a.post(f"{Q}/bulk", json={"action": "delete", "ids": [mcq["id"]]})


async def test_categories_carry_their_questions(client: AsyncClient) -> None:
    async with admin_client() as a:
        await a.post(f"{ADMIN}/departments/customs/categories", json={"name": "Bank only"})
        q = (await a.post(Q, json={**MCQ, "category": "Bank only"})).json()
        r = await a.delete(f"{ADMIN}/departments/customs/categories", params={"name": "Bank only"})
        assert r.status_code == 409 and "1 question" in r.json()["detail"]["message"]
        r = await a.patch(f"{ADMIN}/departments/customs/categories", json={"old": "Bank only", "new": "Bank renamed"})
        assert r.status_code == 200, r.text
        assert (await a.get(f"{Q}/{q['id']}")).json()["category"] == "Bank renamed"
        await a.delete(f"{Q}/{q['id']}")
        assert (await a.delete(f"{ADMIN}/departments/customs/categories", params={"name": "Bank renamed"})).status_code == 200


async def test_generate_drafts(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    prompts: list[str] = []

    async def fake(cfg, system, prompt, schema, **kw):  # noqa: ANN001, ANN003, ANN202
        prompts.append(prompt)
        return {
            "questions": [
                {"kind": "mcq", "text": "Which rule decides first?", "options": ["GRI 1", "GRI 2", "GRI 3", "GRI 6"], "answers": [0], "marks": 1, "explanation": "GRI 1."},
                {"kind": "written", "text": "Explain GRI 3(b) with an example.", "model_answer": "Essential character…", "marking_points": ["Names the rule", "Example"], "marks": 5, "explanation": "…"},
                {"kind": "mcq", "text": "Broken one", "options": ["Only"], "answers": [0], "marks": 1, "explanation": ""},
            ]
        }

    monkeypatch.setattr(question_writer, "gemini_json", fake)
    async with admin_client() as a:
        r = await a.post(f"{Q}/generate", json={"department_id": "customs", "category": "Classification", "kind": "mixed", "difficulty": "medium", "count": 5})
        assert r.status_code == 200, r.text
        out = r.json()
        assert [x["kind"] for x in out["items"]] == ["mcq", "written"]  # the broken one is dropped
        assert all(x["status"] == "draft" and x["source"] == "ai" and x["category"] == "Classification" for x in out["items"])
        assert "Department: Customs" in prompts[0] and "Category: Classification" in prompts[0]
        # only MCQ asked for: the written one is left out
        r = await a.post(f"{Q}/generate", json={"department_id": "customs", "kind": "mcq", "count": 3})
        assert [x["kind"] for x in r.json()["items"]] == ["mcq"]
        assert (await a.get(Q, params={"status": "draft", "source": "ai"})).json()["total"] == 3
        ids = [x["id"] for x in (await a.get(Q, params={"source": "ai"})).json()["items"]]
        await a.post(f"{Q}/bulk", json={"action": "delete", "ids": ids})


async def test_question_bank_needs_permission(client: AsyncClient) -> None:
    await signup_and_verify(client, "learner.questions@example.com")
    assert (await client.get(Q)).status_code == 403


async def test_bulk_import(client: AsyncClient) -> None:
    rows = [
        MCQ,
        {**WRITTEN, "text": "Explain transaction value in your own words."},
        {**MCQ, "text": "No answer marked", "answers": []},
        {**MCQ, "text": "Wrong category", "category": "Nope"},
        {**MCQ, "text": "Wrong department", "department_id": "nowhere"},
        {**MCQ, "difficulty": "impossible"},
    ]
    async with admin_client() as a:
        r = await a.post(f"{Q}/import", json={"rows": rows, "dry_run": True})
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["valid"] == 2 and out["created"] == 0
        assert [e["row"] for e in out["errors"]] == [2, 3, 4, 5]
        assert out["errors"][0]["message"] == "Mark the right answer."
        assert "no category called Nope" in out["errors"][1]["message"]
        assert (await a.get(Q)).json()["total"] == 0  # a dry run saves nothing

        out = (await a.post(f"{Q}/import", json={"rows": rows})).json()
        assert out["created"] == 2
        listed = (await a.get(Q)).json()
        assert listed["total"] == 2 and all(x["source"] == "manual" for x in listed["items"])
        await a.post(f"{Q}/bulk", json={"action": "delete", "ids": [x["id"] for x in listed["items"]]})
