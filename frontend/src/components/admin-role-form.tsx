"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Lock, UserMinus, UserPlus } from "lucide-react";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { Avatar, cx } from "@/components/ui";
import { api, ApiError, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { AccessRole, AdminUser, Page, PermissionGroup } from "@/lib/admin-users";

/* Add or edit a role: a name, a short description and the admin panel
   features it opens, grouped like the admin menu. A permission the signed-in
   admin doesn't hold is locked (the API refuses it too). */
export function RoleForm({ role }: { role?: AccessRole }) {
  const { t, n } = useT();
  const { user: me, toast, reloadUser } = useStore();
  const router = useRouter();
  const [catalog, setCatalog] = useState<PermissionGroup[] | null>(null);
  const [f, setF] = useState({ name: role?.name ?? "", description: role?.description ?? "" });
  const [perms, setPerms] = useState<string[]>(role?.permissions ?? []);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<PermissionGroup[]>("/admin/permissions")
      .then(setCatalog)
      .catch((e) => setErrs({ form: errorText(e, "Couldn't load the permission list.") }));
  }, []);

  const full = role?.key === "super_admin";
  const mine = new Set(me?.permissions ?? []);
  const lockedPerm = (k: string) => full || (!me?.isSuperAdmin && !mine.has(k));
  const toggle = (k: string) => setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (full) return;
    if (f.name.trim().length < 2) return setErrs({ name: t("Give the role a name.") });
    setBusy(true);
    setErrs({});
    try {
      const body = { name: f.name.trim(), description: f.description.trim(), permissions: perms };
      const saved = await api<AccessRole>(role ? `/admin/roles/${role.id}` : "/admin/roles", { method: role ? "PATCH" : "POST", body });
      toast(role ? t("Role saved") : `${saved.name} ${t("was added")}`);
      // my own panels may have changed if I hold this role
      if (me?.roles.some((r) => r.id === saved.id)) await reloadUser();
      router.push("/admin/access");
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields).length ? { ...e.fields, form: e.fields.name ? "" : e.message } : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet
      onSubmit={submit}
      className="w-full"
      footer={
        <>
          {errs.form ? <p className="mr-auto text-sm text-rose">{errs.form}</p> : <p className="mr-auto text-xs text-faint">{full ? t("Super admin always has every permission.") : `${n(perms.length)} ${t(perms.length === 1 ? "permission selected" : "permissions selected")}`}</p>}
          <Link href="/admin/access" className="btn btn-ghost !rounded-lg">
            {full ? t("Back") : t("Cancel")}
          </Link>
          {!full && (
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy ? t("Saving…") : role ? t("Save role") : t("Add role")}
            </button>
          )}
        </>
      }
    >
      <RequiredNote />
      <Field label="Role name" error={errs.name} hint={role?.system ? "Built-in roles keep their name." : "For example: Course editor, Book stall manager."} required>
        <input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={role?.system} maxLength={60} autoComplete="off" />
      </Field>
      <Field label="Description" error={errs.description} hint="Optional. Shown when giving people roles.">
        <input className={inputCls} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} disabled={full} maxLength={300} autoComplete="off" />
      </Field>

      <div className="col-span-full">
        <p className="mb-1 text-[0.8rem] font-medium text-text">{t("What this role can open")}</p>
        <p className="mb-3 text-xs text-faint">
          {full
            ? t("Super admin has full access to everything, including features added later.")
            : t("Any admin feature ticked here adds the Admin panel to the person's dashboard, showing only those features. Mentor panel opens the mentor panel.")}
        </p>
        {!catalog && !errs.form && <p className="text-sm text-muted">{t("Loading…")}</p>}
        <div className="grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {catalog?.map((g) => {
            const keys = g.items.map((i) => i.key);
            const open = keys.filter((k) => !lockedPerm(k));
            const all = full || keys.every((k) => perms.includes(k));
            return (
              <section key={g.title} className="rounded-lg border border-line">
                <header className="flex items-center justify-between gap-2 border-b border-line bg-surface-2 px-3 py-2">
                  <h3 className="text-[0.8rem] font-semibold">{t(g.title)}</h3>
                  {!full && open.length > 0 && (
                    <button
                      type="button"
                      className="text-xs font-medium text-accent-ink hover:underline"
                      onClick={() => setPerms((p) => (open.every((k) => p.includes(k)) ? p.filter((k) => !open.includes(k)) : [...new Set([...p, ...open])]))}
                    >
                      {all ? t("Clear all") : t("Select all")}
                    </button>
                  )}
                </header>
                <ul className="divide-y divide-line">
                  {g.items.map((i) => {
                    const locked = lockedPerm(i.key);
                    const on = full || perms.includes(i.key);
                    return (
                      <li key={i.key}>
                        <label className={cx("flex gap-3 px-3 py-2.5", locked ? "cursor-not-allowed" : "cursor-pointer hover:bg-tint/[0.03]")} title={locked && !full ? t("You can't give access you don't have yourself.") : undefined}>
                          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" checked={on} disabled={locked} onChange={() => toggle(i.key)} />
                          <span className="min-w-0">
                            <span className={cx("flex items-center gap-1.5 text-sm font-medium", locked && !on && "text-muted")}>
                              {t(i.label)}
                              {locked && !full && <Lock size={12} className="text-faint" />}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">{t(i.about)}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </FormSheet>
  );
}

/* Who holds a role, on the role's own page: add people by searching, or take
   the role away. Needs the Users permission (the same rules as the user form
   apply: the API refuses what you couldn't do there). */
export function RolePeople({ role, onChanged }: { role: AccessRole; onChanged: () => void }) {
  const { t, n } = useT();
  const { user: me, toast, reloadUser } = useStore();
  const [people, setPeople] = useState<AdminUser[] | null>(null);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<AdminUser[]>([]);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await api<Page<AdminUser>>("/admin/users", { query: { role: role.id, size: 100, sort: "name" } });
      setPeople(r.items);
      setTotal(r.total);
    } catch (e) {
      toast(errorText(e), "err");
    }
  }, [role.id, toast]);
  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const id = setTimeout(() => {
      api<Page<AdminUser>>("/admin/users", { query: { q: q.trim(), size: 8 } })
        .then((r) => setFound(r.items.filter((u) => !u.roles.some((x) => x.id === role.id))))
        .catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(id);
  }, [q, role.id]);

  const change = async (u: AdminUser, add: boolean) => {
    setBusy(u.id);
    try {
      const ids = u.roles.map((r) => r.id).filter((id) => id !== role.id);
      await api(`/admin/users/${u.id}`, { method: "PATCH", body: { role_ids: add ? [...ids, role.id] : ids } });
      toast(add ? `${u.name} ${t("now has")} ${role.name}` : `${role.name} ${t("removed from")} ${u.name}`, add ? "ok" : "warn");
      if (add) {
        setQ("");
        setFound([]);
      }
      if (u.id === me?.id) await reloadUser();
      await load();
      onChanged();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="mt-6 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
        <div>
          <h2 className="text-sm font-semibold">
            {t("People with this role")} <span className="tnum font-normal text-faint">({n(total)})</span>
          </h2>
          <p className="text-xs text-faint">{t("Changes apply at once. People keep their other roles.")}</p>
        </div>
        <label className="relative w-full sm:w-80">
          <span className="sr-only">{t("Add a person")}</span>
          <UserPlus size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input className={inputCls + " w-full pl-9"} placeholder={t("Add a person: name, email or mobile")} value={q} onChange={(e) => (setQ(e.target.value), e.target.value.trim().length < 2 && setFound([]))} />
          {q.trim().length >= 2 && (
            <ul className="glass-strong pop-menu absolute inset-x-0 top-11 z-20 max-h-72 overflow-y-auto !bg-surface p-1.5">
              {found.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t("No one else matches.")}</li>}
              {found.map((u) => (
                <li key={u.id}>
                  <button type="button" disabled={!!busy} onClick={() => change(u, true)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-tint/5">
                    <Avatar name={u.name} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{u.name}</span>
                      <span className="block truncate text-xs text-faint">{u.email}</span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-accent-ink">{t("Add")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </label>
      </div>
      {!people && <p className="px-6 py-8 text-center text-sm text-muted">{t("Loading…")}</p>}
      {people && people.length === 0 && <p className="px-6 py-8 text-center text-sm text-muted">{t("No one has this role yet. Search above to add someone.")}</p>}
      {people && people.length > 0 && (
        <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0 xl:grid-cols-3">
          {people.map((u) => (
            <li key={u.id} className="flex items-center gap-3 border-line px-4 py-3 sm:px-6 md:border-b">
              <Avatar name={u.name} size={34} />
              <Link href={`/admin/users/${u.id}`} className="min-w-0 flex-1 hover:text-accent-ink">
                <span className="block truncate text-sm font-medium">
                  {u.name} {u.id === me?.id && <span className="text-xs font-normal text-faint">({t("you")})</span>}
                </span>
                <span className="block truncate text-xs text-faint">{u.email}</span>
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm !h-8 !rounded-lg !px-2.5 hover:!bg-rose/10 hover:!text-rose"
                disabled={!!busy || u.id === me?.id}
                title={u.id === me?.id ? t("You can't change your own roles. Ask another admin.") : t("Take this role away")}
                aria-label={`${t("Remove")} ${u.name}`}
                onClick={() => change(u, false)}
              >
                <UserMinus size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {total > 100 && (
        <p className="border-t border-line px-6 py-3 text-xs text-faint">
          {t("Showing the first 100.")}{" "}
          <Link href={`/admin/users?role=${role.id}`} className="text-accent-ink hover:underline">
            {t("See everyone in Users")}
          </Link>
        </p>
      )}
    </section>
  );
}
