"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Eye, EyeOff, GraduationCap, ShieldCheck, UserRound } from "lucide-react";
import { useStore, type User } from "@/lib/store";
import { nextParam } from "@/lib/next";
import { useT } from "@/lib/i18n";
import { ApiError, errorText } from "@/lib/api";
import type { Role } from "@/lib/data";
import { cx } from "@/components/ui";
import { SocialAuth } from "@/components/social-auth";
import { DevCode, OtpInput, emptyCode } from "@/components/otp-input";

const home: Record<Role, string> = { student: "/app", mentor: "/mentor", admin: "/admin" };
const roles: { id: Role; label: string; icon: typeof UserRound; note: string }[] = [
  { id: "student", label: "Student", icon: UserRound, note: "Learners and firm staff with a seat." },
  { id: "mentor", label: "Mentor", icon: GraduationCap, note: "Mentor and tutor accounts are created by the academy." },
  { id: "admin", label: "Admin", icon: ShieldCheck, note: "For academy staff. Accounts are created by another admin." },
];

/* Log in to one of three portals. The chosen role is checked by the server:
   a student account can't open the admin portal by picking "Admin". */
export default function Login() {
  const { login, verifyEmail, resendCode, toast, user, ready } = useStore();
  const { t } = useT();
  const router = useRouter();
  const [role, setRole] = useState<Role>("student");
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [qs, setQs] = useState("");
  // an unverified account: finish verification right here
  const [verify, setVerify] = useState<{ email: string; devCode: string | null } | null>(null);
  const [code, setCode] = useState(emptyCode());

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const r = p.get("role");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?role= and ?next= once
    if (r === "mentor" || r === "admin" || r === "student") setRole(r);
    else if (p.get("next")?.startsWith("/admin")) setRole("admin");
    else if (p.get("next")?.startsWith("/mentor")) setRole("mentor");
    setQs(window.location.search);
  }, []);

  // already signed in: go to your portal
  useEffect(() => {
    if (ready && user) router.replace(user.role === "student" ? nextParam(home.student) : home[user.role]);
  }, [ready, user, router]);

  const arrive = (u: User) => {
    toast(`${t("Welcome back")}, ${u.name.split(" ")[0]}`);
    router.push(u.role === "student" ? nextParam(home.student) : home[u.role]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !pw) return setErr(t("Enter your email or mobile number and your password."));
    setErr("");
    setBusy(true);
    try {
      arrive(await login(id.trim(), pw, role));
    } catch (e) {
      if (e instanceof ApiError && e.code === "email_unverified") {
        setVerify({ email: String(e.data.email ?? id), devCode: (e.data.dev_code as string | null) ?? null });
      } else if (e instanceof ApiError && e.code === "role_mismatch") {
        const actual = e.data.actual_role as Role;
        const label = roles.find((r) => r.id === actual)!.label;
        setErr(t(`This is ${actual === "admin" ? "an admin" : `a ${actual}`} account. Choose “${label}” above to log in.`));
        setRole(actual); // switch the tab for them; they only need to press log in again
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

  if (verify) {
    return (
      <>
        <h1 className="font-display text-[1.7rem] font-semibold">{t("Check your email")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("Your account isn't verified yet. Enter the 6-digit code we sent to")} <span className="text-text">{verify.email}</span>.
        </p>
        <div className="mt-8">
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

  const current = roles.find((r) => r.id === role)!;

  return (
    <>
      <h1 className="font-display text-[1.7rem] font-semibold">{t("Log in")}</h1>
      {role === "student" ? (
        <p className="mt-2 text-sm text-muted">
          {t("New here?")}{" "}
          <Link href={`/signup${qs}`} className="text-accent-ink hover:underline">
            {t("Create an account")}
          </Link>
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted">{t(current.note)}</p>
      )}

      {/* which portal */}
      <div role="tablist" aria-label={t("Log in as")} className="mt-6 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-tint/[0.035] p-1">
        {roles.map((r) => (
          <button
            key={r.id}
            role="tab"
            type="button"
            aria-selected={role === r.id}
            onClick={() => {
              setRole(r.id);
              setErr("");
            }}
            className={cx("flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-sm font-semibold transition-colors", role === r.id ? "bg-white text-text shadow-sm" : "text-muted hover:text-text")}
          >
            <r.icon size={16} className={role === r.id ? "text-accent-ink" : "text-faint"} />
            {t(r.label)}
          </button>
        ))}
      </div>

      <div className="mt-6">{role === "student" && <SocialAuth mode="login" />}</div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="id">
            {t(role === "student" ? "Email or mobile number" : "Work email or mobile number")}
          </label>
          <input id="id" value={id} onChange={(e) => setId(e.target.value)} className="field" placeholder="you@company.com or 01XXXXXXXXX" autoComplete="username" required />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label className="label" htmlFor="pw">
              {t("Password")}
            </label>
            <Link href={`/reset-password${id.includes("@") ? `?email=${encodeURIComponent(id.trim())}` : ""}`} className="mb-1.5 text-xs text-accent-ink hover:underline">
              {t("Forgot password?")}
            </Link>
          </div>
          <div className="relative">
            <input id="pw" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} className="field pr-11" autoComplete="current-password" required />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-text" aria-label={show ? t("Hide password") : t("Show password")}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        {err && (
          <p className="rounded-xl border border-rose/25 bg-rose/[0.06] px-3.5 py-2.5 text-sm text-rose" role="alert">
            {err}
          </p>
        )}
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? t("Signing in…") : `${t("Log in as")} ${t(current.label).toLowerCase()}`}
        </button>
      </form>
    </>
  );
}
