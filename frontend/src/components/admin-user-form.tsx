"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { api, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cx } from "@/components/ui";
import type { AccessRole } from "@/lib/admin-users";

/* Plain form building blocks for the admin user pages: one bordered sheet
   with the fields in a simple two-column grid. */

export function FormSheet({ children, footer, onSubmit, className = "max-w-3xl", cols = "sm:grid-cols-2" }: { children: ReactNode; footer: ReactNode; onSubmit: (e: React.FormEvent) => void; className?: string; cols?: string }) {
  return (
    <form onSubmit={onSubmit} noValidate className={`${className} rounded-lg border border-line bg-surface`}>
      <div className={cx("grid gap-x-5 gap-y-4 p-4 sm:p-6", cols)}>{children}</div>
      <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-line bg-surface-2 px-4 py-3 sm:px-6 sm:py-4">{footer}</div>
    </form>
  );
}

export function Field({ label, error, hint, wide, required, children }: { label: string; error?: string; hint?: string; wide?: boolean; required?: boolean; children: ReactNode }) {
  const { t } = useT();
  return (
    <label className={wide ? "block sm:col-span-2" : "block"}>
      <span className="mb-1.5 block text-[0.8rem] font-medium text-text">
        {t(label)}
        {required && (
          <span className="ml-0.5 text-rose" aria-hidden>
            *
          </span>
        )}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-rose">{error}</span> : hint && <span className="mt-1 block text-xs text-faint">{t(hint)}</span>}
    </label>
  );
}

/* a "* Required" note for the top of a form */
export function RequiredNote() {
  const { t } = useT();
  return (
    <p className="col-span-full text-xs text-faint">
      <span className="text-rose">*</span> {t("Required")}
    </p>
  );
}

/* inputs and selects share one quiet style */
export const inputCls = "field !h-10 !rounded-lg !bg-surface";

/* Pick any number of roles. No role = a student (everyone has the student
   dashboard). A role the signed-in admin couldn't grant is shown but locked;
   the API enforces the same rule. */
export function RolePicker({ value, onChange, disabled, note }: { value: string[]; onChange: (ids: string[]) => void; disabled?: boolean; note?: string }) {
  const { t, n } = useT();
  const { user: me } = useStore();
  const [roles, setRoles] = useState<AccessRole[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<AccessRole[]>("/admin/roles")
      .then(setRoles)
      .catch((e) => setErr(errorText(e, "Couldn't load roles.")));
  }, []);

  const mine = new Set(me?.permissions ?? []);
  const grantable = (r: AccessRole) => !!me?.isSuperAdmin || (r.key !== "super_admin" && r.permissions.every((p) => mine.has(p)));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <fieldset className="col-span-full">
      <legend className="mb-1.5 block text-[0.8rem] font-medium text-text">{t("Roles")}</legend>
      <p className="mb-2 text-xs text-faint">{note ?? t("Everyone gets the student dashboard. Tick roles to also open the mentor panel or parts of the admin panel. One person can have several roles.")}</p>
      {err && <p className="text-sm text-rose">{err}</p>}
      {!roles && !err && <p className="text-sm text-muted">{t("Loading…")}</p>}
      {roles && (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((r) => {
            const on = value.includes(r.id);
            const locked = disabled || !grantable(r);
            return (
              <label
                key={r.id}
                className={cx(
                  "flex gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                  on ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-surface",
                  locked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-accent/40",
                )}
                title={!grantable(r) ? t("You can't give a role with access you don't have yourself.") : undefined}
              >
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" checked={on} disabled={locked} onChange={() => toggle(r.id)} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    {r.name}
                    {r.system && <span className="rounded border border-line px-1 text-[0.62rem] font-semibold uppercase tracking-wide text-faint">{t("System")}</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{r.description || `${n(r.permissions.length)} ${t("permissions")}`}</span>
                </span>
              </label>
            );
          })}
        </div>
      )}
      {roles && (
        <p className="mt-2 text-xs text-faint">
          {value.length ? `${n(value.length)} ${t("selected")}` : t("No role: a student only.")}{" "}
          {me && me.permissions.includes("roles") && (
            <Link href="/admin/access" className="text-accent-ink hover:underline">
              {t("Manage roles")}
            </Link>
          )}
        </p>
      )}
    </fieldset>
  );
}
