"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Laptop, Smartphone } from "lucide-react";
import { Badge, PageHeader, Panel, PanelHead, Switch } from "@/components/ui";
import { fmtBDT, fmtDate, fmtDateTime, plans } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api, ApiError, errorText, type ApiUser } from "@/lib/api";
import { useT } from "@/lib/i18n";

type Sub = { plan_id: string; status: string; current_period_end: string; cancel_at_period_end: boolean; seats: number };
type Session = { id: string; user_agent: string | null; ip: string | null; created_at: string; last_used_at: string | null; current: boolean };

const device = (ua: string | null) => {
  if (!ua) return "Unknown device";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${br} on ${os}`;
};

export default function Settings() {
  const { user, toast, cancelPlan, setUser, reloadUser } = useStore();
  const { t } = useT();
  const plan = plans.find((p) => p.id === user?.plan);
  const [sub, setSub] = useState<Sub | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [prefs, setPrefs] = useState({ live: true, sms: true, digest: false, forum: true });
  const [profile, setProfile] = useState({ name: user?.name ?? "", org: user?.org ?? "", phone: user?.phone ?? "", occupation: user?.occupation ?? "" });
  const [pErr, setPErr] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ current: "", next: "" });
  const [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    api<Sub | null>("/me/subscription").then(setSub).catch(() => setSub(null));
    api<Session[]>("/auth/sessions").then(setSessions).catch(() => setSessions([]));
  }, []);
  useEffect(load, [load]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    setPErr({});
    try {
      setUser(await api<ApiUser>("/users/me", { method: "PATCH", body: { name: profile.name, org: profile.org, phone: profile.phone || null, occupation: profile.occupation.trim() || null } }));
      toast(t("Profile saved"));
    } catch (e) {
      if (e instanceof ApiError && (Object.keys(e.fields).length || e.code === "phone_taken")) setPErr(e.code === "phone_taken" ? { phone: e.message } : e.fields);
      else toast(errorText(e), "err");
    } finally {
      setBusy("");
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next.length < 8) return setPwErr(t("Use at least 8 characters."));
    setBusy("pw");
    setPwErr("");
    try {
      const r = await api<{ message: string }>("/users/me/password", { method: "POST", body: { current_password: pw.current, new_password: pw.next } });
      setPw({ current: "", next: "" });
      toast(r.message);
      load();
    } catch (e) {
      setPwErr(errorText(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <PageHeader title="Plan and settings" />
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5">
          <Panel lit className="p-6">
            <p className="text-sm text-muted">{t("Current plan")}</p>
            {plan ? (
              <>
                <div className="mt-2 flex items-baseline gap-3">
                  <p className="font-display text-2xl font-semibold">{t(plan.name)}</p>
                  <span className="tnum text-muted">
                    {fmtBDT(plan.price)} / {t(plan.period)}
                  </span>
                </div>
                {sub && (
                  <p className="mt-1 text-sm text-faint">
                    {sub.cancel_at_period_end ? t("Cancelled. Access ends on") : t("Renews on")} {fmtDate(sub.current_period_end)}
                    {sub.seats > 1 && `, ${sub.seats} ${t("seats")}`}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link href="/pricing" className="btn btn-glass btn-sm">
                    {t("Change plan")}
                  </Link>
                  {sub && !sub.cancel_at_period_end && (
                    <button
                      className="btn btn-danger btn-sm"
                      disabled={busy === "cancel"}
                      onClick={async () => {
                        setBusy("cancel");
                        try {
                          toast(await cancelPlan(), "warn");
                          load();
                          await reloadUser();
                        } catch (e) {
                          toast(errorText(e), "err");
                        } finally {
                          setBusy("");
                        }
                      }}
                    >
                      {t("Cancel subscription")}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="font-display mt-2 text-2xl font-semibold">{t("No active plan")}</p>
                <Link href="/pricing" className="btn btn-primary btn-sm mt-4">
                  {t("Choose a plan")}
                </Link>
              </>
            )}
          </Panel>

          <Panel>
            <PanelHead title="Profile" />
            <form className="grid gap-4 px-5 pb-5 sm:grid-cols-2" onSubmit={saveProfile} noValidate>
              <div>
                <label className="label" htmlFor="n">
                  {t("Full name")}
                </label>
                <input id="n" className="field" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} autoComplete="name" />
                {pErr.name && <p className="mt-1 text-xs text-rose">{pErr.name}</p>}
              </div>
              <div>
                <label className="label" htmlFor="o">
                  {t("Company")}
                </label>
                <input id="o" className="field" value={profile.org} onChange={(e) => setProfile({ ...profile, org: e.target.value })} autoComplete="organization" />
              </div>
              <div>
                <label className="label" htmlFor="e">
                  {t("Email")}
                </label>
                <input id="e" className="field" value={user?.email ?? ""} disabled />
              </div>
              <div>
                <label className="label" htmlFor="p">
                  {t("Mobile number")}
                </label>
                <input id="p" className="field" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" />
                {pErr.phone && <p className="mt-1 text-xs text-rose">{pErr.phone}</p>}
              </div>
              <div>
                <label className="label" htmlFor="oc">
                  {t("Occupation")}
                </label>
                <input id="oc" className="field" value={profile.occupation} onChange={(e) => setProfile({ ...profile, occupation: e.target.value })} autoComplete="organization-title" placeholder={t("e.g. C&F Agent")} maxLength={120} />
              </div>
              <div className="sm:col-span-2">
                <button className="btn btn-primary btn-sm" disabled={busy === "profile"}>
                  {t("Save profile")}
                </button>
              </div>
            </form>
          </Panel>

          <Panel>
            <PanelHead title="Password" meta="Changing it signs you out on your other devices." />
            <form className="grid gap-4 px-5 pb-5 sm:grid-cols-2" onSubmit={changePassword}>
              <div>
                <label className="label" htmlFor="cp">
                  {t("Current password")}
                </label>
                <input id="cp" type="password" className="field" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
              </div>
              <div>
                <label className="label" htmlFor="np">
                  {t("New password")}
                </label>
                <input id="np" type="password" className="field" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" />
              </div>
              {pwErr && <p className="text-sm text-rose sm:col-span-2">{pwErr}</p>}
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button className="btn btn-glass btn-sm" disabled={busy === "pw" || !pw.current || !pw.next}>
                  {t("Change password")}
                </button>
                <Link href={`/reset-password?email=${encodeURIComponent(user?.email ?? "")}`} className="text-xs text-accent-ink hover:underline">
                  {t("Signed up with Google or Apple? Set a password by email instead.")}
                </Link>
              </div>
            </form>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel>
            <PanelHead title="Signed-in devices" meta="Sign out anywhere you don't recognise." />
            <ul className="divide-y divide-line">
              {sessions.map((s) => {
                const Icon = /Android|iPhone|iPad/i.test(s.user_agent ?? "") ? Smartphone : Laptop;
                return (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3.5 text-sm">
                    <Icon size={18} className="shrink-0 text-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-medium">
                        {t(device(s.user_agent))} {s.current && <Badge tone="mint">{t("This device")}</Badge>}
                      </p>
                      <p className="tnum text-xs text-faint">
                        {s.ip ?? "—"}, {t("active")} {fmtDateTime(s.last_used_at ?? s.created_at)}
                      </p>
                    </div>
                    {!s.current && (
                      <button
                        className="btn btn-ghost btn-sm hover:!text-rose"
                        onClick={async () => {
                          try {
                            toast((await api<{ message: string }>(`/auth/sessions/${s.id}`, { method: "DELETE" })).message);
                            load();
                          } catch (e) {
                            toast(errorText(e), "err");
                          }
                        }}
                      >
                        {t("Sign out")}
                      </button>
                    )}
                  </li>
                );
              })}
              {sessions.length === 0 && <li className="px-5 py-4 text-sm text-muted">{t("Loading…")}</li>}
            </ul>
          </Panel>
          <Panel>
            <PanelHead title="Notifications" />
            <ul className="divide-y divide-line">
              {(
                [
                  ["live", "Live class scheduled or starting"],
                  ["sms", "SMS reminders for live classes and exams"],
                  ["forum", "Replies to my forum posts"],
                  ["digest", "Weekly progress email"],
                ] as const
              ).map(([k, label]) => (
                <li key={k} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                  {t(label)}
                  <Switch on={prefs[k]} onChange={(v) => setPrefs({ ...prefs, [k]: v })} label={label} />
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
