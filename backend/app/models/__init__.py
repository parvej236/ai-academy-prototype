"""All models, imported here so Alembic and the app see the full schema."""

from app.models.catalog import Course, CourseGeneration, CourseInstructor, CourseModule, Department, Enrolment, Lesson, LessonProgress
from app.models.commerce import Book, BookOrder, OrderItem, Payment, Plan, Subscription
from app.models.community import Certificate, ForumGroup, GroupMember, LiveClass, LiveRegistration, Reply, Thread, ThreadVote
from app.models.settings import AppSetting
from app.models.users import AuditLog, AuthSession, OtpCode, Role, SocialAccount, User, UserStatus

__all__ = [
    "AppSetting",
    "AuditLog",
    "AuthSession",
    "Book",
    "BookOrder",
    "Certificate",
    "Course",
    "CourseGeneration",
    "CourseInstructor",
    "CourseModule",
    "Department",
    "Enrolment",
    "ForumGroup",
    "GroupMember",
    "Lesson",
    "LessonProgress",
    "LiveClass",
    "LiveRegistration",
    "OrderItem",
    "OtpCode",
    "Payment",
    "Plan",
    "Reply",
    "Role",
    "SocialAccount",
    "Subscription",
    "Thread",
    "ThreadVote",
    "User",
    "UserStatus",
]
