"""All models, imported here so Alembic and the app see the full schema."""

from app.models.assessment import BankQuestion
from app.models.catalog import Course, CourseGeneration, CourseInstructor, CourseModule, Department, Enrolment, Lesson, LessonProgress
from app.models.drive import DriveFile, DriveFolder
from app.models.commerce import Book, BookOrder, OrderItem, Payment, Plan, Subscription
from app.models.community import Certificate, ForumGroup, GroupMember, LiveClass, LiveRegistration, Reply, Thread, ThreadVote
from app.models.platform import AiRun, Announcement, ApiKey, Notification
from app.models.settings import AppSetting
from app.models.users import AccessRole, AuditLog, AuthSession, OtpCode, SocialAccount, User, UserAccessRole, UserStatus

__all__ = [
    "AiRun",
    "Announcement",
    "ApiKey",
    "Notification",
    "AppSetting",
    "AuditLog",
    "AuthSession",
    "BankQuestion",
    "Book",
    "BookOrder",
    "Certificate",
    "Course",
    "CourseGeneration",
    "CourseInstructor",
    "CourseModule",
    "Department",
    "DriveFile",
    "DriveFolder",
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
    "AccessRole",
    "UserAccessRole",
    "SocialAccount",
    "Subscription",
    "Thread",
    "ThreadVote",
    "User",
    "UserStatus",
]
