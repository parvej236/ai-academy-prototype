"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, History, KeyRound, LockKeyhole, Save, ShieldCheck } from "lucide-react";
import { Badge, PageHeader, Switch } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, Section, StatStrip, TableBox } from "@/components/admin-list";
import { securityPolicies } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import { actionLabel, type AuditEntry, type Page } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Security() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"policies" | "audit">("policies");
  const [pol, setPol] = useState(securityPolicies);
  const [pw, setPw] = useState({ min: "8", expiry: "0", lockout: "5", session: "60" });
  const [dirty, setDirty] = useState(false);

  // audit log: real entries from the API, paged on the server
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [log, setLog] = useState<Page<AuditEntry> | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      setErr("");
      setLog(await api<Page<AuditEntry>>("/admin/users/audit-log", { query: { action, page, size } }));
    } catch (e) {
      setErr(errorText(e, "Couldn't load the audit log."));
    }
  }, [action, page, size]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the tab or filters change; state is set after the request resolves
    if (tab === "audit") load();
  }, [tab, load]);

  const on = pol.filter((p) => p.on).length;
  const tone = (a: string) => (a.includes("failed") || a.includes("closed") || a.includes("reuse") ? "rose" : a.startsWith("admin.") ? "accent" : "neutral");

  return (
    <>
      <PageHeader
        title="Security"
        sub="Policies that apply to every account on the academy, and the audit log of sign-ins and admin actions."
        actions={
          tab === "policies" && (
            <button
              className="btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]"
              disabled={!dirty}
              onClick={() => {
                setDirty(false);
                toast(t("Security policies saved and logged"));
              }}
            >
              <Save size={15} /> {t("Save policies")}
            </button>
          )
        }
      />

      <StatStrip
        items={[
          { label: "Policies switched on", value: `${n(on)}/${n(pol.length)}`, icon: ShieldCheck },
          { label: "Minimum password length", value: n(pw.min), icon: KeyRound },
          { label: "Lock after failed attempts", value: n(pw.lockout), icon: LockKeyhole },
          { label: "Sign out after (minutes)", value: n(pw.session), icon: Clock },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "policies", label: "Policies" },
          { id: "audit", label: "Audit log", count: log?.total },
        ]}
      />

      {tab === "policies" ? (
        <>
          {dirty && <p className="mb-3 border border-amber/30 bg-amber/[0.06] px-4 py-2.5 text-sm">{t("You have unsaved changes.")}</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Access policies">
              <ul className="divide-y divide-line">
                {pol.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm sm:px-5">
                    {t(p.label)}
                    <Switch
                      on={p.on}
                      onChange={(v) => {
                        setPol(pol.map((x) => (x.id === p.id ? { ...x, on: v } : x)));
                        setDirty(true);
                      }}
                      label={t(p.label)}
                    />
                  </li>
                ))}
              </ul>
            </Section>
            <Section title="Passwords and sessions">
              <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                {(
                  [
                    ["min", "Minimum password length", undefined],
                    ["lockout", "Lock account after failed attempts", undefined],
                    ["session", "Sign out after inactivity (minutes)", undefined],
                    ["expiry", "Force password change (days)", "0 means never."],
                  ] as const
                ).map(([k, label, hint]) => (
                  <Field key={k} label={label} hint={hint}>
                    <input
                      type="number"
                      min={0}
                      className={`${inputCls} tnum`}
                      value={pw[k]}
                      onChange={(e) => {
                        setPw({ ...pw, [k]: e.target.value });
                        setDirty(true);
                      }}
                    />
                  </Field>
                ))}
              </div>
            </Section>
          </div>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1fr_2fr]">
            <FilterSelect
              any="Every action"
              value={action}
              onChange={(v) => {
                setAction(v);
                setPage(1);
              }}
              options={[
                ["auth.", "Sign-ins and accounts"],
                ["auth.login_failed", "Failed sign-ins"],
                ["admin.", "Admin actions"],
                ["user.", "Profile and password changes"],
              ]}
            />
            <p className="col-span-2 self-center text-xs text-faint lg:col-span-1">
              <History size={13} className="mr-1 inline" />
              {t("Every admin and system action, newest first. Kept for 2 years.")}
            </p>
          </FilterBar>

          {err && <p className="mb-4 border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}

          <ListPanel>
            <MobileList isEmpty={!!log && log.items.length === 0} empty="Nothing logged yet.">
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
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{a.ip ?? "—"}</td>
                  </tr>
                ))}
                {log && log.items.length === 0 && <EmptyRow cols={4} text="Nothing logged yet." />}
                {!log && !err && <EmptyRow cols={4} text="Loading…" />}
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
      )}
    </>
  );
}
