"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, History, KeyRound, LogOut, MonitorSmartphone, Save, ShieldCheck, Timer } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, SearchField, Section, StatStrip, TableBox } from "@/components/admin-list";
import { api, ApiError, errorText } from "@/lib/api";
import { actionLabel, type AuditEntry, type Page } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin → Security. Every policy here is enforced by the server: password
   rules, lockouts, sign-in lifetime, device limit, staff login code and the
   admin IP allow-list. The audit log is read-only and can be exported. */

type Policy = {
  min_password_length: number;
  require_letters_and_numbers: boolean;
  max_failed_logins: number;
  lockout_minutes: number;
  session_days: number;
  max_devices: number;
  staff_login_code: boolean;
  admin_ip_allowlist: string[];
  your_ip: string | null;
  active_sessions: number;
  updated_at: string | null;
  updated_by: string | null;
};
type Form = { min_password_length: string; require_letters_and_numbers: boolean; max_failed_logins: string; lockout_minutes: string; session_days: string; max_devices: string; staff_login_code: boolean; allow: string };

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const toForm = (p: Policy): Form => ({
  min_password_length: String(p.min_password_length),
  require_letters_and_numbers: p.require_letters_and_numbers,
  max_failed_logins: String(p.max_failed_logins),
  lockout_minutes: String(p.lockout_minutes),
  session_days: String(p.session_days),
  max_devices: String(p.max_devices),
  staff_login_code: p.staff_login_code,
  allow: p.admin_ip_allowlist.join("\n"),
});
const numbers = [
  ["min_password_length", "Minimum password length", "8 to 64 characters.", 8, 64],
  ["max_failed_logins", "Wrong passwords before a lockout", "3 to 20 tries.", 3, 20],
  ["lockout_minutes", "Lockout length (minutes)", "How long a locked account waits.", 1, 1440],
  ["session_days", "Stay signed in for (days)", "Then they log in again. Applies to new sign-ins.", 1, 90],
  ["max_devices", "Devices per account", "0 means no limit. Over the limit, the oldest device is signed out.", 0, 10],
] as const;

export default function Security() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"policies" | "audit">("policies");
  const [pol, setPol] = useState<Policy | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [signOut, setSignOut] = useState(false);

  useEffect(() => {
    api<Policy>("/admin/security/policy")
      .then((p) => (setPol(p), setF(toForm(p))))
      .catch((e) => setErrs({ form: errorText(e, "Couldn't load the security policies.") }));
  }, []);

  const dirty = !!pol && !!f && JSON.stringify(toForm(pol)) !== JSON.stringify(f);

  const save = async () => {
    if (!f) return;
    const er: Record<string, string> = {};
    for (const [k, , , min, max] of numbers) {
      const v = Number(f[k]);
      if (!Number.isInteger(v) || v < min || v > max) er[k] = `${t("Between")} ${min} ${t("and")} ${max}.`;
    }
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const p = await api<Policy>("/admin/security/policy", {
        method: "PUT",
        body: {
          min_password_length: Number(f.min_password_length),
          require_letters_and_numbers: f.require_letters_and_numbers,
          max_failed_logins: Number(f.max_failed_logins),
          lockout_minutes: Number(f.lockout_minutes),
          session_days: Number(f.session_days),
          max_devices: Number(f.max_devices),
          staff_login_code: f.staff_login_code,
          admin_ip_allowlist: f.allow.split(/[\n,]/).map((x) => x.trim()).filter(Boolean),
        },
      });
      setPol(p);
      setF(toForm(p));
      toast(t("Security policies saved and logged"));
    } catch (e) {
      if (e instanceof ApiError) {
        const fe: Record<string, string> = { ...e.fields };
        if (fe.admin_ip_allowlist) fe.allow = fe.admin_ip_allowlist;
        setErrs(Object.keys(fe).length ? { ...fe, form: e.message } : { form: e.message });
      } else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => f && setF({ ...f, [k]: e.target.value });

  return (
    <>
      <PageHeader
        title="Security"
        sub="Policies that apply to every account, enforced by the server, and the audit log of sign-ins and admin actions."
        actions={
          tab === "policies" ? (
            <button className="btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]" disabled={!dirty || busy} onClick={save}>
              <Save size={15} /> {busy ? t("Saving…") : t("Save policies")}
            </button>
          ) : (
            <a href="/api/v1/admin/security/audit-log.csv" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]">
              <Download size={15} /> {t("Export CSV")}
            </a>
          )
        }
      />

      <StatStrip
        items={[
          { label: "Signed-in devices", value: pol ? n(pol.active_sessions) : "—", icon: MonitorSmartphone },
          { label: "Minimum password length", value: pol ? n(pol.min_password_length) : "—", icon: KeyRound },
          { label: "Stay signed in (days)", value: pol ? n(pol.session_days) : "—", icon: Timer },
          { label: "Staff login code", value: pol ? t(pol.staff_login_code ? "On" : "Off") : "—", icon: ShieldCheck, tone: pol?.staff_login_code ? "mint" : "amber" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "policies", label: "Policies" },
          { id: "audit", label: "Audit log" },
        ]}
      />

      {tab === "policies" ? (
        <>
          {errs.form && <p className="mb-3 rounded-lg border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{errs.form}</p>}
          {dirty && <p className="mb-3 rounded-lg border border-amber/30 bg-amber/[0.06] px-4 py-2.5 text-sm">{t("You have unsaved changes.")}</p>}
          {!f && !errs.form && <p className="py-10 text-center text-sm text-muted">{t("Loading…")}</p>}
          {f && pol && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Section title="Passwords and sign-in">
                <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                  {numbers.map(([k, label, hint, min, max]) => (
                    <Field key={k} label={label} hint={hint} error={errs[k]}>
                      <input type="number" min={min} max={max} className={`${inputCls} tnum`} value={f[k]} onChange={set(k)} />
                    </Field>
                  ))}
                </div>
                <ul className="divide-y divide-line border-t border-line">
                  <li className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm sm:px-5">
                    <span>
                      <span className="block font-medium">{t("Passwords need letters and numbers")}</span>
                      <span className="block text-xs text-faint">{t("Checked at sign-up, reset and password change.")}</span>
                    </span>
                    <Switch on={f.require_letters_and_numbers} onChange={(v) => setF({ ...f, require_letters_and_numbers: v })} label={t("Passwords need letters and numbers")} />
                  </li>
                  <li className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm sm:px-5">
                    <span>
                      <span className="block font-medium">{t("Emailed login code for staff")}</span>
                      <span className="block text-xs text-faint">{t("Anyone with an admin or mentor role also enters a 6-digit code sent to their email. Set up email first.")}</span>
                    </span>
                    <Switch on={f.staff_login_code} onChange={(v) => setF({ ...f, staff_login_code: v })} label={t("Emailed login code for staff")} />
                  </li>
                </ul>
              </Section>

              <div className="space-y-4">
                <Section title="Admin panel IP allow-list" meta="Leave empty to allow any address.">
                  <div className="p-4 sm:p-5">
                    <Field label="Allowed addresses" hint="One per line: a single address (203.0.113.7) or a range (203.0.113.0/24). The mentor panel isn't limited." error={errs.allow} wide>
                      <textarea className="field tnum !min-h-28 !rounded-lg !bg-surface py-2 font-mono text-[0.82rem]" value={f.allow} onChange={set("allow")} placeholder="203.0.113.0/24" spellCheck={false} />
                    </Field>
                    <p className="mt-2 text-xs text-muted">
                      {t("Your address now")}: <code className="tnum font-semibold text-text">{pol.your_ip ?? t("unknown")}</code>
                      {pol.your_ip && (
                        <button type="button" className="ml-2 text-accent-ink hover:underline" onClick={() => setF({ ...f, allow: [f.allow.trim(), pol.your_ip].filter(Boolean).join("\n") })}>
                          {t("Add it")}
                        </button>
                      )}
                    </p>
                  </div>
                </Section>

                <Section title="Sign everyone out" meta="After a leaked password or a policy change.">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                    <p className="text-sm text-muted">
                      {n(pol.active_sessions)} {t("signed-in devices. Everyone except you has to log in again.")}
                    </p>
                    <button className="btn btn-danger btn-sm !rounded-lg" onClick={() => setSignOut(true)}>
                      <LogOut size={14} /> {t("Sign everyone out")}
                    </button>
                  </div>
                </Section>

                {pol.updated_at && (
                  <p className="text-xs text-faint">
                    {t("Last changed")} {fmtWhen(pol.updated_at)}
                    {pol.updated_by && ` ${t("by")} ${pol.updated_by}`}
                  </p>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <AuditLog />
      )}

      <Modal open={signOut} onClose={() => !busy && setSignOut(false)} title={t("Sign everyone out?")}>
        <p className="text-sm leading-relaxed text-muted">{t("Every device on every account is signed out, except the one you're using. Nothing else changes.")}</p>
        <ConfirmButtons
          confirm="Sign everyone out"
          icon={LogOut}
          busy={busy}
          onCancel={() => setSignOut(false)}
          onConfirm={async () => {
            setBusy(true);
            try {
              const r = await api<{ message: string }>("/admin/security/sign-out-everyone", { method: "POST" });
              toast(r.message, "warn");
              setSignOut(false);
              const p = await api<Policy>("/admin/security/policy");
              setPol(p);
            } catch (e) {
              toast(errorText(e), "err");
            } finally {
              setBusy(false);
            }
          }}
        />
      </Modal>
    </>
  );
}

function AuditLog() {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [log, setLog] = useState<Page<AuditEntry> | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      setErr("");
      setLog(await api<Page<AuditEntry>>("/admin/audit-log", { query: { action, q, page, size } }));
    } catch (e) {
      setErr(errorText(e, "Couldn't load the audit log."));
    }
  }, [action, q, page, size]);
  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);

  const tone = (a: string) => (a.includes("locked") || a.includes("closed") || a.includes("reuse") || a.includes("revoked") || a.includes("deleted") || a.includes("refunded") ? "rose" : a.startsWith("admin.") ? "accent" : "neutral");
  const csv = `/api/v1/admin/security/audit-log.csv?${new URLSearchParams({ ...(action && { action }), ...(q && { q }) })}`;
  const detail = (d: Record<string, unknown>) => {
    const words = (k: string) => k.replace(/_/g, " ");
    const parts = Object.entries(d ?? {})
      .filter(([, v]) => v !== null && v !== "")
      .slice(0, 3)
      .map(([k, v]) => (v && typeof v === "object" ? `${words(k)}: ${(Array.isArray(v) ? v.map(String) : Object.keys(v).map(words)).join(", ") || "—"}` : `${words(k)}: ${v}`));
    return parts.join(" · ");
  };

  return (
    <>
      <FilterBar cols="lg:grid-cols-[1.4fr_1fr_auto]">
        <SearchField
          label="Search the log"
          placeholder="Person, action or target"
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
        />
        <FilterSelect
          any="Every action"
          value={action}
          onChange={(v) => {
            setAction(v);
            setPage(1);
          }}
          options={[
            ["auth.", "Sign-ins and accounts"],
            ["auth.locked", "Lockouts"],
            ["admin.", "Admin actions"],
            ["admin.security", "Security changes"],
            ["admin.payment", "Payments"],
            ["admin.subscription", "Subscriptions"],
            ["admin.role", "Roles"],
            ["admin.api_key", "API keys"],
            ["user.", "Profile and password changes"],
          ]}
        />
        <a href={csv} className="btn btn-glass !h-10 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]">
          <Download size={15} /> {t("Export these")}
        </a>
      </FilterBar>
      <p className="mb-3 text-xs text-faint">
        <History size={13} className="mr-1 inline" />
        {t("Every admin and system action, newest first. The log can't be edited or cleared.")}
      </p>

      {err && <p className="mb-4 rounded-lg border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}

      <ListPanel>
        <MobileList isEmpty={!!log && log.items.length === 0} empty="Nothing matches.">
          {log?.items.map((a) => (
            <li key={a.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold">{a.actor_name ?? t("System")}</p>
                <Badge tone={tone(a.action)}>{t(actionLabel(a.action))}</Badge>
              </div>
              <p className="tnum mt-1 text-xs text-faint">
                {fmtWhen(a.created_at)}
                {a.ip && ` · ${a.ip}`}
              </p>
              {detail(a.detail) && <p className="mt-1 truncate text-xs text-muted">{detail(a.detail)}</p>}
            </li>
          ))}
          {!log && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th className="w-px whitespace-nowrap">{t("Time")}</th>
              <th className="!pl-6">{t("Who")}</th>
              <th className="!pl-6">{t("Action")}</th>
              <th className="!pl-6">{t("Details")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("IP address")}</th>
            </tr>
          </thead>
          <tbody>
            {log?.items.map((a) => (
              <tr key={a.id}>
                <td className="tnum whitespace-nowrap text-muted">{fmtWhen(a.created_at)}</td>
                <td className="!pl-6 font-medium">{a.actor_name ?? t("System")}</td>
                <td className="!pl-6">
                  <Badge tone={tone(a.action)}>{t(actionLabel(a.action))}</Badge>
                </td>
                <td className="max-w-[340px] truncate !pl-6 text-xs text-muted">{detail(a.detail) || "—"}</td>
                <td className="tnum whitespace-nowrap !pl-6 text-muted">{a.ip ?? "—"}</td>
              </tr>
            ))}
            {log && log.items.length === 0 && <EmptyRow cols={5} text="Nothing matches." />}
            {!log && !err && <EmptyRow cols={5} text="Loading…" />}
          </tbody>
        </TableBox>
        {log && (
          <Pager
            total={log.total}
            page={page}
            size={size}
            none="Nothing logged yet"
            onPage={setPage}
            onSize={(v) => {
              setSize(v);
              setPage(1);
            }}
          />
        )}
      </ListPanel>
    </>
  );
}
