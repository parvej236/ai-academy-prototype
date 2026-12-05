"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useStore, type User } from "@/lib/store";
import { nextParam } from "@/lib/next";
import { useT } from "@/lib/i18n";
import { api, errorText } from "@/lib/api";

/* Sign in with Google or Apple, for learners.

   Shown only when the backend has client IDs (GET /auth/providers); nothing
   is faked when they're missing. Google uses its own official button (Google
   Identity Services), Apple its JS SDK in popup mode. Both hand back a signed
   ID token, which the backend verifies against the provider's keys before it
   finds or creates the account. */

type Providers = { google: { client_id: string } | null; apple: { client_id: string; redirect_uri: string } | null };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; context?: string }) => void;
          renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
        };
      };
    };
    AppleID?: {
      auth: {
        init: (o: { clientId: string; scope: string; redirectURI: string; usePopup: boolean }) => void;
        signIn: () => Promise<{ authorization: { id_token: string }; user?: { name?: { firstName?: string; lastName?: string } } }>;
      };
    };
  }
}

const loaded: Record<string, Promise<void>> = {};
function loadScript(src: string): Promise<void> {
  loaded[src] ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("load failed"));
    document.head.appendChild(s);
  });
  return loaded[src];
}

let providersCache: Promise<Providers> | null = null;
const getProviders = () => (providersCache ??= api<Providers>("/auth/providers").catch(() => ({ google: null, apple: null })));

export function SocialAuth({ mode }: { mode: "login" | "signup" }) {
  const { oauthLogin, toast } = useStore();
  const { t } = useT();
  const router = useRouter();
  const [prov, setProv] = useState<Providers | null>(null);
  const [busy, setBusy] = useState(false);
  const googleBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    getProviders().then((p) => live && setProv(p));
    return () => {
      live = false;
    };
  }, []);

  const arrive = (u: User) => {
    toast(u.plan === "none" && u.role === "student" ? `${t("Signed in as")} ${u.name}. ${t("One step left: choose a plan.")}` : `${t("Welcome back")}, ${u.name}`);
    router.push(u.role === "admin" ? "/admin" : u.role === "mentor" ? "/mentor" : nextParam("/app"));
  };

  // Google's official button
  useEffect(() => {
    if (!prov?.google || !googleBox.current) return;
    const box = googleBox.current;
    const clientId = prov.google.client_id;
    loadScript("https://accounts.google.com/gsi/client")
      .then(() => {
        window.google?.accounts.id.initialize({
          client_id: clientId,
          ux_mode: "popup",
          context: mode === "signup" ? "signup" : "signin",
          callback: async ({ credential }) => {
            setBusy(true);
            try {
              arrive(await oauthLogin("google", credential));
            } catch (e) {
              toast(errorText(e), "err");
            } finally {
              setBusy(false);
            }
          },
        });
        window.google?.accounts.id.renderButton(box, { theme: "outline", size: "large", shape: "pill", text: mode === "signup" ? "signup_with" : "continue_with", width: Math.min(box.clientWidth || 380, 400) });
      })
      .catch(() => toast(t("Google sign-in couldn't load. Use your email instead."), "warn"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render once per provider config
  }, [prov?.google?.client_id, mode]);

  const apple = async () => {
    if (!prov?.apple) return;
    setBusy(true);
    try {
      await loadScript("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js");
      window.AppleID!.auth.init({ clientId: prov.apple.client_id, scope: "name email", redirectURI: prov.apple.redirect_uri, usePopup: true });
      const r = await window.AppleID!.auth.signIn();
      const name = [r.user?.name?.firstName, r.user?.name?.lastName].filter(Boolean).join(" ") || undefined;
      arrive(await oauthLogin("apple", r.authorization.id_token, name));
    } catch (e) {
      // closing the Apple popup isn't an error worth showing
      if (!(e && typeof e === "object" && "error" in e && (e as { error: string }).error === "popup_closed_by_user")) toast(errorText(e, t("Apple sign-in didn't finish.")), "err");
    } finally {
      setBusy(false);
    }
  };

  if (!prov || (!prov.google && !prov.apple)) return null;

  return (
    <>
      <div className="grid gap-2.5" aria-busy={busy}>
        {prov.google && <div ref={googleBox} className="flex min-h-[44px] justify-center" />}
        {prov.apple && (
          <button type="button" onClick={apple} disabled={busy} className="btn btn-lg w-full !justify-center gap-3 bg-[#141210] text-white hover:bg-[#1c1917]">
            <AppleMark />
            {mode === "signup" ? t("Sign up with Apple") : t("Continue with Apple")}
          </button>
        )}
      </div>
      <OrDivider />
    </>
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

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
    </svg>
  );
}
