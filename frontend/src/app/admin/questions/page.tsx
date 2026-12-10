"use client";

import { useState } from "react";
import { BadgeCheck, CheckCheck, ListChecks, Loader2, Pencil, Plus, Sparkles, Trash2, Flame } from "lucide-react";
import { Badge, Modal, PageHeader, cx } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { questionBank, type Question } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const topics = ["Classification", "Valuation", "Customs Act", "Tax", "Procedures", "Origin"];
const levels = ["Easy", "Medium", "Hard"] as const;
const diffTone = { Easy: "mint", Medium: "amber", Hard: "rose" } as const;
const isDraft = (q: Question) => q.id.startsWith("ai");

const generated: Omit<Question, "id">[] = [
  {
    topic: "Valuation",
    difficulty: "Hard",
    text: "A buyer pays the seller's debt to a third party as a condition of sale. How is this treated?",
    options: ["Ignored", "Part of the price actually paid", "Deducted from value", "Treated as an assist"],
    answer: 1,
    explanation: "Indirect payments made to or for the benefit of the seller form part of the price actually paid.",
  },
  {
    topic: "Valuation",
    difficulty: "Medium",
    text: "Which method follows transaction value of identical goods if it cannot be determined?",
    options: ["Deductive value", "Similar goods", "Computed value", "Fallback"],
    answer: 1,
    explanation: "Methods are applied in order: identical goods, then similar goods.",
  },
  {
    topic: "Valuation",
    difficulty: "Medium",
    text: "Post-importation transport costs, if shown separately, are:",
    options: ["Added", "Excluded from customs value", "Split 50/50", "Taxed as service"],
    answer: 1,
    explanation: "Charges after importation are excluded when distinguished from the price.",
  },
];

type Draft = Omit<Question, "id"> & { id?: string };
const blank: Draft = { topic: "Classification", difficulty: "Medium", text: "", options: ["", "", "", ""], answer: 0, explanation: "" };

export default function QuestionBank() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [list, setList] = useState<Question[]>(questionBank);
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState("");
  const [diff, setDiff] = useState("");
  const [state, setState] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<Question | null>(null);
  const [gen, setGen] = useState(false);
  const [genState, setGenState] = useState<"idle" | "busy" | "done">("idle");
  const [genCfg, setGenCfg] = useState({ topic: "Valuation", difficulty: "Hard", count: "3" });

  const rows = list.filter(
    (x) => (!q.trim() || x.text.toLowerCase().includes(q.trim().toLowerCase())) && (!topic || x.topic === topic) && (!diff || x.difficulty === diff) && (!state || (state === "draft" ? isDraft(x) : !isDraft(x))),
  );
  const paging = usePaging(rows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const drafts = list.filter(isDraft).length;

  const openDraft = (x?: Question) => {
    setErrs({});
    setDraft(x ? { ...x, options: [...x.options] } : { ...blank, options: ["", "", "", ""] });
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const er: Record<string, string> = {};
    if (draft.text.trim().length < 10) er.text = t("Write the question.");
    if (draft.options.some((o) => !o.trim())) er.options = t("Fill in all four options.");
    else if (new Set(draft.options.map((o) => o.trim().toLowerCase())).size < 4) er.options = t("Each option must be different.");
    setErrs(er);
    if (Object.keys(er).length) return;
    const clean = { ...draft, text: draft.text.trim(), options: draft.options.map((o) => o.trim()), explanation: draft.explanation.trim() };
    if (draft.id) {
      setList(list.map((x) => (x.id === draft.id ? ({ ...clean, id: draft.id } as Question) : x)));
      toast(t("Saved"));
    } else {
      setList([{ ...clean, id: "q" + Date.now() } as Question, ...list]);
      toast(t("Question added to the bank"));
    }
    setDraft(null);
  };
  const approve = (x: Question) => {
    setList(list.map((y) => (y.id === x.id ? { ...y, id: "q" + y.id.slice(2) } : y)));
    toast(t("Approved and added to live pool"));
  };

  const stateBadge = (x: Question) => (isDraft(x) ? <Badge tone="orchid">{t("AI draft")}</Badge> : <Badge tone="mint">{t("Live")}</Badge>);

  return (
    <>
      <PageHeader
        title="Question bank"
        sub="Every MCQ, quiz and mock paper draws from here. AI-generated questions stay as drafts until an examiner approves them."
        actions={
          <>
            <button
              className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
              onClick={() => {
                setGen(true);
                setGenState("idle");
              }}
            >
              <Sparkles size={15} className="text-orchid" /> {t("Generate with AI")}
            </button>
            <button className={headerBtn} onClick={() => openDraft()}>
              <Plus size={16} strokeWidth={2.4} /> {t("Add question")}
            </button>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Questions", value: n(list.length), icon: ListChecks },
          { label: "In the live pool", value: n(list.length - drafts), icon: BadgeCheck },
          { label: "AI drafts", value: n(drafts), icon: Sparkles, note: drafts ? t("to approve") : "", tone: "amber" },
          { label: "Hard questions", value: n(list.filter((x) => x.difficulty === "Hard").length), icon: Flame },
        ]}
      />

      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(3,1fr)]">
        <SearchField label="Search questions" placeholder="Search question text" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any topic" value={topic} onChange={reset(setTopic)} options={topics.map((x) => [x, x] as const)} />
        <FilterSelect any="Any difficulty" value={diff} onChange={reset(setDiff)} options={levels.map((x) => [x, x] as const)} />
        <FilterSelect any="Live and drafts" value={state} onChange={reset(setState)} options={[["live", "Live"], ["draft", "AI drafts"]]} />
      </FilterBar>

      <ListPanel>
        <MobileList isEmpty={rows.length === 0} empty="No questions match those filters.">
          {paging.rows.map((x) => (
            <li key={x.id} className="p-4">
              <p className="font-semibold leading-snug">{x.text}</p>
              <p className="mt-1 text-sm text-muted">
                {t("Answer")}: {x.options[x.answer]}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge>{t(x.topic)}</Badge>
                <Badge tone={diffTone[x.difficulty]}>{t(x.difficulty)}</Badge>
                {stateBadge(x)}
              </div>
              <div className={cx("mt-3 grid gap-2", isDraft(x) ? "grid-cols-3" : "grid-cols-2")}>
                {isDraft(x) && <CardAction icon={CheckCheck} label="Approve" onClick={() => approve(x)} />}
                <CardAction icon={Pencil} label="Edit" onClick={() => openDraft(x)} />
                <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(x)} />
              </div>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Question")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Topic")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Difficulty")}</th>
              <th className="!pl-6">{t("Correct answer")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("State")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((x) => (
              <tr key={x.id}>
                <td className="max-w-md">
                  <span className="line-clamp-2 font-medium leading-snug">{x.text}</span>
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{t(x.topic)}</td>
                <td className="!pl-6">
                  <Badge tone={diffTone[x.difficulty]}>{t(x.difficulty)}</Badge>
                </td>
                <td className="max-w-56 !pl-6 text-muted">{x.options[x.answer]}</td>
                <td className="!pl-6">{stateBadge(x)}</td>
                <td className="whitespace-nowrap text-right">
                  <span className="inline-flex gap-1">
                    {isDraft(x) && <RowAction icon={CheckCheck} label="Approve" onClick={() => approve(x)} />}
                    <RowAction icon={Pencil} label="Edit" onClick={() => openDraft(x)} />
                    <RowAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(x)} />
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={6} text="No questions match those filters." />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none="No questions" />
      </ListPanel>

      {/* add or edit */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit question") : t("Add question")} wide>
        {draft && (
          <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <RequiredNote />
            <Field label="Topic" required>
              <select className={inputCls} value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })}>
                {topics.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Difficulty" required>
              <select className={inputCls} value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as Question["difficulty"] })}>
                {levels.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Question" error={errs.text} wide required>
              <textarea rows={2} className="field !rounded-lg !bg-surface" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-[0.8rem] font-medium">
                {t("Options")}
                <span className="ml-0.5 text-rose" aria-hidden>
                  *
                </span>
                <span className="ml-2 font-normal text-faint">{t("Pick the correct one")}</span>
              </legend>
              <div className="space-y-2">
                {draft.options.map((o, i) => (
                  <label key={i} className={cx("flex items-center gap-3 rounded-lg border px-3", draft.answer === i ? "border-mint/50 bg-mint/[0.05]" : "border-line")}>
                    <input type="radio" name="answer" checked={draft.answer === i} onChange={() => setDraft({ ...draft, answer: i })} className="h-4 w-4 accent-[var(--accent)]" aria-label={`${t("Option")} ${String.fromCharCode(65 + i)} ${t("is correct")}`} />
                    <span className="tnum w-4 text-sm font-semibold text-faint">{String.fromCharCode(65 + i)}</span>
                    <input
                      className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
                      value={o}
                      onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, j) => (j === i ? e.target.value : x)) })}
                      placeholder={`${t("Option")} ${String.fromCharCode(65 + i)}`}
                    />
                  </label>
                ))}
              </div>
              {errs.options && <span className="mt-1 block text-xs text-rose">{errs.options}</span>}
            </fieldset>
            <Field label="Explanation" hint="Shown to learners after they answer." wide>
              <textarea rows={2} className="field !rounded-lg !bg-surface" value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{draft.id ? t("Save changes") : t("Save question")}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={gen} onClose={() => setGen(false)} title={t("Generate questions")} wide>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Topic">
            <select className={inputCls} value={genCfg.topic} onChange={(e) => setGenCfg({ ...genCfg, topic: e.target.value })}>
              {topics.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Difficulty">
            <select className={inputCls} value={genCfg.difficulty} onChange={(e) => setGenCfg({ ...genCfg, difficulty: e.target.value })}>
              {levels.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="How many">
            <input type="number" min={1} max={20} className={`${inputCls} tnum`} value={genCfg.count} onChange={(e) => setGenCfg({ ...genCfg, count: e.target.value })} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-faint">{t("The Examiner Agent writes questions only from published course material and the Valuation Rules 2000 in Documents.")}</p>
        {genState !== "done" ? (
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn btn-ghost !rounded-lg" onClick={() => setGen(false)}>
              {t("Cancel")}
            </button>
            <button
              className="btn btn-primary !rounded-lg"
              onClick={() => {
                setGenState("busy");
                setTimeout(() => setGenState("done"), 1600);
              }}
              disabled={genState === "busy"}
            >
              {genState === "busy" ? (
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
        ) : (
          <>
            <ol className="mt-5 divide-y divide-line rounded-lg border border-line">
              {generated.map((g, i) => (
                <li key={i} className="p-3.5 text-sm">
                  <p className="font-medium">{g.text}</p>
                  <p className="mt-1 text-muted">
                    {t("Answer")}: {g.options[g.answer]}
                  </p>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn btn-ghost !rounded-lg" onClick={() => setGen(false)}>
                {t("Discard")}
              </button>
              <button
                className="btn btn-primary !rounded-lg"
                onClick={() => {
                  setList([...generated.map((g, i) => ({ ...g, id: `ai${Date.now()}${i}` })), ...list]);
                  setGen(false);
                  toast(t("3 drafts added. Approve them before they're used in exams."));
                }}
              >
                {t("Add drafts to bank")}
              </button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this question?")}>
        {toDelete && (
          <div>
            <p className="font-medium leading-snug">{toDelete.text}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("Papers that already used it keep their copy. It won't be picked for new quizzes or exams.")}</p>
            <ConfirmButtons
              confirm="Delete question"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setList(list.filter((y) => y.id !== toDelete.id));
                toast(t("Question deleted"), "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
