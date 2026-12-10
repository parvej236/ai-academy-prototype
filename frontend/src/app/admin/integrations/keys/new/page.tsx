"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CircleCheck, KeyRound, Lock } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { api, ApiError, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { SecretBox, type ApiKey } from "../../page";

/* Create an API key: what will use it, what it may read, and when it
   expires. The secret is shown once, on the next screen. */
type Scope = { key: string; label: string; about: string; allowed: boolean };
const expiries = [
  ["", "Never"],
  ["30", "In 30 days"],
  ["90", "In 90 days"],
  ["180", "In 6 months"],
  ["365", "In 1 year"],
] as const;

export default function NewKey() {
  const { toast } = useStore();
  const { t } = useT();
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [f, setF] = useState({ name: "", scopes: [] as string[], expires: "365" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ key: ApiKey; secret: string } | null>(null);

  useEffect(() => {
    api<Scope[]>("/admin/api-keys/scopes")
      .then(setScopes)
      .catch((e) => setErrs({ form: errorText(e) }));
  }, []);

  const toggle = (k: string) => setF({ ...f, scopes: f.scopes.includes(k) ? f.scopes.filter((x) => x !== k) : [...f.scopes, k] });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 3) er.name = t("Say what will use this key.");
    if (!f.scopes.length) er.scopes = t("Pick at least one thing it can read.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ key: ApiKey; secret: string }>("/admin/api-keys", { method: "POST", body: { name: f.name.trim(), scopes: f.scopes, expires_in_days: f.expires ? Number(f.expires) : null } });
      setDone(r);
      toast(t("API key created"));
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields ?? {}).length ? { ...e.fields } : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Link href="/admin/integrations?tab=keys" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("API keys")}
    </Link>
  );

  if (done)
    return (
      <>
        <PageHeader title="API key created" actions={back} />
        <div className="max-w-2xl rounded-lg border border-line bg-surface p-6">
          <p className="mb-1 flex items-center gap-2 font-semibold">
            <CircleCheck size={20} className="text-mint" /> {done.key.name}
          </p>
          <p className="mb-4 text-sm text-muted">
            {t("Can read")}: <span className="font-mono text-[0.8rem]">{done.key.scopes.join(", ")}</span>
          </p>
          <SecretBox secret={done.secret} />
          <div className="mt-5 flex justify-end">
            <Link href="/admin/integrations?tab=keys" className="btn btn-primary !rounded-lg">
              {t("I've copied it")}
            </Link>
          </div>
        </div>
      </>
    );

  return (
    <>
      <PageHeader title="Create API key" sub="One key per system, so you can revoke one without breaking the others. Keys can only read." actions={back} />
      <FormSheet
        onSubmit={submit}
        footer={
          <>
            <Link href="/admin/integrations?tab=keys" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              <KeyRound size={15} /> {busy ? t("Creating…") : t("Create key")}
            </button>
          </>
        }
      >
        {errs.form && <p className="rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-sm text-rose sm:col-span-2">{errs.form}</p>}
        <Field label="What will use it" required hint="e.g. Accounting system, Power BI report" error={errs.name}>
          <input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} />
        </Field>
        <Field label="Expires">
          <select className={inputCls} value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })}>
            {expiries.map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[0.8rem] font-medium">
            {t("What it can read")} <span className="text-rose">*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {scopes.map((s) => (
              <label key={s.key} className={`flex items-start gap-3 rounded-lg border border-line px-3 py-2.5 ${s.allowed ? "cursor-pointer hover:bg-surface-2" : "opacity-55"}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent" disabled={!s.allowed} checked={f.scopes.includes(s.key)} onChange={() => toggle(s.key)} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {t(s.label)} <code className="font-mono text-[0.7rem] text-faint">{s.key}</code>
                    {!s.allowed && <Lock size={12} className="text-faint" />}
                  </span>
                  <span className="block text-xs text-faint">{t(s.allowed ? s.about : "You can't see this data yourself, so you can't give it to a key.")}</span>
                </span>
              </label>
            ))}
          </div>
          {errs.scopes && <p className="mt-1 text-xs text-rose">{errs.scopes}</p>}
        </fieldset>
        <RequiredNote />
      </FormSheet>
    </>
  );
}
