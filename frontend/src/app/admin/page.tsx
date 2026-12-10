"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bot, BookOpen, UsersRound, Wallet } from "lucide-react";
import { BarChart, BarList } from "@/components/charts";
import { PageHeader, Panel, PanelHead, Stat, StateBadge } from "@/components/ui";
import { fmtBDT } from "@/lib/data";
import { api } from "@/lib/api";
import { actionLabel, type AuditEntry, type Page } from "@/lib/admin-users";
import type { AdminCourse } from "@/lib/admin-courses";
import { can, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin overview: live figures from each area the signed-in admin can open.
   A panel for an area they can't open isn't shown. */

type UserStats = { total: number; staff: number; subscribed: number; new_this_week: number; by_role: { id: string; name: string; users: number }[] };
type CourseStats = { total: number; by_status: Record<string, number>; ai_generated: number; without_instructor: number };
type Billing = { revenue_month: number; revenue_last_month: number; active_subscriptions: number; revenue_by_month: { month: string; amount: number }[] };
type Usage = { calls_month: number; failed_month: number; people_month: number };
type Run = { id: number; agent_name: string; task: string; ok: boolean; created_at: string };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const month = (m: string) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "short" });
const short = (n: number) => (n >= 1_000_000 ? `৳${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `৳${Math.round(n / 1000)}k` : `৳${n}`);

export default function AdminHome() {
  const { user } = useStore();
  const { t, n } = useT();
  const [users, setUsers] = useState<UserStats | null>(null);
  const [courses, setCourses] = useState<CourseStats | null>(null);
  const [queue, setQueue] = useState<AdminCourse[] | null>(null);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [log, setLog] = useState<AuditEntry[] | null>(null);

  const may = {
    users: can(user, "users"),
    courses: can(user, "courses"),
    billing: can(user, "billing"),
    ai: can(user, "ai"),
    audit: can(user, "users", "security"),
  };

  useEffect(() => {
    if (!user) return;
    const quiet = () => {};
    if (can(user, "users")) api<UserStats>("/admin/users/stats").then(setUsers).catch(quiet);
    if (can(user, "courses")) {
      api<CourseStats>("/admin/courses/stats").then(setCourses).catch(quiet);
      Promise.all(["review", "draft"].map((status) => api<Page<AdminCourse>>("/admin/courses", { query: { status, size: 5 } })))
        .then(([r, d]) => setQueue([...r.items, ...d.items].slice(0, 6)))
        .catch(quiet);
    }
    if (can(user, "billing")) api<Billing>("/admin/billing/stats").then(setBilling).catch(quiet);
    if (can(user, "ai")) {
      api<Usage>("/admin/ai/usage").then(setUsage).catch(quiet);
      api<Page<Run>>("/admin/ai/runs", { query: { size: 5 } })
        .then((p) => setRuns(p.items))
        .catch(quiet);
    }
    if (can(user, "users", "security"))
      api<Page<AuditEntry>>("/admin/audit-log", { query: { action: "admin.", size: 8 } })
        .then((p) => setLog(p.items))
        .catch(quiet);
  }, [user]);

  const change = billing && billing.revenue_last_month ? Math.round(((billing.revenue_month - billing.revenue_last_month) / billing.revenue_last_month) * 100) : null;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const dash = "—";

  return (
    <>
      <PageHeader
        title="Overview"
        sub={`${t("AI Academy at a glance")}, ${today}.`}
        actions={
          may.courses && (
            <Link href="/admin/courses/new" className="btn btn-primary btn-sm !rounded-lg">
              {t("New course")}
            </Link>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {may.billing && <Stat label="Revenue this month" value={billing ? fmtBDT(billing.revenue_month) : dash} delta={change === null ? undefined : { v: `${change}%`, up: change >= 0 }} foot={billing ? `${t("vs last month")} · ${n(billing.active_subscriptions)} ${t("active plans")}` : ""} icon={Wallet} spark={billing?.revenue_by_month.map((r) => r.amount)} />}
        {may.users && <Stat label="Accounts" value={users ? n(users.total) : dash} foot={users ? `${n(users.new_this_week)} ${t("new this week")} · ${n(users.staff)} ${t("staff")}` : ""} icon={UsersRound} />}
        {may.courses && <Stat label="Courses" value={courses ? n(courses.total) : dash} foot={courses ? `${n(courses.by_status.published ?? 0)} ${t("published")} · ${n(courses.by_status.review ?? 0)} ${t("in review")}` : ""} icon={BookOpen} />}
        {may.ai && <Stat label="AI calls this month" value={usage ? n(usage.calls_month) : dash} foot={usage ? `${n(usage.failed_month)} ${t("failed")} · ${n(usage.people_month)} ${t("people")}` : ""} icon={Bot} />}
      </div>

      {(may.billing || may.users) && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          {may.billing && (
            <Panel>
              <PanelHead title="Revenue" meta="Paid, by month (BDT)" action={<Link href="/admin/billing" className="btn btn-ghost btn-sm">{t("Billing")}</Link>} />
              <div className="px-4 pb-4">{billing && <BarChart data={billing.revenue_by_month.map((r) => ({ x: month(r.month), y: r.amount }))} label={t("Revenue")} fmt={short} />}</div>
            </Panel>
          )}
          {may.users && (
            <Panel>
              <PanelHead title="People by role" action={<Link href="/admin/users" className="btn btn-ghost btn-sm">{t("Users")}</Link>} />
              <div className="px-5 pb-5">
                {users && (
                  <BarList
                    data={[{ name: t("Students only"), value: users.total - users.staff }, ...users.by_role.map((r) => ({ name: t(r.name), value: r.users }))]}
                    unit=""
                    max={Math.max(1, users.total)}
                  />
                )}
              </div>
            </Panel>
          )}
        </div>
      )}

      {(may.courses || may.ai) && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {may.courses && (
            <Panel>
              <PanelHead title="Waiting to publish" meta="In review, then drafts" action={<Link href="/admin/courses" className="btn btn-ghost btn-sm">{t("Courses")}</Link>} />
              <ul className="divide-y divide-line">
                {queue?.map((c) => (
                  <li key={c.slug} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <Link href={`/admin/courses/${c.slug}`} className="truncate hover:underline">
                      {c.title}
                    </Link>
                    <StateBadge state={c.status} />
                  </li>
                ))}
                {queue && !queue.length && <li className="px-5 py-6 text-center text-sm text-muted">{t("Nothing waiting. Every course is published.")}</li>}
              </ul>
            </Panel>
          )}
          {may.ai && (
            <Panel>
              <PanelHead title="Latest AI calls" action={<Link href="/admin/ai?tab=usage" className="btn btn-ghost btn-sm">{t("Details")}</Link>} />
              <ul className="divide-y divide-line">
                {runs?.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${r.ok ? "bg-mint" : "bg-rose"}`} />
                    <span className="min-w-0 flex-1 truncate">
                      {t(r.agent_name)}
                      {r.task && <span className="text-faint"> · {r.task}</span>}
                    </span>
                    <span className="tnum shrink-0 text-xs text-faint">{when(r.created_at)}</span>
                  </li>
                ))}
                {runs && !runs.length && <li className="px-5 py-6 text-center text-sm text-muted">{t("No AI calls yet.")}</li>}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {may.audit && (
        <Panel className="mt-5">
          <PanelHead title="Recent admin activity" action={<Link href="/admin/security" className="btn btn-ghost btn-sm">{t("Full audit log")}</Link>} />
          <div className="overflow-x-auto">
            <table className="tbl">
              <tbody>
                {log?.map((a) => (
                  <tr key={a.id}>
                    <td className="tnum w-px whitespace-nowrap text-muted">{when(a.created_at)}</td>
                    <td className="font-medium">{a.actor_name ?? t("System")}</td>
                    <td>{t(actionLabel(a.action))}</td>
                  </tr>
                ))}
                {log && !log.length && (
                  <tr>
                    <td className="py-6 text-center text-muted">{t("No admin activity yet.")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
