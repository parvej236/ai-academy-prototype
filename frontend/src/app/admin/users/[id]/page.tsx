"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Copy, KeyRound, LogOut, Mail, Unlock } from "lucide-react";
import { Badge, Empty, Modal, PageHeader, cx } from "@/components/ui";
import { Field, FormSheet, RequiredNote, RolePicker, inputCls } from "@/components/admin-user-form";
import { fmtDate, fmtDateTime } from "@/lib/data";
import { api, ApiError, errorText } from "@/lib/api";
import { cap, planLabel, roleTone, statusLabel, statusTone, type AdminUserDetail } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Edit one user: a plain form for details, roles and access.
   (Deleting is done from the user list.) */
export default function EditUser() {
  const { id } = useParams<{ id: string }>();
  const { toast, user: me } = useStore();
  const { t } = useT();
  const [u, setU] = useState<AdminUserDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", org: "", occupation: "", roleIds: [] as string[], status: "active" as "active" | "suspended" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const fill = (d: AdminUserDetail) => {
    setU(d);
    setForm({ name: d.name, email: d.email, phone: d.phone ?? "", org: d.org, occupation: d.occupation ?? "", roleIds: d.roles.map((r) => r.id), status: d.status === "suspended" ? "suspended" : "active" });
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
      <div className="max-w-4xl rounded-lg border border-line bg-surface">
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
  if (form.occupation.trim() !== (u.occupation ?? "")) changes.occupation = form.occupation.trim() || null;
  const before = u.roles.map((r) => r.id).sort().join();
  if ([...form.roleIds].sort().join() !== before) changes.role_ids = form.roleIds;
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
      toast("email" in changes || changes.status === "suspended" ? t("Saved. They were signed out so the change applies at once.") : t("Saved"));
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

  const set = (k: "name" | "email" | "phone" | "org" | "occupation" | "status") => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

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
            {u.roles.length ? (
              u.roles.map((r) => (
                <Badge key={r.id} tone={roleTone(r.key)}>
                  {r.name}
                </Badge>
              ))
            ) : (
              <Badge>{t("Student")}</Badge>
            )}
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
        className="w-full"
        cols="sm:grid-cols-2 xl:grid-cols-3"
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
          <Field label="Full name" error={errs.name} required>
            <input className={inputCls} value={form.name} onChange={set("name")} autoComplete="off" />
          </Field>
          <Field label="Email" error={errs.email} hint="They log in with this." required>
            <input className={inputCls} type="email" value={form.email} onChange={set("email")} autoComplete="off" />
          </Field>
          <Field label="Mobile number" error={errs.phone} hint={u.phone ? undefined : "Add a mobile number to save changes."} required>
            <input className={inputCls} type="tel" value={form.phone} onChange={set("phone")} placeholder="01XXXXXXXXX" autoComplete="off" />
          </Field>
          <Field label="Company">
            <input className={inputCls} value={form.org} onChange={set("org")} autoComplete="off" />
          </Field>
          <Field label="Occupation">
            <input className={inputCls} value={form.occupation} onChange={set("occupation")} placeholder={t("e.g. C&F Agent")} autoComplete="off" />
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
          <RolePicker value={form.roleIds} onChange={(ids) => setForm({ ...form, roleIds: ids })} disabled={self} note={self ? t("You can't change your own roles. Ask another admin.") : undefined} />
      </FormSheet>

      <AccountPanel u={u} self={self} onChanged={load} />
    </>
  );
}

/* Sign-in details and the actions that don't belong in the form: set a new
   password, send a reset code, unlock, and sign out of every device. */
function AccountPanel({ u, self, onChanged }: { u: AdminUserDetail; self: boolean; onChanged: () => void }) {
  const { toast } = useStore();
  const { t, n } = useT();
  const [busy, setBusy] = useState("");
  const [pwOpen, setPwOpen] = useState(false);
  const [pwMode, setPwMode] = useState<"generate" | "set">("generate");
  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [temp, setTemp] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const locked = !!u.locked_until && new Date(u.locked_until) > new Date();

  const run = async (key: string, path: string, done?: (m: string) => void) => {
    setBusy(key);
    try {
      const r = await api<{ message: string; dev_code?: string | null }>(`/admin/users/${u.id}/${path}`, { method: "POST" });
      toast(r.dev_code ? `${r.message} (${t("dev code")}: ${r.dev_code})` : r.message);
      done?.(r.message);
      onChanged();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy("");
    }
  };

  const setPassword = async () => {
    if (pwMode === "set" && pw.length < 8) return setPwErr(t("Use at least 8 characters."));
    setBusy("pw");
    setPwErr("");
    try {
      const r = await api<{ temporary_password: string | null }>(`/admin/users/${u.id}/password`, { method: "POST", body: { password: pwMode === "set" ? pw : null } });
      if (r.temporary_password) setTemp(r.temporary_password);
      else {
        setPwOpen(false);
        toast(self ? t("Password changed") : t("Password changed. They were signed out everywhere."));
      }
      setPw("");
      onChanged();
    } catch (e) {
      setPwErr(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const facts: [string, ReactNode][] = [
    ["Last login", u.last_login_at ? fmtDateTime(u.last_login_at) : t("Never")],
    ["Signed in on", `${n(u.active_sessions)} ${t(u.active_sessions === 1 ? "device" : "devices")}`],
    ["Signs in with", [t("Password"), ...u.providers.map(cap)].join(", ")],
    ["Email", u.email_verified ? t("Verified") : t("Not verified")],
    ["Enrolments", n(u.enrolments)],
    ["Book orders", n(u.orders)],
    ["Plan", u.subscription_end ? `${t(planLabel(u.plan))} · ${t("until")} ${fmtDate(u.subscription_end)}` : t(planLabel(u.plan))],
    ["Wrong passwords", locked ? `${t("Locked until")} ${fmtDateTime(u.locked_until!)}` : `${n(u.failed_logins)} ${t("in a row")}`],
  ];

  return (
    <section className="mt-6 rounded-lg border border-line bg-surface">
      <div className="border-b border-line px-4 py-3 sm:px-6">
        <h2 className="text-sm font-semibold">{t("Account and sign-in")}</h2>
        <p className="text-xs text-faint">{t("What happens when they sign in, and actions to help them get back in.")}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-4 py-5 sm:px-6 md:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-faint">{t(k)}</dt>
            <dd className={cx("mt-0.5 truncate text-sm font-medium", k === "Wrong passwords" && locked && "text-rose")}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2 border-t border-line bg-surface-2 px-4 py-3 sm:px-6 sm:py-4">
        <button type="button" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !text-[0.84rem]" disabled={!!busy} onClick={() => (setPwOpen(true), setTemp(null), setPwErr(""), setPwMode("generate"))}>
          <KeyRound size={15} /> {t("Set a new password")}
        </button>
        <button type="button" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !text-[0.84rem]" disabled={!!busy || u.status === "suspended"} onClick={() => run("reset", "send-reset")}>
          <Mail size={15} /> {busy === "reset" ? t("Sending…") : t("Email a reset code")}
        </button>
        {locked && (
          <button type="button" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !text-[0.84rem]" disabled={!!busy} onClick={() => run("unlock", "unlock")}>
            <Unlock size={15} /> {t("Unlock account")}
          </button>
        )}
        <button
          type="button"
          className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !text-[0.84rem] hover:!border-rose/40 hover:!text-rose"
          disabled={!!busy || self || u.active_sessions === 0}
          title={self ? t("Use Log out to end your own session") : undefined}
          onClick={() => setConfirmOut(true)}
        >
          <LogOut size={15} /> {t("Sign out of all devices")}
        </button>
      </div>

      <Modal open={pwOpen} onClose={() => busy !== "pw" && setPwOpen(false)} title={t("Set a new password")}>
        {temp ? (
          <div>
            <p className="text-sm text-muted">{t("The new temporary password. Share it with them securely; it won't be shown again.")}</p>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
              <code className="tnum flex-1 font-semibold">{temp}</code>
              <button type="button" className="btn btn-ghost btn-sm !rounded-md" onClick={() => (navigator.clipboard?.writeText(temp), toast(t("Copied")))}>
                <Copy size={14} /> {t("Copy")}
              </button>
            </div>
            <div className="mt-6 flex justify-end">
              <button className="btn btn-primary btn-sm" onClick={() => setPwOpen(false)}>
                {t("Done")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted">{self ? t("Your password changes at once.") : t("Their old password stops working and they're signed out of every device.")}</p>
            <select className={inputCls + " w-full"} value={pwMode} onChange={(e) => setPwMode(e.target.value as "generate" | "set")}>
              <option value="generate">{t("Generate a temporary password")}</option>
              <option value="set">{t("Type a password")}</option>
            </select>
            {pwMode === "set" && <input className={inputCls + " w-full"} type="password" value={pw} onChange={(e) => (setPw(e.target.value), setPwErr(""))} placeholder={t("At least 8 characters")} autoComplete="new-password" autoFocus />}
            {pwErr && <p className="text-sm text-rose">{pwErr}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn btn-glass btn-sm" onClick={() => setPwOpen(false)} disabled={busy === "pw"}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary btn-sm" onClick={setPassword} disabled={busy === "pw"}>
                {busy === "pw" ? t("Saving…") : t("Set password")}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={confirmOut} onClose={() => setConfirmOut(false)} title={t("Sign out of all devices?")}>
        <p className="text-sm text-muted">
          {u.name} {t("is signed out on")} {n(u.active_sessions)} {t(u.active_sessions === 1 ? "device" : "devices")}. {t("They can log in again with their password.")}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn btn-glass btn-sm" onClick={() => setConfirmOut(false)}>
            {t("Cancel")}
          </button>
          <button className="btn btn-danger btn-sm" disabled={!!busy} onClick={() => run("out", "revoke-sessions", () => setConfirmOut(false))}>
            <LogOut size={14} /> {t("Sign out everywhere")}
          </button>
        </div>
      </Modal>
    </section>
  );
}
