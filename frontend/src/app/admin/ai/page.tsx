"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Bot, Gauge, Save, Timer, Users } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, Section, StatStrip, TableBox } from "@/components/admin-list";
import { BarChart } from "@/components/charts";
import { AiConnection } from "@/components/ai-connection";
import { api, errorText } from "@/lib/api";
import type { Page } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin → AI agents. Connection holds the Gemini key; each agent can be
   switched off or given its own model and creativity; usage shows every
   call, and the daily limit stops one person using up the quota. */

type Agent = { id: string; name: string; about: string; where: string; enabled: boolean; model: string; temperature: number; counts_toward_limit: boolean; calls_30d: number; failed_30d: number; median_ms: number | null; last_run_at: string | null };
type Agents = { agents: Agent[]; daily_limit: number; default_model: string; models: string[] };
type Run = { id: number; agent: string; agent_name: string; user_name: string | null; model: string; ok: boolean; ms: number; task: string; error: string | null; created_at: string };
type Usage = { calls_month: number; failed_month: number; median_ms: number | null; people_month: number; by_day: { day: string; calls: number; failed: number }[] };
type Tab = "connection" | "agents" | "usage";

const secs = (ms: number | null) => (ms === null ? "—" : ms >= 10000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const creativity = (v: number) => (v <= 0.25 ? "Strict and factual" : v <= 0.55 ? "Balanced" : "More varied wording");

export default function AiAgents() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("connection");
  const [data, setData] = useState<Agents | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api<Agents>("/admin/ai/agents")
      .then(setData)
      .catch((e) => setErr(errorText(e, "Couldn't load the AI agents.")));
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?tab= and fetch once on mount
    if (q === "agents" || q === "usage") setTab(q);
    load();
  }, [load]);
  const go = (v: Tab) => {
    setTab(v);
    window.history.replaceState(null, "", v === "connection" ? "/admin/ai" : `/admin/ai?tab=${v}`);
  };

  return (
    <>
      <PageHeader title="AI agents" sub="The Gemini connection, the assistants that use it, and how much they're used. Only course and lesson text is sent to the AI, never learners' personal details." />
      <ListTabs
        value={tab}
        onChange={go}
        tabs={[
          { id: "connection", label: "Connection" },
          { id: "agents", label: "Agents", count: data?.agents.length },
          { id: "usage", label: "Usage and limits" },
        ]}
      />
      {err && <p className="mb-3 rounded-lg border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}
      {tab === "connection" && (
        <div onBlur={load}>
          <AiConnection />
        </div>
      )}
      {tab === "agents" && (data ? <AgentList data={data} setData={setData} /> : !err && <p className="py-10 text-center text-sm text-muted">{t("Loading…")}</p>)}
      {tab === "usage" && <UsageTab data={data} setData={setData} />}
    </>
  );
}

/* ---------- agents ---------- */
function AgentList({ data, setData }: { data: Agents; setData: (d: Agents) => void }) {
  const { toast } = useStore();
  const { t, n } = useT();
  const [edit, setEdit] = useState<Agent | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (a: Agent, patch: Partial<Agent>) => {
    const next = { ...a, ...patch };
    setBusy(true);
    try {
      const out = await api<Agents>(`/admin/ai/agents/${a.id}`, { method: "PUT", body: { enabled: next.enabled, model: next.model, temperature: next.temperature } });
      setData(out);
      toast(`${t(a.name)}: ${t(patch.enabled === undefined ? "saved" : next.enabled ? "switched on" : "switched off")}`);
      return true;
    } catch (e) {
      toast(errorText(e), "err");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {data.agents.map((a) => (
          <section key={a.id} className={`flex flex-col rounded-lg border border-line bg-surface ${a.enabled ? "" : "opacity-75"}`}>
            <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div className="flex min-w-0 gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent-ink">
                  <Bot size={17} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-semibold">{t(a.name)}</h2>
                  <p className="text-xs text-faint">{t(a.where)}</p>
                </div>
              </div>
              <Switch on={a.enabled} onChange={(v) => save(a, { enabled: v })} label={`${t(a.name)}: ${t(a.enabled ? "On" : "Off")}`} />
            </header>
            <p className="flex-1 px-4 py-3 text-sm leading-relaxed text-muted sm:px-5">{t(a.about)}</p>
            <dl className="grid grid-cols-3 border-t border-line text-center text-xs">
              <div className="px-2 py-2.5">
                <dt className="text-faint">{t("Calls, 30 days")}</dt>
                <dd className="tnum mt-0.5 text-sm font-semibold">{n(a.calls_30d)}</dd>
              </div>
              <div className="border-x border-line px-2 py-2.5">
                <dt className="text-faint">{t("Failed")}</dt>
                <dd className={`tnum mt-0.5 text-sm font-semibold ${a.failed_30d ? "text-rose" : ""}`}>{n(a.failed_30d)}</dd>
              </div>
              <div className="px-2 py-2.5">
                <dt className="text-faint">{t("Typical time")}</dt>
                <dd className="tnum mt-0.5 text-sm font-semibold">{secs(a.median_ms)}</dd>
              </div>
            </dl>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2 px-4 py-2.5 text-xs text-muted sm:px-5">
              <span className="min-w-0 truncate">
                <span className="font-mono">{a.model || data.default_model}</span>
                {!a.model && <span className="text-faint"> ({t("default")})</span>} · {t(creativity(a.temperature))}
                {a.counts_toward_limit && <span className="text-faint"> · {t("daily limit applies")}</span>}
              </span>
              <button className="btn btn-glass btn-sm !rounded-lg" onClick={() => setEdit(a)}>
                {t("Settings")}
              </button>
            </footer>
          </section>
        ))}
      </div>
      <p className="mt-3 text-xs text-faint">{t("A switched-off agent tells people it's turned off; nothing is sent to the AI. Change the default model under Connection.")}</p>

      <Modal open={!!edit} onClose={() => !busy && setEdit(null)} title={edit ? `${t(edit.name)}: ${t("settings")}` : ""}>
        {edit && (
          <div className="space-y-4">
            <Field label="Model">
              <select className={inputCls} value={edit.model} onChange={(e) => setEdit({ ...edit, model: e.target.value })}>
                <option value="">
                  {t("Default")} ({data.default_model})
                </option>
                {data.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`${t("Creativity")}: ${edit.temperature.toFixed(1)}`} hint={t(creativity(edit.temperature))}>
              <input type="range" min={0} max={1} step={0.1} className="w-full accent-accent" value={edit.temperature} onChange={(e) => setEdit({ ...edit, temperature: Number(e.target.value) })} />
              <span className="mt-1 flex justify-between text-[0.7rem] text-faint">
                <span>{t("Strict")}</span>
                <span>{t("Varied")}</span>
              </span>
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn btn-ghost !rounded-lg" disabled={busy} onClick={() => setEdit(null)}>
                {t("Cancel")}
              </button>
              <button
                className="btn btn-primary !rounded-lg"
                disabled={busy}
                onClick={async () => {
                  const a = data.agents.find((x) => x.id === edit.id)!;
                  if (await save(a, { model: edit.model, temperature: edit.temperature })) setEdit(null);
                }}
              >
                <Save size={15} /> {busy ? t("Saving…") : t("Save")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------- usage and limits ---------- */
function UsageTab({ data, setData }: { data: Agents | null; setData: (d: Agents) => void }) {
  const { toast } = useStore();
  const { t, n } = useT();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [runs, setRuns] = useState<Page<Run> | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<Run | null>(null);

  useEffect(() => {
    api<Usage>("/admin/ai/usage")
      .then(setUsage)
      .catch(() => {});
  }, []);
  const load = useCallback(async () => {
    try {
      setErr("");
      setRuns(await api<Page<Run>>("/admin/ai/runs", { query: { agent, status, page, size } }));
    } catch (e) {
      setErr(errorText(e, "Couldn't load AI calls."));
    }
  }, [agent, status, page, size]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters change
    load();
  }, [load]);

  const value = limit ?? String(data?.daily_limit ?? "");
  const saveLimit = async () => {
    const v = Number(value);
    if (!Number.isInteger(v) || v < 0 || v > 10000) return toast(t("Use a whole number from 0 to 10000."), "err");
    setBusy(true);
    try {
      setData(await api<Agents>("/admin/ai/limits", { method: "PUT", body: { daily_limit: v } }));
      setLimit(null);
      toast(t("Daily limit saved"));
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  };
  const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <>
      <StatStrip
        items={[
          { label: "Calls this month", value: usage ? n(usage.calls_month) : "—", icon: Activity },
          { label: "Failed this month", value: usage ? n(usage.failed_month) : "—", icon: AlertTriangle, tone: usage?.failed_month ? "rose" : "mint" },
          { label: "Typical answer time", value: usage ? secs(usage.median_ms) : "—", icon: Timer },
          { label: "People using AI", value: usage ? n(usage.people_month) : "—", icon: Users },
        ]}
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="Calls per day" meta="Last 14 days">
          <div className="p-4">{usage && <BarChart data={usage.by_day.map((d) => ({ x: day(d.day), y: d.calls }))} label={t("Calls")} fmt={(v) => String(v)} />}</div>
        </Section>
        <Section title="Daily limit per person" meta="For the lesson assistant and tutor">
          <div className="space-y-3 p-4 sm:p-5">
            <Field label="AI requests per person per day" hint="0 means no limit. Lesson assistant and lesson tutor requests count; super admins aren't limited.">
              <input type="number" min={0} max={10000} className={`${inputCls} tnum`} value={value} onChange={(e) => setLimit(e.target.value)} />
            </Field>
            <button className="btn btn-primary btn-sm !rounded-lg" disabled={busy || limit === null || limit === String(data?.daily_limit)} onClick={saveLimit}>
              <Gauge size={14} /> {busy ? t("Saving…") : t("Save limit")}
            </button>
          </div>
        </Section>
      </div>

      <FilterBar cols="lg:grid-cols-[1fr_1fr_2fr]">
        <FilterSelect any="Every agent" value={agent} onChange={(v) => (setAgent(v), setPage(1))} options={(data?.agents ?? []).map((a) => [a.id, a.name] as const)} />
        <FilterSelect
          any="Any result"
          value={status}
          onChange={(v) => (setStatus(v), setPage(1))}
          options={[
            ["ok", "Worked"],
            ["failed", "Failed"],
          ]}
        />
      </FilterBar>
      {err && <p className="mb-3 text-sm text-rose">{err}</p>}
      <ListPanel>
        <MobileList isEmpty={!!runs && runs.items.length === 0} empty="No AI calls yet.">
          {runs?.items.map((r) => (
            <li key={r.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <button className="min-w-0 text-left" onClick={() => setOpen(r)}>
                  <p className="truncate font-semibold">{t(r.agent_name)}</p>
                  <p className="truncate text-xs text-faint">{r.task || "—"}</p>
                </button>
                <Badge tone={r.ok ? "mint" : "rose"} dot>
                  {t(r.ok ? "Worked" : "Failed")}
                </Badge>
              </div>
              <p className="tnum mt-1 text-xs text-muted">
                {fmtWhen(r.created_at)} · {r.user_name ?? t("System")} · {secs(r.ms)}
              </p>
            </li>
          ))}
          {!runs && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th className="w-px whitespace-nowrap">{t("Time")}</th>
              <th className="!pl-6">{t("Agent")}</th>
              <th className="!pl-6">{t("Task")}</th>
              <th className="!pl-6">{t("Who")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Took")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Result")}</th>
            </tr>
          </thead>
          <tbody>
            {runs?.items.map((r) => (
              <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                <td className="tnum whitespace-nowrap text-muted">{fmtWhen(r.created_at)}</td>
                <td className="!pl-6">
                  <span className="block font-medium">{t(r.agent_name)}</span>
                  <span className="block font-mono text-xs text-faint">{r.model}</span>
                </td>
                <td className="max-w-[320px] truncate !pl-6 text-muted">{r.task || "—"}</td>
                <td className="!pl-6">{r.user_name ?? t("System")}</td>
                <td className="tnum whitespace-nowrap !pl-6 text-right">{secs(r.ms)}</td>
                <td className="whitespace-nowrap !pl-6">
                  <Badge tone={r.ok ? "mint" : "rose"} dot>
                    {t(r.ok ? "Worked" : "Failed")}
                  </Badge>
                </td>
              </tr>
            ))}
            {runs && runs.items.length === 0 && <EmptyRow cols={6} text="No AI calls yet." />}
            {!runs && !err && <EmptyRow cols={6} text="Loading…" />}
          </tbody>
        </TableBox>
        {runs && <Pager total={runs.total} page={page} size={size} none="No AI calls" onPage={setPage} onSize={(v) => (setSize(v), setPage(1))} />}
      </ListPanel>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? t(open.agent_name) : ""}>
        {open && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-faint">{t("When")}</dt>
            <dd>{fmtWhen(open.created_at)}</dd>
            <dt className="text-faint">{t("Who")}</dt>
            <dd>{open.user_name ?? t("System")}</dd>
            <dt className="text-faint">{t("Model")}</dt>
            <dd className="font-mono">{open.model}</dd>
            <dt className="text-faint">{t("Took")}</dt>
            <dd className="tnum">{secs(open.ms)}</dd>
            <dt className="text-faint">{t("Task")}</dt>
            <dd className="break-words">{open.task || "—"}</dd>
            {open.error && (
              <>
                <dt className="text-faint">{t("Error")}</dt>
                <dd className="break-words text-rose">{open.error}</dd>
              </>
            )}
          </dl>
        )}
      </Modal>
    </>
  );
}
