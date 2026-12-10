"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CircleCheck, Copy } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Field, FormSheet, RequiredNote, RolePicker, inputCls } from "@/components/admin-user-form";
import { api, ApiError, errorText } from "@/lib/api";
import type { AdminUser } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Add a user: a plain form. Students usually sign up themselves; staff are
   added here and given roles. */
export default function NewUser() {
  const { toast } = useStore();
  const { t } = useT();
  const [f, setF] = useState({ name: "", email: "", phone: "", occupation: "", pwMode: "generate" as "generate" | "set", password: "" });
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ user: AdminUser; temp: string | null } | null>(null);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 3) er.name = t("Enter the full name.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = t("Enter a valid email address.");
    if (!f.phone.trim()) er.phone = t("Enter a mobile number.");
    else if (!/^01[3-9]\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) er.phone = t("Use an 11-digit mobile number, e.g. 01712345678.");
    if (f.pwMode === "set" && f.password.length < 8) er.password = t("Use at least 8 characters.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ user: AdminUser; temporary_password: string | null }>("/admin/users", {
        method: "POST",
        body: { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), occupation: f.occupation.trim() || null, role_ids: roleIds, password: f.pwMode === "set" ? f.password : null },
      });
      setDone({ user: r.user, temp: r.temporary_password });
      toast(`${r.user.name} ${t("was added")}`);
    } catch (e) {
      if (e instanceof ApiError) {
        const fe = { ...e.fields };
        if (e.code === "email_taken") fe.email = e.message;
        if (e.code === "phone_taken") fe.phone = e.message;
        if (e.code === "forbidden" || e.status === 403) fe.form = e.message;
        setErrs(Object.keys(fe).length ? fe : { form: e.message });
      } else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Link href="/admin/users" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("All users")}
    </Link>
  );

  if (done) {
    return (
      <>
        <PageHeader title="User added" actions={back} />
        <div className="max-w-xl rounded-lg border border-line bg-surface p-6">
          <p className="flex items-center gap-2 font-semibold">
            <CircleCheck size={20} className="text-mint" /> {done.user.name} {t("can log in now")}
          </p>
          <p className="mt-1 text-sm text-muted">
            {done.user.email} · {done.user.roles.length ? done.user.roles.map((r) => r.name).join(", ") : t("Student")}. {t("They log in at /login with their email or mobile number and land on the student dashboard; their panels appear there.")}
          </p>
          {done.temp && (
            <div className="mt-5">
              <p className="text-[0.8rem] font-medium">{t("Temporary password")}</p>
              <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                <code className="tnum flex-1 font-semibold">{done.temp}</code>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm !rounded-md"
                  onClick={() => {
                    navigator.clipboard?.writeText(done.temp!);
                    toast(t("Copied"));
                  }}
                >
                  <Copy size={14} /> {t("Copy")}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-faint">{t("Share it with them securely. It won't be shown again; they can change it in Settings after logging in.")}</p>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href={`/admin/users/${done.user.id}`} className="btn btn-primary !rounded-lg">
              {t("Edit user")}
            </Link>
            <button
              type="button"
              className="btn btn-glass !rounded-lg"
              onClick={() => {
                setDone(null);
                setF({ name: "", email: "", phone: "", occupation: "", pwMode: "generate", password: "" });
              }}
            >
              {t("Add another user")}
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/users" className="hover:text-text">
          {t("Users")}
        </Link>{" "}
        / {t("Add user")}
      </nav>
      <PageHeader title="Add user" actions={back} />

      <FormSheet
        className="w-full"
        cols="sm:grid-cols-2 xl:grid-cols-3"
        onSubmit={submit}
        footer={
          <>
            {errs.form && <p className="mr-auto text-sm text-rose">{errs.form}</p>}
            <Link href="/admin/users" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy ? t("Adding…") : t("Add user")}
            </button>
          </>
        }
      >
          <RequiredNote />
          <Field label="Full name" error={errs.name} required>
            <input className={inputCls} value={f.name} onChange={set("name")} autoComplete="off" />
          </Field>
          <Field label="Email" error={errs.email} hint="They log in with this." required>
            <input className={inputCls} type="email" value={f.email} onChange={set("email")} placeholder="name@company.com" autoComplete="off" />
          </Field>
          <Field label="Mobile number" error={errs.phone} hint="Can also be used to log in." required>
            <input className={inputCls} type="tel" value={f.phone} onChange={set("phone")} placeholder="01XXXXXXXXX" autoComplete="off" />
          </Field>
          <Field label="Occupation" hint="Optional.">
            <input className={inputCls} value={f.occupation} onChange={set("occupation")} placeholder={t("e.g. C&F Agent")} autoComplete="off" />
          </Field>
          <Field label="Password" hint={f.pwMode === "generate" ? "A temporary password is shown once after saving." : undefined}>
            <select className={inputCls} value={f.pwMode} onChange={set("pwMode")}>
              <option value="generate">{t("Generate a temporary password")}</option>
              <option value="set">{t("Set a password now")}</option>
            </select>
          </Field>
          {f.pwMode === "set" && (
            <Field label="New password" error={errs.password} hint="At least 8 characters.">
              <input className={inputCls} type="password" value={f.password} onChange={set("password")} autoComplete="new-password" />
            </Field>
          )}
          <RolePicker value={roleIds} onChange={setRoleIds} />
      </FormSheet>
    </>
  );
}
