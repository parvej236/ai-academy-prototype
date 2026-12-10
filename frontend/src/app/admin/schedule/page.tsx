"use client";

import { useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, Pencil, Plus, Radio, Rocket, Trash2 } from "lucide-react";
import { Badge, Modal, PageHeader, cx } from "@/components/ui";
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
import { scheduleItems } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Item = (typeof scheduleItems)[number];
type Draft = { id?: string; title: string; type: string; day: string; start: string; len: string; who: string };

const days = ["Sun 23", "Mon 24", "Tue 25", "Wed 26", "Thu 27", "Fri 28", "Sat 29"];
const TODAY = 3;
const hours = Array.from({ length: 14 }, (_, i) => 8 + i); // 8:00–21:00
const types = ["Live", "Release", "Exam", "Internal"] as const;
const typeStyle: Record<string, string> = {
  Live: "border-rose/30 bg-rose/10 text-rose",
  Release: "border-accent/30 bg-accent/10 text-accent-ink",
  Exam: "border-amber/35 bg-amber/10 text-amber",
  Internal: "border-line bg-tint/5 text-muted",
};
const typeTone = { Live: "rose", Release: "accent", Exam: "amber", Internal: "neutral" } as const;
const ROW = 44;
const time = (h: number) => `${Math.floor(h)}:${h % 1 ? "30" : "00"}`;

export default function Schedule() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"week" | "list">("week");
  const [items, setItems] = useState<Item[]>(scheduleItems);
  const [shownTypes, setShownTypes] = useState<string[]>([...types]);
  const [q, setQ] = useState("");
  const [typeF, setTypeF] = useState("");
  const [dayF, setDayF] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<Item | null>(null);

  const listRows = items
    .filter((i) => (!q.trim() || `${i.title} ${i.who}`.toLowerCase().includes(q.trim().toLowerCase())) && (!typeF || i.type === typeF) && (!dayF || i.day === +dayF))
    .sort((a, b) => a.day - b.day || a.start - b.start);
  const paging = usePaging(listRows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const count = (ty: string) => items.filter((i) => i.type === ty).length;

  const openDraft = (i?: Item) => {
    setErrs({});
    setDraft(
      i
        ? { id: i.id, title: i.title, type: i.type, day: String(i.day), start: String(i.start), len: String(i.len), who: i.who }
        : { title: "", type: "Live", day: String(TODAY), start: "18", len: "1", who: "" },
    );
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const start = Number(draft.start);
    const len = Number(draft.len);
    const er: Record<string, string> = {};
    if (draft.title.trim().length < 3) er.title = t("Enter a title.");
    if (!(start >= 8 && start <= 21) || (start * 2) % 1) er.start = t("Pick a time between 8:00 and 21:00, on the hour or half hour.");
    if (!(len >= 0.5 && len <= 4)) er.len = t("Between 0.5 and 4 hours.");
    else if (start + len > 22) er.len = t("It would run past 22:00.");
    setErrs(er);
    if (Object.keys(er).length) return;
    const ev = { title: draft.title.trim(), type: draft.type, day: Number(draft.day), start, len, who: draft.who.trim() || t("Unassigned") };
    const clash = items.find((i) => i.id !== draft.id && i.day === ev.day && ev.start < i.start + i.len && i.start < ev.start + ev.len && i.type === ev.type);
    if (draft.id) setItems(items.map((i) => (i.id === draft.id ? { ...i, ...ev } : i)));
    else setItems([...items, { ...ev, id: "sc" + Date.now() }]);
    setDraft(null);
    toast(clash ? `${t("Saved. Note: overlaps with")} “${clash.title}”` : draft.id ? t("Saved") : t("Added to the master schedule"), clash ? "warn" : "ok");
  };

  return (
    <>
      <PageHeader
        title="Master schedule"
        sub="Live classes, course releases, exam windows and internal events in one calendar."
        actions={
          <button className={headerBtn} onClick={() => openDraft()}>
            <Plus size={16} strokeWidth={2.4} /> {t("Add event")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Live classes", value: n(count("Live")), icon: Radio },
          { label: "Course releases", value: n(count("Release")), icon: Rocket },
          { label: "Exam windows", value: n(count("Exam")), icon: ClipboardCheck },
          { label: "Internal events", value: n(count("Internal")), icon: CalendarClock },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "week", label: "Week" },
          { id: "list", label: "List", count: items.length },
        ]}
      />

      {tab === "week" ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button className="btn btn-glass btn-sm !h-9 !w-9 !rounded-lg !px-0" aria-label={t("Previous week")} onClick={() => toast(t("Only this week has sample events"), "warn")}>
                <ChevronLeft size={16} />
              </button>
              <span className="tnum text-sm font-semibold">23 – 29 Nov 2026</span>
              <button className="btn btn-glass btn-sm !h-9 !w-9 !rounded-lg !px-0" aria-label={t("Next week")} onClick={() => toast(t("Only this week has sample events"), "warn")}>
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("Show event types")}>
              {types.map((ty) => {
                const on = shownTypes.includes(ty);
                return (
                  <button
                    key={ty}
                    onClick={() => setShownTypes(on ? shownTypes.filter((x) => x !== ty) : [...shownTypes, ty])}
                    className={cx("h-8 rounded-md border px-3 text-xs font-semibold transition-colors", on ? typeStyle[ty] : "border-line bg-surface text-faint line-through")}
                    aria-pressed={on}
                  >
                    {t(ty)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* phones: agenda by day */}
          <div className="glass divide-y divide-line !rounded-none md:hidden">
            {days.map((dname, di) => {
              const dayItems = items.filter((i) => i.day === di && shownTypes.includes(i.type)).sort((a, b) => a.start - b.start);
              return (
                <section key={dname} className="p-4">
                  <h2 className={cx("text-sm font-semibold", di === TODAY && "text-accent-ink")}>
                    {dname}
                    {di === TODAY && ` (${t("today")})`}
                  </h2>
                  {dayItems.length === 0 ? (
                    <p className="mt-1 text-sm text-faint">{t("Nothing scheduled")}</p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {dayItems.map((i) => (
                        <li key={i.id}>
                          <button onClick={() => openDraft(i)} className={cx("flex w-full items-center gap-3 rounded-md border px-3 py-2.5 text-left text-sm", typeStyle[i.type])}>
                            <span className="tnum w-11 shrink-0 font-semibold">{time(i.start)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{i.title}</span>
                              <span className="block text-xs opacity-75">
                                {t(i.type)} · {i.who}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          {/* tablets and up: the week grid */}
          <div className="glass relative hidden overflow-x-auto !rounded-none md:block">
            <div className="grid min-w-[880px]" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
              <div className="border-b border-line" />
              {days.map((d, i) => (
                <div key={d} className={cx("border-b border-l border-line px-3 py-3 text-xs font-semibold", i === TODAY ? "bg-accent/[0.06] text-accent-ink" : "text-muted")}>
                  {d}
                  {i === TODAY && ` (${t("today")})`}
                </div>
              ))}
              <div className="relative">
                {hours.map((h) => (
                  <div key={h} className="tnum pr-2 pt-1 text-right text-[0.68rem] text-faint" style={{ height: ROW }}>
                    {h}:00
                  </div>
                ))}
              </div>
              {days.map((_, di) => (
                <div key={di} className={cx("relative border-l border-line", di === TODAY && "bg-accent/[0.03]")}>
                  {hours.map((h) => (
                    <div key={h} className="border-b border-line/60" style={{ height: ROW }} />
                  ))}
                  {items
                    .filter((i) => i.day === di && shownTypes.includes(i.type))
                    .map((i) => (
                      <button
                        key={i.id}
                        onClick={() => openDraft(i)}
                        className={cx("absolute inset-x-1 overflow-hidden rounded-md border px-2 py-1 text-left text-[0.72rem] leading-tight transition-shadow hover:shadow-md", typeStyle[i.type])}
                        style={{ top: (i.start - 8) * ROW + 2, height: Math.max(i.len * ROW - 4, 26) }}
                        title={`${i.title} (${i.who}). ${t("Click to edit")}`}
                      >
                        <span className="block font-semibold">{i.title}</span>
                        <span className="block opacity-75">{i.who}</span>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search events" placeholder="Title or owner" value={q} onChange={reset(setQ)} />
            <FilterSelect any="Any type" value={typeF} onChange={reset(setTypeF)} options={types.map((x) => [x, x] as const)} />
            <FilterSelect any="Any day" value={dayF} onChange={reset(setDayF)} options={days.map((d, i) => [String(i), d] as const)} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={listRows.length === 0} empty="No events match those filters.">
              {paging.rows.map((i) => (
                <li key={i.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold leading-snug">{i.title}</p>
                    <Badge tone={typeTone[i.type as keyof typeof typeTone]}>{t(i.type)}</Badge>
                  </div>
                  <p className="tnum mt-1 text-sm text-muted">
                    {days[i.day]} · {time(i.start)}–{time(i.start + i.len)} · {i.who}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={Pencil} label="Edit" onClick={() => openDraft(i)} />
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(i)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Event")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Type")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Day")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Time")}</th>
                  <th className="!pl-6">{t("Owner")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((i) => (
                  <tr key={i.id}>
                    <td className="font-medium">{i.title}</td>
                    <td className="whitespace-nowrap !pl-6">
                      <Badge tone={typeTone[i.type as keyof typeof typeTone]}>{t(i.type)}</Badge>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{days[i.day]}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">
                      {time(i.start)}–{time(i.start + i.len)}
                    </td>
                    <td className="!pl-6 text-muted">{i.who}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${i.title}`} onClick={() => openDraft(i)} />
                        <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${i.title}`} danger onClick={() => setToDelete(i)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {listRows.length === 0 && <EmptyRow cols={6} text="No events match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No events" />
          </ListPanel>
        </>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit event") : t("Add to schedule")}>
        {draft && (
          <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <RequiredNote />
            <Field label="Title" error={errs.title} wide required>
              <input className={inputCls} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Type" required>
              <select className={inputCls} value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
                {types.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Day" required>
              <select className={inputCls} value={draft.day} onChange={(e) => setDraft({ ...draft, day: e.target.value })}>
                {days.map((x, i) => (
                  <option key={x} value={i}>
                    {x}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Start" error={errs.start} required>
              <select className={inputCls} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })}>
                {hours.flatMap((h) => [h, h + 0.5]).map((h) => (
                  <option key={h} value={h}>
                    {time(h)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Length (hours)" error={errs.len} required>
              <input className={`${inputCls} tnum`} type="number" min={0.5} max={4} step={0.25} value={draft.len} onChange={(e) => setDraft({ ...draft, len: e.target.value })} />
            </Field>
            <Field label="Owner" wide>
              <input className={inputCls} value={draft.who} onChange={(e) => setDraft({ ...draft, who: e.target.value })} autoComplete="off" />
            </Field>
            <div className="mt-2 flex flex-wrap justify-end gap-2 sm:col-span-2">
              {draft.id && (
                <button
                  type="button"
                  className="btn btn-ghost mr-auto !rounded-lg text-rose hover:!bg-rose/10"
                  onClick={() => {
                    setToDelete(items.find((i) => i.id === draft.id) ?? null);
                    setDraft(null);
                  }}
                >
                  <Trash2 size={15} /> {t("Delete")}
                </button>
              )}
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{draft.id ? t("Save changes") : t("Add event")}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this event?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="tnum mt-1 text-sm text-muted">
              {days[toDelete.day]} · {time(toDelete.start)}–{time(toDelete.start + toDelete.len)} · {toDelete.who}
            </p>
            <ConfirmButtons
              confirm="Delete event"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setItems(items.filter((i) => i.id !== toDelete.id));
                toast(`${toDelete.title} ${t("deleted")}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
