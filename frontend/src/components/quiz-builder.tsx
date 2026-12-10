"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  CircleDot,
  Copy,
  ListChecks,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  SquareCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Modal, Switch, cx } from "@/components/ui";
import { inputCls } from "@/components/admin-user-form";
import { AiError, assist, type QuizQuestion } from "@/components/ai-assist";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export type Quiz = {
  pass_mark: number;
  shuffle: boolean;
  questions: QuizQuestion[];
};
export const emptyQuiz = (): Quiz => ({
  pass_mark: 60,
  shuffle: false,
  questions: [],
});

const LETTERS = "abcdefgh";
const qid = () => `q-${crypto.randomUUID().slice(0, 10)}`;
const typeInfo = {
  single: { label: "Single choice", icon: CircleDot, sub: "One right answer" },
  multiple: {
    label: "Multiple choice",
    icon: ListChecks,
    sub: "One or more right answers",
  },
  text: {
    label: "Written answer",
    icon: PenLine,
    sub: "Learner writes; you mark against a model answer",
  },
} as const;

export function newQuestion(type: QuizQuestion["type"]): QuizQuestion {
  return {
    id: qid(),
    type,
    prompt: "",
    options:
      type === "text"
        ? []
        : ["a", "b", "c", "d"].map((id) => ({ id, text: "" })),
    correct: [],
    explanation: "",
    model_answer: "",
    points: type === "text" ? 5 : 1,
    word_limit: type === "text" ? 150 : 0,
  };
}

/* what's still missing before the quiz can be saved (null when fine) */
export function quizProblem(
  q: Quiz,
): { index: number; message: string } | null {
  for (let i = 0; i < q.questions.length; i++) {
    const x = q.questions[i];
    if (!x.prompt.trim()) return { index: i, message: "Write the question" };
    if (x.type === "text") continue;
    const opts = x.options.filter((o) => o.text.trim());
    if (opts.length < 2)
      return { index: i, message: "Add at least two options" };
    const right = x.correct.filter((c) => opts.some((o) => o.id === c));
    if (!right.length) return { index: i, message: "Mark the right answer" };
    if (x.type === "single" && right.length > 1)
      return { index: i, message: "Single choice has one right answer" };
  }
  return null;
}

export function QuizBuilder({
  value,
  onChange,
  disabled,
  slug,
  lessonTitle,
  material,
}: {
  value: Quiz;
  onChange: (q: Quiz) => void;
  disabled?: boolean;
  slug: string;
  lessonTitle: string;
  material: string; // notes from the module's other lessons, for AI questions
}) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [gen, setGen] = useState(false);
  const qs = value.questions;
  const set = (patch: Partial<Quiz>) => onChange({ ...value, ...patch });
  const upd = (i: number, patch: Partial<QuizQuestion>) =>
    set({ questions: qs.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= qs.length) return;
    const next = [...qs];
    [next[i], next[j]] = [next[j], next[i]];
    set({ questions: next });
  };
  const add = (type: QuizQuestion["type"]) =>
    set({ questions: [...qs, newQuestion(type)] });
  const points = qs.reduce((s, q) => s + q.points, 0);
  const problem = quizProblem(value);

  return (
    <div className="space-y-4">
      {/* settings */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm">
        <span className="font-medium">
          {n(qs.length)} {t(qs.length === 1 ? "question" : "questions")} ·{" "}
          {n(points)} {t(points === 1 ? "point" : "points")}
        </span>
        <label className="flex items-center gap-2">
          {t("Pass mark")}
          <input
            type="number"
            min={0}
            max={100}
            className={`${inputCls} tnum !h-8 !w-20 !text-sm`}
            value={value.pass_mark}
            onChange={(e) =>
              set({
                pass_mark: Math.max(0, Math.min(100, +e.target.value || 0)),
              })
            }
            disabled={disabled}
          />
          %
        </label>
        <label className="flex items-center gap-2">
          <Switch
            on={value.shuffle}
            onChange={(v) => !disabled && set({ shuffle: v })}
            label={t("Shuffle questions")}
          />{" "}
          {t("Shuffle questions")}
        </label>
        {!disabled && (
          <button
            type="button"
            className="btn btn-primary ml-auto !h-8 !gap-1.5 !rounded-md !px-3 !text-xs"
            onClick={() => setGen(true)}
          >
            <Sparkles size={13} /> {t("Generate with AI")}
          </button>
        )}
      </div>

      {problem && qs.length > 0 && (
        <p className="text-sm text-amber">
          {t("Question")} {n(problem.index + 1)}: {t(problem.message)}.
        </p>
      )}

      {qs.length === 0 && (
        <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-8 text-center">
          <ListChecks size={26} className="mx-auto text-faint" />
          <p className="mt-2 font-semibold">{t("No questions yet")}</p>
          <p className="mt-1 text-sm text-muted">
            {t(
              "Add questions yourself, or let AI write them from this module's lessons.",
            )}
          </p>
        </div>
      )}

      {qs.map((q, i) => {
        const multi = q.type === "multiple";
        return (
          <section
            key={q.id}
            className={cx(
              "rounded-lg border bg-surface",
              problem?.index === i ? "border-amber/60" : "border-line",
            )}
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
              <span className="tnum text-sm font-semibold">Q{n(i + 1)}</span>
              <select
                className={`${inputCls} !h-8 !w-44 !text-sm`}
                value={q.type}
                disabled={disabled}
                onChange={(e) => {
                  const type = e.target.value as QuizQuestion["type"];
                  const fresh = newQuestion(type);
                  upd(i, {
                    type,
                    options:
                      type === "text"
                        ? []
                        : q.options.length
                          ? q.options
                          : fresh.options,
                    correct:
                      type === "text"
                        ? []
                        : type === "single"
                          ? q.correct.slice(0, 1)
                          : q.correct,
                    points: type === "text" && q.points === 1 ? 5 : q.points,
                    word_limit: type === "text" ? q.word_limit || 150 : 0,
                  });
                }}
                aria-label={t("Question type")}
              >
                {(Object.keys(typeInfo) as QuizQuestion["type"][]).map((k) => (
                  <option key={k} value={k}>
                    {t(typeInfo[k].label)}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <input
                  type="number"
                  min={1}
                  max={100}
                  className={`${inputCls} tnum !h-8 !w-16 !text-sm`}
                  value={q.points}
                  onChange={(e) =>
                    upd(i, {
                      points: Math.max(1, Math.min(100, +e.target.value || 1)),
                    })
                  }
                  disabled={disabled}
                  aria-label={t("Points")}
                />
                {t("points")}
              </label>
              {!disabled && (
                <span className="ml-auto flex">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm !h-8 !px-1.5"
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    aria-label={t("Move up")}
                    title={t("Move up")}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm !h-8 !px-1.5"
                    onClick={() => move(i, 1)}
                    disabled={i === qs.length - 1}
                    aria-label={t("Move down")}
                    title={t("Move down")}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm !h-8 !px-1.5"
                    onClick={() =>
                      set({
                        questions: [
                          ...qs.slice(0, i + 1),
                          { ...structuredClone(q), id: qid() },
                          ...qs.slice(i + 1),
                        ],
                      })
                    }
                    aria-label={t("Duplicate")}
                    title={t("Duplicate")}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm !h-8 !px-1.5 hover:!text-rose"
                    onClick={() =>
                      set({ questions: qs.filter((_, j) => j !== i) })
                    }
                    aria-label={t("Delete question")}
                    title={t("Delete question")}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              )}
            </div>
            <div className="space-y-3 p-4">
              <textarea
                className="field min-h-16 !rounded-lg !bg-surface py-2.5"
                value={q.prompt}
                onChange={(e) => upd(i, { prompt: e.target.value })}
                placeholder={t("Write the question")}
                disabled={disabled}
                aria-label={t("Question")}
              />

              {q.type !== "text" ? (
                <>
                  <p className="text-xs text-faint">
                    {t(
                      multi
                        ? "Tick every right answer."
                        : "Click the circle next to the right answer.",
                    )}
                  </p>
                  <ul className="space-y-2">
                    {q.options.map((o, oi) => {
                      const right = q.correct.includes(o.id);
                      const Mark = multi
                        ? right
                          ? SquareCheck
                          : Square
                        : right
                          ? CheckCircle2
                          : Circle;
                      return (
                        <li key={o.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              upd(i, {
                                correct: multi
                                  ? right
                                    ? q.correct.filter((c) => c !== o.id)
                                    : [...q.correct, o.id]
                                  : [o.id],
                              })
                            }
                            className={cx(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                              right
                                ? "text-mint"
                                : "text-faint hover:text-text",
                            )}
                            aria-label={`${t(right ? "Right answer" : "Mark as right")}: ${o.text || LETTERS[oi].toUpperCase()}`}
                            aria-pressed={right}
                          >
                            <Mark size={19} />
                          </button>
                          <span className="tnum w-4 text-xs font-semibold uppercase text-faint">
                            {LETTERS[oi]}
                          </span>
                          <input
                            className={cx(
                              inputCls,
                              "!h-9 flex-1",
                              right && "!border-mint/50 !bg-mint/5",
                            )}
                            value={o.text}
                            onChange={(e) =>
                              upd(i, {
                                options: q.options.map((x, k) =>
                                  k === oi ? { ...x, text: e.target.value } : x,
                                ),
                              })
                            }
                            placeholder={`${t("Option")} ${LETTERS[oi].toUpperCase()}`}
                            disabled={disabled}
                          />
                          {!disabled && q.options.length > 2 && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm !h-9 !px-1.5 hover:!text-rose"
                              onClick={() =>
                                upd(i, {
                                  options: q.options.filter((_, k) => k !== oi),
                                  correct: q.correct.filter((c) => c !== o.id),
                                })
                              }
                              aria-label={t("Remove option")}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {!disabled && q.options.length < 8 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm !h-8 !gap-1 !rounded-md !text-xs text-accent-ink"
                      onClick={() =>
                        upd(i, {
                          options: [
                            ...q.options,
                            {
                              id: [...LETTERS].find(
                                (l) => !q.options.some((o) => o.id === l),
                              )!,
                              text: "",
                            },
                          ],
                        })
                      }
                    >
                      <Plus size={13} /> {t("Add option")}
                    </button>
                  )}
                  <textarea
                    className="field min-h-14 !rounded-lg !bg-surface py-2 text-sm"
                    value={q.explanation}
                    onChange={(e) => upd(i, { explanation: e.target.value })}
                    placeholder={t(
                      "Why this is the answer (shown after checking). Optional.",
                    )}
                    disabled={disabled}
                    aria-label={t("Explanation")}
                  />
                </>
              ) : (
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                  <textarea
                    className="field min-h-24 !rounded-lg !bg-surface py-2 text-sm"
                    value={q.model_answer}
                    onChange={(e) => upd(i, { model_answer: e.target.value })}
                    placeholder={t(
                      "Model answer or marking points, for whoever marks it",
                    )}
                    disabled={disabled}
                    aria-label={t("Model answer")}
                  />
                  <label className="text-xs text-muted">
                    {t("Word limit")}
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      className={`${inputCls} tnum mt-1 !h-9`}
                      value={q.word_limit}
                      onChange={(e) =>
                        upd(i, {
                          word_limit: Math.max(0, +e.target.value || 0),
                        })
                      }
                      disabled={disabled}
                    />
                    <span className="mt-1 block text-faint">
                      {t("0 for no limit")}
                    </span>
                  </label>
                </div>
              )}
            </div>
          </section>
        );
      })}

      {!disabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(typeInfo) as QuizQuestion["type"][]).map((k) => {
            const I = typeInfo[k].icon;
            return (
              <button
                key={k}
                type="button"
                onClick={() => add(k)}
                className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 text-left hover:border-accent/50"
              >
                <I size={17} className="shrink-0 text-accent-ink" />
                <span>
                  <span className="block text-sm font-medium">
                    + {t(typeInfo[k].label)}
                  </span>
                  <span className="block text-xs text-faint">
                    {t(typeInfo[k].sub)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <GenerateQuestions
        open={gen}
        onClose={() => setGen(false)}
        slug={slug}
        lessonTitle={lessonTitle}
        material={material}
        onAdd={(more) => {
          set({ questions: [...qs, ...more] });
          toast(`${n(more.length)} ${t("questions added")}`);
        }}
      />
    </div>
  );
}

function GenerateQuestions({
  open,
  onClose,
  slug,
  lessonTitle,
  material,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  lessonTitle: string;
  material: string;
  onAdd: (q: QuizQuestion[]) => void;
}) {
  const { t, n } = useT();
  const [c, setC] = useState({
    single: 4,
    multiple: 1,
    written: 1,
    difficulty: "medium" as "easy" | "medium" | "hard",
    instructions: "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const count = (
    k: "single" | "multiple" | "written",
    label: string,
    max: number,
  ) => (
    <label className="text-sm">
      <span className="mb-1 block text-[0.8rem] font-medium">{t(label)}</span>
      <select
        className={inputCls}
        value={c[k]}
        onChange={(e) => setC({ ...c, [k]: +e.target.value })}
      >
        {Array.from({ length: max + 1 }, (_, i) => (
          <option key={i} value={i}>
            {n(i)}
          </option>
        ))}
      </select>
    </label>
  );
  const run = async () => {
    if (!lessonTitle.trim())
      return setErr(new Error(t("Give the lesson a title first; AI uses it.")));
    if (!c.single && !c.multiple && !c.written)
      return setErr(new Error(t("Ask for at least one question.")));
    setBusy(true);
    setErr(null);
    try {
      const r = await assist({
        course_slug: slug,
        lesson_title: lessonTitle,
        kind: "quiz",
        action: "quiz",
        text: material,
        ...c,
      });
      if (!r.questions.length)
        throw new Error(t("AI didn't return usable questions. Try again."));
      onAdd(r.questions);
      onClose();
    } catch (e) {
      setErr(e);
    }
    setBusy(false);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Generate questions with AI")}
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {material.trim()
            ? t(
                "AI writes questions from the notes of the other lessons in this module.",
              )
            : t(
                "AI writes questions from the course and lesson title. Add notes to the module's lessons for sharper questions.",
              )}
        </p>
        <div className="grid grid-cols-3 gap-3">
          {count("single", "Single choice", 15)}
          {count("multiple", "Multiple choice", 10)}
          {count("written", "Written", 5)}
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-[0.8rem] font-medium">
            {t("Difficulty")}
          </span>
          <select
            className={inputCls}
            value={c.difficulty}
            onChange={(e) =>
              setC({ ...c, difficulty: e.target.value as typeof c.difficulty })
            }
          >
            <option value="easy">{t("Easy: recall and basics")}</option>
            <option value="medium">{t("Medium: understanding and use")}</option>
            <option value="hard">{t("Hard: cases and judgement")}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-[0.8rem] font-medium">
            {t("Anything to focus on?")}
          </span>
          <textarea
            className="field min-h-16 !rounded-lg !bg-surface py-2"
            value={c.instructions}
            onChange={(e) => setC({ ...c, instructions: e.target.value })}
            placeholder={t("Optional, e.g. focus on GIR 3, use RMG examples")}
          />
        </label>
        <AiError error={err} />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost !rounded-lg"
            onClick={onClose}
          >
            {t("Cancel")}
          </button>
          <button
            type="button"
            className="btn btn-primary !gap-1.5 !rounded-lg"
            onClick={run}
            disabled={busy}
          >
            {busy ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Sparkles size={15} />
            )}{" "}
            {t(busy ? "Writing questions…" : "Generate")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
