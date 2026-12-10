/* Shared shapes and labels for the admin user-management pages. */

import type { Tone } from "@/components/ui";

export type RoleBrief = { id: string; key: string; name: string };
export type AccessRole = RoleBrief & { description: string; permissions: string[]; system: boolean; users: number; updated_at: string };
export type PermissionGroup = { title: string; items: { key: string; label: string; about: string }[] };
export type UserStatus = "pending" | "active" | "suspended";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  org: string;
  work_group: string | null;
  occupation: string | null;
  roles: RoleBrief[];
  panels: string[];
  is_super_admin: boolean;
  status: UserStatus;
  plan: string;
  email_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  locked_until: string | null;
  failed_logins: number;
  providers: string[];
};
export type AdminUserDetail = AdminUser & { active_sessions: number; enrolments: number; orders: number; subscription_end: string | null };
export type Page<T> = { items: T[]; total: number; page: number; size: number };
export type AuditEntry = { id: number; actor_name: string | null; action: string; target_type: string | null; target_id: string | null; detail: Record<string, unknown>; ip: string | null; created_at: string };

export const statusTone: Record<string, Tone> = { active: "mint", pending: "amber", suspended: "rose" };
// system roles get fixed colours; custom roles share one
export const roleTone = (key: string): Tone => (key === "super_admin" ? "accent" : key === "mentor" ? "cyan" : "orchid");

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const statusLabel = (s: string) => (s === "pending" ? "Unverified" : cap(s));
export const planLabel = (p: string) => (p === "none" ? "No plan" : cap(p));

/* Plain-language labels for audit actions */
export const actionLabel = (a: string) =>
  ({
    "auth.login": "Logged in",
    "auth.login_google": "Logged in with Google",
    "auth.login_apple": "Logged in with Apple",
    "auth.signup": "Signed up",
    "auth.verified": "Verified email",
    "auth.logout": "Logged out",
    "auth.locked": "Locked after wrong passwords",
    "auth.password_reset": "Reset password",
    "auth.session_ended": "Signed out a device",
    "auth.refresh_reuse": "Old session token reused (sessions ended)",
    "user.profile_updated": "Updated profile",
    "user.password_changed": "Changed password",
    "admin.user_created": "Created a user",
    "admin.user_updated": "Changed a user",
    "admin.user_closed": "Closed an account",
    "admin.sessions_revoked": "Signed a user out everywhere",
    "admin.reset_sent": "Sent a reset code",
    "admin.password_set": "Set a new password for a user",
    "department.created": "Added a department",
    "department.updated": "Edited a department",
    "department.deleted": "Deleted a department",
    "department.cover_set": "Changed a department's cover photo",
    "department.cover_removed": "Removed a department's cover photo",
    "category.created": "Added a category",
    "category.renamed": "Renamed a category",
    "category.moved": "Moved a category to another department",
    "category.deleted": "Deleted a category",
    "admin.enrolled": "Enrolled learners in a course",
    "admin.unenrolled": "Took a learner off a course",
    "admin.course_banner_set": "Changed a course banner",
    "admin.course_banner_removed": "Removed a course banner",
    "admin.user_unlocked": "Unlocked a user",
    "admin.role_created": "Created a role",
    "admin.role_updated": "Changed a role",
    "admin.role_deleted": "Deleted a role",
    "admin.mail_saved": "Saved email settings",
    "admin.mail_cleared": "Cleared email settings",
    "admin.mail_tested": "Sent a test email",
    "admin.google_saved": "Saved Google sign-in settings",
    "admin.security_saved": "Changed security policies",
    "admin.sessions_revoked_all": "Signed everyone out",
    "admin.ai_agent_saved": "Changed an AI agent",
    "admin.ai_key_saved": "Saved the AI key",
    "admin.ai_key_removed": "Removed the AI key",
    "admin.ai_limit_saved": "Changed the AI daily limit",
    "admin.ai_tested": "Tested the AI connection",
    "admin.announcement_sent": "Sent an announcement",
    "admin.announcement_deleted": "Deleted an announcement",
    "admin.notification_rules_saved": "Changed notification rules",
    "admin.api_key_created": "Created an API key",
    "admin.api_key_rotated": "Rotated an API key",
    "admin.api_key_revoked": "Revoked an API key",
    "admin.payment_refunded": "Refunded a payment",
    "admin.payment_received": "Marked a payment received",
    "admin.subscription_given": "Gave a plan",
    "admin.subscription_extend": "Extended a plan",
    "admin.subscription_cancel": "Cancelled a plan",
    "admin.subscription_resume": "Resumed a plan",
    "admin.subscription_end_now": "Ended a plan",
    "admin.plan_updated": "Changed a plan",
    "admin.book_created": "Added a book",
    "admin.book_updated": "Changed a book",
    "admin.book_deleted": "Deleted a book",
    "admin.order_status": "Updated a book order",
    "admin.course_created": "Created a course",
    "admin.course_updated": "Changed a course",
    "admin.course_deleted": "Deleted a course",
    "admin.course_status": "Changed a course status",
    "admin.course_ai_requested": "Asked AI to draft a course",
    "admin.certificate_issued": "Issued a certificate",
    "admin.certificate_revoked": "Revoked a certificate",
    "auth.login_failed": "Failed sign-in",
    "learn.enrolled": "Enrolled in a course",
    "bootstrap.account_created": "Initial account created",
    "billing.subscribed": "Subscribed",
    "billing.cancelled": "Cancelled plan",
    "books.order_placed": "Placed a book order",
  })[a] ?? a;
