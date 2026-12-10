"""Departments, courses, modules and lessons; enrolments and progress."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, Timestamps


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # customs | vat | tax | judgement
    name: Mapped[str] = mapped_column(String(60))
    name_bn: Mapped[str] = mapped_column(String(60))
    tagline: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    cover_url: Mapped[str] = mapped_column(String(200), default="", server_default="")  # /api/v1/media/images/…, or "" for the drawn picture
    hue: Mapped[int] = mapped_column(Integer)
    learners: Mapped[int] = mapped_column(Integer, default=0)
    categories: Mapped[list[str]] = mapped_column(JSONB, default=list)
    for_who: Mapped[list[str]] = mapped_column(JSONB, default=list)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Course(Timestamps, Base):
    __tablename__ = "courses"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    code: Mapped[str] = mapped_column(String(8))
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str] = mapped_column(Text, default="")
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id"), index=True)
    category: Mapped[str] = mapped_column(String(80))
    type: Mapped[str] = mapped_column(String(40))
    language: Mapped[str] = mapped_column(String(20))
    level: Mapped[str] = mapped_column(String(20))
    hours: Mapped[float] = mapped_column(Float, default=0)
    rating: Mapped[float] = mapped_column(Float, default=0)
    learners: Mapped[int] = mapped_column(Integer, default=0)
    instructor: Mapped[str] = mapped_column(String(120))
    instructor_title: Mapped[str] = mapped_column(String(200), default="")
    audience: Mapped[list[str]] = mapped_column(JSONB, default=list)
    outcomes: Mapped[list[str]] = mapped_column(JSONB, default=list)
    hue: Mapped[int] = mapped_column(Integer, default=200)
    banner_url: Mapped[str] = mapped_column(String(200), default="", server_default="")  # /api/v1/media/images/…, or "" for the drawn cover
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)  # draft|review|scheduled|published|archived
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")

    modules: Mapped[list["CourseModule"]] = relationship(back_populates="course", cascade="all, delete-orphan", order_by="CourseModule.position")
    # who teaches it: one lead plus any number of co-instructors (mentor or admin accounts)
    instructor_links: Mapped[list["CourseInstructor"]] = relationship(
        back_populates="course", cascade="all, delete-orphan", order_by="CourseInstructor.position", lazy="selectin"
    )

    @property
    def lesson_count(self) -> int:
        """0 when the modules weren't loaded with the course (never lazy-loads)."""
        from sqlalchemy import inspect

        if "modules" in inspect(self).unloaded:
            return 0
        return sum(len(m.lessons) for m in self.modules if "lessons" not in inspect(m).unloaded)


class CourseInstructor(Base):
    """A staff account teaching a course. `role` is lead or co; one lead per course."""

    __tablename__ = "course_instructors"

    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    role: Mapped[str] = mapped_column(String(10), default="co")  # lead | co
    position: Mapped[int] = mapped_column(Integer, default=0)

    course: Mapped[Course] = relationship(back_populates="instructor_links")
    user: Mapped["User"] = relationship(lazy="selectin")  # noqa: F821


class CourseGeneration(Base):
    """One "write this course with AI" request. Runs in the background; the
    result is a draft course that a person reviews before publishing."""

    __tablename__ = "course_generations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(12), default="queued", index=True)  # queued | running | done | failed
    request: Mapped[dict] = mapped_column(JSONB, default=dict)
    model: Mapped[str] = mapped_column(String(60), default="")
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CourseModule(Base):
    __tablename__ = "course_modules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    position: Mapped[int] = mapped_column(Integer, default=0)

    course: Mapped[Course] = relationship(back_populates="modules")
    lessons: Mapped[list["Lesson"]] = relationship(back_populates="module", cascade="all, delete-orphan", order_by="Lesson.position")


class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[str] = mapped_column(String(60), primary_key=True)  # e.g. hs-1
    module_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("course_modules.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20))  # video | reading | quiz | lab
    body: Mapped[str] = mapped_column(Text, default="", server_default="")  # lesson notes / reading / quiz in markdown
    minutes: Mapped[int] = mapped_column(Integer, default=0)
    preview: Mapped[bool] = mapped_column(default=False)
    position: Mapped[int] = mapped_column(Integer, default=0)
    # the lesson's video: an uploaded file, a YouTube or Vimeo page, or a direct link
    video_source: Mapped[str] = mapped_column(String(10), default="", server_default="")  # "" | upload | youtube | vimeo | link
    video_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    video_name: Mapped[str] = mapped_column(String(200), default="", server_default="")  # original file name, for uploads
    # quiz lessons: {"pass_mark", "shuffle", "questions": [...]}; see schemas.Quiz
    quiz: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    # files learners download: [{"url", "name", "size"}] (reading material, case documents)
    attachments: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")

    module: Mapped[CourseModule] = relationship(back_populates="lessons")

    @property
    def has_video(self) -> bool:
        return bool(self.video_url)


class Enrolment(Base):
    __tablename__ = "enrolments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    enrolled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    course: Mapped[Course] = relationship()

    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_enrolment_user_course"),)


class LessonProgress(Base):
    __tablename__ = "lesson_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    lesson_id: Mapped[str] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), primary_key=True)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
