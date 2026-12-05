"use client";

import { useState } from "react";
import {
  Activity,
  AudioLines,
  Bot,
  ClipboardCheck,
  FlaskConical,
  Gauge,
  Save,
  Sparkles,
  Timer,
} from "lucide-react";
import { Badge, PageHeader, Switch, cx } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import {
  EmptyRow,
  ListPanel,
  ListTabs,
  MobileList,
  Section,
  StatStrip,
  TableBox,
} from "@/components/admin-list";
import { AiConnection } from "@/components/ai-connection";
import { agentRuns } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Agent = {
  id: string;
  name: string;
  role: string;
  icon: typeof Bot;
  model: string;
  temperature: number;
  threshold?: number;
  on: boolean;
  calls: string;
  p95: string;
};

const models = [
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "claude-sonnet-5-5",
  "claude-opus-5-5",
];
const flow = [
  "Learner answer",
  "Simulator Agent",
  "Examiner Agent",
  "Evaluation Engine",
  "Score + feedback",
  "Human review if confidence < 0.75",
];
const runTime = (ms: number) =>
  ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${(ms / 1000).toFixed(1)} s`;
const runTone = (s: string) =>
  s === "done" ? "mint" : s === "review" ? "amber" : "rose";

export default function AiAgents() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<
    "connection" | "agents" | "guardrails" | "runs"
  >("connection");
  const [dirty, setDirty] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([
    {
      id: "course",
      name: "Course writer",
      role: "Drafts whole courses (outline, lessons and quizzes) for an expert to review",
      icon: Sparkles,
      model: "gemini-2.5-pro",
      temperature: 0.5,
      on: true,
      calls: "214",
      p95: "38 s",
    },
    {
      id: "examiner",
      name: "Examiner Agent",
      role: "Generates question sets and runs viva follow-ups",
      icon: ClipboardCheck,
      model: "gemini-2.5-flash",
      temperature: 0.4,
      on: true,
      calls: "18.2k",
      p95: "4.1 s",
    },
    {
      id: "simulator",
      name: "Simulator Agent",
      role: "Plays officers and clients inside lab cases",
      icon: FlaskConical,
      model: "gemini-2.5-flash",
      temperature: 0.3,
      on: true,
      calls: "41.7k",
      p95: "2.8 s",
    },
    {
      id: "evaluation",
      name: "Evaluation Engine",
      role: "Scores answers against rubrics; routes low-confidence marks to humans",
      icon: Gauge,
      model: "gemini-2.5-pro",
      temperature: 0,
      threshold: 0.75,
      on: true,
      calls: "52.3k",
      p95: "1.9 s",
    },
    {
      id: "pipeline",
      name: "Lecture pipeline",
      role: "Transcribes live classes and videos, writes notes and slides",
      icon: AudioLines,
      model: "gemini-2.5-flash",
      temperature: 0.2,
      on: true,
      calls: "1.1k",
      p95: "5 min",
    },
  ]);
  const [guard, setGuard] = useState({
    grounded: true,
    pii: true,
    human: true,
    log: true,
  });
  const upd = (id: string, patch: Partial<Agent>) => {
    setAgents(agents.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setDirty(true);
  };

  return (
    <>
      <PageHeader
        title="AI agents"
        sub="The multi-agent framework behind course drafting, the lab, exams and lecture notes. Curriculum stays the academy's responsibility; every AI draft is reviewed before it's published."
        actions={
          tab !== "connection" &&
          tab !== "runs" && (
            <button
              className="btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]"
              disabled={!dirty}
              onClick={() => {
                setDirty(false);
                toast(
                  t(
                    "Agent configuration saved. New settings apply to the next run.",
                  ),
                );
              }}
            >
              <Save size={15} /> {t("Save configuration")}
            </button>
          )
        }
      />

      <StatStrip
        items={[
          {
            label: "Agents running",
            value: `${n(agents.filter((a) => a.on).length)}/${n(agents.length)}`,
            icon: Bot,
          },
          { label: "Calls this month", value: "114k", icon: Activity },
          {
            label: "Runs needing review",
            value: n(agentRuns.filter((r) => r.status === "review").length),
            icon: Gauge,
            tone: "amber",
          },
          { label: "Median latency", value: "2.4 s", icon: Timer },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "connection", label: "Connection" },
          { id: "agents", label: "Agents", count: agents.length },
          { id: "guardrails", label: "Guardrails" },
          { id: "runs", label: "Recent runs", count: agentRuns.length },
        ]}
      />

      {tab === "connection" && <AiConnection />}

      {tab === "agents" && (
        <>
          <div className="glass relative mb-4 overflow-x-auto !rounded-none p-4">
            <ol className="flex min-w-[760px] items-center gap-2 text-[0.8rem]">
              {flow.map((s, i) => (
                <li key={s} className="flex items-center gap-2">
                  <span
                    className={cx(
                      "rounded-md border px-2.5 py-1 font-medium",
                      i === 3
                        ? "border-accent bg-accent text-white"
                        : i === flow.length - 1
                          ? "border-amber/40 bg-amber/10 text-amber"
                          : "border-line bg-white",
                    )}
                  >
                    {t(s)}
                  </span>
                  {i < flow.length - 1 && (
                    <span className="h-px w-5 bg-tint/20" />
                  )}
                </li>
              ))}
            </ol>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {agents.map((a) => (
              <section
                key={a.id}
                className="glass relative overflow-hidden !rounded-none"
              >
                <div className="flex items-start gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent-ink">
                    <a.icon size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {t(a.name)}
                      <Badge tone={a.on ? "mint" : "neutral"} dot>
                        {t(a.on ? "Running" : "Paused")}
                      </Badge>
                    </p>
                    <p className="text-sm text-muted">{t(a.role)}</p>
                  </div>
                  <Switch
                    on={a.on}
                    onChange={(v) => {
                      upd(a.id, { on: v });
                      toast(
                        v
                          ? `${t(a.name)} ${t("resumed")}`
                          : `${t(a.name)} ${t("paused. Affected features will queue requests.")}`,
                        v ? "ok" : "warn",
                      );
                    }}
                    label={`${t(a.name)} ${t("running")}`}
                  />
                </div>
                <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                  <Field label="Model">
                    <select
                      className={inputCls}
                      value={a.model}
                      onChange={(e) => upd(a.id, { model: e.target.value })}
                    >
                      {models.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label={`${t("Temperature")}: ${a.temperature.toFixed(1)}`}
                  >
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={a.temperature}
                      onChange={(e) =>
                        upd(a.id, { temperature: +e.target.value })
                      }
                      className="mt-3 w-full accent-[var(--accent)]"
                    />
                  </Field>
                  {a.threshold !== undefined && (
                    <Field
                      label={`${t("Human review below confidence")}: ${a.threshold.toFixed(2)}`}
                      wide
                    >
                      <input
                        type="range"
                        min={0.5}
                        max={0.95}
                        step={0.05}
                        value={a.threshold}
                        onChange={(e) =>
                          upd(a.id, { threshold: +e.target.value })
                        }
                        className="w-full accent-[var(--accent)]"
                      />
                    </Field>
                  )}
                </div>
                <div className="flex gap-6 border-t border-line bg-[#faf9f7] px-4 py-2.5 text-xs text-faint sm:px-5">
                  <span>
                    {t("Calls this month")}{" "}
                    <span className="tnum font-semibold text-text">
                      {a.calls}
                    </span>
                  </span>
                  <span>
                    {t("p95 latency")}{" "}
                    <span className="tnum font-semibold text-text">
                      {a.p95}
                    </span>
                  </span>
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {tab === "guardrails" && (
        <Section
          title="Guardrails"
          meta="Apply to every agent"
          className="max-w-3xl"
        >
          <ul className="divide-y divide-line">
            {(
              [
                [
                  "grounded",
                  "Agents answer only from published course material and case documents",
                ],
                [
                  "pii",
                  "Strip names, phone numbers and BL numbers before sending to the model",
                ],
                [
                  "human",
                  "Final exams and AI-written courses always get a human check before release",
                ],
                ["log", "Keep full prompts and outputs for the scoring audit"],
              ] as const
            ).map(([k, label]) => (
              <li
                key={k}
                className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm sm:px-5"
              >
                {t(label)}
                <Switch
                  on={guard[k]}
                  onChange={(v) => {
                    setGuard({ ...guard, [k]: v });
                    setDirty(true);
                  }}
                  label={t(label)}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tab === "runs" && (
        <ListPanel>
          <MobileList isEmpty={agentRuns.length === 0} empty="No runs yet.">
            {agentRuns.map((r) => (
              <li key={r.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold">{t(r.agent)}</p>
                  <Badge tone={runTone(r.status)}>{t(r.status)}</Badge>
                </div>
                <p className="text-sm text-muted">{r.task}</p>
                <p className="tnum mt-1 text-xs text-faint">
                  {r.id} · {runTime(r.ms)}
                </p>
              </li>
            ))}
          </MobileList>
          <TableBox>
            <thead>
              <tr>
                <th className="w-px whitespace-nowrap">{t("Run")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Agent")}</th>
                <th className="!pl-6">{t("Task")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Time")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {agentRuns.map((r) => (
                <tr key={r.id}>
                  <td className="tnum whitespace-nowrap text-muted">{r.id}</td>
                  <td className="whitespace-nowrap !pl-6 font-medium">
                    {t(r.agent)}
                  </td>
                  <td className="!pl-6 text-muted">{r.task}</td>
                  <td className="tnum whitespace-nowrap !pl-6 text-muted">
                    {runTime(r.ms)}
                  </td>
                  <td className="!pl-6">
                    <Badge tone={runTone(r.status)}>{t(r.status)}</Badge>
                  </td>
                </tr>
              ))}
              {agentRuns.length === 0 && (
                <EmptyRow cols={5} text="No runs yet." />
              )}
            </tbody>
          </TableBox>
        </ListPanel>
      )}
    </>
  );
}
