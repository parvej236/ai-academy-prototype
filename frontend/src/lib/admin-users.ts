/* Shared shapes and labels for the admin user-management pages. */

import type { Tone } from "@/components/ui";

export type UserRole = "student" | "mentor" | "admin";
export type UserStatus = "pending" | "active" | "suspended";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  org: string;
  work_group: string | null;
  role: UserRole;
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
export const roleTone: Record<string, Tone> = { admin: "accent", mentor: "cyan", student: "neutral" };

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const statusLabel = (s: string) => (s === "pending" ? "Unverified" : cap(s));
export const planLabel = (p: string) => (p === "none" ? "No plan" : cap(p));

export const roleInfo: Record<UserRole, { label: string; about: string }> = {
  student: { label: "Student", about: "Learns in the workspace: courses, lab, exams and live classes, with a plan." },
  mentor: { label: "Mentor", about: "Uses the mentor portal: assigned students, monthly reports and sessions." },
  admin: { label: "Admin", about: "Full admin portal: courses, users, books, billing and platform settings." },
};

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
    "admin.user_unlocked": "Unlocked a user",
    "bootstrap.account_created": "Initial account created",
    "billing.subscribed": "Subscribed",
    "billing.cancelled": "Cancelled plan",
    "books.order_placed": "Placed a book order",
  })[a] ?? a;
