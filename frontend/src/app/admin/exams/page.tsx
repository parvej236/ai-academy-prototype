"use client";

import { useState } from "react";
import { Check, ClipboardCheck, FilePen, Gavel, Lock, Plus, Rocket, Trash2, UserCheck } from "lucide-react";
import { Badge, Modal, PageHeader, StateBadge, cx } from "@/components/ui";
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
import { courses, exams as seed, getCourse, gradingQueue, questionBank, type Exam } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const kinds: Exam["kind"][] = ["Quiz", "Mock exam", "Final exam", "Case study", "Viva"];
const topics = ["Classification", "Valuation", "Customs Act", "Tax", "Procedures", "Origin"];
const gradings: Exam["grading"][] = ["Auto", "AI + review", "Manual"];
type Queued = (typeof gradingQueue)[number] & { final: number };

export default function AdminExams() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"exams" | "grading">("exams");
  const [list, setList] = useState<Exam[]>(seed);
  const [queue, setQueue] = useState<Queued[]>(gradingQueue.map((g) => ({ ...g, final: g.aiScore })));
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<Exam | null>(null);
  const blank = { title: "", kind: "Quiz" as Exam["kind"], course: courses[0].slug, minutes: "20", passMark: "60", attempts: "2", grading: "Auto" as Exam["grading"], mix: Object.fromEntries(topics.map((x) => [x, 2])) as Record<string, number> };
  const [d, setD] = useState(blank);

  const total = Object.values(d.mix).reduce((s, v) => s + v, 0);
  const available = (topic: string) => questionBank.filter((x) => x.topic === topic).length;
  const rows = list.filter((e) => (!q.trim() || `${e.title} ${getCourse(e.course)?.title ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) && (!kind || e.kind === kind) && (!status || e.status === status));
  const paging = usePaging(rows);
  const queuePage = usePaging(queue);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (d.title.trim().length < 3) er.title = t("Name the exam.");
    if (total < 1) er.mix = t("Pick at least one question.");
    if (!(Number(d.minutes) >= 5)) er.minutes = t("At least 5 minutes.");
    if (!(Number(d.passMark) >= 1 && Number(d.passMark) <= 100)) er.passMark = t("Between 1 and 100.");
    if (!(Number(d.attempts) >= 1)) er.attempts = t("At least 1.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setList([
      { id: `e-${crypto.randomUUID()}`, title: d.title.trim(), kind: d.kind, course: d.course, questions: total, minutes: Number(d.minutes), passMark: Number(d.passMark), attemptsAllowed: Number(d.attempts), status: "draft", grading: d.grading, topics: topics.filter((x) => d.mix[x] > 0) },
      ...list,
    ]);
    setOpen(false);
    toast(`“${d.title.trim()}” ${t("saved as draft with")} ${n(total)} ${t("questions per attempt")}`);
  };
  const setStatusOf = (e: Exam, s: Exam["status"]) => {
    setList(list.map((x) => (x.id === e.id ? { ...x, status: s } : x)));
    toast(s === "published" ? `${e.title} ${t("published")}` : `${e.title} ${t("closed")}`, s === "published" ? "ok" : "warn");
  };
  const setGrading = (e: Exam, g: string) => {
    setList(list.map((x) => (x.id === e.id ? { ...x, grading: g as Exam["grading"] } : x)));
    toast(`${t("Grading for")} ${e.title}: ${t(g)}`);
  };
  const resolve = (g: Queued) => {
    setQueue(queue.filter((x) => x.id !== g.id));
    toast(g.final === g.aiScore ? t("AI score confirmed") : `${t("Score changed from")} ${n(g.aiScore)} ${t("to")} ${n(g.final)} ${t("and logged")}`);
  };

  const gradingSelect = (e: Exam, wide?: boolean) => (
    <select className={wide ? "field !h-10 w-full !rounded-lg !text-sm" : "field !h-8 !w-36 !rounded-lg !text-xs"} value={e.grading} onChange={(ev) => setGrading(e, ev.target.value)} aria-label={`${t("Grading")}: ${e.title}`}>
      {gradings.map((g) => (
        <option key={g} value={g}>
          {t(g)}
        </option>
      ))}
    </select>
  );
  const publishAction = (e: Exam, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    return e.status === "draft" ? <A icon={Rocket} label="Publish" onClick={() => setStatusOf(e, "published")} /> : <A icon={Lock} label="Close" onClick={() => setStatusOf(e, "draft")} />;
  };
  const scoreInput = (g: Queued) => (
    <input
      type="number"
      min={0}
      max={100}
      className="field tnum !h-9 !w-20 !rounded-lg"
      value={g.final}
      onChange={(e) => setQueue(queue.map((x) => (x.id === g.id ? { ...x, final: Math.max(0, Math.min(100, +e.target.value || 0)) } : x)))}
      aria-label={`${t("Final score")}: ${g.student}`}
    />
  );

  return (
    <>
      <PageHeader
        title="Exams and grading"
        sub="Build quizzes, mocks, finals, case studies and viva boards, and control how they are marked."
        actions={
          <button
            className={headerBtn}
            onClick={() => {
              setD(blank);
              setErrs({});
              setOpen(true);
            }}
          >
            <Plus size={16} strokeWidth={2.4} /> {t("Build exam")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Exams", value: n(list.length), icon: ClipboardCheck },
          { label: "Published", value: n(list.filter((e) => e.status === "published").length), icon: Rocket },
          { label: "Drafts", value: n(list.filter((e) => e.status === "draft").length), icon: FilePen },
          { label: "Waiting for a marker", value: n(queue.length), icon: UserCheck, note: queue.length ? t("to review") : "", tone: "amber" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "exams", label: "Exams", count: list.length },
          { id: "grading", label: "Grading queue", count: queue.length },
        ]}
      />

      {tab === "exams" ? (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search exams" placeholder="Exam or course" value={q} onChange={reset(setQ)} />
            <FilterSelect any="Any type" value={kind} onChange={reset(setKind)} options={kinds.map((k) => [k, k] as const)} />
            <FilterSelect any="Any status" value={status} onChange={reset(setStatus)} options={[["published", "Published"], ["draft", "Draft"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={rows.length === 0} empty="No exams match those filters.">
              {paging.rows.map((e) => (
                <li key={e.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{e.title}</p>
                      <p className="text-xs text-faint">{getCourse(e.course)?.title}</p>
                    </div>
                    <StateBadge state={e.status} />
                  </div>
                  <p className="tnum mt-2 text-sm text-muted">
                    {t(e.kind)} · {n(e.questions)} {t("questions")} · {n(e.minutes)} {t("min")} · {t("pass")} {n(e.passMark)}%
                  </p>
                  <div className="mt-3">{gradingSelect(e, true)}</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {publishAction(e, true)}
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(e)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Exam")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Type")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Questions")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Time")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Pass mark")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Grading")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <span className="block font-medium">{e.title}</span>
                      <span className="block text-xs text-faint">{getCourse(e.course)?.title}</span>
                    </td>
                    <td className="!pl-6">
                      <Badge tone={e.kind === "Viva" ? "orchid" : "neutral"}>{t(e.kind)}</Badge>
                    </td>
                    <td className="tnum !pl-6 text-muted">{n(e.questions)}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">
                      {n(e.minutes)} {t("min")}
                    </td>
                    <td className="tnum !pl-6 text-muted">{n(e.passMark)}%</td>
                    <td className="!pl-6">{gradingSelect(e)}</td>
                    <td className="!pl-6">
                      <StateBadge state={e.status} />
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        {publishAction(e)}
                        <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${e.title}`} danger onClick={() => setToDelete(e)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow cols={8} text="No exams match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No exams" />
          </ListPanel>
        </>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{t("The Evaluation Engine routes answers here when its confidence is below 0.75.")}</p>
          <ListPanel>
            <MobileList isEmpty={queue.length === 0} empty="Queue is clear.">
              {queuePage.rows.map((g) => (
                <li key={g.id} className="p-4">
                  <p className="font-semibold">
                    {g.student} <span className="font-normal text-muted">· {g.exam}</span>
                  </p>
                  <p className="text-sm text-muted">{g.reason}</p>
                  <p className="tnum mt-1 text-xs text-faint">
                    {t("AI score")} {n(g.aiScore)} · {t("confidence")} {n(Math.round(g.confidence * 100))}%
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    {scoreInput(g)}
                    <button className="btn btn-primary !h-9 flex-1 !rounded-lg" onClick={() => resolve(g)}>
                      <Check size={15} /> {g.final === g.aiScore ? t("Confirm") : t("Override")}
                    </button>
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Learner and exam")}</th>
                  <th className="!pl-6">{t("Why it needs a marker")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("AI score")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Confidence")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Final score")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {queuePage.rows.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <span className="block font-medium">{g.student}</span>
                      <span className="block text-xs text-faint">{g.exam}</span>
                    </td>
                    <td className="!pl-6 text-muted">{g.reason}</td>
                    <td className="tnum !pl-6 text-muted">{n(g.aiScore)}</td>
                    <td className="tnum !pl-6 text-muted">{n(Math.round(g.confidence * 100))}%</td>
                    <td className="!pl-6">{scoreInput(g)}</td>
                    <td className="whitespace-nowrap text-right">
                      <button className={cx("btn btn-sm !h-8 !rounded-lg", g.final === g.aiScore ? "btn-glass" : "btn-primary")} onClick={() => resolve(g)}>
                        <Check size={14} /> {g.final === g.aiScore ? t("Confirm") : t("Override")}
                      </button>
                    </td>
                  </tr>
                ))}
                {queue.length === 0 && <EmptyRow cols={6} text="Queue is clear." />}
              </tbody>
            </TableBox>
            <Pager {...queuePage.pager} none="Queue is clear" />
          </ListPanel>
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("Exam builder")} wide>
        <form onSubmit={create} noValidate className="grid gap-4 sm:grid-cols-2">
          <RequiredNote />
          <Field label="Title" error={errs.title} wide required>
            <input className={inputCls} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder={t("e.g. Licensing mock paper 2")} autoComplete="off" />
          </Field>
          <Field label="Type" required>
            <select className={inputCls} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Exam["kind"] })}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Course" required>
            <select className={inputCls} value={d.course} onChange={(e) => setD({ ...d, course: e.target.value })}>
              {courses.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[0.8rem] font-medium">{t("Questions per attempt, drawn at random from the bank")}</legend>
            <div className="grid divide-y divide-line rounded-lg border border-line sm:grid-cols-2 sm:divide-y-0">
              {topics.map((x, i) => (
                <label key={x} className={cx("flex items-center justify-between gap-2 px-3 py-2 text-sm", i >= 2 && "sm:border-t sm:border-line", i % 2 === 1 && "sm:border-l sm:border-line")}>
                  <span>
                    {t(x)}
                    <span className="block text-[0.7rem] text-faint">
                      {n(available(x))} {t("in bank")}
                    </span>
                  </span>
                  <input type="number" min={0} max={available(x)} className="field tnum !h-8 !w-16 !rounded-lg" value={d.mix[x]} onChange={(e) => setD({ ...d, mix: { ...d.mix, [x]: Math.max(0, +e.target.value || 0) } })} aria-label={`${t(x)} ${t("questions")}`} />
                </label>
              ))}
            </div>
            <p className="tnum mt-1.5 text-sm">
              {t("Total")}: <span className="font-semibold">{n(total)}</span> {t("questions")}
            </p>
            {errs.mix && <span className="block text-xs text-rose">{errs.mix}</span>}
          </fieldset>
          <Field label="Minutes" error={errs.minutes} required>
            <input type="number" className={`${inputCls} tnum`} value={d.minutes} onChange={(e) => setD({ ...d, minutes: e.target.value })} />
          </Field>
          <Field label="Pass mark %" error={errs.passMark} required>
            <input type="number" className={`${inputCls} tnum`} value={d.passMark} onChange={(e) => setD({ ...d, passMark: e.target.value })} />
          </Field>
          <Field label="Attempts allowed" error={errs.attempts} required>
            <input type="number" className={`${inputCls} tnum`} value={d.attempts} onChange={(e) => setD({ ...d, attempts: e.target.value })} />
          </Field>
          <Field label="Grading" required>
            <select className={inputCls} value={d.grading} onChange={(e) => setD({ ...d, grading: e.target.value as Exam["grading"] })}>
              {gradings.map((g) => (
                <option key={g} value={g}>
                  {t(g)}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </button>
            <button className="btn btn-primary !rounded-lg">{t("Save as draft")}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this exam?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("Past results and certificates stay. Learners can no longer sit it. This can't be undone.")}</p>
            <ConfirmButtons
              confirm="Delete exam"
              icon={Gavel}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setList(list.filter((x) => x.id !== toDelete.id));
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
