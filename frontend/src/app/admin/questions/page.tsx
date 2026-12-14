"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, Check, CheckCheck, ChevronDown, FileText, FolderInput, ListChecks, Loader2, Pencil, Plus, Sparkles, Upload, Trash2, Undo2, X } from "lucide-react";
import { Badge, Modal, PageHeader, cx } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import { CardAction, ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn } from "@/components/admin-list";
import { ApiError, errorText } from "@/lib/api";
import {
  bulkQuestions,
  createQuestion,
  deleteQuestion,
  generateQuestions,
  listQuestions,
  questionStats,
  updateQuestion,
  type BankPage,
  type BankQuestion,
  type BankStats,
  type GenerateInput,
  type QKind,
  type QLevel,
  type QuestionInput,
} from "@/lib/admin-questions";
import { useDepartments } from "@/lib/departments";
import { QuestionImport } from "@/components/question-import";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const LEVELS: [QLevel, string][] = [
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["hard", "Hard"],
];
const levelTone = { easy: "mint", medium: "amber", hard: "rose" } as const;
const KINDS: [QKind, string][] = [
  ["mcq", "Multiple choice"],
  ["written", "Written"],
];
const letter = (i: number) => String.fromCharCode(65 + i);
const MAX_OPTIONS = 6;

type Tab = "all" | "live" | "draft";
type Draft = QuestionInput & { id?: string };
type Dialog = { kind: "delete"; q: BankQuestion } | { kind: "bulk-delete" } | { kind: "move"; department_id: string; category: string } | null;

const blank = (department_id: string, category = ""): Draft => ({
  department_id,
  category,
  kind: "mcq",
  difficulty: "medium",
  text: "",
  options: ["", "", "", ""],
  answers: [],
  model_answer: "",
  marking_points: [""],
  word_limit: null,
  marks: 1,
  explanation: "",
  status: "live",
});

/* The question bank: MCQ and written questions, filed by department and
   category, that quizzes, mock papers and exams draw from. AI drafts stay
   out of the live pool until someone approves them. */
export default function QuestionBank() {
  const { toast } = useStore();
  const { t, n, lang } = useT();
  const { departments } = useDepartments();
  const deptName = useCallback((id: string) => {
    const d = departments.find((x) => x.id === id);
    return d ? (lang === "bn" ? d.nameBn : d.name) : id;
  }, [departments, lang]);
  const catsOf = (id: string) => departments.find((x) => x.id === id)?.categories ?? [];

  // filters
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [cat, setCat] = useState("");
  const [kind, setKind] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);

  const [data, setData] = useState<BankPage | null>(null);
  const [stats, setStats] = useState<BankStats | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null); // the row shown in full

  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [dlg, setDlg] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState<GenerateInput | null>(null);
  const [genOut, setGenOut] = useState<BankQuestion[] | null>(null);
  const [genSources, setGenSources] = useState<string[]>([]);
  const [genErr, setGenErr] = useState("");
  const [importing, setImporting] = useState(false);

  const filters = useMemo(
    () => ({ q: q.trim(), department: dept, category: cat, kind, difficulty: level, status: tab === "all" ? "" : tab, page, size }),
    [q, dept, cat, kind, level, tab, page, size],
  );

  const reload = useCallback(() => {
    listQuestions(filters).then(
      (r) => (setData(r), setLoadErr("")),
      (e) => setLoadErr(errorText(e)),
    );
    questionStats().then(setStats, () => {});
  }, [filters]);

  // fetch when the filters change; a short wait while typing in search
  useEffect(() => {
    const h = setTimeout(reload, filters.q ? 250 : 0);
    return () => clearTimeout(h);
  }, [reload, filters.q]);

  const first = <T,>(set: (v: T) => void) => (v: T) => (set(v), setPage(1), setSel(new Set()));
  const rows = data?.items ?? [];
  const allOn = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => {
    const x = new Set(s);
    if (x.has(id)) x.delete(id);
    else x.add(id);
    return x;
  });
  const toggleAll = () => setSel(allOn ? new Set() : new Set(rows.map((r) => r.id)));
  const selRows = rows.filter((r) => sel.has(r.id));
  const selDrafts = selRows.filter((r) => r.status === "draft").length;

  /* ---------- editing ---------- */
  const startAdd = () => {
    setErrs({});
    setDraft(blank(dept || departments[0]?.id || "", dept ? cat.replace(/^-$/, "") : ""));
  };
  const startEdit = (x: BankQuestion) => {
    setErrs({});
    setDraft({
      ...x,
      options: x.kind === "mcq" ? [...x.options] : ["", "", "", ""],
      marking_points: x.marking_points.length ? [...x.marking_points] : [""],
    });
  };
  const check = (d: Draft) => {
    const er: Record<string, string> = {};
    if (!d.department_id) er.department_id = t("Pick a department.");
    if (d.text.trim().length < 5) er.text = t("Write the question.");
    if (d.kind === "mcq") {
      const opts = d.options.map((o) => o.trim());
      if (opts.length < 2 || opts.some((o) => !o)) er.options = t("Fill in every option (at least two).");
      else if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) er.options = t("Each option must be different.");
      else if (!d.answers.length) er.options = t("Tick the right answer.");
    } else if (!d.model_answer.trim() && !d.marking_points.some((p) => p.trim())) {
      er.model_answer = t("Add a model answer or at least one marking point, so the answer can be marked.");
    }
    return er;
  };
  const save = async (again = false) => {
    if (!draft) return;
    const er = check(draft);
    setErrs(er);
    if (Object.keys(er).length) return;
    const body: QuestionInput = {
      department_id: draft.department_id,
      category: draft.category,
      kind: draft.kind,
      difficulty: draft.difficulty,
      text: draft.text,
      options: draft.kind === "mcq" ? draft.options : [],
      answers: draft.kind === "mcq" ? draft.answers : [],
      model_answer: draft.kind === "written" ? draft.model_answer : "",
      marking_points: draft.kind === "written" ? draft.marking_points.filter((p) => p.trim()) : [],
      word_limit: draft.kind === "written" ? draft.word_limit : null,
      marks: draft.marks,
      explanation: draft.explanation,
      status: draft.status,
    };
    setSaving(true);
    try {
      if (draft.id) await updateQuestion(draft.id, body);
      else await createQuestion(body);
      toast(draft.id ? t("Saved") : t("Question added to the bank"));
      // "save and add another" keeps the place, type and difficulty
      setDraft(again ? { ...blank(draft.department_id, draft.category), kind: draft.kind, difficulty: draft.difficulty, marks: draft.marks, status: draft.status } : null);
      setErrs({});
      reload();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrs(e.fields);
      else setErrs({ form: errorText(e) });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- actions ---------- */
  const run = async (p: Promise<unknown>, ok: string, tone?: "warn") => {
    setBusy(true);
    try {
      await p;
      toast(ok, tone);
      setSel(new Set());
      setDlg(null);
      reload();
    } catch (e) {
      toast(errorText(e), "warn");
    } finally {
      setBusy(false);
    }
  };
  const approve = (ids: string[]) => run(bulkQuestions("approve", ids), ids.length === 1 ? t("Approved and added to the live pool") : `${n(ids.length)} ${t("questions approved")}`);
  const toDraft = (ids: string[]) => run(bulkQuestions("draft", ids), t("Moved back to drafts"));

  const startGen = () => {
    setGenOut(null);
    setGenErr("");
    setGen({ department_id: dept || departments[0]?.id || "", category: cat.replace(/^-$/, ""), kind: "mcq", difficulty: "medium", count: 5, focus: "", lang: lang === "bn" ? "bn" : "en" });
  };
  const runGen = async () => {
    if (!gen) return;
    setBusy(true);
    setGenErr("");
    try {
      const r = await generateQuestions(gen);
      setGenOut(r.items);
      setGenSources(r.sources);
      reload();
    } catch (e) {
      setGenErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /* ---------- pieces ---------- */
  const place = (x: BankQuestion) => (
    <>
      {deptName(x.department_id)}
      {x.category && <span className="text-faint"> · {x.category}</span>}
    </>
  );
  const kindBadge = (x: BankQuestion) =>
    x.kind === "mcq" ? (
      <Badge tone="accent">{x.answers.length > 1 ? t("MCQ · several answers") : t("MCQ")}</Badge>
    ) : (
      <Badge tone="orchid">{t("Written")}</Badge>
    );
  const stateBadge = (x: BankQuestion) => (x.status === "draft" ? <Badge tone="amber">{x.source === "ai" ? t("AI draft") : t("Draft")}</Badge> : <Badge tone="mint">{t("Live")}</Badge>);
  const answerLine = (x: BankQuestion) =>
    x.kind === "mcq" ? x.answers.map((a) => `${letter(a)}. ${x.options[a]}`).join(" · ") : x.model_answer || x.marking_points.join(" · ");

  /* the whole question: options with the right ones ticked, or the marking guide */
  const full = (x: BankQuestion) => (
    <div className="space-y-3 text-sm">
      <p className="whitespace-pre-wrap font-medium leading-relaxed">{x.text}</p>
      {x.kind === "mcq" ? (
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {x.options.map((o, i) => {
            const right = x.answers.includes(i);
            return (
              <li key={i} className={cx("flex items-start gap-2 rounded-lg border px-3 py-2", right ? "border-mint/50 bg-mint/[0.07]" : "border-line")}>
                <span className={cx("tnum w-4 shrink-0 font-semibold", right ? "text-mint" : "text-faint")}>{letter(i)}</span>
                <span className="min-w-0 flex-1">{o}</span>
                {right && <Check size={15} className="mt-0.5 shrink-0 text-mint" aria-label={t("Right answer")} />}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="space-y-2 rounded-lg border border-line p-3">
          {x.model_answer && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">{t("Model answer")}</p>
              <p className="mt-1 whitespace-pre-wrap leading-relaxed">{x.model_answer}</p>
            </div>
          )}
          {x.marking_points.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">{t("Marking points")}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {x.marking_points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {x.word_limit && (
            <p className="text-xs text-muted">
              {t("Word limit")}: {n(x.word_limit)}
            </p>
          )}
        </div>
      )}
      {x.explanation && (
        <p className="leading-relaxed text-muted">
          <span className="font-semibold text-text">{t("Explanation")}:</span> {x.explanation}
        </p>
      )}
      <p className="text-xs text-faint">
        {x.source === "ai" ? t("Written by AI") : x.author ? `${t("Added by")} ${x.author}` : ""}
      </p>
    </div>
  );

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "all", label: "All questions", count: stats?.total },
    { id: "live", label: "Live", count: stats?.live },
    { id: "draft", label: "Drafts", count: stats?.drafts },
  ];
  const deptOptions = departments.map((d) => [d.id, lang === "bn" ? d.nameBn : d.name] as const);
  const catOptions: (readonly [string, string])[] = dept ? [["-", t("No category")], ...catsOf(dept).map((c) => [c, c] as const)] : [];

  return (
    <>
      <PageHeader
        title="Question bank"
        sub="Multiple-choice and written questions by department and category. Quizzes, mock papers and exams draw from the live pool; drafts wait for approval."
        actions={
          <>
            <button className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={startGen}>
              <Sparkles size={15} className="text-orchid" /> {t("Generate with AI")}
            </button>
            <button className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => setImporting(true)}>
              <Upload size={15} /> {t("Bulk add")}
            </button>
            <button className={headerBtn} onClick={startAdd}>
              <Plus size={16} strokeWidth={2.4} /> {t("Add question")}
            </button>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Questions", value: stats ? n(stats.total) : "–", icon: ListChecks },
          { label: "In the live pool", value: stats ? n(stats.live) : "–", icon: BadgeCheck },
          { label: "Drafts", value: stats ? n(stats.drafts) : "–", icon: Sparkles, note: stats?.drafts ? t("to approve") : "", tone: "amber" },
          { label: "Written", value: stats ? n(stats.written) : "–", icon: FileText, note: stats ? `${n(stats.mcq)} ${t("MCQ")}` : "" },
        ]}
      />

      <ListTabs tabs={tabs} value={tab} onChange={first(setTab)} />

      <FilterBar cols="lg:grid-cols-[1.5fr_repeat(4,1fr)]">
        <SearchField label="Search questions" placeholder="Search question, answer or explanation" value={q} onChange={first(setQ)} />
        <FilterSelect any="Any department" value={dept} onChange={(v) => (first(setDept)(v), setCat(""))} options={deptOptions} />
        {dept ? (
          <FilterSelect any="Any category" value={cat} onChange={first(setCat)} options={catOptions} />
        ) : (
          <select className="field !rounded-lg" disabled aria-label={t("Any category")}>
            <option>{t("Pick a department first")}</option>
          </select>
        )}
        <FilterSelect any="Any type" value={kind} onChange={first(setKind)} options={KINDS} />
        <FilterSelect any="Any difficulty" value={level} onChange={first(setLevel)} options={LEVELS} />
      </FilterBar>

      {/* selection bar */}
      {sel.size > 0 && (
        <div className="glass mb-3 flex flex-wrap items-center gap-2 !rounded-xl px-3 py-2">
          <button className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-tint/[0.06]" onClick={() => setSel(new Set())} aria-label={t("Clear selection")}>
            <X size={16} />
          </button>
          <span className="mr-auto text-sm font-semibold">
            {n(sel.size)} {t("selected")}
          </span>
          {selDrafts > 0 && (
            <button className="btn btn-primary btn-sm !rounded-lg" disabled={busy} onClick={() => approve(selRows.filter((r) => r.status === "draft").map((r) => r.id))}>
              <CheckCheck size={15} /> {t("Approve")} {selDrafts !== sel.size && `(${n(selDrafts)})`}
            </button>
          )}
          {selDrafts < sel.size && (
            <button className="btn btn-ghost btn-sm !rounded-lg" disabled={busy} onClick={() => toDraft(selRows.filter((r) => r.status === "live").map((r) => r.id))}>
              <Undo2 size={15} /> {t("Back to draft")}
            </button>
          )}
          <button className="btn btn-ghost btn-sm !rounded-lg" disabled={busy} onClick={() => setDlg({ kind: "move", department_id: selRows[0]?.department_id ?? dept, category: "" })}>
            <FolderInput size={15} /> {t("Move")}
          </button>
          <button className="btn btn-ghost btn-sm !rounded-lg text-rose" disabled={busy} onClick={() => setDlg({ kind: "bulk-delete" })}>
            <Trash2 size={15} /> {t("Delete")}
          </button>
        </div>
      )}

      {loadErr && <p className="mb-3 rounded-lg border border-rose/40 bg-rose/[0.06] px-3 py-2 text-sm text-rose">{loadErr}</p>}

      <ListPanel>
        <MobileList isEmpty={!!data && rows.length === 0} empty="No questions match those filters.">
          {rows.map((x) => (
            <li key={x.id} className={cx("p-4", sel.has(x.id) && "bg-accent/[0.06]")}>
              <div className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]" checked={sel.has(x.id)} onChange={() => toggle(x.id)} aria-label={t("Select")} />
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id}>
                  <p className={cx("font-semibold leading-snug", open !== x.id && "line-clamp-3")}>{x.text}</p>
                  <p className="mt-1 text-xs text-muted">{place(x)}</p>
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-7">
                {kindBadge(x)}
                <Badge tone={levelTone[x.difficulty]}>{t(LEVELS.find((l) => l[0] === x.difficulty)![1])}</Badge>
                <Badge>
                  {n(x.marks)} {t(x.marks === 1 ? "mark" : "marks")}
                </Badge>
                {stateBadge(x)}
              </div>
              {open === x.id && <div className="mt-3 pl-7">{full(x)}</div>}
              <div className={cx("mt-3 grid gap-2", x.status === "draft" ? "grid-cols-3" : "grid-cols-2")}>
                {x.status === "draft" && <CardAction icon={CheckCheck} label="Approve" onClick={() => approve([x.id])} />}
                <CardAction icon={Pencil} label="Edit" onClick={() => startEdit(x)} />
                <CardAction icon={Trash2} label="Delete" danger onClick={() => setDlg({ kind: "delete", q: x })} />
              </div>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th className="w-px">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={allOn} onChange={toggleAll} aria-label={t("Select all on this page")} />
              </th>
              <th>{t("Question")}</th>
              <th className="!pl-6">{t("Department")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Type")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Difficulty")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Marks")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("State")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const on = open === x.id;
              return (
                <Fragment key={x.id}>
                  <tr className={cx(sel.has(x.id) && "bg-accent/[0.06]")}>
                    <td>
                      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={sel.has(x.id)} onChange={() => toggle(x.id)} aria-label={t("Select")} />
                    </td>
                    <td className="max-w-md">
                      <button className="group flex w-full items-start gap-2 text-left" onClick={() => setOpen(on ? null : x.id)} aria-expanded={on}>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 font-medium leading-snug group-hover:text-accent-ink">{x.text}</span>
                          <span className="mt-0.5 line-clamp-1 text-xs text-muted">{answerLine(x)}</span>
                        </span>
                        <ChevronDown size={15} className={cx("mt-1 shrink-0 text-faint transition-transform", on && "rotate-180")} />
                      </button>
                    </td>
                    <td className="max-w-52 !pl-6 text-sm">{place(x)}</td>
                    <td className="!pl-6">{kindBadge(x)}</td>
                    <td className="!pl-6">
                      <Badge tone={levelTone[x.difficulty]}>{t(LEVELS.find((l) => l[0] === x.difficulty)![1])}</Badge>
                    </td>
                    <td className="tnum !pl-6 text-right">{n(x.marks)}</td>
                    <td className="!pl-6">{stateBadge(x)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        {x.status === "draft" && <RowAction icon={CheckCheck} label="Approve" onClick={() => approve([x.id])} />}
                        <RowAction icon={Pencil} label="Edit" onClick={() => startEdit(x)} />
                        <RowAction icon={Trash2} label="Delete" danger onClick={() => setDlg({ kind: "delete", q: x })} />
                      </span>
                    </td>
                  </tr>
                  {on && (
                    <tr className="bg-tint/[0.02]">
                      <td />
                      <td colSpan={7} className="!pb-5">
                        {full(x)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {data && rows.length === 0 && <EmptyRow cols={8} text={stats?.total ? "No questions match those filters." : "No questions yet. Add one, or generate drafts with AI."} />}
            {!data && !loadErr && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-muted">
                  <Loader2 size={18} className="mx-auto animate-spin" />
                </td>
              </tr>
            )}
          </tbody>
        </TableBox>
        <Pager total={data?.total ?? 0} page={page} size={size} onPage={setPage} onSize={(s) => (setSize(s), setPage(1))} none="No questions" />
      </ListPanel>

      {/* add or edit */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit question") : t("Add question")} wide>
        {draft && (
          <form
            noValidate
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <RequiredNote />
            {/* type */}
            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Question type")}</span>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Question type")}>
                {KINDS.map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={draft.kind === k}
                    onClick={() => setDraft({ ...draft, kind: k, marks: draft.marks === (k === "mcq" ? 5 : 1) ? (k === "mcq" ? 1 : 5) : draft.marks })}
                    className={cx(
                      "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                      draft.kind === k ? "border-accent bg-accent/10 font-semibold" : "border-line hover:bg-tint/[0.04]",
                    )}
                  >
                    {k === "mcq" ? <ListChecks size={17} className="shrink-0 text-accent-ink" /> : <FileText size={17} className="shrink-0 text-orchid" />}
                    <span>
                      {t(label)}
                      <span className="block text-xs font-normal text-muted">{k === "mcq" ? t("One or more right options") : t("Answered in their own words")}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <Field label="Department" error={errs.department_id} required>
              <select className={inputCls} value={draft.department_id} onChange={(e) => setDraft({ ...draft, department_id: e.target.value, category: "" })}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === "bn" ? d.nameBn : d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category" error={errs.category} hint="Leave it on the whole department for general questions.">
              <select className={inputCls} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                <option value="">{t("Whole department (no category)")}</option>
                {catsOf(draft.department_id).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Question" error={errs.text} wide required>
              <textarea rows={3} className="field !rounded-lg !bg-surface" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder={draft.kind === "written" ? t("A case, or an explain, calculate or draft task") : ""} />
            </Field>

            {draft.kind === "mcq" ? (
              <fieldset className="sm:col-span-2">
                <legend className="mb-1.5 flex w-full flex-wrap items-center gap-x-2 text-[0.8rem] font-medium">
                  <span>
                    {t("Options")}
                    <span className="ml-0.5 text-rose" aria-hidden>
                      *
                    </span>
                  </span>
                  <span className="font-normal text-faint">{t("Tick every right answer")}</span>
                  <button type="button" className="ml-auto text-xs font-semibold text-accent-ink hover:underline" onClick={() => setDraft({ ...draft, options: [t("True"), t("False")], answers: [] })}>
                    {t("Make it true / false")}
                  </button>
                </legend>
                <div className="space-y-2">
                  {draft.options.map((o, i) => {
                    const right = draft.answers.includes(i);
                    return (
                      <div key={i} className={cx("flex items-center gap-3 rounded-lg border pl-3 pr-1", right ? "border-mint/50 bg-mint/[0.05]" : "border-line")}>
                        <input
                          type="checkbox"
                          checked={right}
                          onChange={() => setDraft({ ...draft, answers: right ? draft.answers.filter((a) => a !== i) : [...draft.answers, i].sort() })}
                          className="h-4 w-4 accent-[var(--mint)]"
                          aria-label={`${t("Option")} ${letter(i)} ${t("is right")}`}
                        />
                        <span className="tnum w-4 text-sm font-semibold text-faint">{letter(i)}</span>
                        <input
                          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
                          value={o}
                          onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, j) => (j === i ? e.target.value : x)) })}
                          placeholder={`${t("Option")} ${letter(i)}`}
                        />
                        <button
                          type="button"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-faint hover:bg-tint/[0.06] hover:text-rose disabled:opacity-30"
                          disabled={draft.options.length <= 2}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              options: draft.options.filter((_, j) => j !== i),
                              answers: draft.answers.filter((a) => a !== i).map((a) => (a > i ? a - 1 : a)),
                            })
                          }
                          aria-label={`${t("Remove option")} ${letter(i)}`}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                {draft.options.length < MAX_OPTIONS && (
                  <button type="button" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline" onClick={() => setDraft({ ...draft, options: [...draft.options, ""] })}>
                    <Plus size={15} /> {t("Add option")}
                  </button>
                )}
                {errs.options && <span className="mt-1 block text-xs text-rose">{errs.options}</span>}
              </fieldset>
            ) : (
              <>
                <Field label="Model answer" error={errs.model_answer} hint="What a full-marks answer says. Markers and the AI marker use it." wide>
                  <textarea rows={4} className="field !rounded-lg !bg-surface" value={draft.model_answer} onChange={(e) => setDraft({ ...draft, model_answer: e.target.value })} />
                </Field>
                <fieldset className="sm:col-span-2">
                  <legend className="mb-1.5 text-[0.8rem] font-medium">
                    {t("Marking points")} <span className="font-normal text-faint">{t("What the marker looks for")}</span>
                  </legend>
                  <div className="space-y-2">
                    {draft.marking_points.map((p, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="tnum w-5 text-right text-sm text-faint">{n(i + 1)}.</span>
                        <input className={`${inputCls} flex-1`} value={p} onChange={(e) => setDraft({ ...draft, marking_points: draft.marking_points.map((x, j) => (j === i ? e.target.value : x)) })} />
                        <button
                          type="button"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-faint hover:bg-tint/[0.06] hover:text-rose disabled:opacity-30"
                          disabled={draft.marking_points.length <= 1}
                          onClick={() => setDraft({ ...draft, marking_points: draft.marking_points.filter((_, j) => j !== i) })}
                          aria-label={t("Remove point")}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {draft.marking_points.length < 12 && (
                    <button type="button" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline" onClick={() => setDraft({ ...draft, marking_points: [...draft.marking_points, ""] })}>
                      <Plus size={15} /> {t("Add point")}
                    </button>
                  )}
                </fieldset>
                <Field label="Word limit" hint="Optional.">
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    className={`${inputCls} tnum`}
                    value={draft.word_limit ?? ""}
                    onChange={(e) => setDraft({ ...draft, word_limit: e.target.value ? Math.max(10, Math.min(5000, Number(e.target.value))) : null })}
                  />
                </Field>
              </>
            )}

            <Field label="Difficulty" required>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t("Difficulty")}>
                {LEVELS.map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={draft.difficulty === v}
                    onClick={() => setDraft({ ...draft, difficulty: v })}
                    className={cx("h-10 rounded-lg border text-sm transition-colors", draft.difficulty === v ? "border-accent bg-accent/10 font-semibold" : "border-line hover:bg-tint/[0.04]")}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Marks" required>
              <input type="number" min={1} max={100} className={`${inputCls} tnum`} value={draft.marks} onChange={(e) => setDraft({ ...draft, marks: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} />
            </Field>

            <Field label="Explanation" hint="Shown to learners after they answer." wide>
              <textarea rows={2} className="field !rounded-lg !bg-surface" value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
            </Field>

            <Field label="State" wide>
              <select className={inputCls} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Draft["status"] })}>
                <option value="live">{t("Live: quizzes and exams can use it")}</option>
                <option value="draft">{t("Draft: kept out until it's approved")}</option>
              </select>
            </Field>

            {errs.form && <p className="text-sm text-rose sm:col-span-2">{errs.form}</p>}
            <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              {!draft.id && (
                <button type="button" className="btn btn-glass !rounded-lg" disabled={saving} onClick={() => save(true)}>
                  {t("Save and add another")}
                </button>
              )}
              <button className="btn btn-primary !rounded-lg" disabled={saving}>
                {saving && <Loader2 size={15} className="animate-spin" />} {draft.id ? t("Save changes") : t("Save question")}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* bulk add; mounted only while open, so it starts fresh each time */}
      {importing && (
        <QuestionImport
          open
          onClose={() => setImporting(false)}
          departments={departments}
          initial={{ department_id: dept || departments[0]?.id || "", category: dept ? cat.replace(/^-$/, "") : "" }}
          onDone={(created) => {
            toast(`${n(created)} ${t(created === 1 ? "question added" : "questions added")}`);
            setPage(1);
            reload();
          }}
        />
      )}

      {/* generate */}
      <Modal open={!!gen} onClose={() => !busy && setGen(null)} title={t("Generate questions with AI")} wide>
        {gen && !genOut && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Department" required>
                <select className={inputCls} value={gen.department_id} onChange={(e) => setGen({ ...gen, department_id: e.target.value, category: "" })}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === "bn" ? d.nameBn : d.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Category">
                <select className={inputCls} value={gen.category} onChange={(e) => setGen({ ...gen, category: e.target.value })}>
                  <option value="">{t("Whole department (no category)")}</option>
                  {catsOf(gen.department_id).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Question type">
                <select className={inputCls} value={gen.kind} onChange={(e) => setGen({ ...gen, kind: e.target.value as GenerateInput["kind"] })}>
                  <option value="mcq">{t("Multiple choice")}</option>
                  <option value="written">{t("Written")}</option>
                  <option value="mixed">{t("Mixed (mostly MCQ, some written)")}</option>
                </select>
              </Field>
              <Field label="Difficulty">
                <select className={inputCls} value={gen.difficulty} onChange={(e) => setGen({ ...gen, difficulty: e.target.value as QLevel })}>
                  {LEVELS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {t(l)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="How many">
                <input type="number" min={1} max={20} className={`${inputCls} tnum`} value={gen.count} onChange={(e) => setGen({ ...gen, count: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
              </Field>
              <Field label="Language">
                <select className={inputCls} value={gen.lang} onChange={(e) => setGen({ ...gen, lang: e.target.value as "en" | "bn" })}>
                  <option value="en">English</option>
                  <option value="bn">বাংলা</option>
                </select>
              </Field>
              <Field label="Focus" hint="Optional: a topic, rule or kind of case to ask about." wide>
                <input className={inputCls} value={gen.focus} maxLength={500} onChange={(e) => setGen({ ...gen, focus: e.target.value })} placeholder={t("e.g. GRI 3(b) and sets")} />
              </Field>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-faint">{t("The question writer reads this department's published lessons and writes from them. Everything it writes is saved as a draft for you to check and approve.")}</p>
            {genErr && <p className="mt-3 text-sm text-rose">{genErr}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn btn-ghost !rounded-lg" disabled={busy} onClick={() => setGen(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg" onClick={runGen} disabled={busy || !gen.department_id}>
                {busy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> {t("Writing questions…")}
                  </>
                ) : (
                  <>
                    <Sparkles size={15} /> {t("Generate drafts")}
                  </>
                )}
              </button>
            </div>
          </>
        )}
        {gen && genOut && (
          <>
            <p className="text-sm text-muted">
              {n(genOut.length)} {t("drafts saved to the bank.")} {genSources.length > 0 ? `${t("Written from")}: ${genSources.join(", ")}.` : t("No published lessons were found here, so it wrote from general knowledge. Check them carefully.")}
            </p>
            <ol className="thin-scroll mt-4 max-h-[55vh] space-y-3 overflow-y-auto pr-1">
              {genOut.map((x) => (
                <li key={x.id} className="rounded-lg border border-line p-3.5">
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {kindBadge(x)}
                    <Badge>
                      {n(x.marks)} {t(x.marks === 1 ? "mark" : "marks")}
                    </Badge>
                  </div>
                  {full(x)}
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button className="btn btn-ghost !rounded-lg" onClick={() => (setGen(null), setTab("draft"), setPage(1))}>
                {t("Review in Drafts")}
              </button>
              <button
                className="btn btn-primary !rounded-lg"
                disabled={busy}
                onClick={async () => {
                  await approve(genOut.map((x) => x.id));
                  setGen(null);
                }}
              >
                <CheckCheck size={15} /> {t("Approve all")}
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* delete one */}
      <Modal open={dlg?.kind === "delete"} onClose={() => setDlg(null)} title={t("Delete this question?")}>
        {dlg?.kind === "delete" && (
          <div>
            <p className="font-medium leading-snug">{dlg.q.text}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("Papers that already used it keep their copy. It won't be picked for new quizzes or exams.")}</p>
            <ConfirmButtons confirm="Delete question" icon={Trash2} busy={busy} onCancel={() => setDlg(null)} onConfirm={() => run(deleteQuestion(dlg.q.id), t("Question deleted"), "warn")} />
          </div>
        )}
      </Modal>

      {/* delete several */}
      <Modal open={dlg?.kind === "bulk-delete"} onClose={() => setDlg(null)} title={`${t("Delete")} ${n(sel.size)} ${t(sel.size === 1 ? "question" : "questions")}?`}>
        <p className="text-sm leading-relaxed text-muted">{t("Papers that already used them keep their copy. They won't be picked for new quizzes or exams.")}</p>
        <ConfirmButtons confirm="Delete" icon={Trash2} busy={busy} onCancel={() => setDlg(null)} onConfirm={() => run(bulkQuestions("delete", [...sel]), `${n(sel.size)} ${t("questions deleted")}`, "warn")} />
      </Modal>

      {/* move several */}
      <Modal open={dlg?.kind === "move"} onClose={() => setDlg(null)} title={`${t("Move")} ${n(sel.size)} ${t(sel.size === 1 ? "question" : "questions")}`}>
        {dlg?.kind === "move" && (
          <div className="grid gap-4">
            <Field label="Department" required>
              <select className={inputCls} value={dlg.department_id} onChange={(e) => setDlg({ ...dlg, department_id: e.target.value, category: "" })}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === "bn" ? d.nameBn : d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category">
              <select className={inputCls} value={dlg.category} onChange={(e) => setDlg({ ...dlg, category: e.target.value })}>
                <option value="">{t("Whole department (no category)")}</option>
                {catsOf(dlg.department_id).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <ConfirmButtons
              confirm="Move"
              icon={FolderInput}
              busy={busy}
              disabled={!dlg.department_id}
              onCancel={() => setDlg(null)}
              onConfirm={() => run(bulkQuestions("move", [...sel], { department_id: dlg.department_id, category: dlg.category }), `${n(sel.size)} ${t("moved to")} ${deptName(dlg.department_id)}${dlg.category ? ` · ${dlg.category}` : ""}`)}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
