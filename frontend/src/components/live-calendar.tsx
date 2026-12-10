"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { cx } from "@/components/ui";
import { addDays, bdParts, fmtDay, fmtMonth, fmtTime, minutesOf, nowBd, shortTime, todayBd, weekday, type LiveRow } from "@/lib/admin-live";
import { useT } from "@/lib/i18n";

/* The live-class calendar: a month grid and a week timeline, in Bangladesh
   time. Weeks start on Sunday; Friday and Saturday (the weekend) are shaded.
   Click a class to open it, or an empty day or time to schedule one there. */

export type CalView = "month" | "week";

const DAY_START = 7; // the week timeline runs 07:00 to 24:00
const DAY_END = 24;
const HOUR_PX = 48;

/** The first and last day shown for a view around `anchor`. */
export function calRange(view: CalView, anchor: string): { from: string; to: string } {
  if (view === "week") {
    const from = addDays(anchor, -weekday(anchor));
    return { from, to: addDays(from, 7) };
  }
  const first = `${anchor.slice(0, 7)}-01`;
  const from = addDays(first, -weekday(first));
  return { from, to: addDays(from, 42) };
}

export function calStep(view: CalView, anchor: string, dir: 1 | -1): string {
  if (view === "week") return addDays(anchor, 7 * dir);
  const [y, m] = anchor.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}

export function calTitle(view: CalView, anchor: string): string {
  if (view === "month") return fmtMonth(anchor);
  const { from } = calRange("week", anchor);
  return `${fmtDay(from, false)} – ${fmtDay(addDays(from, 6))}`;
}

const chipTone = (e: LiveRow) =>
  e.clash
    ? "border-rose/50 bg-rose/10 text-rose"
    : e.status === "live"
      ? "border-rose bg-rose text-white"
      : e.status === "recorded"
        ? "border-line bg-tint/[0.04] text-muted"
        : "border-accent/40 bg-accent/12 text-text";

const blockTone = (e: LiveRow) =>
  e.clash
    ? "border-rose bg-rose/12 text-rose"
    : e.status === "live"
      ? "border-rose bg-rose text-white"
      : e.status === "recorded"
        ? "border-faint/50 bg-surface-3 text-muted"
        : "border-accent bg-accent/15 text-text";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function LiveCalendar({
  view,
  anchor,
  events,
  loading,
  onOpen,
  onCreate,
  onDay,
}: {
  view: CalView;
  anchor: string;
  events: LiveRow[];
  loading?: boolean;
  onOpen: (e: LiveRow) => void;
  onCreate: (date: string, time: string) => void;
  onDay: (date: string) => void; // "+3 more": show that week
}) {
  const { t, n } = useT();
  const today = todayBd();
  const byDay = new Map<string, LiveRow[]>();
  for (const e of [...events].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const d = bdParts(e.starts_at).date;
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }

  if (view === "month") {
    const { from } = calRange("month", anchor);
    const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
    const month = anchor.slice(0, 7);
    return (
      <div className={cx("overflow-hidden rounded-xl border border-line bg-surface transition-opacity", loading && "opacity-60")}>
        <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-center text-[0.7rem] font-semibold uppercase tracking-wide text-faint">
          {DOW.map((d, i) => (
            <div key={d} className={cx("py-2", i >= 5 && "text-muted")}>
              {t(d)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const list = byDay.get(d) ?? [];
            const out = d.slice(0, 7) !== month;
            const past = d < today;
            const weekend = weekday(d) >= 5;
            return (
              <div
                key={d}
                onClick={() => !past && onCreate(d, "19:00")}
                className={cx(
                  "group relative min-h-24 border-line p-1.5 sm:min-h-28",
                  i % 7 !== 6 && "border-r",
                  i < 35 && "border-b",
                  weekend && "bg-tint/[0.025]",
                  out && "bg-tint/[0.04]",
                  !past && "cursor-pointer hover:bg-accent/[0.04]",
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cx(
                      "tnum flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold",
                      d === today ? "bg-accent text-on-accent" : out ? "text-faint" : "text-muted",
                    )}
                  >
                    {n(Number(d.slice(8)))}
                  </span>
                  {!past && <Plus size={13} className="text-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
                </div>
                {/* phones: dots; wider: chips */}
                <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                  {list.slice(0, 4).map((e) => (
                    <button
                      key={e.id}
                      onClick={(ev) => (ev.stopPropagation(), onOpen(e))}
                      className={cx("h-2 w-2 rounded-full", e.clash || e.status === "live" ? "bg-rose" : e.status === "recorded" ? "bg-faint" : "bg-accent")}
                      aria-label={e.title}
                    />
                  ))}
                </div>
                <div className="mt-1 hidden space-y-1 sm:block">
                  {list.slice(0, 3).map((e) => (
                    <button
                      key={e.id}
                      onClick={(ev) => (ev.stopPropagation(), onOpen(e))}
                      title={`${fmtTime(bdParts(e.starts_at).time)} · ${e.title} · ${e.expert}`}
                      className={cx("flex w-full items-center gap-1 truncate rounded border px-1.5 py-0.5 text-left text-[0.7rem] font-medium leading-tight transition-colors hover:brightness-95", chipTone(e))}
                    >
                      {e.status === "live" && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-white" />}
                      {e.clash && <AlertTriangle size={10} className="shrink-0" />}
                      <span className="tnum shrink-0 font-semibold">{shortTime(bdParts(e.starts_at).time)}</span>
                      <span className="truncate">{e.title}</span>
                    </button>
                  ))}
                  {list.length > 3 && (
                    <button onClick={(ev) => (ev.stopPropagation(), onDay(d))} className="px-1 text-[0.7rem] font-semibold text-accent-ink hover:underline">
                      +{n(list.length - 3)} {t("more")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return <WeekView anchor={anchor} byDay={byDay} loading={loading} onOpen={onOpen} onCreate={onCreate} />;
}

/* side-by-side lanes for classes that overlap within a day */
function lanes(list: LiveRow[]) {
  const out: { e: LiveRow; start: number; end: number; lane: number; of: number }[] = [];
  let group: typeof out = [];
  let groupEnd = -1;
  const flush = () => {
    const of = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, of }));
    group = [];
  };
  for (const e of list) {
    const start = minutesOf(bdParts(e.starts_at).time);
    const end = start + e.minutes;
    if (start >= groupEnd) {
      flush();
      groupEnd = -1;
    }
    const used = new Set(group.filter((g) => g.end > start).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    group.push({ e, start, end, lane, of: 1 });
    groupEnd = Math.max(groupEnd, end);
  }
  flush();
  return out;
}

function WeekView({ anchor, byDay, loading, onOpen, onCreate }: { anchor: string; byDay: Map<string, LiveRow[]>; loading?: boolean; onOpen: (e: LiveRow) => void; onCreate: (date: string, time: string) => void }) {
  const { t, n } = useT();
  const { from } = calRange("week", anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const today = todayBd();
  const [now, setNow] = useState(nowBd());
  useEffect(() => {
    const id = setInterval(() => setNow(nowBd()), 60_000);
    return () => clearInterval(id);
  }, []);
  const hours = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);
  const top = (min: number) => ((Math.max(DAY_START * 60, Math.min(min, DAY_END * 60)) - DAY_START * 60) / 60) * HOUR_PX;

  const create = (d: string, e: React.MouseEvent<HTMLDivElement>) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const min = DAY_START * 60 + Math.floor((y / HOUR_PX) * 2) * 30;
    const h = Math.min(23, Math.floor(min / 60));
    const time = `${String(h).padStart(2, "0")}:${min % 60 ? "30" : "00"}`;
    if (d < today || (d === today && time <= now.time)) return;
    onCreate(d, time);
  };

  return (
    <div className={cx("thin-scroll overflow-x-auto rounded-xl border border-line bg-surface transition-opacity", loading && "opacity-60")}>
      <div className="min-w-[720px]">
        <div className="grid grid-cols-[3.25rem_repeat(7,1fr)] border-b border-line bg-surface-2">
          <div />
          {days.map((d) => (
            <div key={d} className={cx("border-l border-line px-2 py-2 text-center", weekday(d) >= 5 && "bg-tint/[0.03]")}>
              <span className="block text-[0.7rem] font-semibold uppercase tracking-wide text-faint">{t(DOW[weekday(d)])}</span>
              <span className={cx("tnum mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold", d === today ? "bg-accent text-on-accent" : "text-text")}>{n(Number(d.slice(8)))}</span>
            </div>
          ))}
        </div>
        <div className="relative grid grid-cols-[3.25rem_repeat(7,1fr)]" style={{ height: (DAY_END - DAY_START) * HOUR_PX }}>
          {/* hour labels and lines */}
          <div className="relative">
            {hours.map((h) => (
              <span key={h} className="tnum absolute right-2 -translate-y-1/2 text-[0.65rem] text-faint" style={{ top: (h - DAY_START) * HOUR_PX }}>
                {h === DAY_START ? "" : shortTime(`${String(h).padStart(2, "0")}:00`).toUpperCase()}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const placed = lanes(byDay.get(d) ?? []);
            const isToday = d === today;
            return (
              <div key={d} onClick={(e) => create(d, e)} className={cx("relative cursor-pointer border-l border-line", weekday(d) >= 5 && "bg-tint/[0.025]", d < today && "cursor-default bg-tint/[0.03]")}>
                {hours.map((h) => (
                  <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ top: (h - DAY_START) * HOUR_PX }} />
                ))}
                {placed.map(({ e, start, end, lane, of }) => {
                  const y = top(start);
                  const h = Math.max(22, top(end) - y - 2);
                  return (
                    <button
                      key={e.id}
                      onClick={(ev) => (ev.stopPropagation(), onOpen(e))}
                      title={`${e.title} · ${e.expert}`}
                      className={cx("absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-left text-[0.7rem] leading-tight shadow-sm transition-[filter] hover:brightness-95", blockTone(e))}
                      style={{ top: y + 1, height: h, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}
                    >
                      <span className="flex items-center gap-1 font-semibold">
                        {e.clash && <AlertTriangle size={10} className="shrink-0" />}
                        <span className="truncate">{e.title}</span>
                      </span>
                      {h > 34 && (
                        <span className="tnum block truncate opacity-80">
                          {shortTime(bdParts(e.starts_at).time)}–{shortTime(bdParts(e.ends_at).time)} · {e.expert}
                        </span>
                      )}
                    </button>
                  );
                })}
                {isToday && minutesOf(now.time) >= DAY_START * 60 && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: top(minutesOf(now.time)) }}>
                    <span className="-ml-1 h-2 w-2 rounded-full bg-rose" />
                    <span className="h-px flex-1 bg-rose" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
