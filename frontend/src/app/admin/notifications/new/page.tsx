"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Send, Users } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { api, ApiError, errorText } from "@/lib/api";
import type { AccessRole } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Write an announcement: it appears under the bell for everyone in the
   audience, and is emailed too if Email is ticked. */
const audiences = [
  ["all", "Everyone"],
  ["subscribers", "People with an active plan"],
  ["no_plan", "People without a plan"],
  ["students", "Students only (no staff role)"],
  ["staff", "Staff (anyone with a role)"],
  ["role", "People with a role…"],
] as const;
type Preview = { recipients: number; with_email: number; label: string };

export default function NewAnnouncement() {
  const router = useRouter();
  const { toast } = useStore();
  const { t, n } = useT();
  const [roles, setRoles] = useState<AccessRole[]>([]);
  const [f, setF] = useState({ audience: "all", role_id: "", title: "", body: "", href: "", in_app: true, email: false });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AccessRole[]>("/admin/roles").then(setRoles).catch(() => {});
  }, []);

  // how many people this will reach, refreshed when the audience changes
  useEffect(() => {
    if (f.audience === "role" && !f.role_id) return;
    let live = true;
    api<Preview>("/admin/announcements/preview", { method: "POST", body: { audience: f.audience, role_id: f.role_id || null } })
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview(null));
    return () => {
      live = false;
    };
  }, [f.audience, f.role_id]);

  const set = (k: "audience" | "role_id" | "title" | "body" | "href") => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const shown = f.audience === "role" && !f.role_id ? null : preview;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.audience === "role" && !f.role_id) er.role_id = t("Pick a role.");
    if (f.title.trim().length < 3) er.title = t("Add a title (3 characters or more).");
    if (f.body.trim().length < 5) er.body = t("Write the message.");
    if (f.href.trim() && (!f.href.trim().startsWith("/") || f.href.trim().startsWith("//"))) er.href = t("Use a page on this site, starting with /, e.g. /pricing.");
    if (!f.in_app && !f.email) er.channels = t("Pick at least one way to send it.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ recipients: number }>("/admin/announcements", {
        method: "POST",
        body: {
          audience: f.audience,
          role_id: f.role_id || null,
          title: f.title.trim(),
          body: f.body.trim(),
          href: f.href.trim() || null,
          channels: [...(f.in_app ? ["in_app"] : []), ...(f.email ? ["email"] : [])],
        },
      });
      toast(`${t("Announcement sent to")} ${n(r.recipients)} ${t("people")}`);
      router.push("/admin/notifications?tab=announce");
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields ?? {}).length ? { ...e.fields } : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="New announcement"
        sub="It appears under the bell for everyone you pick, and can be emailed too."
        actions={
          <Link href="/admin/notifications?tab=announce" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
            <ArrowLeft size={15} /> {t("Announcements")}
          </Link>
        }
      />
      <FormSheet
        onSubmit={submit}
        footer={
          <>
            <Link href="/admin/notifications?tab=announce" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy || shown?.recipients === 0}>
              <Send size={15} /> {busy ? t("Sending…") : shown ? `${t("Send to")} ${n(shown.recipients)}` : t("Send")}
            </button>
          </>
        }
      >
        {errs.form && <p className="rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-sm text-rose sm:col-span-2">{errs.form}</p>}
        <Field label="Send to" required>
          <select className={inputCls} value={f.audience} onChange={set("audience")}>
            {audiences.map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </select>
        </Field>
        {f.audience === "role" ? (
          <Field label="Role" required error={errs.role_id}>
            <select className={inputCls} value={f.role_id} onChange={set("role_id")}>
              <option value="">{t("Pick a role")}</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {t(r.name)}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm sm:col-span-2">
          <Users size={15} className="shrink-0 text-faint" />
          {shown ? (
            shown.recipients ? (
              <span>
                <b className="tnum">{n(shown.recipients)}</b> {t(shown.recipients === 1 ? "person" : "people")}
                {f.email && (
                  <span className="text-muted">
                    {" "}
                    · <span className="tnum">{n(shown.with_email)}</span> {t("with a verified email")}
                  </span>
                )}
              </span>
            ) : (
              <span className="text-muted">{t("Nobody is in this audience yet.")}</span>
            )
          ) : (
            <span className="text-muted">{t(f.audience === "role" ? "Pick a role to see how many people." : "Counting…")}</span>
          )}
        </div>
        <Field label="Title" required error={errs.title} wide>
          <input className={inputCls} value={f.title} onChange={set("title")} maxLength={200} />
        </Field>
        <Field label="Message" required error={errs.body} wide>
          <textarea className="field !min-h-36 !rounded-lg !bg-surface py-2" value={f.body} onChange={set("body")} maxLength={4000} />
        </Field>
        <Field label="Link" hint="Optional. A page on this site, e.g. /pricing or /courses/customs-valuation." error={errs.href} wide>
          <input className={inputCls} value={f.href} onChange={set("href")} placeholder="/pricing" />
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[0.8rem] font-medium">
            {t("Send by")} <span className="text-rose">*</span>
          </legend>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={f.in_app} onChange={(e) => setF({ ...f, in_app: e.target.checked })} />
              {t("In the app (under the bell)")}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={f.email} onChange={(e) => setF({ ...f, email: e.target.checked })} />
              {t("Email")}
            </label>
          </div>
          {errs.channels && <p className="mt-1 text-xs text-rose">{errs.channels}</p>}
        </fieldset>
        <RequiredNote />
      </FormSheet>
    </>
  );
}
