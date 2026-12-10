"""Accounts: users, roles, social logins, one-time codes, sessions and the audit log.

Everyone is a student. Roles add more: each role carries a list of
permission keys (see app/core/permissions.py); a user may hold several, and
gets everything they allow together."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import INET, JSONB, UUID
from sqlalchemy import event
from sqlalchemy.orm import Mapped, attributes, mapped_column, relationship

from app.core.permissions import ADMIN_KEYS, ALL, MENTOR_PANEL, SUPER_ADMIN_KEY, expand
from app.db import Base, Timestamps


class AccessRole(Timestamps, Base):
    """A named set of permissions. System roles (Super admin, Mentor) can't be
    deleted; Super admin always has everything."""

    __tablename__ = "access_roles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(60), unique=True)
    description: Mapped[str] = mapped_column(String(300), default="", server_default="")
    permissions: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    system: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class UserAccessRole(Base):
    __tablename__ = "user_access_roles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("access_roles.id", ondelete="CASCADE"), primary_key=True, index=True)
    granted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserStatus(str, enum.Enum):
    pending = "pending"  # signed up, email not verified yet
    active = "active"
    suspended = "suspended"  # blocked by an admin
    deleted = "deleted"  # closed; kept for records, personal data cleared


class User(Timestamps, Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(120))
    org: Mapped[str] = mapped_column(String(160), default="Independent")
    work_group: Mapped[str | None] = mapped_column(String(60))
    occupation: Mapped[str | None] = mapped_column(String(120))
    lang: Mapped[str] = mapped_column(String(2), default="en")
    password_hash: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[UserStatus] = mapped_column(Enum(UserStatus, name="user_status"), default=UserStatus.pending)
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    social: Mapped[list["SocialAccount"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    # loaded with the user (one extra query), so permission checks never lazy-load
    roles: Mapped[list[AccessRole]] = relationship(
        secondary="user_access_roles",
        primaryjoin="User.id == UserAccessRole.user_id",
        secondaryjoin="AccessRole.id == UserAccessRole.role_id",
        lazy="selectin",
        order_by="AccessRole.name",
        viewonly=True,  # change roles through UserAccessRole rows (services/roles.py)
    )

    @property
    def permissions(self) -> set[str]:
        raw: set[str] = set()
        for r in self.roles:
            raw.update(r.permissions or [])
        return expand(raw)

    @property
    def is_super_admin(self) -> bool:
        return any(r.key == SUPER_ADMIN_KEY or ALL in (r.permissions or []) for r in self.roles)

    def can(self, *perms: str) -> bool:
        """True when the user has any of these permissions."""
        mine = self.permissions
        return any(p in mine for p in perms)

    @property
    def has_admin_panel(self) -> bool:
        return bool(self.permissions & ADMIN_KEYS)

    @property
    def has_mentor_panel(self) -> bool:
        return MENTOR_PANEL in self.permissions

    __table_args__ = (
        # one account per email / phone, case-insensitive
        Index("uq_users_email_lower", func.lower(text("email")), unique=True),
        Index("uq_users_phone", "phone", unique=True, postgresql_where=text("phone IS NOT NULL")),
        Index("ix_users_status", "status"),
    )


class SocialAccount(Base):
    __tablename__ = "social_accounts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(20))  # google | apple
    subject: Mapped[str] = mapped_column(String(255))  # the provider's user id
    email: Mapped[str | None] = mapped_column(String(254))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="social")

    __table_args__ = (UniqueConstraint("provider", "subject", name="uq_social_provider_subject"),)


class OtpCode(Base):
    __tablename__ = "otp_codes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(20))  # verify | reset
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuthSession(Base):
    """One signed-in device. Refresh tokens rotate within a family; reusing an
    old token revokes the whole family (it was likely stolen)."""

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    family_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_agent: Mapped[str | None] = mapped_column(String(300))
    ip: Mapped[str | None] = mapped_column(INET)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    replaced_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    # "Remember me": False = ends when the browser closes, or after SHORT_SESSION_HOURS
    remember: Mapped[bool] = mapped_column(default=True, server_default="true")


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    target_type: Mapped[str | None] = mapped_column(String(40))
    target_id: Mapped[str | None] = mapped_column(String(80))
    detail: Mapped[dict] = mapped_column(JSONB, default=dict)
    ip: Mapped[str | None] = mapped_column(INET)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


@event.listens_for(User, "init")
def _no_roles_yet(target: User, args: tuple, kwargs: dict) -> None:
    # a brand-new user has no roles; mark the list loaded so reading it never lazy-loads
    attributes.set_committed_value(target, "roles", [])
