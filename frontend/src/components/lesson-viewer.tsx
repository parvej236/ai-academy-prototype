"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CircleX,
  Download,
  ExternalLink,
  ListChecks,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { Badge, cx } from "@/components/ui";
import { MarkdownView } from "@/components/markdown";
import { VideoPlayer } from "@/components/lesson-video";
import {
  ResourceIcon,
  fileHref,
  isLink,
  type Attachment,
} from "@/components/attachments-field";
import { api, errorText } from "@/lib/api";
import type { VideoSource } from "@/lib/admin-courses";
import { fmtSize } from "@/lib/video";
import { useT } from "@/lib/i18n";

type Question = {
  id: string;
  type: "single" | "multiple" | "text";
  prompt: string;
  options: { id: string; text: string }[];
  points: number;
  word_limit: number;
};
export type LessonContent = {
  id: string;
  title: string;
  kind: "video" | "reading" | "quiz";
  minutes: number;
  preview: boolean;
  body: string;
  video_source: VideoSource;
  video_url: string;
  attachments: Attachment[];
  questions: Question[];
  pass_mark: number;
};
type Result = {
  id: string;
  correct: boolean | null;
  correct_options: string[];
  explanation: string;
  model_answer: string;
};
type Checked = {
  score: number;
  total: number;
  percent: number;
  passed: boolean;
  results: Result[];
};

/* Loads one lesson's content; `id` tells which lesson the state belongs to,
   so a stale answer never shows under a newly picked lesson. */
export function useLessonContent(slug: string, lessonId: string) {
  const [state, setState] = useState<{ id: string; lesson?: LessonContent; err?: string }>({ id: "" });
  useEffect(() => {
    if (!lessonId) return;
    let live = true;
    api<LessonContent>(`/courses/${slug}/lessons/${lessonId}`).then(
      (lesson) => live && setState({ id: lessonId, lesson }),
      (e) => live && setState({ id: lessonId, err: errorText(e, "Couldn't open this lesson.") }),
    );
    return () => {
      live = false;
    };
  }, [slug, lessonId]);
  return state;
}

/* Files and links to download or open. */
export function ResourceList({ items }: { items: Attachment[] }) {
  const { t } = useT();
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {items.map((a, i) => (
        <li key={a.url + i}>
          <a href={fileHref(a)} target="_blank" rel="noopener" className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-surface-2">
            <ResourceIcon a={a} />
            <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
            {isLink(a) ? <span className="text-xs text-faint">{t("Link")}</span> : a.size > 0 && <span className="text-xs text-faint">{fmtSize(a.size)}</span>}
            {isLink(a) ? <ExternalLink size={15} className="text-faint" /> : <Download size={15} className="text-faint" />}
          </a>
        </li>
      ))}
    </ul>
  );
}

/* Shows one lesson as a learner sees it, in order: the video, the notes,
   resources to download or open, and the quiz they answer and check. Each
   part shows only when the lesson has it. */
export function LessonViewer({
  slug,
  lessonId,
}: {
  slug: string;
  lessonId: string;
}) {
  const { t } = useT();
  const state = useLessonContent(slug, lessonId);

  if (state.id !== lessonId)
    return (
      <p className="flex items-center gap-2 py-10 text-sm text-muted">
        <Loader2 size={16} className="animate-spin" /> {t("Loading lesson…")}
      </p>
    );
  if (state.err || !state.lesson)
    return <p className="py-10 text-sm text-rose">{state.err}</p>;
  const l = state.lesson;
  if (!l.video_url && !l.body.trim() && !l.attachments.length && !l.questions.length)
    return (
      <p className="rounded-lg border border-dashed border-line px-4 py-10 text-center text-sm text-faint">
        {t("This lesson's material isn't up yet. Check back soon.")}
      </p>
    );

  return (
    <div className="space-y-5">
      {l.video_url && (
        <VideoPlayer
          video={{
            video_source: l.video_source,
            video_url: l.video_url,
            video_name: "",
          }}
          className="!max-w-none"
        />
      )}
      {l.body.trim() && <MarkdownView text={l.body} hideNotes />}
      {l.attachments.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">
            {t("Resources")}{" "}
            <span className="font-normal text-faint">· {t("download or open")}</span>
          </p>
          <ResourceList items={l.attachments} />
        </div>
      )}
      {l.questions.length > 0 && (
        <div className={cx((l.video_url || l.body.trim() || l.attachments.length > 0) && "border-t border-line pt-5")}>
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ListChecks size={16} className="text-accent-ink" /> {t("Lesson quiz")}
          </p>
          <QuizTaker slug={slug} lesson={l} />
        </div>
      )}
    </div>
  );
}

export function QuizTaker({ slug, lesson }: { slug: string; lesson: LessonContent }) {
  const { t, n } = useT();
  const [answers, setAnswers] = useState<Record<string, string[] | string>>({});
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const qs = lesson.questions;
  const written = qs.filter((q) => q.type === "text").length;
  const byId = new Map(checked?.results.map((r) => [r.id, r]));

  if (!qs.length)
    return (
      <p className="text-sm text-faint">
        {t("This quiz has no questions yet.")}
      </p>
    );

  const check = async () => {
    setBusy(true);
    setErr("");
    try {
      setChecked(
        await api<Checked>(`/courses/${slug}/lessons/${lesson.id}/check`, {
          method: "POST",
          body: { answers },
        }),
      );
    } catch (e) {
      setErr(errorText(e, "Couldn't check your answers."));
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      {checked && (
        <div
          className={cx(
            "flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3",
            checked.total === 0
              ? "border-line bg-surface-2"
              : checked.passed
                ? "border-mint/40 bg-mint/10"
                : "border-rose/40 bg-rose/10",
          )}
        >
          {checked.total === 0 ? (
            <CheckCircle2 size={20} className="text-muted" />
          ) : checked.passed ? (
            <CheckCircle2 size={20} className="text-mint" />
          ) : (
            <CircleX size={20} className="text-rose" />
          )}
          <div className="min-w-0">
            {checked.total > 0 ? (
              <p className="font-semibold">
                {n(checked.percent)}% · {n(checked.score)}/{n(checked.total)}{" "}
                {t("points")} ·{" "}
                {t(checked.passed ? "Passed" : "Not passed yet")}
                <span className="ml-2 text-sm font-normal text-muted">
                  {t("Pass mark")} {n(lesson.pass_mark)}%
                </span>
              </p>
            ) : (
              <p className="font-semibold">{t("Answers submitted")}</p>
            )}
            {written > 0 && (
              <p className="text-sm text-muted">
                {t(
                  checked.total > 0
                    ? "Written answers aren't in this score. Compare yours with the model answer below."
                    : "Compare each answer with the model answer below.",
                )}
              </p>
            )}
          </div>
          <button
            className="btn btn-glass ml-auto !h-8 !gap-1.5 !rounded-md !px-3 !text-xs"
            onClick={() => (setChecked(null), setAnswers({}))}
          >
            <RotateCcw size={13} /> {t("Try again")}
          </button>
        </div>
      )}
      <ol className="space-y-4">
        {qs.map((q, i) => {
          const r = byId.get(q.id);
          const picked = answers[q.id];
          const list = Array.isArray(picked)
            ? picked
            : typeof picked === "string" && picked
              ? [picked]
              : [];
          return (
            <li
              key={q.id}
              className="rounded-lg border border-line bg-surface p-4"
            >
              <div className="flex items-start gap-3">
                <span className="tnum text-sm font-semibold text-faint">
                  {n(i + 1)}.
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{q.prompt}</p>
                  <p className="mt-0.5 text-xs text-faint">
                    {t(
                      q.type === "multiple"
                        ? "Choose every right answer"
                        : q.type === "single"
                          ? "Choose one"
                          : "Write your answer",
                    )}{" "}
                    · {n(q.points)} {t(q.points === 1 ? "point" : "points")}
                  </p>
                </div>
                {r && r.correct !== null && (
                  <Badge tone={r.correct ? "mint" : "rose"}>
                    {t(r.correct ? "Right" : "Wrong")}
                  </Badge>
                )}
              </div>
              {q.type === "text" ? (
                <div className="mt-3">
                  <textarea
                    className="field min-h-24 !rounded-lg !bg-surface py-2.5"
                    value={(picked as string) ?? ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [q.id]: e.target.value })
                    }
                    disabled={!!checked}
                    aria-label={`${t("Answer to question")} ${i + 1}`}
                  />
                  {q.word_limit > 0 && (
                    <p className="mt-1 text-xs text-faint">
                      {n(
                        String(picked ?? "")
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean).length,
                      )}{" "}
                      / {n(q.word_limit)} {t("words")}
                    </p>
                  )}
                  {r?.model_answer && (
                    <div className="mt-3 rounded-lg bg-surface-2 p-3 text-sm">
                      <p className="mb-1 font-semibold">{t("Model answer")}</p>
                      <MarkdownView text={r.model_answer} hideNotes />
                    </div>
                  )}
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {q.options.map((o) => {
                    const on = list.includes(o.id);
                    const right = r?.correct_options.includes(o.id);
                    return (
                      <li key={o.id}>
                        <label
                          className={cx(
                            "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
                            r
                              ? right
                                ? "border-mint/50 bg-mint/10"
                                : on
                                  ? "border-rose/50 bg-rose/10"
                                  : "border-line"
                              : on
                                ? "border-accent bg-accent/5"
                                : "border-line hover:border-accent/40",
                          )}
                        >
                          <input
                            type={q.type === "multiple" ? "checkbox" : "radio"}
                            name={q.id}
                            checked={on}
                            disabled={!!checked}
                            onChange={() =>
                              setAnswers({
                                ...answers,
                                [q.id]:
                                  q.type === "multiple"
                                    ? on
                                      ? list.filter((x) => x !== o.id)
                                      : [...list, o.id]
                                    : o.id,
                              })
                            }
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                          {o.text}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {r?.explanation && (
                <p className="mt-3 text-sm text-muted">{r.explanation}</p>
              )}
            </li>
          );
        })}
      </ol>
      {err && <p className="text-sm text-rose">{err}</p>}
      {!checked && (
        <button
          className="btn btn-primary !gap-1.5 !rounded-lg"
          onClick={check}
          disabled={busy}
        >
          {busy && <Loader2 size={15} className="animate-spin" />}{" "}
          {t("Check my answers")}
        </button>
      )}
    </div>
  );
}
