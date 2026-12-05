"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleCheck, Eye, EyeOff } from "lucide-react";
import { DevCode, OtpInput, emptyCode } from "@/components/otp-input";
import { api, ApiError, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";

/* Forgotten password: email → 6-digit code + new password → done.
   Also how people who signed up with Google or Apple set a password. */
export default function ResetPassword() {
  const { t } = useT();
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState(emptyCode());
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("email");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill from ?email= once
    if (e) setEmail(e);
  }, []);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr(t("Enter a valid email address."));
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ dev_code: string | null }>("/auth/forgot-password", { method: "POST", body: { email: email.trim() } });
      setDevCode(r.dev_code);
      setStep("code");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.join("").length < 6) return setErr(t("Enter the 6-digit code."));
    if (pw.length < 8) return setErr(t("Use at least 8 characters."));
    setBusy(true);
    setErr("");
    try {
      await api("/auth/reset-password", { method: "POST", body: { email: email.trim(), code: code.join(""), password: pw } });
      setStep("done");
    } catch (e) {
      setErr(e instanceof ApiError && e.fields.password ? e.fields.password : errorText(e));
      if (e instanceof ApiError && e.code.startsWith("code_")) setCode(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  if (step === "done") {
    return (
      <div className="text-center">
        <CircleCheck size={44} className="mx-auto text-mint" />
        <h1 className="font-display mt-4 text-[1.7rem] font-semibold">{t("Password changed")}</h1>
        <p className="mt-2 text-sm text-muted">{t("For your safety we signed you out on every device. Log in with your new password.")}</p>
        <Link href="/login" className="btn btn-primary btn-lg mt-8 w-full">
          {t("Log in")}
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="font-display text-[1.7rem] font-semibold">{t("Reset your password")}</h1>
      {step === "email" ? (
        <>
          <p className="mt-2 text-sm text-muted">{t("Enter your account's email and we'll send you a 6-digit code.")}</p>
          <form onSubmit={send} className="mt-8 space-y-4" noValidate>
            <div>
              <label className="label" htmlFor="email">
                {t("Email")}
              </label>
              <input id="email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
            </div>
            {err && <p className="text-sm text-rose">{err}</p>}
            <button className="btn btn-primary btn-lg w-full" disabled={busy}>
              {t("Send code")}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            {t("If an account uses")} <span className="text-text">{email}</span>, {t("a code is on its way. It expires in 10 minutes.")}
          </p>
          <form onSubmit={reset} className="mt-8 space-y-5" noValidate>
            <OtpInput value={code} onChange={setCode} disabled={busy} />
            <DevCode code={devCode} />
            <div>
              <label className="label" htmlFor="pw">
                {t("New password")}
              </label>
              <div className="relative">
                <input id="pw" type={show ? "text" : "password"} className="field pr-11" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
                <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-text" aria-label={show ? t("Hide password") : t("Show password")}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {err && (
              <p className="text-sm text-rose" role="alert">
                {err}
              </p>
            )}
            <button className="btn btn-primary btn-lg w-full" disabled={busy}>
              {t("Change password")}
            </button>
            <div className="flex justify-center gap-4 text-sm">
              <button type="button" onClick={() => send()} className="text-accent-ink hover:underline" disabled={busy}>
                {t("Resend code")}
              </button>
              <button type="button" onClick={() => setStep("email")} className="text-accent-ink hover:underline">
                {t("Change email address")}
              </button>
            </div>
          </form>
        </>
      )}
      <p className="mt-8 text-center text-sm text-muted">
        <Link href="/login" className="text-accent-ink hover:underline">
          {t("Back to log in")}
        </Link>
      </p>
    </>
  );
}
