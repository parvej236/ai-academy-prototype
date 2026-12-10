"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useStore, type User } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { ApiError, errorText } from "@/lib/api";
import { SocialAuth } from "@/components/social-auth";
import { DevCode, OtpInput, emptyCode } from "@/components/otp-input";

/* The login form: email or mobile number and password, then an emailed code
   for unverified accounts or staff with two-step login. Used by the login
   page and by the login popup on course pages; `onDone` gets the account. */
export function LoginForm({ onDone, compact = false, signupHref }: { onDone: (u: User) => void; compact?: boolean; signupHref?: string }) {
  const { login, verifyEmail, resendCode, toast } = useStore();
  const { t } = useT();
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [qs, setQs] = useState("");
  // an unverified account: finish verification right here
  const [verify, setVerify] = useState<{ email: string; devCode: string | null } | null>(null);
  const [code, setCode] = useState(emptyCode());
  // staff with two-step on: the password was right, now the emailed code
  const [step2, setStep2] = useState<{ email: string; devCode: string | null } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keep ?next= for the sign-up link
    setQs(window.location.search);
  }, []);

  const arrive = (u: User) => {
    toast(`${t("Welcome back")}, ${u.name.split(" ")[0]}`);
    onDone(u);
  };
  const H = compact ? "h2" : "h1";
  const hCls = compact ? "font-display text-xl font-semibold" : "font-display text-[1.7rem] font-semibold";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !pw) return setErr(t("Enter your email or mobile number and your password."));
    setErr("");
    setBusy(true);
    try {
      arrive(await login(id.trim(), pw, undefined, remember));
    } catch (e) {
      if (e instanceof ApiError && e.code === "email_unverified") {
        setVerify({ email: String(e.data.email ?? id), devCode: (e.data.dev_code as string | null) ?? null });
      } else if (e instanceof ApiError && e.code === "code_required") {
        setCode(emptyCode());
        setStep2({ email: String(e.data.email ?? ""), devCode: (e.data.dev_code as string | null) ?? null });
      } else {
        setErr(errorText(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (c: string) => {
    if (!verify) return;
    setBusy(true);
    setErr("");
    try {
      arrive(await verifyEmail(verify.email, c));
    } catch (e) {
      setErr(errorText(e));
      setCode(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  const finish = async (c: string) => {
    setBusy(true);
    setErr("");
    try {
      arrive(await login(id.trim(), pw, c, remember));
    } catch (e) {
      setErr(errorText(e));
      setCode(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  if (step2) {
    return (
      <>
        <H className={hCls}>{t("Enter your login code")}</H>
        <p className="mt-2 text-sm text-muted">
          {t("Staff accounts use two-step login. Enter the 6-digit code we sent to")} <span className="text-text">{step2.email}</span>.
        </p>
        <div className={compact ? "mt-5" : "mt-8"}>
          <OtpInput value={code} onChange={setCode} onComplete={finish} disabled={busy} />
        </div>
        <DevCode code={step2.devCode} />
        {err && <p className="mt-4 text-sm text-rose">{err}</p>}
        <button onClick={() => finish(code.join(""))} disabled={busy || code.join("").length < 6} className="btn btn-primary btn-lg mt-6 w-full">
          {busy ? t("Signing in…") : t("Log in")}
        </button>
        <div className="mt-3 flex justify-center gap-4 text-sm">
          <button
            onClick={async () => {
              setStep2(null);
              await submit(new Event("submit") as unknown as React.FormEvent);
            }}
            className="text-accent-ink hover:underline"
          >
            {t("Send a new code")}
          </button>
          <button
            onClick={() => {
              setStep2(null);
              setErr("");
            }}
            className="text-accent-ink hover:underline"
          >
            {t("Back to log in")}
          </button>
        </div>
      </>
    );
  }

  if (verify) {
    return (
      <>
        <H className={hCls}>{t("Check your email")}</H>
        <p className="mt-2 text-sm text-muted">
          {t("Your account isn't verified yet. Enter the 6-digit code we sent to")} <span className="text-text">{verify.email}</span>.
        </p>
        <div className={compact ? "mt-5" : "mt-8"}>
          <OtpInput value={code} onChange={setCode} onComplete={confirm} disabled={busy} />
        </div>
        <DevCode code={verify.devCode} />
        {err && <p className="mt-4 text-sm text-rose">{err}</p>}
        <button onClick={() => confirm(code.join(""))} disabled={busy || code.join("").length < 6} className="btn btn-primary btn-lg mt-6 w-full">
          {t("Verify and continue")}
        </button>
        <div className="mt-3 flex justify-center gap-4 text-sm">
          <button
            onClick={async () => {
              try {
                const dc = await resendCode(verify.email);
                setVerify({ ...verify, devCode: dc });
                toast(`${t("New code sent to")} ${verify.email}`);
              } catch (e) {
                toast(errorText(e), "warn");
              }
            }}
            className="text-accent-ink hover:underline"
          >
            {t("Resend code")}
          </button>
          <button onClick={() => setVerify(null)} className="text-accent-ink hover:underline">
            {t("Back to log in")}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {!compact && <H className={hCls}>{t("Log in")}</H>}
      <p className={compact ? "text-sm text-muted" : "mt-2 text-sm text-muted"}>
        {t("New here?")}{" "}
        <Link href={signupHref ?? `/signup${qs}`} className="text-accent-ink hover:underline">
          {t("Create an account")}
        </Link>
      </p>

      {!compact && (
        <div className="mt-6">
          <SocialAuth mode="login" />
        </div>
      )}

      <form onSubmit={submit} className={compact ? "mt-5 space-y-4" : "space-y-4"} noValidate>
        <div>
          <label className="label" htmlFor={compact ? "m-id" : "id"}>
            {t("Email or mobile number")}
          </label>
          <input id={compact ? "m-id" : "id"} value={id} onChange={(e) => setId(e.target.value)} className="field" placeholder="you@company.com or 01XXXXXXXXX" autoComplete="username" required />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="label" htmlFor={compact ? "m-pw" : "pw"}>
              {t("Password")}
            </label>
            <Link href={`/reset-password${id.includes("@") ? `?email=${encodeURIComponent(id.trim())}` : ""}`} className="mb-1.5 text-xs text-accent-ink hover:underline">
              {t("Forgot password?")}
            </Link>
          </div>
          <div className="relative">
            <input id={compact ? "m-pw" : "pw"} type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} className="field pr-11" autoComplete="current-password" required />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-text" aria-label={show ? t("Hide password") : t("Show password")}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <label className="flex w-fit cursor-pointer select-none items-center gap-2.5 text-sm text-muted" title={t("Stay signed in on this device. Leave it off on a shared computer.")}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 cursor-pointer rounded accent-[var(--accent)]" />
          {t("Remember me")}
        </label>
        {err && (
          <p className="rounded-xl border border-rose/25 bg-rose/[0.06] px-3.5 py-2.5 text-sm text-rose" role="alert">
            {err}
          </p>
        )}
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? t("Signing in…") : t("Log in")}
        </button>
      </form>
    </>
  );
}
