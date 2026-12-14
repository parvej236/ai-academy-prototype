"""Request and response shapes. JSON is snake_case; the frontend maps it."""

import re
from datetime import date, datetime
from typing import Annotated, Literal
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
def required_phone(v: str | None) -> str:
    phone = clean_phone(v)
    if not phone:
        raise ValueError("Enter a mobile number.")
    return phone


class SignupIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    phone: str
    password: str
    occupation: str | None = Field(default=None, max_length=120)
    lang: Literal["en", "bn"] = "en"

    _phone = field_validator("phone", mode="before")(classmethod(lambda cls, v: required_phone(v)))
    _pw = field_validator("password")(classmethod(lambda cls, v: Password.check(v)))

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("occupation")
    @classmethod
    def strip_occupation(cls, v: str | None) -> str | None:
        v = " ".join((v or "").split())
        return v or None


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
    code: str | None = Field(default=None, pattern=r"^\d{6}$")  # the emailed login code, when staff need one
    remember: bool = False  # "Remember me": stay signed in after the browser closes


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
    occupation: str | None = None
    lang: str
    status: str
    email_verified: bool
    plan: str  # none | monthly | professional | firm
    created_at: datetime
    roles: list["RoleBrief"] = []
    permissions: list[str] = []  # expanded: a super admin gets every key
    is_super_admin: bool = False
    panels: list[str] = []  # "student" always, plus "mentor" and/or "admin"


class UserUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    phone: str | None = None
    org: str | None = Field(default=None, max_length=160)
    work_group: str | None = Field(default=None, max_length=60)
    occupation: str | None = Field(default=None, max_length=120)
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


class AdminUserCreateIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    phone: str  # required for accounts made by an admin
    role_ids: list[UUID] = Field(default=[], max_length=20)  # none: a student
    occupation: str | None = Field(default=None, max_length=120)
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
    occupation: str | None = Field(default=None, max_length=120)
    role_ids: list[UUID] | None = Field(default=None, max_length=20)
    status: Literal["active", "suspended"] | None = None

    _phone = field_validator("phone")(classmethod(lambda cls, v: clean_phone(v)))


# ---------- roles and permissions ----------
class RoleBrief(ORM):
    id: UUID
    key: str
    name: str


class RoleOut(RoleBrief):
    description: str
    permissions: list[str]
    system: bool
    users: int = 0
    updated_at: datetime


class RoleIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    description: str = Field(default="", max_length=300)
    permissions: list[str] = Field(default=[], max_length=60)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return " ".join(v.split())


class PermissionItem(BaseModel):
    key: str
    label: str
    about: str


class PermissionGroup(BaseModel):
    title: str
    items: list[PermissionItem]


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
    cover_url: str = ""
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
    banner_url: str = ""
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
# A lesson has no type of its own: it can carry a video, notes, resources and a
# quiz together. `kind` is worked out from what it holds (lessons.kind keeps it
# for the outline's icon): a video lesson, a quiz-only lesson, or a reading.
LessonKind = Literal["video", "reading", "quiz"]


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
    role: str  # the account's role names, e.g. "Mentor"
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
    banner_url: str = ""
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
    """A lesson resource: an uploaded file learners download, or a link."""

    kind: Literal["file", "link"] = "file"
    url: str = Field(max_length=500)
    name: str = Field(min_length=1, max_length=200)
    size: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def _url(self) -> "Attachment":
        from urllib.parse import urlparse

        self.url = self.url.strip()
        if self.kind == "file":
            if not FILE_URL.match(self.url):
                raise ValueError("That file can't be found. Upload it again.")
            return self
        u = urlparse(self.url)
        if u.scheme not in ("https", "http") or not u.netloc:
            raise ValueError("Links must start with https://")
        self.size = 0
        return self


UPLOAD_URL = re.compile(r"^/api/v1/media/videos/[0-9a-f]{32}\.(mp4|webm|mov)$")
VIDEO_HOSTS = {"youtube": ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"), "vimeo": ("vimeo.com", "www.vimeo.com", "player.vimeo.com")}


class LessonIn(BaseModel):
    id: str | None = Field(default=None, max_length=60)  # keep to preserve learners' progress
    title: str = Field(min_length=1, max_length=200)
    kind: str = ""  # ignored: worked out from the content below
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

        if self.quiz is not None and not self.quiz.questions:
            self.quiz = None
        self.video_url = self.video_url.strip()
        # the outline icon: a video, a lesson that is mostly its quiz, or a reading
        self.kind = "video" if self.video_url else "quiz" if self.quiz and not self.attachments and len(self.body.strip()) < 500 else "reading"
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


class EnrolLearnersIn(BaseModel):
    user_ids: list[UUID] = Field(min_length=1, max_length=200)


class EnrolCandidate(BaseModel):
    """A learner an admin can enrol: not enrolled in the course yet."""

    user_id: UUID
    name: str
    email: str
    phone: str | None = None


class CourseEnrolmentRow(BaseModel):
    """One learner enrolled in a course, for the course editor."""

    user_id: UUID
    name: str
    email: str
    enrolled_at: datetime
    completed_at: datetime | None
    completed_lessons: int
    progress: int


class CategoryCount(BaseModel):
    name: str
    courses: int
    published: int
    books: int = 0
    listed: bool = True  # false: a course uses it but the department doesn't list it


class AdminDepartmentOut(BaseModel):
    id: str
    name: str
    name_bn: str
    tagline: str
    description: str = ""
    cover_url: str = ""
    hue: int
    learners: int = 0
    for_who: list[str] = []
    position: int = 0
    courses: int
    published: int
    books: int = 0
    categories: list[CategoryCount]


class DepartmentIn(BaseModel):
    """Create or update a department. On update every field is optional."""

    name: str | None = Field(default=None, min_length=2, max_length=60)
    name_bn: str | None = Field(default=None, max_length=60)
    tagline: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    hue: int | None = Field(default=None, ge=0, le=360)
    for_who: list[Annotated[str, Field(min_length=1, max_length=60)]] | None = Field(default=None, max_length=12)
    categories: list[Annotated[str, Field(min_length=2, max_length=80)]] | None = Field(default=None, max_length=60)
    position: int | None = Field(default=None, ge=0, le=999)


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)


class CategoryRenameIn(BaseModel):
    old: str = Field(min_length=1, max_length=80)
    new: str = Field(min_length=2, max_length=80)
    department_id: str | None = Field(default=None, max_length=20)  # move it to this department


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
    # quiz: write questions
    action: Literal["write", "improve", "simplify", "expand", "bangla", "quiz"]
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


# UserOut names RoleBrief before it is defined
for _m in (UserOut, AdminUserOut, AdminUserDetail):
    _m.model_rebuild()


# ---------- email (SMTP) and Google sign-in (admin panel) ----------
class MailSettingsOut(BaseModel):
    configured: bool
    source: Literal["admin", "env", "none"]
    host: str
    port: int
    security: Literal["starttls", "ssl", "none"]
    username: str
    from_email: str
    from_name: str
    password_set: bool  # the password itself is never returned
    unreadable: bool
    updated_at: datetime | None
    updated_by: str | None


class MailSettingsIn(BaseModel):
    host: str = Field(min_length=3, max_length=200, pattern=r"^[A-Za-z0-9.\-]+$")
    port: int = Field(ge=1, le=65535)
    security: Literal["starttls", "ssl", "none"] = "starttls"
    username: str = Field(default="", max_length=254)
    password: str | None = Field(default=None, max_length=200)  # empty: keep the saved one
    from_email: EmailStr
    from_name: str = Field(default="AI Academy", min_length=1, max_length=80)

    @field_validator("password", mode="before")
    @classmethod
    def _blank(cls, v: object) -> object:
        # Gmail shows App Passwords in groups of four; spaces are harmless to drop
        return (v.replace(" ", "") or None) if isinstance(v, str) else v


class MailTestIn(MailSettingsIn):
    to: EmailStr


class MailTestOut(BaseModel):
    ok: bool
    message: str


class GoogleSettingsOut(BaseModel):
    enabled: bool
    client_id: str
    source: Literal["admin", "env", "none"]
    updated_at: datetime | None
    updated_by: str | None


class GoogleSettingsIn(BaseModel):
    enabled: bool
    client_id: str = Field(default="", max_length=200)

    @field_validator("client_id")
    @classmethod
    def _cid(cls, v: str) -> str:
        v = v.strip()
        if v and not re.fullmatch(r"[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com", v):
            raise ValueError("This doesn't look like a Google Client ID. It ends in .apps.googleusercontent.com.")
        return v


# ---------- drive ----------
class DriveFolderOut(BaseModel):
    id: UUID
    parent_id: UUID | None
    name: str
    starred: bool
    items: int = 0  # folders and files directly inside (not in the trash)
    created_by: str | None = None
    created_at: datetime
    updated_at: datetime
    modified_at: datetime
    trashed_at: datetime | None = None


class DriveFileOut(BaseModel):
    id: UUID
    folder_id: UUID | None
    name: str
    ext: str
    size: int
    starred: bool
    uploaded_by: str | None = None
    created_at: datetime
    updated_at: datetime
    modified_at: datetime
    trashed_at: datetime | None = None


class DriveCrumb(BaseModel):
    id: UUID
    name: str


class DriveListing(BaseModel):
    folder: DriveFolderOut | None  # None = the top level, or a search / starred view
    path: list[DriveCrumb]  # top level first, not including `folder`
    folders: list[DriveFolderOut]
    files: list[DriveFileOut]


class DriveUsage(BaseModel):
    files: int
    folders: int
    bytes: int  # everything stored, the trash included
    limit_mb: int  # per file
    quota_bytes: int  # the whole Drive
    trash_bytes: int
    trash_items: int
    by_type: dict[str, int]  # pdf / doc / sheet / slides / image / text → bytes


class DriveFileDetail(BaseModel):
    file: DriveFileOut
    path: list[DriveCrumb]  # the folders it's in, top level first


class DriveBulkIn(BaseModel):
    """One action on several items: trash, restore, delete (forever, from
    the trash), star, unstar, or move (to `target`, null = top level)."""

    action: Literal["trash", "restore", "delete", "star", "unstar", "move"]
    folders: list[UUID] = Field(default=[], max_length=500)
    files: list[UUID] = Field(default=[], max_length=2000)
    target: UUID | None = None


class DriveBulkOut(BaseModel):
    done: int
    message: str


class DrivePathIn(BaseModel):
    """Make sure a folder path exists under `parent_id` ("a/b/c"), for folder uploads."""

    parent_id: UUID | None = None
    path: str = Field(min_length=1, max_length=1000)


class DriveFolderIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    parent_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not v or "/" in v:
            raise ValueError("Use a name without slashes.")
        return v


class DriveItemPatch(BaseModel):
    """Rename, move (send `parent_id` / `folder_id`, null = top level) or star."""

    name: str | None = Field(default=None, min_length=1, max_length=200)
    parent_id: UUID | None = None  # folders
    folder_id: UUID | None = None  # files
    starred: bool | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v or "/" in v:
            raise ValueError("Use a name without slashes.")
        return v


# ---------- question bank ----------
BankKind = Literal["mcq", "written"]
BankLevel = Literal["easy", "medium", "hard"]
BankStatus = Literal["draft", "live"]


class BankQuestionIn(BaseModel):
    """mcq: 2 to 6 options and the index of every right one (one or more).
    written: a model answer and/or marking points for whoever marks it."""

    department_id: str = Field(min_length=1, max_length=20)
    category: str = Field(default="", max_length=80)
    kind: BankKind = "mcq"
    difficulty: BankLevel = "medium"
    text: str = Field(max_length=4000)
    options: list[str] = Field(default=[], max_length=6)
    answers: list[int] = Field(default=[], max_length=6)
    model_answer: str = Field(default="", max_length=8000)
    marking_points: list[str] = Field(default=[], max_length=12)
    word_limit: int | None = Field(default=None, ge=10, le=5000)
    marks: int = Field(default=1, ge=1, le=100)
    explanation: str = Field(default="", max_length=4000)
    status: BankStatus = "live"

    @model_validator(mode="after")
    def _check(self) -> "BankQuestionIn":
        self.text = self.text.strip()
        self.category = " ".join(self.category.split())
        self.explanation = self.explanation.strip()
        if len(self.text) < 5:
            raise ValueError("Write the question.")
        if self.kind == "written":
            self.options, self.answers = [], []
            self.model_answer = self.model_answer.strip()
            self.marking_points = [p.strip() for p in self.marking_points if p.strip()]
            if not self.model_answer and not self.marking_points:
                raise ValueError("Add a model answer or at least one marking point, so the answer can be marked.")
            return self
        opts = [o.strip() for o in self.options]
        if len(opts) < 2 or any(not o for o in opts):
            raise ValueError("Fill in every option (at least two).")
        if len({o.lower() for o in opts}) != len(opts):
            raise ValueError("Each option must be different.")
        self.options = opts
        self.answers = sorted({a for a in self.answers if 0 <= a < len(opts)})
        if not self.answers:
            raise ValueError("Mark the right answer.")
        self.model_answer, self.marking_points, self.word_limit = "", [], None
        return self


class BankQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    department_id: str
    category: str
    kind: BankKind
    difficulty: BankLevel
    text: str
    options: list[str]
    answers: list[int]
    model_answer: str
    marking_points: list[str]
    word_limit: int | None
    marks: int
    explanation: str
    status: BankStatus
    source: Literal["manual", "ai"]
    created_by: UUID | None
    author: str = ""
    created_at: datetime
    updated_at: datetime


class BankPage(BaseModel):
    items: list[BankQuestionOut]
    total: int
    page: int
    size: int


class BankStats(BaseModel):
    total: int
    live: int
    drafts: int
    mcq: int
    written: int
    by_department: dict[str, int]


class BankBulkIn(BaseModel):
    action: Literal["approve", "draft", "delete", "move"]
    ids: list[UUID] = Field(min_length=1, max_length=500)
    department_id: str | None = Field(default=None, max_length=20)  # move
    category: str | None = Field(default=None, max_length=80)  # move


class BankBulkOut(BaseModel):
    done: int


class BankGenerateIn(BaseModel):
    department_id: str = Field(min_length=1, max_length=20)
    category: str = Field(default="", max_length=80)
    kind: Literal["mcq", "written", "mixed"] = "mcq"
    difficulty: BankLevel = "medium"
    count: int = Field(default=5, ge=1, le=20)
    focus: str = Field(default="", max_length=500)  # a topic or instruction, optional
    lang: Literal["en", "bn"] = "en"


class BankGenerateOut(BaseModel):
    items: list[BankQuestionOut]
    sources: list[str]  # the course lessons it read
    model: str


class BankImportIn(BaseModel):
    """Many questions at once. Each row is checked like a single question;
    with `dry_run` nothing is saved and the answer says which rows would fail."""

    rows: list[dict] = Field(min_length=1, max_length=1000)
    dry_run: bool = False


class BankImportError(BaseModel):
    row: int  # 0-based index into `rows`
    message: str


class BankImportOut(BaseModel):
    valid: int
    errors: list[BankImportError]
    created: int
