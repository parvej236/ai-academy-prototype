"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Search, ShieldAlert, ShieldCheck, Trash2, UserCheck, UsersRound, UserX } from "lucide-react";
import { Avatar, Badge, Modal, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import { cap, roleTone, statusLabel, statusTone, type AdminUser, type Page, type RoleBrief } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { Pager, StatStrip, headerBtn } from "@/components/admin-list";
import { useT } from "@/lib/i18n";

type Stats = { total: number; staff: number; students_only: number; by_role: { id: string; name: string; users: number }[]; by_status: Record<string, number>; subscribed: number; new_this_week: number };

// role badges; people without a role are students
function RoleBadges({ roles }: { roles: RoleBrief[] }) {
  const { t } = useT();
  if (!roles.length) return <Badge>{t("Student")}</Badge>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {roles.map((r) => (
        <Badge key={r.id} tone={roleTone(r.key)}>
          {r.name}
        </Badge>
      ))}
    </span>
  );
}

export default function AdminUsers() {
  const { user: me, toast } = useStore();
  const { t, n } = useT();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [plan, setPlan] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(20);
  const [data, setData] = useState<Page<AdminUser> | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [toDelete, setToDelete] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  // /admin/users?role=<id> (linked from Roles and permissions)
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("role");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the link's filter after hydration
    if (r) setRole(r);
  }, []);

  const load = useCallback(async () => {
    try {
      setErr("");
      const [d, s] = await Promise.all([
        api<Page<AdminUser>>("/admin/users", { query: { q, role, status, plan, sort, page, size } }),
        api<Stats>("/admin/users/stats"),
      ]);
      setData(d);
      setStats(s);
    } catch (e) {
      setErr(errorText(e, "Couldn't load users."));
    }
  }, [q, role, status, plan, sort, page, size]);

  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0); // wait for typing to pause
    return () => clearTimeout(id);
  }, [load, q]);

  return (
    <>
      <PageHeader
        title="Users"
        sub="Everyone with an AI Academy account: learners, mentors and staff. Add people, change roles, suspend access and reset passwords."
        actions={
          <Link href="/admin/users/new" className={headerBtn}>
            <Plus size={16} strokeWidth={2.4} /> {t("Add user")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "All accounts", value: stats ? n(stats.total.toLocaleString("en-IN")) : "—", icon: UsersRound, note: stats ? `+${n(stats.new_this_week)} ${t("this week")}` : "" },
          { label: "Staff (with a role)", value: stats ? n(stats.staff) : "—", icon: ShieldCheck, note: stats ? `${n(stats.subscribed)} ${t("with a plan")}` : "" },
          { label: "Unverified", value: stats ? n(stats.by_status.pending ?? 0) : "—", icon: UserCheck },
          { label: "Suspended", value: stats ? n(stats.by_status.suspended ?? 0) : "—", icon: UserX },
        ]}
      />

      <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-[1.6fr_repeat(4,1fr)]">
            <label className="relative col-span-2 lg:col-span-1">
              <span className="sr-only">{t("Search users")}</span>
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
              <input
                className="field !rounded-lg pl-10"
                placeholder={t("Name, email, mobile or company")}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            {(
              [
                [status, setStatus, "Any status", ["active", "pending", "suspended"]],
                [plan, setPlan, "Any plan", ["none", "monthly", "professional", "firm"]],
              ] as const
            ).map(([v, setV, any, opts]) => (
              <select
                key={any}
                className="field !rounded-lg"
                value={v}
                aria-label={t(any)}
                onChange={(e) => {
                  setV(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t(any)}</option>
                {opts.map((o) => (
                  <option key={o} value={o}>
                    {t(o === "none" ? "No plan" : o[0].toUpperCase() + o.slice(1))}
                  </option>
                ))}
              </select>
            ))}
            <select
              className="field !rounded-lg"
              value={role}
              aria-label={t("Any role")}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t("Any role")}</option>
              <option value="staff">{t("Staff (any role)")}</option>
              <option value="student">{t("Students only (no role)")}</option>
              {stats?.by_role.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({n(r.users)})
                </option>
              ))}
            </select>
            <select
              className="field !rounded-lg"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label={t("Sort")}
            >
              <option value="newest">{t("Newest first")}</option>
              <option value="name">{t("Name A to Z")}</option>
              <option value="oldest">{t("Oldest first")}</option>
              <option value="last_login">{t("Last logged in")}</option>
            </select>
          </div>

          {err && <p className="mb-4 rounded-2xl border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}

          <div className="glass relative overflow-hidden !rounded-none">
            {/* phones: one card per user */}
            <ul className="divide-y divide-line md:hidden">
              {data?.items.map((u) => (
                <li key={u.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={u.name} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{u.name}</span>
                        {u.id === me?.id && <Badge>{t("You")}</Badge>}
                        {u.locked_until && <ShieldAlert size={14} className="shrink-0 text-amber" aria-label={t("Locked")} />}
                      </p>
                      <p className="truncate text-sm text-muted">{u.email}</p>
                      {u.phone && <p className="text-xs text-faint">{u.phone}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <RoleBadges roles={u.roles} />
                        <Badge tone={statusTone[u.status]} dot>
                          {t(statusLabel(u.status))}
                        </Badge>
                        <span className="text-xs text-faint">
                          {u.plan === "none" ? t("No plan") : t(cap(u.plan))} · {t("Joined")} {fmtDate(u.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Link href={`/admin/users/${u.id}`} className="btn btn-glass !h-10 !rounded-lg !text-sm">
                      <Pencil size={15} /> {t("Edit")}
                    </Link>
                    <button
                      className="btn btn-glass !h-10 !rounded-lg !text-sm hover:!border-rose/40 hover:!text-rose"
                      disabled={u.id === me?.id}
                      onClick={() => setToDelete(u)}
                      aria-label={`${t("Delete")} ${u.name}`}
                    >
                      <Trash2 size={15} /> {t("Delete")}
                    </button>
                  </div>
                </li>
              ))}
              {data && data.items.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted">{t("No users match those filters.")}</li>}
              {!data && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
            </ul>

            {/* tablets and up: the table */}
            {/* relative: keeps absolutely positioned bits (screen-reader labels) inside the scroll box */}
            <div className="relative hidden overflow-x-auto md:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("User")}</th>
                  <th className="!pl-6">{t("Roles")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Plan")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Joined")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar name={u.name} size={34} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-medium">
                            {u.name}
                            {u.id === me?.id && <Badge>{t("You")}</Badge>}
                            {u.locked_until && <ShieldAlert size={14} className="text-amber" aria-label={t("Locked")} />}
                          </span>
                          <span className="block text-xs text-faint">
                            {u.email}
                            {u.phone && ` · ${u.phone}`}
                          </span>
                          {u.occupation && <span className="block text-xs text-faint">{u.occupation}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="!pl-6">
                      <RoleBadges roles={u.roles} />
                    </td>
                    <td className="whitespace-nowrap !pl-6">
                      <Badge tone={statusTone[u.status]} dot>
                        {t(statusLabel(u.status))}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{u.plan === "none" ? "—" : t(cap(u.plan))}</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(u.created_at)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <Link href={`/admin/users/${u.id}`} className="btn btn-ghost btn-sm !h-8 !px-2.5" title={t("Edit")} aria-label={`${t("Edit")} ${u.name}`}>
                          <Pencil size={15} />
                          <span className="hidden xl:inline">{t("Edit")}</span>
                        </Link>
                        <button
                          className="btn btn-ghost btn-sm !h-8 !px-2.5 hover:!bg-rose/10 hover:!text-rose"
                          disabled={u.id === me?.id}
                          title={u.id === me?.id ? t("You can't delete your own account") : t("Delete")}
                          aria-label={`${t("Delete")} ${u.name}`}
                          onClick={() => setToDelete(u)}
                        >
                          <Trash2 size={15} />
                          <span className="hidden xl:inline">{t("Delete")}</span>
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
                {data && data.items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-muted">
                      {t("No users match those filters.")}
                    </td>
                  </tr>
                )}
                {!data && !err && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-muted">
                      {t("Loading…")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>

            {data && (
              <Pager
                total={data.total}
                page={page}
                size={size}
                none="No users"
                onPage={setPage}
                onSize={(v) => {
                  setSize(v);
                  setPage(1);
                }}
              />
            )}
          </div>
      </>

      <Modal open={!!toDelete} onClose={() => !deleting && setToDelete(null)} title={t("Delete this user?")}>
        {toDelete && (
          <div>
            <div className="flex items-center gap-3">
              <Avatar name={toDelete.name} size={40} />
              <div className="min-w-0">
                <p className="font-semibold">{toDelete.name}</p>
                <p className="truncate text-sm text-muted">{toDelete.email}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {t("They'll be signed out and their name, email, mobile and password removed. Orders, payments and the audit trail stay. This can't be undone.")}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <button className="btn btn-glass !rounded-lg sm:btn-ghost" disabled={deleting} onClick={() => setToDelete(null)}>
                {t("Cancel")}
              </button>
              <button
                className="btn btn-danger !rounded-lg"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    const r = await api<{ message: string }>(`/admin/users/${toDelete.id}`, { method: "DELETE" });
                    toast(`${toDelete.name}: ${r.message}`, "warn");
                    setToDelete(null);
                    // step back a page if this emptied the last one
                    if (data && data.items.length === 1 && page > 1) setPage(page - 1);
                    else load();
                  } catch (e) {
                    toast(errorText(e), "err");
                  } finally {
                    setDeleting(false);
                  }
                }}
              >
                <Trash2 size={15} /> {deleting ? t("Deleting…") : t("Delete user")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
