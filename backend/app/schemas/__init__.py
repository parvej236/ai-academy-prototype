"""Request and response shapes. JSON is snake_case; the frontend maps it."""

import re
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

PHONE_RE = re.compile(r"^01[3-9]\d{8}$")


def clean_phone(v: str | None) -> str | None:
    if v is None or v == "":
        return None
    digits = re.sub(r"[\s-]", "", v)
    if digits.startswith("+880"):
        digits = "0" + digits[4:]
    if not PHONE_RE.match(digits):
        raise ValueError("Use an 11-digit Bangladeshi mobile number, e.g. 01712345678.")
    return digits


class Password(BaseModel):
    @staticmethod
    def check(v: str) -> str:
        if len(v) < 8:
            raise ValueError("Use at least 8 characters.")
        if len(v) > 128:
            raise ValueError("Use at most 128 characters.")
        return v


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth ----------
class SignupIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    phone: str | None = None
    password: str
    work_group: str | None = Field(default=None, max_length=60)
    org: str | None = Field(default=None, max_length=160)
    lang: Literal["en", "bn"] = "en"

    _phone = field_validator("phone")(classmethod(lambda cls, v: clean_phone(v)))
    _pw = field_validator("password")(classmethod(lambda cls, v: Password.check(v)))

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return " ".join(v.split())


class SignupOut(BaseModel):
    email: str
    needs_verification: bool = True
    dev_code: str | None = None  # dev only: the emailed code, so the demo works without SMTP


class VerifyIn(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class ResendIn(BaseModel):
    email: EmailStr
    purpose: Literal["verify", "reset"] = "verify"


class LoginIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)  # email or mobile number
    password: str = Field(min_length=1, max_length=128)
    # the portal chosen on the login page; the account must have this role
    role: Literal["student", "mentor", "admin"] | None = None


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    password: str

    _pw = field_validator("password")(classmethod(lambda cls, v: Password.check(v)))


class OAuthIn(BaseModel):
    id_token: str = Field(min_length=20)
    name: str | None = None  # Apple sends the name only on first sign-in, outside the token


class Message(BaseModel):
    message: str
    dev_code: str | None = None


# ---------- users ----------
class UserOut(ORM):
    id: UUID
    name: str
    email: str
    phone: str | None
    org: str
    work_group: str | None
    lang: str
    role: str
    status: str
    email_verified: bool
    plan: str  # none | monthly | professional | firm
    created_at: datetime


class UserUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    phone: str | None = None
    org: str | None = Field(default=None, max_length=160)
    work_group: str | None = Field(default=None, max_length=60)
    lang: Literal["en", "bn"] | None = None

    _phone = field_validator("phone")(classmethod(lambda cls, v: clean_phone(v)))


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str

    _pw = field_validator("new_password")(classmethod(lambda cls, v: Password.check(v)))


def _ip(v: object) -> str | None:
    return None if v is None else str(v)


class SessionOut(ORM):
    id: UUID
    user_agent: str | None
    ip: str | None
    _ip = field_validator("ip", mode="before")(classmethod(lambda cls, v: _ip(v)))
    created_at: datetime
    last_used_at: datetime | None
    current: bool = False


# ---------- admin: users ----------
class AdminUserOut(UserOut):
    last_login_at: datetime | None
    locked_until: datetime | None
    failed_logins: int
    providers: list[str] = []


class AdminUserDetail(AdminUserOut):
    active_sessions: int
    enrolments: int
    orders: int
    subscription_end: datetime | None


def required_phone(v: str | None) -> str:
    phone = clean_phone(v)
    if not phone:
        raise ValueError("Enter a mobile number.")
    return phone


class AdminUserCreateIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    phone: str  # required for accounts made by an admin
    role: Literal["student", "mentor", "admin"] = "student"
    org: str | None = None
    password: str | None = None  # left empty: a temporary one is generated and returned once

    _phone = field_validator("phone", mode="before")(classmethod(lambda cls, v: required_phone(v)))


class AdminUserCreated(BaseModel):
    user: AdminUserOut
    temporary_password: str | None = None


class AdminUserUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    email: EmailStr | None = None
    phone: str | None = None
    org: str | None = None
    role: Literal["student", "mentor", "admin"] | None = None
    status: Literal["active", "suspended"] | None = None

    _phone = field_validator("phone")(classmethod(lambda cls, v: clean_phone(v)))


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    size: int


class AuditOut(ORM):
    id: int
    actor_id: UUID | None
    actor_name: str | None = None
    action: str
    target_type: str | None
    target_id: str | None
    detail: dict
    ip: str | None
    created_at: datetime
    _ip = field_validator("ip", mode="before")(classmethod(lambda cls, v: _ip(v)))


# ---------- catalog ----------
class DepartmentOut(ORM):
    id: str
    name: str
    name_bn: str
    tagline: str
    description: str
    head: str
    head_title: str
    hue: int
    learners: int
    categories: list[str]
    for_who: list[str]
    courses: int = 0


class LessonOut(ORM):
    id: str
    title: str
    kind: str
    minutes: int
    preview: bool
    has_video: bool = False


class ModuleOut(ORM):
    title: str
    lessons: list[LessonOut]


class CourseOut(ORM):
    slug: str
    code: str
    title: str
    summary: str
    department_id: str
    category: str
    type: str
    language: str
    level: str
    hours: float
    rating: float
    learners: int
    instructor: str
    instructor_title: str
    hue: int
    status: str
    updated_at: datetime
    lesson_count: int = 0
    ai_generated: bool = False


class CourseDetail(CourseOut):
    audience: list[str]
    outcomes: list[str]
    modules: list[ModuleOut]


class CourseWriteIn(BaseModel):
    title: str = Field(min_length=5, max_length=200)
    summary: str = ""
    department_id: str
    category: str
    type: str
    language: str = "Bilingual"
    level: Literal["Foundation", "Intermediate", "Advanced"] = "Foundation"
    hours: float = 0
    instructor: str = "Unassigned"
    instructor_title: str = ""
    audience: list[str] = []
    outcomes: list[str] = []
    status: Literal["draft", "review", "scheduled", "published", "archived"] = "draft"


class CourseStatusIn(BaseModel):
    status: Literal["draft", "review", "scheduled", "published", "archived"]


# ---------- course management (admin and instructors) ----------
CourseStatus = Literal["draft", "review", "scheduled", "published", "archived"]
CourseType = Literal["Video course", "Live cohort", "Case clinic", "Short course", "Exam prep", "Certificate programme"]
CourseLanguage = Literal["Bangla", "English", "Bilingual"]
CourseLevel = Literal["Foundation", "Intermediate", "Advanced"]
LessonKind = Literal["video", "reading", "quiz", "lab"]


def _clean_list(v: list[str]) -> list[str]:
    return [x.strip() for x in v if x and x.strip()]


class InstructorOut(BaseModel):
    user_id: UUID
    name: str
    email: str
    role: Literal["lead", "co"]
    org: str = ""


class InstructorOption(BaseModel):
    """A staff account that can be picked as an instructor."""

    id: UUID
    name: str
    email: str
    role: str  # account role: mentor | admin
    org: str = ""
    courses: int = 0


class AdminLessonOut(ORM):
    id: str
    title: str
    kind: str
    minutes: int
    preview: bool
    body: str
    video_source: str
    video_url: str
    video_name: str
    quiz: dict
    attachments: list


class AdminModuleOut(ORM):
    id: UUID
    title: str
    lessons: list[AdminLessonOut]


class AdminCourseOut(BaseModel):
    slug: str
    code: str
    title: str
    summary: str
    department_id: str
    category: str
    type: str
    language: str
    level: str
    hours: float
    rating: float
    learners: int
    hue: int
    status: str
    ai_generated: bool
    instructor: str  # display name of the lead (kept for the public pages)
    instructor_title: str
    instructors: list[InstructorOut]
    module_count: int
    lesson_count: int
    created_at: datetime
    updated_at: datetime


class AdminCourseDetail(AdminCourseOut):
    audience: list[str]
    outcomes: list[str]
    modules: list[AdminModuleOut]
    can_manage: bool = True  # admins: full control; instructors: content only


class AdminCourseIn(BaseModel):
    title: str = Field(min_length=5, max_length=200)
    summary: str = Field(default="", max_length=2000)
    department_id: str
    category: str = Field(min_length=2, max_length=80)
    type: CourseType = "Video course"
    language: CourseLanguage = "Bilingual"
    level: CourseLevel = "Foundation"
    hours: float = Field(default=0, ge=0, le=500)
    instructor_title: str = Field(default="", max_length=200)
    audience: list[str] = Field(default=[], max_length=12)
    outcomes: list[str] = Field(default=[], max_length=12)
    # the first id is the lead instructor; the rest co-teach
    instructor_ids: list[UUID] = Field(default=[], max_length=10)

    _lists = field_validator("audience", "outcomes")(classmethod(lambda cls, v: _clean_list(v)))

    @field_validator("instructor_ids")
    @classmethod
    def unique_ids(cls, v: list[UUID]) -> list[UUID]:
        if len(set(v)) != len(v):
            raise ValueError("Each instructor can only be added once.")
        return v


FILE_URL = re.compile(r"^/api/v1/media/files/[0-9a-f]{32}\.(pdf|docx?|pptx?|xlsx?|txt|csv|png|jpe?g)$")


class QuizOption(BaseModel):
    id: str = Field(min_length=1, max_length=20)
    text: str = Field(max_length=500)


class QuizQuestion(BaseModel):
    """single: one right option; multiple: one or more; text: a written answer
    marked by a person against the model answer."""

    id: str = Field(min_length=1, max_length=40)
    type: Literal["single", "multiple", "text"] = "single"
    prompt: str = Field(max_length=3000)
    options: list[QuizOption] = Field(default=[], max_length=8)
    correct: list[str] = Field(default=[], max_length=8)
    explanation: str = Field(default="", max_length=3000)
    model_answer: str = Field(default="", max_length=6000)
    points: int = Field(default=1, ge=1, le=100)
    word_limit: int = Field(default=0, ge=0, le=5000)

    @model_validator(mode="after")
    def _check(self) -> "QuizQuestion":
        self.prompt = self.prompt.strip()
        if not self.prompt:
            raise ValueError("Every question needs its question text.")
        if self.type == "text":
            self.options, self.correct = [], []
            return self
        self.options = [QuizOption(id=o.id, text=o.text.strip()) for o in self.options if o.text.strip()]
        if len(self.options) < 2:
            raise ValueError("A choice question needs at least two options.")
        ids = {o.id for o in self.options}
        self.correct = [c for c in dict.fromkeys(self.correct) if c in ids]
        if not self.correct:
            raise ValueError("Mark the right answer for every choice question.")
        if self.type == "single" and len(self.correct) != 1:
            raise ValueError("A single-choice question has exactly one right answer.")
        self.model_answer, self.word_limit = "", 0
        return self


class Quiz(BaseModel):
    pass_mark: int = Field(default=60, ge=0, le=100)  # percent
    shuffle: bool = False
    questions: list[QuizQuestion] = Field(default=[], max_length=100)


class Attachment(BaseModel):
    url: str = Field(max_length=200)
    name: str = Field(min_length=1, max_length=200)
    size: int = Field(default=0, ge=0)

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        if not FILE_URL.match(v):
            raise ValueError("That file can't be found. Upload it again.")
        return v


UPLOAD_URL = re.compile(r"^/api/v1/media/videos/[0-9a-f]{32}\.(mp4|webm|mov)$")
VIDEO_HOSTS = {"youtube": ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"), "vimeo": ("vimeo.com", "www.vimeo.com", "player.vimeo.com")}


class LessonIn(BaseModel):
    id: str | None = Field(default=None, max_length=60)  # keep to preserve learners' progress
    title: str = Field(min_length=1, max_length=200)
    kind: LessonKind = "video"
    minutes: int = Field(default=10, ge=0, le=600)
    preview: bool = False
    body: str = Field(default="", max_length=20000)
    video_source: Literal["", "upload", "youtube", "vimeo", "link"] = ""
    video_url: str = Field(default="", max_length=500)
    video_name: str = Field(default="", max_length=200)
    quiz: Quiz | None = None
    attachments: list[Attachment] = Field(default=[], max_length=20)

    @model_validator(mode="after")
    def _video(self) -> "LessonIn":
        from urllib.parse import urlparse

        # each type keeps only what it uses: videos on video lessons, questions on quizzes
        if self.kind != "quiz":
            self.quiz = None
        if self.kind == "quiz":
            self.attachments = []
        if self.kind != "video":
            self.video_url = ""
        self.video_url = self.video_url.strip()
        if not self.video_url:
            self.video_source, self.video_name = "", ""
            return self
        if self.video_source == "upload":
            if not UPLOAD_URL.match(self.video_url):
                raise ValueError("That uploaded video can't be found. Upload it again.")
            return self
        u = urlparse(self.video_url)
        if u.scheme != "https" or not u.netloc:
            raise ValueError("Video links must start with https://")
        host = u.netloc.lower()
        if self.video_source in VIDEO_HOSTS and host not in VIDEO_HOSTS[self.video_source]:
            raise ValueError(f"That isn't a {self.video_source.capitalize()} link.")
        if not self.video_source:
            self.video_source = next((k for k, hosts in VIDEO_HOSTS.items() if host in hosts), "link")  # type: ignore[assignment]
        self.video_name = ""
        return self


class ModuleIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    lessons: list[LessonIn] = Field(default=[], max_length=60)


class CurriculumIn(BaseModel):
    modules: list[ModuleIn] = Field(min_length=1, max_length=40)


class CourseStats(BaseModel):
    total: int
    by_status: dict[str, int]
    ai_generated: int
    without_instructor: int


class GenerateCourseIn(BaseModel):
    topic: str = Field(min_length=5, max_length=300)
    department_id: str
    category: str = Field(min_length=2, max_length=80)
    type: CourseType = "Video course"
    language: CourseLanguage = "Bilingual"
    level: CourseLevel = "Foundation"
    modules: int = Field(default=5, ge=2, le=12)
    lessons_per_module: int = Field(default=4, ge=2, le=8)
    audience: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=1500)
    instructor_ids: list[UUID] = Field(default=[], max_length=10)


class GenerationOut(BaseModel):
    id: UUID
    status: str  # queued | running | done | failed
    model: str
    error: str
    course_slug: str | None = None
    request: dict
    created_at: datetime
    finished_at: datetime | None


class EnrolIn(BaseModel):
    course_slug: str


class EnrolmentOut(BaseModel):
    course: CourseOut
    enrolled_at: datetime
    completed_lessons: list[str]
    total_lessons: int
    progress: int


class ProgressIn(BaseModel):
    done: bool


# ---------- billing ----------
class PlanOut(ORM):
    id: str
    name: str
    price: int
    period: str
    months: int
    for_who: str
    features: list[str]
    min_seats: int


class SubscribeIn(BaseModel):
    plan_id: str
    method: Literal["bKash", "Nagad", "Card (SSLCommerz)", "Bank transfer"]
    seats: int = Field(default=1, ge=1, le=500)


class SubscriptionOut(ORM):
    id: UUID
    plan_id: str
    status: str
    seats: int
    started_at: datetime
    current_period_end: datetime
    cancel_at_period_end: bool


class PaymentOut(ORM):
    id: UUID
    user_id: UUID | None
    amount: int
    method: str
    status: str
    reference: str
    created_at: datetime


# ---------- books ----------
BookFormat = Literal["Paperback", "Hardcover", "eBook (PDF)", "Paperback + eBook"]


class BookOut(ORM):
    id: str
    sku: str
    title: str
    title_bn: str
    author: str
    department_id: str
    category: str
    format: str
    language: str
    edition: str
    year: int
    pages: int
    isbn: str
    publisher: str
    price: int
    mrp: int
    stock: int
    shelf: str
    hue: int
    rating: float
    sold: int
    status: str
    featured: bool
    summary: str
    contents: list[str]
    course_slug: str | None


class BookWriteIn(BaseModel):
    sku: str = Field(min_length=3, max_length=20)
    title: str = Field(min_length=3, max_length=200)
    title_bn: str = ""
    author: str = Field(min_length=2, max_length=120)
    department_id: str
    category: str
    format: BookFormat = "Paperback"
    language: str = "Bilingual"
    edition: str = "1st edition"
    year: int = Field(default=2026, ge=1950, le=2100)
    pages: int = Field(default=100, ge=1)
    isbn: str = ""
    publisher: str = "AI Academy Press"
    price: int = Field(gt=0)
    mrp: int = Field(default=0, ge=0)
    stock: int = Field(default=0, ge=0)
    shelf: str = ""
    status: Literal["draft", "published"] = "draft"
    featured: bool = False
    summary: str = ""
    contents: list[str] = []
    course_slug: str | None = None


class BookPatchIn(BaseModel):
    price: int | None = Field(default=None, gt=0)
    mrp: int | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)
    status: Literal["draft", "published"] | None = None
    featured: bool | None = None
    shelf: str | None = None
    summary: str | None = None
    title: str | None = None
    title_bn: str | None = None


class OrderLineIn(BaseModel):
    book_id: str
    qty: int = Field(ge=1, le=50)


class OrderIn(BaseModel):
    customer: str = Field(min_length=2, max_length=120)
    phone: str
    delivery: Literal["pickup", "courier"]
    address: str | None = Field(default=None, max_length=300)
    payment: Literal["Cash at the stall", "bKash", "Card"]
    items: list[OrderLineIn] = Field(min_length=1, max_length=30)

    _phone = field_validator("phone")(classmethod(lambda cls, v: clean_phone(v)))


class OrderItemOut(ORM):
    book_id: str
    title: str
    qty: int
    price: int


class OrderOut(ORM):
    id: str
    customer: str
    phone: str
    delivery: str
    address: str | None
    payment: str
    status: str
    subtotal: int
    delivery_fee: int
    total: int
    created_at: datetime
    items: list[OrderItemOut]


OrderStatus = Literal["pending", "paid", "ready", "shipped", "completed", "cancelled"]


class OrderStatusIn(BaseModel):
    status: OrderStatus


# ---------- live, community, certificates ----------
class LiveOut(ORM):
    id: str
    title: str
    expert: str
    expert_title: str
    starts_at: datetime
    minutes: int
    course_slug: str | None
    status: str
    registered: int
    is_registered: bool = False


class GroupOut(ORM):
    id: str
    name: str
    description: str
    members: int
    hue: int
    moderators: list[str]
    joined: bool = False


class ReplyOut(ORM):
    id: str
    author_name: str
    author_role: str
    body: str
    votes: int
    created_at: datetime


class ThreadOut(ORM):
    id: str
    group_id: str
    author_name: str
    author_role: str
    title: str
    body: str
    tags: list[str]
    votes: int
    views: int
    pinned: bool
    created_at: datetime
    reply_count: int = 0


class ThreadDetail(ThreadOut):
    replies: list[ReplyOut]


class ThreadIn(BaseModel):
    group_id: str
    title: str = Field(min_length=8, max_length=200)
    body: str = Field(min_length=10, max_length=8000)
    tags: list[str] = Field(default=[], max_length=5)


class ReplyIn(BaseModel):
    body: str = Field(min_length=2, max_length=8000)


class CertificateOut(ORM):
    serial: str
    student_name: str
    course_slug: str
    course_title: str | None = None
    issued: date
    score: int
    status: str
    template: str


class CertificateIssueIn(BaseModel):
    user_id: UUID
    course_slug: str
    score: int = Field(ge=0, le=100)
    template: str = "Standard"


class RevokeIn(BaseModel):
    reason: str = Field(min_length=5, max_length=300)


# ---------- AI connection (admin panel) ----------
class AiConnectionOut(BaseModel):
    configured: bool
    source: Literal["admin", "env", "none"]  # where the key in use comes from
    key_hint: str  # last four characters only; the key itself is never returned
    model: str
    models: list[str]
    unreadable: bool  # a saved key can't be decrypted (JWT_SECRET changed): enter it again
    updated_at: datetime | None
    updated_by: str | None


class AiConnectionIn(BaseModel):
    api_key: str | None = Field(default=None, min_length=20, max_length=200)  # empty: keep the saved key
    model: str = Field(min_length=3, max_length=60, pattern=r"^[a-z0-9][a-z0-9.\-]*$")

    @field_validator("api_key", mode="before")
    @classmethod
    def _blank(cls, v: object) -> object:
        return (v.strip() or None) if isinstance(v, str) else v


class AiTestIn(BaseModel):
    api_key: str | None = Field(default=None, min_length=20, max_length=200)  # test this key; empty: the one in use
    model: str | None = Field(default=None, min_length=3, max_length=60, pattern=r"^[a-z0-9][a-z0-9.\-]*$")

    @field_validator("api_key", mode="before")
    @classmethod
    def _blank(cls, v: object) -> object:
        return (v.strip() or None) if isinstance(v, str) else v


class AiTestOut(BaseModel):
    ok: bool
    message: str
    ms: int
    model: str


class VideoUploadOut(BaseModel):
    url: str
    name: str
    size: int


class FileUploadOut(BaseModel):
    url: str
    name: str
    size: int


# ---------- AI help inside the lesson editor ----------
class AssistIn(BaseModel):
    course_slug: str = Field(max_length=80)
    lesson_title: str = Field(min_length=1, max_length=200)
    kind: LessonKind
    # write: draft the lesson text; improve/simplify/expand/bangla: rework `text`;
    # quiz: write questions; lab: write a case scenario with tasks
    action: Literal["write", "improve", "simplify", "expand", "bangla", "quiz", "lab"]
    text: str = Field(default="", max_length=20000)
    instructions: str = Field(default="", max_length=1000)
    single: int = Field(default=4, ge=0, le=20)
    multiple: int = Field(default=0, ge=0, le=10)
    written: int = Field(default=1, ge=0, le=10)
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class AssistOut(BaseModel):
    text: str = ""
    questions: list[QuizQuestion] = []
    model: str


# ---------- public lesson preview ----------
class PublicQuestion(BaseModel):
    id: str
    type: str
    prompt: str
    options: list[QuizOption]
    points: int
    word_limit: int


class LessonContent(BaseModel):
    id: str
    title: str
    kind: str
    minutes: int
    preview: bool
    body: str
    video_source: str
    video_url: str
    attachments: list[Attachment]
    questions: list[PublicQuestion]
    pass_mark: int


class CheckIn(BaseModel):
    answers: dict[str, list[str] | str] = Field(default={}, max_length=100)


class QuestionResult(BaseModel):
    id: str
    correct: bool | None  # None: a written answer, marked by a person
    correct_options: list[str]
    explanation: str
    model_answer: str


class CheckOut(BaseModel):
    score: int
    total: int
    percent: int
    passed: bool
    results: list[QuestionResult]
