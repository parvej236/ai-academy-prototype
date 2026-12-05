"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CircleX, Eye, EyeOff, KeyRound, Loader2, PlugZap, Save, Trash2, TriangleAlert } from "lucide-react";
import { Badge, Modal } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { ConfirmButtons, Section } from "@/components/admin-list";
import { api, ApiError, errorText } from "@/lib/api";
import { fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Connection = {
  configured: boolean;
  source: "admin" | "env" | "none";
  key_hint: string;
  model: string;
  models: string[];
  unreadable: boolean;
  updated_at: string | null;
  updated_by: string | null;
};
type TestOut = { ok: boolean; message: string; ms: number; model: string };

/* The Gemini API key and model used by the AI features. The key is
   write-only: once saved, only its last four characters are shown. */
export function AiConnection() {
  const { t } = useT();
  const { toast } = useStore();
  const [c, setC] = useState<Connection | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [model, setModel] = useState("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<TestOut | null>(null);
  const [busy, setBusy] = useState<"" | "test" | "save" | "remove">("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    api<Connection>("/admin/ai/connection")
      .then((x) => (setC(x), setModel(x.model)))
      .catch((e) => setLoadErr(errorText(e, "Couldn't load the AI connection.")));
  }, []);

  const fail = (e: unknown, fallback: string) => setErr(e instanceof ApiError ? (e.fields.api_key ?? e.message) : t(fallback));

  const test = async () => {
    setErr("");
    setResult(null);
    if (!key.trim() && !c?.configured) return setErr(t("Paste a Gemini API key."));
    setBusy("test");
    try {
      setResult(await api<TestOut>("/admin/ai/connection/test", { method: "POST", body: { api_key: key.trim() || null, model } }));
    } catch (e) {
      fail(e, "Couldn't run the test.");
    }
    setBusy("");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!key.trim() && !c?.configured) return setErr(t("Paste a Gemini API key."));
    if (key.trim() && key.trim().length < 20) return setErr(t("That doesn't look like a full API key."));
    setBusy("save");
    try {
      const x = await api<Connection>("/admin/ai/connection", { method: "PUT", body: { api_key: key.trim() || null, model } });
      setC(x);
      setKey("");
      setShow(false);
      toast(key.trim() ? t("API key saved") : t("Model saved"));
    } catch (e) {
      fail(e, "Couldn't save.");
    }
    setBusy("");
  };

  const remove = async () => {
    setBusy("remove");
    try {
      const x = await api<Connection>("/admin/ai/connection/key", { method: "DELETE" });
      setC(x);
      setResult(null);
      toast(t("Saved key removed"), "warn");
    } catch (e) {
      toast(errorText(e, "Couldn't remove the key."), "warn");
    }
    setConfirmRemove(false);
    setBusy("");
  };

  if (!c) return <p className="text-sm text-muted">{loadErr || t("Loading…")}</p>;

  const status = c.configured ? (
    <Badge tone="mint" dot>
      {t("Connected")}
    </Badge>
  ) : (
    <Badge tone="rose" dot>
      {t("Not set up")}
    </Badge>
  );

  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-[1.5fr_1fr]">
      <Section title="Gemini connection" meta="Used by AI course writing and the other agents" action={status}>
        <form onSubmit={save} noValidate>
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            {c.unreadable && (
              <p className="flex gap-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2.5 text-sm sm:col-span-2">
                <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber" />
                {t("The saved key can't be read any more (the server's secret changed). Paste the key again.")}
              </p>
            )}
            <Field label="API key" required={!c.configured} error={err} wide hint={c.configured ? "Leave empty to keep the current key." : "Create one in Google AI Studio → Get API key."}>
              <span className="relative block">
                <input
                  type={show ? "text" : "password"}
                  className={`${inputCls} pr-10 font-mono`}
                  value={key}
                  onChange={(e) => (setKey(e.target.value), setResult(null))}
                  placeholder={c.configured ? `${t("Current key")} ${c.key_hint}` : "AIza…"}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="button" className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md text-faint hover:text-text" onClick={() => setShow(!show)} aria-label={t(show ? "Hide key" : "Show key")}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </Field>
            <Field label="Model" hint="Flash is fast and low-cost; Pro writes better long courses.">
              <select className={inputCls} value={model} onChange={(e) => (setModel(e.target.value), setResult(null))}>
                {c.models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <div className="sm:pt-[1.6rem]">
              <button type="button" className="btn btn-glass !h-10 w-full !gap-1.5 !rounded-lg" onClick={test} disabled={!!busy}>
                {busy === "test" ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />} {t(key.trim() ? "Test this key" : "Test connection")}
              </button>
            </div>
            {result && (
              <p className={`flex gap-2 rounded-lg border px-3 py-2.5 text-sm sm:col-span-2 ${result.ok ? "border-mint/40 bg-mint/10" : "border-rose/40 bg-rose/10"}`} role="status">
                {result.ok ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-mint" /> : <CircleX size={16} className="mt-0.5 shrink-0 text-rose" />}
                {result.message}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-[#faf9f7] px-4 py-3 sm:px-5">
            {c.source === "admin" && (
              <button type="button" className="btn btn-ghost !h-9 !gap-1.5 !rounded-lg !px-2.5 !text-[0.84rem] hover:!text-rose" onClick={() => setConfirmRemove(true)} disabled={!!busy}>
                <Trash2 size={14} /> {t("Remove saved key")}
              </button>
            )}
            <button className="btn btn-primary ml-auto !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]" disabled={!!busy || (!key.trim() && model === c.model)}>
              {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t("Save")}
            </button>
          </div>
        </form>
      </Section>

      <Section title="Current setup">
        <dl className="divide-y divide-line text-sm">
          {(
            [
              ["Key in use", c.configured ? <span className="font-mono">{c.key_hint}</span> : t("None")],
              ["Comes from", t(c.source === "admin" ? "Saved here (encrypted)" : c.source === "env" ? "Server file (backend/.env)" : "Nowhere yet")],
              ["Model", c.model],
              ["Last changed", c.updated_at ? `${fmtDate(c.updated_at.slice(0, 10))}${c.updated_by ? ` · ${c.updated_by}` : ""}` : "—"],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-3 sm:px-5">
              <dt className="text-muted">{t(k)}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="flex gap-2 border-t border-line px-4 py-3 text-xs leading-relaxed text-faint sm:px-5">
          <KeyRound size={14} className="mt-0.5 shrink-0" />
          {t("The key is stored encrypted and is never shown again, only its last four characters. Only course briefs go to Google, never learner or staff details.")}
        </p>
      </Section>

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title={t("Remove the saved key?")}>
        <p className="text-sm leading-relaxed text-muted">{t("AI course writing stops working unless the server has GEMINI_API_KEY in backend/.env.")}</p>
        <ConfirmButtons confirm="Remove key" icon={Trash2} busy={busy === "remove"} onCancel={() => setConfirmRemove(false)} onConfirm={remove} />
      </Modal>
    </div>
  );
}
