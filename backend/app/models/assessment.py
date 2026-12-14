"""The question bank: questions examiners write (or AI drafts) for quizzes,
mock papers and exams, filed by department and category.

A question is either `mcq` (two to six options, one or more right answers)
or `written` (answered in the learner's own words and marked against a
model answer and marking points). AI-written questions start as `draft` and
only reach the live pool once someone approves them."""

import uuid

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, Timestamps


class BankQuestion(Timestamps, Base):
    __tablename__ = "bank_questions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"), index=True)
    category: Mapped[str] = mapped_column(String(80), default="", server_default="", index=True)  # "" = the whole department
    kind: Mapped[str] = mapped_column(String(10), index=True)  # mcq | written
    difficulty: Mapped[str] = mapped_column(String(10), default="medium", server_default="medium", index=True)  # easy | medium | hard
    text: Mapped[str] = mapped_column(Text)
    # mcq: the options and the indexes of the right ones
    options: Mapped[list[str]] = mapped_column(JSONB, default=list)
    answers: Mapped[list[int]] = mapped_column(JSONB, default=list)
    # written: what a full-marks answer says, and what the marker looks for
    model_answer: Mapped[str] = mapped_column(Text, default="", server_default="")
    marking_points: Mapped[list[str]] = mapped_column(JSONB, default=list)
    word_limit: Mapped[int | None] = mapped_column(Integer)
    marks: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    explanation: Mapped[str] = mapped_column(Text, default="", server_default="")  # shown after answering
    status: Mapped[str] = mapped_column(String(10), default="live", server_default="live", index=True)  # draft | live
    source: Mapped[str] = mapped_column(String(10), default="manual", server_default="manual")  # manual | ai
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
