"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { OrDivider, SocialAuth } from "@/components/social-auth";
import { cx } from "@/components/ui";
import { useStore } from "@/lib/store";
import { nextParam } from "@/lib/next";
import { useT } from "@/lib/i18n";

const groups = ["Importer", "C&F Agent", "Tax Practitioner", "Freight Forwarder", "Exporter", "Student / aspiring agent"];

/* Sign up in three moves: one tap with Google or Apple, or a short form and
   a 6-digit code. Company and the rest can be added later in settings. */
export default function Signup() {
  const { signup, toast } = useStore();
  const { t } = useT();
  const router = useRouter();
  const [step, setStep] = useState<"form" | "otp">("form");
  const [f, setF] = useState({ name: "", email: "", phone: "", pw: "" });
  const [group, setGroup] = useState(groups[0]);
  const [show, setShow] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [qs, setQs] = useState("");
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carry ?next= over to log in
  useEffect(() => setQs(window.location.search), []);

  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 3) er.name = t("Enter your full name.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = t("Enter a valid email address.");
    if (!/^01[3-9]\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) er.phone = t("Use an 11-digit mobile number, e.g. 01712345678.");
    if (f.pw.length < 8) er.pw = t("Use at least 8 characters.");
    setErrs(er);
    if (Object.keys(er).length === 0) {
      setStep("otp");
      toast(`${t("We sent a 6-digit code to")} ${f.email}`);
    }
  };

  const verify = (code: string[]) => {
    if (code.join("").length < 6) return;
    signup(f.name.trim(), f.email.trim(), "Independent");
    toast(t("Account created. One step left: choose a plan."));
    router.push(nextParam("/app"));
  };

  const setDigits = (i: number, v: string) => {
    const ds = v.replace(/\D/g, "").slice(0, 6 - i).split("");
    if (!ds.length) {
      const next = [...otp];
      next[i] = "";
      return setOtp(next);
    }
    const next = [...otp];
    ds.forEach((d, k) => (next[i + k] = d));
    setOtp(next);
    refs.current[Math.min(5, i + ds.length)]?.focus();
    if (next.every(Boolean)) verify(next);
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
        <div className="mt-8 flex justify-between gap-2">
          {otp.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              value={d}
              onChange={(e) => setDigits(i, e.target.value)}
              onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && refs.current[i - 1]?.focus()}
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              autoFocus={i === 0}
              aria-label={`${t("Digit")} ${i + 1}`}
              className="field tnum font-display !h-14 !w-12 text-center !text-xl sm:!w-14"
            />
          ))}
        </div>
        <button onClick={() => verify(otp)} disabled={otp.join("").length < 6} className="btn btn-primary btn-lg mt-6 w-full">
          {t("Verify and continue")}
        </button>
        <p className="mt-4 text-center text-xs text-faint">{t("Demo: any 6 digits will work.")}</p>
        <div className="mt-2 flex justify-center gap-4 text-sm">
          <button onClick={() => toast(`${t("New code sent to")} ${f.email}`)} className="text-accent-ink hover:underline">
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
      <OrDivider />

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
        <button className="btn btn-primary btn-lg w-full">{t("Continue")}</button>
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
