"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { fmtDate } from "@/lib/data";
import { api, ApiError, errorText } from "@/lib/api";
import { planLabel, roleInfo, roleTone, statusLabel, statusTone, type AdminUserDetail, type UserRole } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Edit one user: a plain form for details, role and access.
   (Deleting is done from the user list.) */
export default function EditUser() {
  const { id } = useParams<{ id: string }>();
  const { toast, user: me } = useStore();
  const { t } = useT();
  const [u, setU] = useState<AdminUserDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", org: "", role: "student" as UserRole, status: "active" as "active" | "suspended" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const fill = (d: AdminUserDetail) => {
    setU(d);
    setForm({ name: d.name, email: d.email, phone: d.phone ?? "", org: d.org, role: d.role, status: d.status === "suspended" ? "suspended" : "active" });
  };

  const load = useCallback(async () => {
    try {
      fill(await api<AdminUserDetail>(`/admin/users/${id}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      else toast(errorText(e), "err");
    }
  }, [id, toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request resolves
    load();
  }, [load]);

  if (missing) {
    return (
      <div className="max-w-4xl rounded-lg border border-line bg-white">
        <Empty title="User not found" body="They may have been closed, or the link is wrong." action={<Link href="/admin/users" className="btn btn-glass !rounded-lg">{t("All users")}</Link>} />
      </div>
    );
  }
  if (!u) return <p className="py-16 text-center text-sm text-muted">{t("Loading…")}</p>;

  const self = u.id === me?.id;
  const changes: Record<string, unknown> = {};
  if (form.name.trim() !== u.name) changes.name = form.name.trim();
  if (form.email.trim().toLowerCase() !== u.email) changes.email = form.email.trim();
  if ((form.phone || null) !== u.phone) changes.phone = form.phone || null;
  if (form.org.trim() !== u.org) changes.org = form.org.trim();
  if (form.role !== u.role) changes.role = form.role;
  if (u.status !== "pending" && form.status !== u.status) changes.status = form.status;
  const dirty = Object.keys(changes).length > 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    const er: Record<string, string> = {};
    if (form.name.trim().length < 3) er.name = t("Enter the full name.");
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) er.email = t("Enter a valid email address.");
    if (!form.phone.trim()) er.phone = t("Enter a mobile number.");
    else if (!/^01[3-9]\d{8}$/.test(form.phone.replace(/[\s-]/g, ""))) er.phone = t("Use an 11-digit mobile number, e.g. 01712345678.");
    if (Object.keys(er).length) return setErrs(er);
    setBusy(true);
    setErrs({});
    try {
      fill(await api<AdminUserDetail>(`/admin/users/${u.id}`, { method: "PATCH", body: changes }));
      toast("role" in changes || "email" in changes || changes.status === "suspended" ? t("Saved. They were signed out so the change applies at once.") : t("Saved"));
    } catch (e) {
      if (e instanceof ApiError) {
        const fe = { ...e.fields };
        if (e.code === "email_taken") fe.email = e.message;
        if (e.code === "phone_taken") fe.phone = e.message;
        setErrs(Object.keys(fe).length ? fe : { form: e.message });
      } else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      fill(await api<AdminUserDetail>(`/admin/users/${u.id}`, { method: "PATCH", body: { status: "active" } }));
      toast(t("Marked as verified"));
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/users" className="hover:text-text">
          {t("Users")}
        </Link>{" "}
        / {t("Edit user")}
      </nav>
      <PageHeader
        title="Edit user"
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span>
              {u.name} · {u.email}
            </span>
            <Badge tone={roleTone[u.role]}>{t(roleInfo[u.role].label)}</Badge>
            <Badge tone={statusTone[u.status]} dot>
              {t(statusLabel(u.status))}
            </Badge>
            <span className="text-faint">
              {t(planLabel(u.plan))} · {t("Joined")} {fmtDate(u.created_at)}
            </span>
          </span>
        }
        actions={
          <Link href="/admin/users" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
            <ArrowLeft size={15} /> {t("All users")}
          </Link>
        }
      />

      <FormSheet
        onSubmit={save}
        footer={
          <>
            {errs.form ? <p className="mr-auto text-sm text-rose">{errs.form}</p> : dirty && <p className="mr-auto text-xs text-faint">{t("Unsaved changes")}</p>}
            <button type="button" className="btn btn-ghost !rounded-lg" disabled={!dirty || busy} onClick={() => fill(u)}>
              {t("Discard")}
            </button>
            <button className="btn btn-primary !rounded-lg" disabled={!dirty || busy}>
              {busy ? t("Saving…") : t("Save changes")}
            </button>
          </>
        }
      >
          <RequiredNote />
          <Field label="Full name" error={errs.name} wide required>
            <input className={inputCls} value={form.name} onChange={set("name")} autoComplete="off" />
          </Field>
          <Field label="Email" error={errs.email} hint="They log in with this." required>
            <input className={inputCls} type="email" value={form.email} onChange={set("email")} autoComplete="off" />
          </Field>
          <Field label="Mobile number" error={errs.phone} hint={u.phone ? undefined : "Add a mobile number to save changes."} required>
            <input className={inputCls} type="tel" value={form.phone} onChange={set("phone")} placeholder="01XXXXXXXXX" autoComplete="off" />
          </Field>
          <Field label="Company" wide>
            <input className={inputCls} value={form.org} onChange={set("org")} autoComplete="off" />
          </Field>
          <Field label="Role" hint={self ? "You can't change your own role or access." : roleInfo[form.role].about}>
            <select className={inputCls} value={form.role} onChange={set("role")} disabled={self}>
              {(Object.keys(roleInfo) as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {t(roleInfo[r].label)}
                </option>
              ))}
            </select>
          </Field>
          {u.status === "pending" ? (
            <Field label="Access" hint="They haven't verified their email yet, so they can't log in.">
              <button type="button" className="btn btn-glass !h-10 w-full !justify-start !rounded-lg" disabled={busy} onClick={verify}>
                {t("Mark email as verified")}
              </button>
            </Field>
          ) : (
            <Field label="Access">
              <select className={inputCls} value={form.status} onChange={set("status")} disabled={self}>
                <option value="active">{t("Can log in")}</option>
                <option value="suspended">{t("Suspended")}</option>
              </select>
            </Field>
          )}
      </FormSheet>
    </>
  );
}
