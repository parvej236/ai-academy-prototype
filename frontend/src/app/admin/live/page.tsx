"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, List, Pencil, Plus, Radio, Sparkles, Square, Trash2, Users } from "lucide-react";
import { Badge, Modal, PageHeader, cx } from "@/components/ui";
import { ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, RowAction, CardAction, SearchField, StatStrip, TableBox, headerBtn } from "@/components/admin-list";
import { LiveCalendar, calRange, calStep, calTitle, type CalView } from "@/components/live-calendar";
import { api, errorText } from "@/lib/api";
import { fmtLength, fmtWhen, statusName, statusTone, todayBd, bdParts, fmtTime, type LiveRow, type LiveStats } from "@/lib/admin-live";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin → Live classes: the timetable as a calendar (month or week) or a
   list. Schedule a class on its own page, by hand or by chatting with AI;
   clashes (an expert booked twice) are flagged in red everywhere. */

type Page<T> = { items: T[]; total: number; page: number; size: number };

export default function AdminLivePage() {
  return (
    <Suspense>
      <AdminLive />
    </Suspense>
  );
}

function AdminLive() {
  const { toast } = useStore();
  const { t, n } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") === "list" ? "list" : "calendar";
  const [view, setView] = useState<CalView>("month");
  const [anchor, setAnchor] = useState(todayBd());
  const [events, setEvents] = useState<LiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [open, setOpen] = useState<LiveRow | null>(null);
  const [toDelete, setToDelete] = useState<LiveRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0); // bump to reload

  // list state
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [when, setWhen] = useState("upcoming");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [rows, setRows] = useState<Page<LiveRow>>({ items: [], total: 0, page: 1, size: 10 });

  const reload = useCallback(() => setTick((x) => x + 1), []);

  useEffect(() => {
    api<LiveStats>("/admin/live/stats")
      .then(setStats)
      .catch(() => setStats(null));
  }, [tick]);

  useEffect(() => {
    if (tab !== "calendar") return;
    const { from, to } = calRange(view, anchor);
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the loading state for the new range
    setLoading(true);
    api<Page<LiveRow>>("/admin/live", { query: { from: `${from}T00:00:00+06:00`, to: `${to}T00:00:00+06:00`, size: 500 } })
      .then((r) => live && setEvents(r.items))
      .catch((e) => live && toast(errorText(e), "warn"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [tab, view, anchor, tick, toast]);

  useEffect(() => {
    if (tab !== "list") return;
    let live = true;
    const id = setTimeout(() => {
      api<Page<LiveRow>>("/admin/live", { query: { q: q.trim() || undefined, status: status || undefined, when: when || undefined, page, size } })
        .then((r) => live && setRows(r))
        .catch((e) => live && toast(errorText(e), "warn"));
    }, 200);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [tab, q, status, when, page, size, tick, toast]);

  const setTab = (v: "calendar" | "list") => router.replace(v === "list" ? "/admin/live?tab=list" : "/admin/live", { scroll: false });
  const create = (date?: string, time?: string) => router.push(date ? `/admin/live/new?date=${date}&time=${time ?? "19:00"}` : "/admin/live/new");

  const act = async (e: LiveRow, what: "start" | "end") => {
    setBusy(true);
    try {
      const r = await api<LiveRow>(`/admin/live/${e.id}/${what}`, { method: "POST" });
      toast(what === "start" ? t("The class is live") : t("Class ended"));
      setOpen((o) => (o?.id === r.id ? r : o));
      reload();
    } catch (err) {
      toast(errorText(err), "warn");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api(`/admin/live/${toDelete.id}`, { method: "DELETE" });
      toast(`${toDelete.title} ${t("deleted")}`, "warn");
      setToDelete(null);
      setOpen(null);
      reload();
    } catch (err) {
      toast(errorText(err), "warn");
    } finally {
      setBusy(false);
    }
  };

  const actions = (e: LiveRow, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    const out = [];
    if (e.status === "scheduled") out.push(<A key="live" icon={Radio} label="Go live" onClick={() => act(e, "start")} disabled={busy} />);
    if (e.status === "live") out.push(<A key="end" icon={Square} label="End" danger onClick={() => act(e, "end")} disabled={busy} />);
    if (e.status !== "recorded") out.push(<A key="edit" icon={Pencil} label="Edit" href={`/admin/live/${e.id}`} />);
    if (e.status !== "live") out.push(<A key="del" icon={Trash2} label="Delete" danger onClick={() => setToDelete(e)} />);
    return out;
  };

  const status_ = (e: LiveRow) => (
    <span className="inline-flex items-center gap-1.5">
      <Badge tone={statusTone[e.status]} dot={e.status === "live"}>
        {t(statusName[e.status])}
      </Badge>
      {e.clash && (
        <Badge tone="rose">
          <AlertTriangle size={11} /> {t("Clash")}
        </Badge>
      )}
    </span>
  );

  return (
    <>
      <PageHeader
        title="Live classes"
        sub="Every live class on one calendar. Schedule by hand or ask AI; clashes with an expert's other classes are caught before saving."
        actions={
          <>
            <Link href="/admin/live/new?ai=1" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]">
              <Sparkles size={15} /> {t("Ask AI to schedule")}
            </Link>
            <button className={headerBtn} onClick={() => create()}>
              <Plus size={16} strokeWidth={2.4} /> {t("Schedule class")}
            </button>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Live now", value: n(stats?.live ?? 0), icon: Radio, note: stats?.live ? t("on air") : "", tone: "rose" },
          { label: "Next 7 days", value: n(stats?.this_week ?? 0), icon: CalendarClock, note: stats ? `${n(stats.upcoming)} ${t("upcoming")}` : "" },
          { label: "Clashes", value: n(stats?.clashes ?? 0), icon: AlertTriangle, note: stats?.clashes ? t("need a new time") : t("none"), tone: stats?.clashes ? "rose" : "mint" },
          { label: "Registrations", value: n((stats?.registrations ?? 0).toLocaleString("en-IN")), icon: Users },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "calendar", label: "Calendar" },
          { id: "list", label: "List", count: tab === "list" ? rows.total : undefined },
        ]}
      />

      {tab === "calendar" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className="btn btn-glass !h-9 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => setAnchor(todayBd())}>
              {t("Today")}
            </button>
            <div className="flex">
              <button className="btn btn-ghost !h-9 !w-9 !rounded-lg !p-0" onClick={() => setAnchor(calStep(view, anchor, -1))} aria-label={t(view === "month" ? "Previous month" : "Previous week")}>
                <ChevronLeft size={18} />
              </button>
              <button className="btn btn-ghost !h-9 !w-9 !rounded-lg !p-0" onClick={() => setAnchor(calStep(view, anchor, 1))} aria-label={t(view === "month" ? "Next month" : "Next week")}>
                <ChevronRight size={18} />
              </button>
            </div>
            <h2 className="font-display text-lg font-semibold tracking-tight">{calTitle(view, anchor)}</h2>
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden items-center gap-3 text-xs text-muted md:flex">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> {t("Scheduled")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose" /> {t("Live or clash")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-faint" /> {t("Ended")}
                </span>
              </span>
              <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label={t("Calendar view")}>
                {(["month", "week"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    aria-pressed={view === v}
                    className={cx("h-8 rounded-md px-3 text-[0.8rem] font-semibold transition-colors", view === v ? "bg-ink text-white" : "text-muted hover:text-text")}
                  >
                    {t(v === "month" ? "Month" : "Week")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <LiveCalendar
            view={view}
            anchor={anchor}
            events={events}
            loading={loading}
            onOpen={setOpen}
            onCreate={create}
            onDay={(d) => {
              setAnchor(d);
              setView("week");
            }}
          />
          <p className="mt-2 text-xs text-faint">{t("All times are Bangladesh time. Click an empty day or time to schedule a class there.")}</p>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr_1fr]">
            <SearchField label="Search classes" placeholder="Title or expert" value={q} onChange={(v) => (setQ(v), setPage(1))} />
            <FilterSelect
              any="Any time"
              value={when}
              onChange={(v) => (setWhen(v), setPage(1))}
              options={[
                ["upcoming", "Upcoming"],
                ["past", "Past"],
              ]}
            />
            <FilterSelect any="Any status" value={status} onChange={(v) => (setStatus(v), setPage(1))} options={Object.entries(statusName)} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={rows.items.length === 0} empty="No classes match those filters.">
              {rows.items.map((e) => {
                const acts = actions(e, true);
                return (
                  <li key={e.id} className="p-4">
                    <div className="flex items-center gap-2">
                      {status_(e)}
                      <span className="tnum ml-auto text-xs text-faint">{fmtWhen(e.starts_at)}</span>
                    </div>
                    <button className="mt-2 block text-left font-semibold leading-snug hover:text-accent-ink" onClick={() => setOpen(e)}>
                      {e.title}
                    </button>
                    <p className="tnum text-sm text-muted">
                      {e.expert} · {t(fmtLength(e.minutes))} · {n(e.registered.toLocaleString("en-IN"))} {t("registered")}
                    </p>
                    {acts.length > 0 && <div className={cx("mt-3 grid gap-2", acts.length > 2 ? "grid-cols-3" : acts.length === 2 ? "grid-cols-2" : "")}>{acts}</div>}
                  </li>
                );
              })}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Class")}</th>
                  <th className="!pl-6">{t("Expert")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Starts")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Length")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Registered")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.items.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <button className="block text-left font-medium hover:text-accent-ink" onClick={() => setOpen(e)}>
                        {e.title}
                      </button>
                      {e.course_title && <span className="block text-xs text-faint">{e.course_title}</span>}
                    </td>
                    <td className="!pl-6">
                      <span className="block">{e.expert}</span>
                      {e.expert_title && <span className="block text-xs text-faint">{e.expert_title}</span>}
                    </td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{fmtWhen(e.starts_at)}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{t(fmtLength(e.minutes))}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{n(e.registered.toLocaleString("en-IN"))}</td>
                    <td className="whitespace-nowrap !pl-6">{status_(e)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">{actions(e)}</span>
                    </td>
                  </tr>
                ))}
                {rows.items.length === 0 && <EmptyRow cols={7} text="No classes match those filters." />}
              </tbody>
            </TableBox>
            <Pager total={rows.total} page={page} size={size} onPage={setPage} onSize={(s) => (setSize(s), setPage(1))} none="No classes" />
          </ListPanel>
        </>
      )}

      {/* one class, opened from the calendar or the list */}
      <Modal open={!!open} onClose={() => setOpen(null)} title={t("Live class")}>
        {open && (
          <div>
            <div className="flex flex-wrap items-center gap-2">{status_(open)}</div>
            <p className="mt-2 font-display text-lg font-semibold leading-snug">{open.title}</p>
            {open.description && <p className="mt-1 text-sm leading-relaxed text-muted">{open.description}</p>}
            <dl className="mt-4 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-faint">{t("When")}</dt>
              <dd className="tnum">
                {fmtWhen(open.starts_at)} – {fmtTime(bdParts(open.ends_at).time)} <span className="text-faint">({t(fmtLength(open.minutes))})</span>
              </dd>
              <dt className="text-faint">{t("Expert")}</dt>
              <dd>
                {open.expert}
                {open.expert_title && <span className="text-faint"> · {open.expert_title}</span>}
              </dd>
              {open.course_title && (
                <>
                  <dt className="text-faint">{t("Course")}</dt>
                  <dd>{open.course_title}</dd>
                </>
              )}
              <dt className="text-faint">{t("Registered")}</dt>
              <dd className="tnum">{n(open.registered.toLocaleString("en-IN"))}</dd>
              {open.meeting_url && (
                <>
                  <dt className="text-faint">{t("Meeting link")}</dt>
                  <dd className="min-w-0">
                    <a href={open.meeting_url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-accent-ink hover:underline">
                      <span className="truncate">{open.meeting_url}</span> <ExternalLink size={12} className="shrink-0" />
                    </a>
                  </dd>
                </>
              )}
            </dl>
            {open.clash && (
              <p className="mt-4 flex gap-2 rounded-lg border border-rose/30 bg-rose/[0.06] p-3 text-sm text-rose">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                {t("This expert is booked for another class at the same time. Edit it to pick a free time.")}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {open.status !== "live" && (
                <button className="btn btn-ghost !rounded-lg text-rose" onClick={() => setToDelete(open)}>
                  <Trash2 size={15} /> {t("Delete")}
                </button>
              )}
              {open.status === "scheduled" && (
                <button className="btn btn-glass !rounded-lg" disabled={busy} onClick={() => act(open, "start")}>
                  <Radio size={15} /> {t("Go live")}
                </button>
              )}
              {open.status === "live" && (
                <button className="btn btn-glass !rounded-lg text-rose" disabled={busy} onClick={() => act(open, "end")}>
                  <Square size={15} /> {t("End class")}
                </button>
              )}
              {open.status !== "recorded" && (
                <Link href={`/admin/live/${open.id}`} className="btn btn-primary !rounded-lg">
                  <Pencil size={15} /> {t("Edit")}
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this class?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="tnum mt-1 text-sm text-muted">
              {toDelete.expert} · {fmtWhen(toDelete.starts_at)}
            </p>
            {toDelete.status === "scheduled" && toDelete.registered > 0 && (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {n(toDelete.registered.toLocaleString("en-IN"))} {t("registered learners are told it's cancelled.")}
              </p>
            )}
            <ConfirmButtons confirm="Delete class" cancel="Keep class" icon={Trash2} busy={busy} onCancel={() => setToDelete(null)} onConfirm={remove} />
          </div>
        )}
      </Modal>
    </>
  );
}

export { CalendarDays, List }; // icons kept for the menu
