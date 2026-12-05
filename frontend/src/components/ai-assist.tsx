"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  PenLine,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Modal, cx } from "@/components/ui";
import { MarkdownView } from "@/components/markdown";
import { api, ApiError, errorText } from "@/lib/api";
import type { LessonKind } from "@/lib/admin-courses";
import { useT } from "@/lib/i18n";

export type QuizQuestion = {
  id: string;
  type: "single" | "multiple" | "text";
  prompt: string;
  options: { id: string; text: string }[];
  correct: string[];
  explanation: string;
  model_answer: string;
  points: number;
  word_limit: number;
};

export type AssistAction =
  "write" | "improve" | "simplify" | "expand" | "bangla" | "quiz" | "lab";
export type AssistBody = {
  course_slug: string;
  lesson_title: string;
  kind: LessonKind;
  action: AssistAction;
  text?: string;
  instructions?: string;
  single?: number;
  multiple?: number;
  written?: number;
  difficulty?: "easy" | "medium" | "hard";
};

export const assist = (body: AssistBody) =>
  api<{ text: string; questions: QuizQuestion[]; model: string }>(
    "/admin/ai/assist",
    { method: "POST", body },
  );

/* a friendly message, with a hint when AI isn't set up */
export function AiError({ error }: { error: unknown }) {
  const { t } = useT();
  if (!error) return null;
  const unset = error instanceof ApiError && error.code === "ai_unavailable";
  return (
    <p className="mt-2 text-sm text-rose">
      {errorText(error, "AI couldn't finish that. Try again.")}{" "}
      {unset && (
        <Link href="/admin/ai" className="font-semibold underline">
          {t("Set up AI")}
        </Link>
      )}
    </p>
  );
}

/* "AI" menu for a lesson's text: write a draft, or rework what's there.
   The answer is shown first; nothing changes until "Use this" is pressed. */
export function AiTextMenu({
  slug,
  lessonTitle,
  kind,
  text,
  onApply,
  writeLabel = "Write with AI",
  writeAction = "write",
}: {
  slug: string;
  lessonTitle: string;
  kind: LessonKind;
  text: string;
  onApply: (text: string) => void;
  writeLabel?: string;
  writeAction?: "write" | "lab";
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<AssistAction | null>(null);
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const has = !!text.trim();
  const actions: [AssistAction, typeof Sparkles, string, boolean][] = [
    [writeAction, PenLine, has ? "Rewrite with AI" : writeLabel, true],
    ["improve", Wand2, "Improve the writing", has],
    ["simplify", Minimize2, "Make it simpler", has],
    ["expand", Maximize2, "Expand with an example", has],
    ["bangla", Languages, "Translate to Bangla", has],
  ];

  const run = async () => {
    if (!pending) return;
    if (!lessonTitle.trim())
      return setErr(new Error(t("Give the lesson a title first; AI uses it.")));
    setBusy(true);
    setErr(null);
    try {
      const r = await assist({
        course_slug: slug,
        lesson_title: lessonTitle,
        kind,
        action: pending,
        text,
        instructions,
      });
      setResult(r.text);
    } catch (e) {
      setErr(e);
    }
    setBusy(false);
  };

  const close = () => {
    setPending(null);
    setResult(null);
    setErr(null);
    setInstructions("");
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex h-7 items-center gap-1 rounded-md bg-accent/10 px-2 text-xs font-semibold text-accent-ink hover:bg-accent/15"
        aria-expanded={open}
      >
        <Sparkles size={13} /> AI <ChevronDown size={12} />
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-20 w-60 rounded-lg border border-line bg-white p-1 shadow-lg">
          {actions.map(([a, Icon, label, ok]) => (
            <button
              key={a}
              type="button"
              disabled={!ok}
              onClick={() => (setPending(a), setOpen(false))}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-[#faf9f7] disabled:opacity-40"
            >
              <Icon size={15} className="text-accent-ink" /> {t(label)}
            </button>
          ))}
        </div>
      )}

      <Modal
        open={!!pending}
        onClose={close}
        title={t(actions.find(([a]) => a === pending)?.[2] ?? "AI")}
        wide
      >
        {result === null ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {t("AI uses the course, the lesson title")}
              {has ? ` ${t("and the current text")}` : ""}.{" "}
              {t("You'll see the result before anything changes.")}
            </p>
            <label className="block">
              <span className="mb-1.5 block text-[0.8rem] font-medium">
                {t("Anything to focus on?")}
              </span>
              <textarea
                className="field min-h-20 !rounded-lg !bg-white py-2.5"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={t(
                  "Optional, e.g. use a garments import example, mention SRO rules, keep it short",
                )}
              />
            </label>
            <AiError error={err} />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost !rounded-lg"
                onClick={close}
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
                {t(busy ? "Writing…" : "Write")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-line p-4">
              <MarkdownView text={result} />
            </div>
            <p className="text-xs text-faint">
              {t("Check facts and every [Verify] note before publishing.")}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost !rounded-lg"
                onClick={close}
              >
                {t("Discard")}
              </button>
              <button
                type="button"
                className="btn btn-glass !rounded-lg"
                onClick={() => setResult(null)}
              >
                {t("Try again")}
              </button>
              {has && pending !== "bangla" && (
                <button
                  type="button"
                  className="btn btn-glass !rounded-lg"
                  onClick={() => (
                    onApply(`${text.trimEnd()}\n\n${result}`),
                    close()
                  )}
                >
                  {t("Add below")}
                </button>
              )}
              {has && pending === "bangla" && (
                <button
                  type="button"
                  className="btn btn-glass !rounded-lg"
                  onClick={() => (
                    onApply(`${text.trimEnd()}\n\n---\n\n${result}`),
                    close()
                  )}
                >
                  {t("Keep both")}
                </button>
              )}
              <button
                type="button"
                className={cx("btn btn-primary !rounded-lg")}
                onClick={() => (onApply(result), close())}
              >
                {t(has ? "Replace" : "Use this")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
