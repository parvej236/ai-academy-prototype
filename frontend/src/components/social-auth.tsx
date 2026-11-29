"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { nextParam } from "@/lib/next";
import { useT } from "@/lib/i18n";

/* One-tap sign in. Front-end stand-in for OAuth (Google / Sign in with
   Apple): the backend will exchange the provider token and create or find
   the account. New accounts land on the plan step; ?next= is honoured so a
   book buyer goes straight back to their cart. */
export function SocialAuth({ mode }: { mode: "login" | "signup" }) {
  const { socialLogin, toast } = useStore();
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);

  const go = (p: "google" | "apple") => {
    setBusy(p);
    setTimeout(() => {
      const u = socialLogin(p);
      toast(u.plan === "none" ? `${t("Signed in as")} ${u.name}. ${t("One step left: choose a plan.")}` : `${t("Welcome back")}, ${u.name}`);
      router.push(nextParam("/app"));
    }, 700);
  };

  const label = (p: string) => (mode === "signup" ? `${t("Sign up with")} ${p}` : `${t("Continue with")} ${p}`);

  return (
    <div className="grid gap-2.5">
      <button type="button" onClick={() => go("google")} disabled={!!busy} className="btn btn-glass btn-lg w-full !justify-center gap-3 !bg-white">
        {busy === "google" ? <Spinner /> : <GoogleMark />}
        {busy === "google" ? t("Connecting to Google") : label("Google")}
      </button>
      <button type="button" onClick={() => go("apple")} disabled={!!busy} className="btn btn-lg w-full !justify-center gap-3 bg-[#141210] text-white hover:bg-[#1c1917]">
        {busy === "apple" ? <Spinner light /> : <AppleMark />}
        {busy === "apple" ? t("Connecting to Apple") : label("Apple")}
      </button>
    </div>
  );
}

export function OrDivider() {
  const { t } = useT();
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-faint">
      <span className="h-px flex-1 bg-line" />
      {t("or use your email")}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

function Spinner({ light }: { light?: boolean }) {
  return <span className={`h-[18px] w-[18px] animate-spin rounded-full border-2 ${light ? "border-white/30 border-t-white" : "border-accent/25 border-t-accent"}`} aria-hidden />;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
    </svg>
  );
}
