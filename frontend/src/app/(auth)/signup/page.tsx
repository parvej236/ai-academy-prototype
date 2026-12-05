"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { SocialAuth } from "@/components/social-auth";
import { cx } from "@/components/ui";
import { useStore } from "@/lib/store";
import { nextParam } from "@/lib/next";
import { useT } from "@/lib/i18n";
import { ApiError, errorText } from "@/lib/api";
import { DevCode, OtpInput, emptyCode } from "@/components/otp-input";

const groups = ["Importer", "C&F Agent", "Tax Practitioner", "Freight Forwarder", "Exporter", "Student / aspiring agent"];

/* Sign up in three moves: one tap with Google or Apple, or a short form and
   a 6-digit code. Company and the rest can be added later in settings. */
export default function Signup() {
  const { signup, verifyEmail, resendCode, toast, lang } = useStore();
  const { t } = useT();
  const router = useRouter();
  const [step, setStep] = useState<"form" | "otp">("form");
  const [f, setF] = useState({ name: "", email: "", phone: "", pw: "" });
  const [group, setGroup] = useState(groups[0]);
  const [show, setShow] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [otp, setOtp] = useState(emptyCode());
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeErr, setCodeErr] = useState("");
  const [qs, setQs] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carry ?next= over to log in
  useEffect(() => setQs(window.location.search), []);

  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 3) er.name = t("Enter your full name.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = t("Enter a valid email address.");
    if (!/^01[3-9]\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) er.phone = t("Use an 11-digit mobile number, e.g. 01712345678.");
    if (f.pw.length < 8) er.pw = t("Use at least 8 characters.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await signup({ name: f.name.trim(), email: f.email.trim(), phone: f.phone, password: f.pw, workGroup: group, lang });
      setDevCode(r.devCode);
      setStep("otp");
      toast(`${t("We sent a 6-digit code to")} ${r.email}`);
    } catch (e) {
      if (e instanceof ApiError) {
        // server-side field errors land next to their fields
        const map: Record<string, string> = { password: "pw" };
        const fe = Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [map[k] ?? k, v]));
        if (e.code === "email_taken") fe.email = e.message;
        if (e.code === "phone_taken") fe.phone = e.message;
        setErrs(Object.keys(fe).length ? fe : { form: e.message });
      } else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    if (code.length < 6) return;
    setBusy(true);
    setCodeErr("");
    try {
      await verifyEmail(f.email.trim(), code);
      toast(t("Account created. One step left: choose a plan."));
      router.push(nextParam("/app"));
    } catch (e) {
      setCodeErr(errorText(e));
      setOtp(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  const pwScore = [f.pw.length >= 8, /[A-Z]/.test(f.pw) && /[a-z]/.test(f.pw), /\d/.test(f.pw), /[^A-Za-z0-9]/.test(f.pw)].filter(Boolean).length;

  if (step === "otp") {
    return (
      <>
        <Steps at={1} />
        <h1 className="font-display mt-6 text-[1.7rem] font-semibold">{t("Check your email")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("Enter the 6-digit code we sent to")} <span className="text-text">{f.email}</span>. {t("It expires in 10 minutes.")}
        </p>
        <div className="mt-8">
          <OtpInput value={otp} onChange={setOtp} onComplete={verify} disabled={busy} />
        </div>
        <DevCode code={devCode} />
        {codeErr && (
          <p className="mt-4 text-sm text-rose" role="alert">
            {codeErr}
          </p>
        )}
        <button onClick={() => verify(otp.join(""))} disabled={busy || otp.join("").length < 6} className="btn btn-primary btn-lg mt-6 w-full">
          {busy ? t("Checking…") : t("Verify and continue")}
        </button>
        <div className="mt-3 flex justify-center gap-4 text-sm">
          <button
            onClick={async () => {
              try {
                setDevCode(await resendCode(f.email.trim()));
                toast(`${t("New code sent to")} ${f.email}`);
              } catch (e) {
                toast(errorText(e), "warn");
              }
            }}
            className="text-accent-ink hover:underline"
          >
            {t("Resend code")}
          </button>
          <button onClick={() => setStep("form")} className="text-accent-ink hover:underline">
            {t("Change email address")}
          </button>
        </div>
      </>
    );
  }

  const field = (k: keyof typeof f, label: string, type = "text", ph?: string, ac?: string) => (
    <div>
      <label className="label" htmlFor={k}>
        {t(label)}
      </label>
      <input id={k} type={type} value={f[k]} onChange={upd(k)} className="field" placeholder={ph} autoComplete={ac} aria-invalid={!!errs[k]} />
      {errs[k] && <p className="mt-1 text-xs text-rose">{errs[k]}</p>}
    </div>
  );

  return (
    <>
      <Steps at={0} />
      <h1 className="font-display mt-6 text-[1.7rem] font-semibold">{t("Create your account")}</h1>
      <p className="mt-2 text-sm text-muted">
        {t("Already have one?")}{" "}
        <Link href={`/login${qs}`} className="text-accent-ink hover:underline">
          {t("Log in")}
        </Link>
      </p>

      <div className="mt-7">
        <SocialAuth mode="signup" />
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        {field("name", "Full name", "text", undefined, "name")}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("email", "Email", "email", "you@company.com", "email")}
          {field("phone", "Mobile number", "tel", "01XXXXXXXXX", "tel")}
        </div>
        <div>
          <label className="label" htmlFor="pw">
            {t("Password")}
          </label>
          <div className="relative">
            <input id="pw" type={show ? "text" : "password"} value={f.pw} onChange={upd("pw")} className="field pr-11" autoComplete="new-password" aria-invalid={!!errs.pw} />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-text" aria-label={show ? t("Hide password") : t("Show password")}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {f.pw && (
            <div className="mt-2 flex gap-1" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={cx("h-1 flex-1 rounded-full transition-colors", i < pwScore ? (pwScore < 2 ? "bg-rose" : pwScore < 4 ? "bg-amber" : "bg-mint") : "bg-tint/10")} />
              ))}
            </div>
          )}
          {errs.pw && <p className="mt-1 text-xs text-rose">{errs.pw}</p>}
        </div>
        <fieldset>
          <legend className="label">{t("I work as")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {groups.map((g) => (
              <button
                type="button"
                key={g}
                onClick={() => setGroup(g)}
                aria-pressed={group === g}
                className={cx("rounded-full border px-3 py-1.5 text-xs font-medium transition-colors", group === g ? "border-accent bg-accent/10 text-accent-ink" : "border-line bg-white text-muted hover:text-text")}
              >
                {t(g)}
              </button>
            ))}
          </div>
        </fieldset>
        {errs.form && (
          <p className="text-sm text-rose" role="alert">
            {errs.form}
          </p>
        )}
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? t("Creating your account…") : t("Continue")}
        </button>
        <p className="text-center text-xs text-faint">{t("By creating an account you agree to the terms and privacy policy.")}</p>
      </form>
    </>
  );
}

/* Account → verify → plan, so people know how far they are from learning. */
function Steps({ at }: { at: number }) {
  const { t } = useT();
  const s = ["Account", "Verify", "Choose a plan"];
  return (
    <ol className="flex items-center gap-2 text-xs" aria-label={t("Sign-up steps")}>
      {s.map((x, i) => (
        <li key={x} className="flex items-center gap-2">
          {i > 0 && <span className={cx("h-px w-5 sm:w-8", i <= at ? "bg-accent" : "bg-line")} />}
          <span className={cx("flex h-5 w-5 items-center justify-center rounded-full text-[0.65rem] font-bold", i < at ? "bg-accent text-ink" : i === at ? "border-2 border-accent text-accent-ink" : "border border-line text-faint")}>
            {i < at ? <Check size={11} strokeWidth={3} /> : i + 1}
          </span>
          <span className={i === at ? "font-semibold text-text" : "text-faint"}>{t(x)}</span>
        </li>
      ))}
    </ol>
  );
}
