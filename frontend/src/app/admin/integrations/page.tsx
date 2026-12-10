"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CircleCheck, CircleDashed, CircleOff, Copy, FlaskConical, KeyRound, Plus, RotateCw, ShieldOff } from "lucide-react";
import { Badge, Modal, PageHeader } from "@/components/ui";
import { CardAction, ConfirmButtons, EmptyRow, ListPanel, ListTabs, MobileList, RowAction, Section, TableBox, headerBtn } from "@/components/admin-list";
import { GoogleSettings, MailSettings } from "@/components/admin-integrations";
import { fmtDate } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin → Email and sign-in: SMTP, Google sign-in, API keys for other
   systems, and the status of every outside service the academy uses. */

export type ApiKey = { id: string; name: string; prefix: string; scopes: string[]; created_by: string | null; created_at: string; expires_at: string | null; last_used_at: string | null; last_used_ip: string | null; uses: number; status: "active" | "expired" | "revoked" };
type Service = { id: string; name: string; group: string; state: "connected" | "not_set_up" | "demo" | "not_available"; detail: string; href: string | null };
type Tab = "email" | "google" | "keys" | "services";

const keyTone = { active: "mint", expired: "amber", revoked: "neutral" } as const;
const keyName = { active: "Active", expired: "Expired", revoked: "Revoked" } as const;
const svc = {
  connected: { tone: "mint", label: "Connected", icon: CircleCheck },
  not_set_up: { tone: "amber", label: "Not set up", icon: CircleDashed },
  demo: { tone: "cyan", label: "Demo mode", icon: FlaskConical },
  not_available: { tone: "neutral", label: "Not available yet", icon: CircleOff },
} as const;

export default function Integrations() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("email");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?tab= once on mount
    if (q === "google" || q === "keys" || q === "services") setTab(q);
  }, []);
  const go = (v: Tab) => {
    setTab(v);
    window.history.replaceState(null, "", v === "email" ? "/admin/integrations" : `/admin/integrations?tab=${v}`);
  };

  return (
    <>
      <PageHeader
        title="Email and sign-in"
        sub="The address that sends codes and notices, Google sign-in, keys for other systems, and the state of every outside service."
        actions={
          tab === "keys" && (
            <Link href="/admin/integrations/keys/new" className={headerBtn}>
              <Plus size={16} strokeWidth={2.4} /> {t("Create API key")}
            </Link>
          )
        }
      />
      <ListTabs
        value={tab}
        onChange={go}
        tabs={[
          { id: "email", label: "Email (SMTP)" },
          { id: "google", label: "Google sign-in" },
          { id: "keys", label: "API keys" },
          { id: "services", label: "Services" },
        ]}
      />
      {tab === "email" ? <MailSettings /> : tab === "google" ? <GoogleSettings /> : tab === "keys" ? <Keys /> : <Services />}
    </>
  );
}

/* ---------- API keys ---------- */
export function SecretBox({ secret }: { secret: string }) {
  const { toast } = useStore();
  const { t } = useT();
  return (
    <div>
      <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-[0.82rem] font-semibold">{secret}</code>
        <button
          type="button"
          className="btn btn-glass btn-sm !rounded-lg"
          onClick={() => {
            navigator.clipboard?.writeText(secret);
            toast(t("Copied"));
          }}
        >
          <Copy size={14} /> {t("Copy")}
        </button>
      </div>
      <p className="mt-2 text-xs text-amber">{t("Copy it now. It's shown only once; the academy keeps only a fingerprint of it.")}</p>
    </div>
  );
}

function Keys() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [err, setErr] = useState("");
  const [act, setAct] = useState<{ k: ApiKey; what: "rotate" | "revoke" } | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<ApiKey[]>("/admin/api-keys")
      .then(setKeys)
      .catch((e) => setErr(errorText(e, "Couldn't load API keys.")));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const base = typeof window === "undefined" ? "" : window.location.origin;
  const used = (k: ApiKey) => (k.last_used_at ? `${fmtDate(k.last_used_at)}${k.last_used_ip ? ` · ${k.last_used_ip}` : ""}` : t("Never"));
  const actions = (k: ApiKey, card?: boolean) => {
    if (k.status === "revoked") return null;
    const A = card ? CardAction : RowAction;
    return (
      <>
        <A icon={RotateCw} label="Rotate" onClick={() => (setSecret(""), setAct({ k, what: "rotate" }))} />
        <A icon={ShieldOff} label="Revoke" danger onClick={() => setAct({ k, what: "revoke" })} />
      </>
    );
  };
  const scopes = (k: ApiKey) => (
    <span className="flex flex-wrap gap-1">
      {k.scopes.map((s) => (
        <Badge key={s} className="font-mono !text-[0.68rem]">
          {s}
        </Badge>
      ))}
    </span>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        {err && <p className="mb-3 text-sm text-rose">{err}</p>}
        <ListPanel>
          <MobileList isEmpty={!!keys && keys.length === 0} empty="No API keys yet. Create one for each system that reads academy data.">
            {keys?.map((k) => (
              <li key={k.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{k.name}</p>
                    <p className="font-mono text-xs text-faint">{k.prefix}…</p>
                  </div>
                  <Badge tone={keyTone[k.status]} dot>
                    {t(keyName[k.status])}
                  </Badge>
                </div>
                <div className="mt-2">{scopes(k)}</div>
                <p className="mt-2 text-xs text-muted">
                  {t("Last used")}: {used(k)} · {n(k.uses)} {t("calls")}
                </p>
                {k.status !== "revoked" && <div className="mt-3 grid grid-cols-2 gap-2">{actions(k, true)}</div>}
              </li>
            ))}
            {!keys && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
          </MobileList>
          <TableBox>
            <thead>
              <tr>
                <th>{t("Key")}</th>
                <th className="!pl-6">{t("Can read")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Last used")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                <th className="w-px whitespace-nowrap text-right">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys?.map((k) => (
                <tr key={k.id} className={k.status === "revoked" ? "opacity-60" : ""}>
                  <td>
                    <span className="block font-medium">{k.name}</span>
                    <span className="block font-mono text-xs text-faint">
                      {k.prefix}… · {t("made")} {fmtDate(k.created_at)}
                      {k.created_by && ` ${t("by")} ${k.created_by}`}
                    </span>
                  </td>
                  <td className="!pl-6">{scopes(k)}</td>
                  <td className="whitespace-nowrap !pl-6 text-muted">
                    <span className="block">{used(k)}</span>
                    <span className="tnum block text-xs text-faint">
                      {n(k.uses)} {t("calls")}
                      {k.expires_at && ` · ${t("expires")} ${fmtDate(k.expires_at)}`}
                    </span>
                  </td>
                  <td className="whitespace-nowrap !pl-6">
                    <Badge tone={keyTone[k.status]} dot>
                      {t(keyName[k.status])}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-1">{actions(k)}</span>
                  </td>
                </tr>
              ))}
              {keys && keys.length === 0 && <EmptyRow cols={5} text="No API keys yet. Create one for each system that reads academy data." />}
              {!keys && !err && <EmptyRow cols={5} text="Loading…" />}
            </tbody>
          </TableBox>
        </ListPanel>
      </div>

      <Section title="How to use a key" meta="Read-only JSON over HTTPS">
        <div className="space-y-3 p-4 text-sm sm:p-5">
          <p className="text-muted">{t("Send the key in the Authorization header. Each key reads only what its scopes allow.")}</p>
          <pre className="thin-scroll overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-[0.75rem] leading-relaxed">
            {`curl ${base}/api/v1/ext/reports/summary \\
  -H "Authorization: Bearer aia_…"`}
          </pre>
          <ul className="space-y-1 font-mono text-[0.75rem] text-muted">
            <li>GET /api/v1/ext/users · users:read</li>
            <li>GET /api/v1/ext/subscriptions · subscriptions:read</li>
            <li>GET /api/v1/ext/payments · payments:read</li>
            <li>GET /api/v1/ext/courses · courses:read</li>
            <li>GET /api/v1/ext/reports/summary · reports:read</li>
          </ul>
          <p className="text-xs text-faint">{t("Lists take ?page= and ?size= (up to 200). Rotate a key if it may have leaked; the old one stops at once.")}</p>
        </div>
      </Section>

      <Modal open={!!act} onClose={() => !busy && (setAct(null), setSecret(""))} title={act ? t(secret ? "New key" : act.what === "rotate" ? "Rotate this key?" : "Revoke this key?") : ""}>
        {act && secret ? (
          <div>
            <p className="mb-3 text-sm text-muted">
              {act.k.name}: {t("put this new key where the old one was used.")}
            </p>
            <SecretBox secret={secret} />
            <div className="mt-5 flex justify-end">
              <button className="btn btn-primary !rounded-lg" onClick={() => (setAct(null), setSecret(""))}>
                {t("Done")}
              </button>
            </div>
          </div>
        ) : (
          act && (
            <div>
              <p className="font-semibold">{act.k.name}</p>
              <p className="font-mono text-xs text-faint">{act.k.prefix}…</p>
              <p className="mt-3 text-sm text-muted">{t(act.what === "rotate" ? "A new key is made with the same scopes. The old one stops working at once." : "It stops working at once and can't be turned back on.")}</p>
              <ConfirmButtons
                confirm={act.what === "rotate" ? "Rotate" : "Revoke"}
                icon={act.what === "rotate" ? RotateCw : ShieldOff}
                busy={busy}
                onCancel={() => setAct(null)}
                onConfirm={async () => {
                  setBusy(true);
                  try {
                    if (act.what === "rotate") {
                      const r = await api<{ secret: string }>(`/admin/api-keys/${act.k.id}/rotate`, { method: "POST" });
                      setSecret(r.secret);
                    } else {
                      await api(`/admin/api-keys/${act.k.id}`, { method: "DELETE" });
                      toast(`${act.k.name} ${t("revoked")}`, "warn");
                      setAct(null);
                    }
                    load();
                  } catch (e) {
                    toast(errorText(e), "err");
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </div>
          )
        )}
      </Modal>
    </div>
  );
}

/* ---------- services ---------- */
function Services() {
  const { t } = useT();
  const [items, setItems] = useState<Service[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api<Service[]>("/admin/settings/status")
      .then(setItems)
      .catch((e) => setErr(errorText(e, "Couldn't check the services.")));
  }, []);
  if (err) return <p className="text-sm text-rose">{err}</p>;
  if (!items) return <p className="py-10 text-center text-sm text-muted">{t("Checking…")}</p>;
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {groups.map((g) => (
        <Section key={g} title={g}>
          <ul className="divide-y divide-line">
            {items
              .filter((i) => i.group === g)
              .map((i) => {
                const s = svc[i.state];
                return (
                  <li key={i.id} className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5">
                    <span className="flex min-w-0 gap-3">
                      <s.icon size={17} className={`mt-0.5 shrink-0 ${i.state === "connected" ? "text-mint" : i.state === "not_set_up" ? "text-amber" : "text-faint"}`} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{t(i.name)}</span>
                        <span className="block text-xs text-faint">{t(i.detail)}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <Badge tone={s.tone}>{t(s.label)}</Badge>
                      {i.href && i.state !== "not_available" && (
                        <Link href={i.href} className="text-xs text-accent-ink hover:underline">
                          {t(i.state === "connected" ? "Settings" : "Set up")}
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
          </ul>
        </Section>
      ))}
      <p className="text-xs text-faint lg:col-span-2">
        <KeyRound size={12} className="mr-1 inline" />
        {t("Passwords and keys for these services are stored encrypted and never shown again after saving.")}
      </p>
    </div>
  );
}
