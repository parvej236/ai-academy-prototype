"use client";

import { useState } from "react";
import { BellRing, CalendarClock, Check, Film, Loader2, Plus, Radio, Square, Trash2, Users } from "lucide-react";
import { Badge, Bar, Modal, PageHeader, Switch } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  ListTabs,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { courses, fmtDateTime, liveClasses as seed, type LiveClass } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Session = LiveClass & { pipeline?: number };
const steps = ["Recording saved", "Transcribed", "Lecture notes", "Slides", "Published"];
const statusName = { live: "Live", scheduled: "Scheduled", recorded: "Recorded" } as const;
const statusTone = { live: "rose", scheduled: "accent", recorded: "neutral" } as const;

// one row per course: its first video lesson
const videos = courses.slice(0, 8).flatMap((c, ci) =>
  c.modules[0].lessons
    .filter((x) => x.kind === "video")
    .slice(0, 1)
    .map((x) => ({ id: x.id, title: x.title, course: c.title, minutes: x.minutes, notesReady: !(ci === 0 && c.status !== "published"), streaming: c.status === "published" })),
);

export default function AdminLive() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [list, setList] = useState<Session[]>(seed.map((l) => ({ ...l, pipeline: l.status === "recorded" ? 5 : 0 })));
  const [tab, setTab] = useState<"sessions" | "video">("sessions");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [vq, setVq] = useState("");
  const [open, setOpen] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [toCancel, setToCancel] = useState<Session | null>(null);
  const blank = { title: "", expert: "", start: "2026-12-10T19:00", minutes: "60", course: courses[0].slug, notify: true, sms: true, record: true };
  const [d, setD] = useState(blank);

  const rows = list
    .filter((l) => (!q.trim() || `${l.title} ${l.expert}`.toLowerCase().includes(q.trim().toLowerCase())) && (!status || l.status === status))
    .sort((a, b) => (a.status === "live" ? -1 : b.status === "live" ? 1 : b.start.localeCompare(a.start)));
  const paging = usePaging(rows);
  const vrows = videos.filter((v) => !vq.trim() || `${v.title} ${v.course}`.toLowerCase().includes(vq.trim().toLowerCase()));
  const vpaging = usePaging(vrows);
  const count = (s: Session["status"]) => list.filter((l) => l.status === s).length;

  const schedule = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (d.title.trim().length < 5) er.title = t("Enter a title.");
    if (d.expert.trim().length < 3) er.expert = t("Enter the expert's name.");
    if (!(Number(d.minutes) >= 15 && Number(d.minutes) <= 240)) er.minutes = t("Between 15 and 240 minutes.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setList([{ id: "l" + Date.now(), title: d.title.trim(), expert: d.expert.trim(), expertTitle: "Subject-matter expert", start: new Date(d.start).toISOString(), minutes: Number(d.minutes), course: d.course, status: "scheduled", registered: 0, pipeline: 0 }, ...list]);
    setOpen(false);
    toast(d.notify ? t("Scheduled. All AI Academy users have been notified.") : t("Scheduled without notifications"));
  };

  const goLive = (l: Session) => {
    setList(list.map((x) => (x.id === l.id ? { ...x, status: "live" } : x)));
    toast(t("Class is live. Registered users notified."));
  };
  const end = (l: Session) => {
    setList(list.map((x) => (x.id === l.id ? { ...x, status: "recorded", pipeline: 1 } : x)));
    toast(t("Class ended. Recording sent to the AI pipeline."));
    // simulate the pipeline moving through its steps
    [2, 3, 4, 5].forEach((p, i) => setTimeout(() => setList((cur) => cur.map((x) => (x.id === l.id ? { ...x, pipeline: p } : x))), 1200 * (i + 1)));
  };
  const remind = () => toast(t("Reminder sent to registered users"));

  const recording = (l: Session) => {
    if (l.status !== "recorded") return <span className="text-faint">—</span>;
    const p = l.pipeline ?? 0;
    const done = p >= steps.length;
    return (
      <span className="block min-w-[150px]">
        <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted">
          {done ? <Check size={12} className="text-mint" /> : <Loader2 size={12} className="animate-spin text-accent-ink" />}
          {t(done ? "Published" : steps[p])}
          <span className="tnum ml-auto text-faint">
            {n(Math.min(p, steps.length))}/{n(steps.length)}
          </span>
        </span>
        <Bar value={(Math.min(p, steps.length) / steps.length) * 100} tone={done ? "mint" : "accent"} />
      </span>
    );
  };

  // the actions that fit each state
  const actions = (l: Session, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    if (l.status === "live") return [<A key="end" icon={Square} label="End class" danger onClick={() => end(l)} />];
    if (l.status === "scheduled")
      return [
        <A key="live" icon={Radio} label="Go live" onClick={() => goLive(l)} />,
        <A key="remind" icon={BellRing} label="Remind" onClick={remind} />,
        <A key="cancel" icon={Trash2} label="Cancel" danger onClick={() => setToCancel(l)} />,
      ];
    return [];
  };

  return (
    <>
      <PageHeader
        title="Live and video"
        sub="Schedule expert-led classes, run them, and track recordings through transcription, notes and slides."
        actions={
          <button
            className={headerBtn}
            onClick={() => {
              setD(blank);
              setErrs({});
              setOpen(true);
            }}
          >
            <Plus size={16} strokeWidth={2.4} /> {t("Schedule live class")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Live now", value: n(count("live")), icon: Radio, note: count("live") ? t("on air") : "", tone: "rose" },
          { label: "Scheduled", value: n(count("scheduled")), icon: CalendarClock },
          { label: "Recorded", value: n(count("recorded")), icon: Film },
          { label: "Registrations", value: n(list.reduce((s, l) => s + l.registered, 0).toLocaleString("en-IN")), icon: Users },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "sessions", label: "Sessions", count: list.length },
          { id: "video", label: "Video library", count: videos.length },
        ]}
      />

      {tab === "sessions" ? (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr]">
            <SearchField label="Search sessions" placeholder="Title or expert" value={q} onChange={(v) => (setQ(v), paging.reset())} />
            <FilterSelect any="Any status" value={status} onChange={(v) => (setStatus(v), paging.reset())} options={Object.entries(statusName)} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={rows.length === 0} empty="No sessions match those filters.">
              {paging.rows.map((l) => {
                const acts = actions(l, true);
                return (
                  <li key={l.id} className="p-4">
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone[l.status]} dot={l.status === "live"}>
                        {t(statusName[l.status])}
                      </Badge>
                      <span className="tnum text-xs text-faint">{fmtDateTime(l.start)}</span>
                    </div>
                    <p className="mt-2 font-semibold leading-snug">{l.title}</p>
                    <p className="tnum text-sm text-muted">
                      {l.expert} · {n(l.minutes)} {t("min")} · {n(l.registered.toLocaleString("en-IN"))} {t("registered")}
                    </p>
                    {l.status === "recorded" && <div className="mt-3">{recording(l)}</div>}
                    {acts.length > 0 && <div className={acts.length > 1 ? "mt-3 grid grid-cols-3 gap-2" : "mt-3 grid"}>{acts}</div>}
                  </li>
                );
              })}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Session")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Starts")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Registered")}</th>
                  <th className="w-[190px] !pl-6">{t("Recording")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <span className="block font-medium">{l.title}</span>
                      <span className="block text-xs text-faint">
                        {l.expert} · {n(l.minutes)} {t("min")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap !pl-6">
                      <Badge tone={statusTone[l.status]} dot={l.status === "live"}>
                        {t(statusName[l.status])}
                      </Badge>
                    </td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{fmtDateTime(l.start)}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{n(l.registered.toLocaleString("en-IN"))}</td>
                    <td className="!pl-6">{recording(l)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">{actions(l)}</span>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow cols={6} text="No sessions match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No sessions" />
          </ListPanel>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr]">
            <SearchField label="Search videos" placeholder="Video or course" value={vq} onChange={(v) => (setVq(v), vpaging.reset())} />
            <p className="col-span-2 self-center text-xs text-faint lg:col-span-1">{t("Every upload is transcribed and summarised on the same AI pipeline as live classes.")}</p>
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={vrows.length === 0} empty="No videos match.">
              {vpaging.rows.map((v) => (
                <li key={v.id} className="p-4">
                  <p className="font-semibold">{v.title}</p>
                  <p className="tnum text-sm text-muted">
                    {v.course} · {n(v.minutes)}:00
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="mint">{t("Transcript ready")}</Badge>
                    <Badge tone={v.notesReady ? "mint" : "amber"}>{t(v.notesReady ? "Notes ready" : "Notes processing")}</Badge>
                    <Badge tone={v.streaming ? "mint" : "neutral"} dot>
                      {t(v.streaming ? "Streaming" : "Hidden")}
                    </Badge>
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Video")}</th>
                  <th className="!pl-6">{t("Course")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Length")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Transcript")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Notes")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {vpaging.rows.map((v) => (
                  <tr key={v.id}>
                    <td className="font-medium">{v.title}</td>
                    <td className="!pl-6 text-muted">{v.course}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{n(v.minutes)}:00</td>
                    <td className="!pl-6">
                      <Badge tone="mint">{t("Ready")}</Badge>
                    </td>
                    <td className="!pl-6">
                      <Badge tone={v.notesReady ? "mint" : "amber"}>{t(v.notesReady ? "Ready" : "Processing")}</Badge>
                    </td>
                    <td className="!pl-6">
                      <Badge tone={v.streaming ? "mint" : "neutral"} dot>
                        {t(v.streaming ? "Streaming" : "Hidden")}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {vrows.length === 0 && <EmptyRow cols={6} text="No videos match." />}
              </tbody>
            </TableBox>
            <Pager {...vpaging.pager} none="No videos" />
          </ListPanel>
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("Schedule a live class")}>
        <form onSubmit={schedule} noValidate className="grid gap-4 sm:grid-cols-2">
          <RequiredNote />
          <Field label="Title" error={errs.title} wide required>
            <input className={inputCls} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Expert" error={errs.expert} required>
            <input className={inputCls} value={d.expert} onChange={(e) => setD({ ...d, expert: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Linked course" required>
            <select className={inputCls} value={d.course} onChange={(e) => setD({ ...d, course: e.target.value })}>
              {courses.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Starts" required>
            <input className={inputCls} type="datetime-local" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} />
          </Field>
          <Field label="Minutes" error={errs.minutes} required>
            <input className={`${inputCls} tnum`} type="number" min={15} max={240} value={d.minutes} onChange={(e) => setD({ ...d, minutes: e.target.value })} />
          </Field>
          <ul className="divide-y divide-line rounded-lg border border-line sm:col-span-2">
            {(
              [
                ["notify", "Notify all AI Academy users by email and in-app"],
                ["sms", "Send SMS reminder 15 minutes before"],
                ["record", "Record and generate transcript, notes and slides"],
              ] as const
            ).map(([k, label]) => (
              <li key={k} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                {t(label)}
                <Switch on={d[k]} onChange={(v) => setD({ ...d, [k]: v })} label={t(label)} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-faint sm:col-span-2">{t("Live access is limited to paid subscribers.")}</p>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </button>
            <button className="btn btn-primary !rounded-lg">{t("Schedule class")}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!toCancel} onClose={() => setToCancel(null)} title={t("Cancel this class?")}>
        {toCancel && (
          <div>
            <p className="font-semibold">{toCancel.title}</p>
            <p className="tnum mt-1 text-sm text-muted">
              {toCancel.expert} · {fmtDateTime(toCancel.start)}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {n(toCancel.registered.toLocaleString("en-IN"))} {t("registered users are told it's cancelled.")}
            </p>
            <ConfirmButtons
              confirm="Cancel class"
              cancel="Keep class"
              icon={Trash2}
              onCancel={() => setToCancel(null)}
              onConfirm={() => {
                setList(list.filter((x) => x.id !== toCancel.id));
                toast(`${toCancel.title} ${t("cancelled")}`, "warn");
                setToCancel(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
