"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Eye, Pencil, Plus, ShieldCheck, Trash2, UsersRound, Wrench } from "lucide-react";
import { Badge, Modal, PageHeader } from "@/components/ui";
import { Pager, StatStrip, headerBtn } from "@/components/admin-list";
import { fmtDate } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import { roleTone, type AccessRole, type PermissionGroup } from "@/lib/admin-users";
import { can, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Roles and permissions: every role, what it opens and how many people have
   it. Adding and editing happen on their own pages. */
export default function AdminRoles() {
  const { user: me, toast } = useStore();
  const { t, n } = useT();
  const [roles, setRoles] = useState<AccessRole[] | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [toDelete, setToDelete] = useState<AccessRole | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, cat] = await Promise.all([api<AccessRole[]>("/admin/roles"), api<PermissionGroup[]>("/admin/permissions")]);
      setRoles(r);
      setLabels(Object.fromEntries(cat.flatMap((g) => g.items.map((i) => [i.key, i.label]))));
    } catch (e) {
      setErr(errorText(e, "Couldn't load roles."));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  const mine = new Set(me?.permissions ?? []);
  // can the signed-in admin change or delete this role? (the API checks too)
  const editable = (r: AccessRole) => r.key !== "super_admin" && (!!me?.isSuperAdmin || r.permissions.every((p) => mine.has(p)));
  const deletable = (r: AccessRole) => !r.system && editable(r);

  const summary = (r: AccessRole) => {
    if (r.key === "super_admin" || r.permissions.includes("*")) return t("Everything");
    if (!r.permissions.length) return t("Nothing yet");
    const names = r.permissions.map((p) => t(labels[p] ?? p));
    return names.length > 4 ? `${names.slice(0, 4).join(", ")} +${n(names.length - 4)}` : names.join(", ");
  };

  const shown = roles?.slice((page - 1) * size, page * size) ?? [];
  const actionsFor = (r: AccessRole, wide: boolean) => (
    <>
      <Link
        href={`/admin/access/${r.id}`}
        className={wide ? "btn btn-glass !h-10 !rounded-lg !text-sm" : "btn btn-ghost btn-sm !h-8 !px-2.5"}
        title={editable(r) ? t("Edit") : t("View")}
        aria-label={`${editable(r) ? t("Edit") : t("View")} ${r.name}`}
      >
        {editable(r) ? <Pencil size={15} /> : <Eye size={15} />}
        <span className={wide ? "" : "hidden xl:inline"}>{editable(r) ? t("Edit") : t("View")}</span>
      </Link>
      <button
        className={wide ? "btn btn-glass !h-10 !rounded-lg !text-sm hover:!border-rose/40 hover:!text-rose" : "btn btn-ghost btn-sm !h-8 !px-2.5 hover:!bg-rose/10 hover:!text-rose"}
        disabled={!deletable(r)}
        title={r.system ? t("Built-in roles can't be deleted") : deletable(r) ? t("Delete") : t("You can't delete a role with access you don't have")}
        aria-label={`${t("Delete")} ${r.name}`}
        onClick={() => setToDelete(r)}
      >
        <Trash2 size={15} />
        <span className={wide ? "" : "hidden xl:inline"}>{t("Delete")}</span>
      </button>
    </>
  );

  return (
    <>
      <PageHeader
        title="Roles and permissions"
        sub="Everyone gets the student dashboard. Roles add the mentor panel and the admin panel features you choose. One person can have several roles."
        actions={
          <Link href="/admin/access/new" className={headerBtn}>
            <Plus size={16} strokeWidth={2.4} /> {t("Add role")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "Roles", value: roles ? n(roles.length) : "—", icon: ShieldCheck },
          { label: "Custom roles", value: roles ? n(roles.filter((r) => !r.system).length) : "—", icon: Wrench },
          { label: "People with a role", value: roles ? n(roles.reduce((a, r) => a + r.users, 0)) : "—", icon: UsersRound, note: roles ? t("counted per role") : "" },
        ]}
      />

      {err && <p className="mb-4 rounded-lg border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}

      <div className="glass relative overflow-hidden !rounded-none">
        {/* phones */}
        <ul className="divide-y divide-line md:hidden">
          {shown.map((r) => (
            <li key={r.id} className="p-4">
              <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                <Badge tone={roleTone(r.key)}>{r.name}</Badge>
                {r.system && <Badge>{t("Built-in")}</Badge>}
              </p>
              {r.description && <p className="mt-1.5 text-sm text-muted">{r.description}</p>}
              <p className="mt-1.5 text-xs text-faint">
                {summary(r)} · {n(r.users)} {t(r.users === 1 ? "person" : "people")}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">{actionsFor(r, true)}</div>
            </li>
          ))}
          {roles && !roles.length && <li className="px-4 py-10 text-center text-sm text-muted">{t("No roles yet.")}</li>}
          {!roles && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </ul>

        {/* tablets and up */}
        <div className="relative hidden overflow-x-auto md:block">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("Role")}</th>
                <th className="!pl-6">{t("Can open")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("People")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Updated")}</th>
                <th className="w-px whitespace-nowrap text-right">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={roleTone(r.key)}>{r.name}</Badge>
                      {r.system && <span className="text-[0.66rem] font-semibold uppercase tracking-wide text-faint">{t("Built-in")}</span>}
                    </span>
                    {r.description && <span className="mt-1 block max-w-md text-xs text-faint">{r.description}</span>}
                  </td>
                  <td className="!pl-6 text-sm text-muted">{summary(r)}</td>
                  <td className="tnum whitespace-nowrap !pl-6">
                    {can(me, "users") ? (
                      <Link href={`/admin/users?role=${r.id}`} className="hover:text-accent-ink hover:underline">
                        {n(r.users)}
                      </Link>
                    ) : (
                      n(r.users)
                    )}
                  </td>
                  <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(r.updated_at)}</td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-1">{actionsFor(r, false)}</span>
                  </td>
                </tr>
              ))}
              {!roles && !err && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted">
                    {t("Loading…")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {roles && (
          <Pager
            total={roles.length}
            page={page}
            size={size}
            none="No roles"
            onPage={setPage}
            onSize={(v) => {
              setSize(v);
              setPage(1);
            }}
          />
        )}
      </div>

      <Modal open={!!toDelete} onClose={() => !deleting && setToDelete(null)} title={t("Delete this role?")}>
        {toDelete && (
          <div>
            <p className="text-sm leading-relaxed text-muted">
              <span className="font-semibold text-text">{toDelete.name}</span>{" "}
              {toDelete.users
                ? `${t("is held by")} ${n(toDelete.users)} ${t(toDelete.users === 1 ? "person" : "people")}. ${t("They lose what this role opens right away. Their accounts stay.")}`
                : t("isn't given to anyone.")}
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
                    const r = await api<{ message: string }>(`/admin/roles/${toDelete.id}`, { method: "DELETE" });
                    toast(r.message, "warn");
                    setToDelete(null);
                    load();
                  } catch (e) {
                    toast(errorText(e), "err");
                  } finally {
                    setDeleting(false);
                  }
                }}
              >
                <Trash2 size={15} /> {deleting ? t("Deleting…") : t("Delete role")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
