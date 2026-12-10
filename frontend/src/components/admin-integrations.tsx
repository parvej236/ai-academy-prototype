"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CircleCheck, CircleAlert, Copy, ExternalLink, Mail, Send, Trash2 } from "lucide-react";
import { Badge, Modal, Switch, cx } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { api, ApiError, errorText } from "@/lib/api";
import { fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin settings for outgoing email (SMTP) and "Continue with Google".
   Passwords are sent once and stored encrypted; they never come back. */

type Source = "admin" | "env" | "none";
type MailOut = {
  configured: boolean;
  source: Source;
  host: string;
  port: number;
  security: "starttls" | "ssl" | "none";
  username: string;
  from_email: string;
  from_name: string;
  password_set: boolean;
  unreadable: boolean;
  updated_at: string | null;
  updated_by: string | null;
};
type GoogleOut = { enabled: boolean; client_id: string; source: Source; updated_at: string | null; updated_by: string | null };

const presets = {
  gmail: { label: "Gmail", host: "smtp.gmail.com", port: 587, security: "starttls" as const },
  outlook: { label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, security: "starttls" as const },
  custom: { label: "Other server", host: "", port: 587, security: "starttls" as const },
};

/* two columns on wide screens: the form, then the guide beside it */
function Panel({ title, meta, status, children, guide }: { title: string; meta: string; status: ReactNode; children: ReactNode; guide: ReactNode }) {
  const { t } = useT();
  return (
    <section className="rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t(title)}</h2>
          <p className="text-xs text-faint">{t(meta)}</p>
        </div>
        {status}
      </header>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="p-4 sm:p-5">{children}</div>
        <aside className="border-t border-line bg-surface-2 p-4 sm:p-5 xl:border-l xl:border-t-0">{guide}</aside>
      </div>
    </section>
  );
}

function Steps({ title, steps }: { title: string; steps: ReactNode[] }) {
  const { t, n } = useT();
  return (
    <div>
      <h3 className="text-[0.8rem] font-semibold">{t(title)}</h3>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed text-muted">
            <span className="tnum flex h-5 w-5 shrink-0 items-center justify-center rounded border border-line bg-surface text-[0.7rem] font-bold text-text">{n(i + 1)}</span>
            <span className="min-w-0">{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const ext = (href: string, label: string) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-accent-ink hover:underline">
    {label}
    <ExternalLink size={11} />
  </a>
);

const statusBadge = (on: boolean, source: Source, t: (s: string) => string) =>
  on ? (
    <Badge tone="mint" dot>
      {source === "env" ? t("Set in server .env") : t("Set up")}
    </Badge>
  ) : (
    <Badge tone="amber" dot>
      {t("Not set up")}
    </Badge>
  );

/* ---------- Email (SMTP) ---------- */
export function MailSettings() {
  const { t } = useT();
  const { user: me, toast } = useStore();
  const [cur, setCur] = useState<MailOut | null>(null);
  const [f, setF] = useState({ host: "", port: "587", security: "starttls", username: "", password: "", from_email: "", from_name: "AI Academy" });
  const [preset, setPreset] = useState<keyof typeof presets>("gmail");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "save" | "test" | "clear">("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const fill = (d: MailOut) => {
    setCur(d);
    const gmail = d.host === "smtp.gmail.com" || !d.host;
    setPreset(gmail ? "gmail" : d.host === presets.outlook.host ? "outlook" : "custom");
    setF({
      host: d.host || presets.gmail.host,
      port: String(d.port || 587),
      security: d.host ? d.security : "starttls",
      username: d.username,
      password: "",
      from_email: d.from_email,
      from_name: d.from_name || "AI Academy",
    });
  };

  useEffect(() => {
    api<MailOut>("/admin/settings/mail")
      .then(fill)
      .catch((e) => setErrs({ form: errorText(e) }));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- default the test address to my own once known
    if (me?.email && !to) setTo(me.email);
  }, [me?.email, to]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target.value;
    // with Gmail the sender is the account itself, so mirror the username
    setF((p) => ({ ...p, [k]: v, ...(k === "username" && preset === "gmail" && (!p.from_email || p.from_email === p.username) ? { from_email: v } : {}) }));
  };
  const pick = (k: keyof typeof presets) => {
    setPreset(k);
    const p = presets[k];
    setF((x) => ({ ...x, host: p.host || (k === "custom" && Object.values(presets).some((q) => q.host === x.host) ? "" : x.host), port: String(p.port), security: p.security }));
  };

  const body = () => ({ host: f.host.trim(), port: Number(f.port), security: f.security, username: f.username.trim(), password: f.password || null, from_email: f.from_email.trim(), from_name: f.from_name.trim() || "AI Academy" });
  const check = () => {
    const er: Record<string, string> = {};
    if (!/^[A-Za-z0-9.-]{3,}$/.test(f.host.trim())) er.host = t("Enter the server address, e.g. smtp.gmail.com.");
    if (!(Number(f.port) >= 1 && Number(f.port) <= 65535)) er.port = t("Enter a port, usually 587.");
    if (!/^\S+@\S+\.\S+$/.test(f.from_email.trim())) er.from_email = t("Enter the address emails come from.");
    if (preset === "gmail" && !f.username.trim()) er.username = t("Enter the Gmail address.");
    setErrs(er);
    return !Object.keys(er).length;
  };
  const apiErr = (e: unknown) => {
    if (e instanceof ApiError) setErrs(Object.keys(e.fields).length ? e.fields : { form: e.message });
    else setErrs({ form: errorText(e) });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!check()) return;
    setBusy("save");
    try {
      fill(await api<MailOut>("/admin/settings/mail", { method: "PUT", body: body() }));
      toast(t("Email settings saved"));
    } catch (e) {
      apiErr(e);
    } finally {
      setBusy("");
    }
  };
  const test = async () => {
    if (!check()) return;
    if (!/^\S+@\S+\.\S+$/.test(to.trim())) return setErrs({ to: t("Enter an address to send the test to.") });
    setBusy("test");
    setResult(null);
    try {
      setResult(await api<{ ok: boolean; message: string }>("/admin/settings/mail/test", { method: "POST", body: { ...body(), to: to.trim() } }));
    } catch (e) {
      apiErr(e);
    } finally {
      setBusy("");
    }
  };
  const clear = async () => {
    setBusy("clear");
    try {
      fill(await api<MailOut>("/admin/settings/mail", { method: "DELETE" }));
      toast(t("Saved email settings removed"), "warn");
      setConfirmClear(false);
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy("");
    }
  };

  const guide =
    preset === "gmail" ? (
      <Steps
        title="Send from a Gmail account"
        steps={[
          <>
            {t("Sign in to the Gmail account the emails should come from, then turn on")} <b className="text-text">{t("2-Step Verification")}</b> {t("at")} {ext("https://myaccount.google.com/security", "myaccount.google.com/security")}.
          </>,
          <>
            {t("Open")} {ext("https://myaccount.google.com/apppasswords", "App passwords")}, {t("type a name like “AI Academy” and press Create.")}
          </>,
          <>{t("Google shows a 16-letter password once. Copy it into the App password box here. Spaces don't matter.")}</>,
          <>{t("Use the same Gmail address as the username and the From address. Gmail replaces other From addresses.")}</>,
          <>{t("Press Send test, check the inbox (and spam), then Save. Verification and password reset codes will go from this address.")}</>,
        ]}
      />
    ) : (
      <Steps
        title="Use another mail server"
        steps={[
          <>{t("Ask your email provider for the SMTP server, port and security. Port 587 with STARTTLS is the usual choice; 465 uses SSL.")}</>,
          <>{t("Enter the username and password the server gives you. Many providers want an app password rather than your normal one.")}</>,
          <>{t("The From address must be one the server is allowed to send for, or emails land in spam.")}</>,
          <>{t("Press Send test, then Save.")}</>,
        ]}
      />
    );

  return (
    <Panel
      title="Email (SMTP)"
      meta="The address that sends verification codes, password resets and notices."
      status={cur && statusBadge(cur.configured, cur.source, t)}
      guide={
        <>
          {guide}
          <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-faint">
            {t("A free Gmail account can send about 500 emails a day. For more, use Google Workspace or a mail service such as Brevo or Amazon SES with the Other server option.")}
          </p>
        </>
      }
    >
      {!cur && !errs.form && <p className="text-sm text-muted">{t("Loading…")}</p>}
      {cur && (
        <form onSubmit={save} noValidate>
          {cur.source === "env" && <p className="mb-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs text-muted">{t("Now using the SMTP settings from the server's .env file. Saving here replaces them.")}</p>}
          {cur.unreadable && <p className="mb-4 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-xs text-amber">{t("The saved password can't be read (the server secret changed). Enter it again and save.")}</p>}

          <div className="mb-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Mail provider")}>
            {(Object.keys(presets) as (keyof typeof presets)[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={preset === k}
                onClick={() => pick(k)}
                className={cx("h-8 rounded-md border px-3 text-[0.8rem] font-medium transition-colors", preset === k ? "border-accent bg-accent/10 text-text" : "border-line text-muted hover:border-accent/40 hover:text-text")}
              >
                {t(presets[k].label)}
              </button>
            ))}
          </div>

          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            {preset === "custom" ? (
              <>
                <Field label="SMTP server" error={errs.host} required>
                  <input className={inputCls} value={f.host} onChange={set("host")} placeholder="smtp.example.com" autoComplete="off" />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Port" error={errs.port} required>
                    <input className={inputCls} inputMode="numeric" value={f.port} onChange={set("port")} />
                  </Field>
                  <Field label="Security">
                    <select className={inputCls} value={f.security} onChange={set("security")}>
                      <option value="starttls">STARTTLS</option>
                      <option value="ssl">SSL/TLS</option>
                      <option value="none">{t("None")}</option>
                    </select>
                  </Field>
                </div>
              </>
            ) : (
              <p className="text-xs text-faint sm:col-span-2">
                {t("Server")}: <span className="font-mono text-muted">{f.host}</span> · {t("port")} <span className="font-mono text-muted">{f.port}</span> · STARTTLS
              </p>
            )}
            <Field label={preset === "gmail" ? "Gmail address" : "Username"} error={errs.username} required={preset === "gmail"}>
              <input className={inputCls} type={preset === "gmail" ? "email" : "text"} value={f.username} onChange={set("username")} placeholder={preset === "gmail" ? "academy@gmail.com" : ""} autoComplete="off" />
            </Field>
            <Field
              label={preset === "gmail" ? "App password" : "Password"}
              error={errs.password}
              hint={cur.password_set && cur.source === "admin" ? "Saved. Leave empty to keep it." : preset === "gmail" ? "The 16-letter App Password, not your Gmail password." : undefined}
            >
              <input className={inputCls} type="password" value={f.password} onChange={set("password")} placeholder={cur.password_set && cur.source === "admin" ? "••••••••••••••••" : ""} autoComplete="new-password" />
            </Field>
            <Field label="From address" error={errs.from_email} required>
              <input className={inputCls} type="email" value={f.from_email} onChange={set("from_email")} placeholder="academy@gmail.com" autoComplete="off" />
            </Field>
            <Field label="From name" hint="What people see as the sender.">
              <input className={inputCls} value={f.from_name} onChange={set("from_name")} maxLength={80} autoComplete="off" />
            </Field>
          </div>

          {/* test */}
          <div className="mt-5 rounded-lg border border-line p-3 sm:p-4">
            <p className="text-[0.8rem] font-medium">{t("Send a test email")}</p>
            <p className="mb-2 text-xs text-faint">{t("Uses the settings above without saving them.")}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className={cx(inputCls, "sm:flex-1")} type="email" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("Send the test to")} placeholder="you@example.com" />
              <button type="button" className="btn btn-glass !h-10 !rounded-lg" disabled={!!busy} onClick={test}>
                <Send size={15} /> {busy === "test" ? t("Sending…") : t("Send test")}
              </button>
            </div>
            {errs.to && <p className="mt-1 text-xs text-rose">{errs.to}</p>}
            {result && (
              <p className={cx("mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-sm", result.ok ? "bg-mint/10 text-mint" : "bg-rose/10 text-rose")} role="status">
                {result.ok ? <CircleCheck size={16} className="mt-0.5 shrink-0" /> : <CircleAlert size={16} className="mt-0.5 shrink-0" />}
                <span>{result.message}</span>
              </p>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {errs.form ? (
              <p className="mr-auto text-sm text-rose">{errs.form}</p>
            ) : (
              <p className="mr-auto text-xs text-faint">{cur.updated_at && cur.source === "admin" ? `${t("Last saved")} ${fmtDate(cur.updated_at)}${cur.updated_by ? ` · ${cur.updated_by}` : ""}` : ""}</p>
            )}
            {cur.source === "admin" && (
              <button type="button" className="btn btn-ghost !rounded-lg hover:!text-rose" disabled={!!busy} onClick={() => setConfirmClear(true)}>
                <Trash2 size={15} /> {t("Remove")}
              </button>
            )}
            <button className="btn btn-primary !rounded-lg" disabled={!!busy}>
              <Mail size={15} /> {busy === "save" ? t("Saving…") : t("Save email settings")}
            </button>
          </div>
        </form>
      )}
      {!cur && errs.form && <p className="text-sm text-rose">{errs.form}</p>}

      <Modal open={confirmClear} onClose={() => !busy && setConfirmClear(false)} title={t("Remove saved email settings?")}>
        <p className="text-sm text-muted">{t("The server falls back to the SMTP settings in its .env file, if there are any. Otherwise codes are only written to the server log and nobody gets emails.")}</p>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button className="btn btn-glass !rounded-lg sm:btn-ghost" disabled={!!busy} onClick={() => setConfirmClear(false)}>
            {t("Cancel")}
          </button>
          <button className="btn btn-danger !rounded-lg" disabled={!!busy} onClick={clear}>
            <Trash2 size={15} /> {t("Remove")}
          </button>
        </div>
      </Modal>
    </Panel>
  );
}

/* ---------- Continue with Google ---------- */
export function GoogleSettings() {
  const { t } = useT();
  const { toast } = useStore();
  const [cur, setCur] = useState<GoogleOut | null>(null);
  const [f, setF] = useState({ enabled: false, client_id: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");

  const fill = (d: GoogleOut) => {
    setCur(d);
    setF({ enabled: d.enabled, client_id: d.client_id });
  };
  useEffect(() => {
    setOrigin(window.location.origin);
    api<GoogleOut>("/admin/settings/google")
      .then(fill)
      .catch((e) => setErrs({ form: errorText(e) }));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = f.client_id.trim();
    if (id && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id)) return setErrs({ client_id: t("This doesn't look like a Client ID. It ends in .apps.googleusercontent.com.") });
    if (f.enabled && !id) return setErrs({ client_id: t("Paste the Client ID to turn Google sign-in on.") });
    setBusy(true);
    setErrs({});
    try {
      fill(await api<GoogleOut>("/admin/settings/google", { method: "PUT", body: { enabled: f.enabled, client_id: id } }));
      toast(f.enabled ? t("Google sign-in is on") : t("Google sign-in saved (off)"));
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields).length ? e.fields : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const copy = (v: string) => {
    navigator.clipboard?.writeText(v);
    toast(t("Copied"));
  };
  const code = (v: string) => (
    <span className="mt-1 flex items-center gap-1.5">
      <code className="min-w-0 truncate rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs text-text">{v}</code>
      <button type="button" className="btn btn-ghost btn-sm !h-6 !rounded !px-1.5" onClick={() => copy(v)} aria-label={`${t("Copy")} ${v}`}>
        <Copy size={12} />
      </button>
    </span>
  );

  return (
    <Panel
      title="Continue with Google"
      meta="Let people sign up and log in with their Google account."
      status={cur && (cur.enabled ? statusBadge(true, cur.source, t) : <Badge dot>{t("Off")}</Badge>)}
      guide={
        <Steps
          title="Get a Google Client ID (about 5 minutes)"
          steps={[
            <>
              {t("Open")} {ext("https://console.cloud.google.com/", "Google Cloud Console")} {t("and create a project (or pick one), for example “AI Academy”.")}
            </>,
            <>
              {t("Go to")} <b className="text-text">{t("APIs & Services → OAuth consent screen")}</b>. {t("Choose External, enter the app name, a support email and your website, then save. Publish the app so anyone can sign in, not only test users.")}
            </>,
            <>
              {t("Go to")} <b className="text-text">{t("Credentials → Create credentials → OAuth client ID")}</b> {t("and choose")} <b className="text-text">{t("Web application")}</b>.
            </>,
            <>
              {t("Under")} <b className="text-text">{t("Authorized JavaScript origins")}</b>, {t("add this site's address:")}
              {origin && code(origin)}
              <span className="mt-1 block text-xs text-faint">{t("Add your live domain too (https://…). No redirect URI is needed.")}</span>
            </>,
            <>{t("Press Create and copy the Client ID. It ends in .apps.googleusercontent.com. The client secret isn't needed.")}</>,
            <>{t("Paste it here, turn the switch on and save. The Google button appears on the login and sign-up pages.")}</>,
          ]}
        />
      }
    >
      {!cur && !errs.form && <p className="text-sm text-muted">{t("Loading…")}</p>}
      {!cur && errs.form && <p className="text-sm text-rose">{errs.form}</p>}
      {cur && (
        <form onSubmit={save} noValidate className="space-y-4">
          {cur.source === "env" && <p className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs text-muted">{t("Now using GOOGLE_CLIENT_ID from the server's .env file. Saving here replaces it.")}</p>}
          <div className="flex items-start justify-between gap-4 rounded-lg border border-line p-3">
            <span>
              <span className="block text-sm font-medium">{t("Show “Continue with Google”")}</span>
              <span className="block text-xs text-faint">{t("People who use Google skip the email code, because Google has already confirmed their address.")}</span>
            </span>
            <Switch on={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label={t("Show Continue with Google")} />
          </div>
          <Field label="Client ID" error={errs.client_id} hint="From Google Cloud Console → Credentials." required={f.enabled}>
            <input className={cx(inputCls, "font-mono !text-[0.82rem]")} value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })} placeholder="1234567890-abc123.apps.googleusercontent.com" autoComplete="off" spellCheck={false} />
          </Field>

          <div>
            <p className="mb-1.5 text-[0.8rem] font-medium">{t("Preview")}</p>
            <div className={cx("flex max-w-sm items-center justify-center gap-2.5 rounded-md border border-line bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f]", !f.enabled && "opacity-40")} aria-hidden>
              <svg width="18" height="18" viewBox="0 0 48 48">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              {t("Continue with Google")}
            </div>
            <p className="mt-1 text-xs text-faint">{f.enabled ? t("Shown on the login and sign-up pages.") : t("Hidden while the switch is off.")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {errs.form ? (
              <p className="mr-auto text-sm text-rose">{errs.form}</p>
            ) : (
              <p className="mr-auto text-xs text-faint">{cur.updated_at && cur.source === "admin" ? `${t("Last saved")} ${fmtDate(cur.updated_at)}${cur.updated_by ? ` · ${cur.updated_by}` : ""}` : ""}</p>
            )}
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy ? t("Saving…") : t("Save Google sign-in")}
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}
