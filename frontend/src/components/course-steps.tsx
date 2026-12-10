"use client";

import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";

/* The three steps of building a course, in order. A new course starts at
   Details; the others open once the draft exists. The same bar heads the
   course editor, so a course always reads as Details → Lessons →
   Enrolments. Publishing isn't a step: its buttons sit in the page header. */

export type CourseStep = "details" | "content" | "enrolments";
export const STEPS: { id: CourseStep; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "content", label: "Lessons" },
  { id: "enrolments", label: "Enrolments" },
];
export const stepAfter = (s: CourseStep) => STEPS[STEPS.findIndex((x) => x.id === s) + 1]?.id;
export const stepBefore = (s: CourseStep) => STEPS[STEPS.findIndex((x) => x.id === s) - 1]?.id;
export const stepLabel = (s: CourseStep) => STEPS.find((x) => x.id === s)!.label;

export function CourseSteps({
  current,
  onPick,
  notes = {},
  done = {},
  locked = false,
}: {
  current: CourseStep;
  onPick?: (s: CourseStep) => void;
  notes?: Partial<Record<CourseStep, string>>; // a short line under each step, e.g. "12 lessons"
  done?: Partial<Record<CourseStep, boolean>>;
  locked?: boolean; // a course not created yet: only Details can be opened
}) {
  const { t, n } = useT();
  return (
    <nav aria-label={t("Course steps")} className="mb-5 overflow-x-auto thin-scroll">
      <ol className="flex min-w-max items-stretch gap-0 rounded-xl border border-line bg-surface p-1.5">
        {STEPS.map((s, i) => {
          const on = s.id === current;
          const off = locked && s.id !== "details";
          const ok = !on && done[s.id];
          return (
            <li key={s.id} className="flex flex-1 items-center">
              <button
                type="button"
                disabled={off || !onPick}
                aria-current={on ? "step" : undefined}
                style={{ minWidth: "8.5rem" }}
                onClick={() => onPick?.(s.id)}
                className={cx(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                  on ? "bg-accent/10" : !off && onPick ? "hover:bg-tint/[0.04]" : "",
                  off && "cursor-not-allowed opacity-55",
                )}
              >
                <span
                  className={cx(
                    "tnum flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    on ? "bg-accent text-on-accent" : ok ? "bg-mint/15 text-mint" : "border border-line text-muted",
                  )}
                >
                  {ok ? <Check size={14} strokeWidth={3} /> : n(i + 1)}
                </span>
                <span className="min-w-0">
                  <span className={cx("block text-sm font-semibold", on ? "text-accent-ink" : "text-text")}>{t(s.label)}</span>
                  <span className="block truncate text-xs text-faint">{off ? t("After the draft is saved") : (notes[s.id] ?? "")}</span>
                </span>
              </button>
              {i < STEPS.length - 1 && <span className="mx-1 h-px w-4 shrink-0 bg-line" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* Back / Continue under a step. `onNext` may return false to stay (a save failed). */
export function StepNav({ step, onGo, busy, nextLabel, onNext }: { step: CourseStep; onGo: (s: CourseStep) => void; busy?: boolean; nextLabel?: string; onNext?: () => Promise<boolean | void> | boolean | void }) {
  const { t } = useT();
  const prev = stepBefore(step);
  const next = stepAfter(step);
  return (
    <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
      {prev ? (
        <button type="button" className="btn btn-ghost !h-9 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => onGo(prev)}>
          <ArrowLeft size={15} /> {t(stepLabel(prev))}
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button
          type="button"
          className="btn btn-primary !h-9 !rounded-lg !px-4 !text-[0.84rem]"
          disabled={busy}
          onClick={async () => {
            if (onNext && (await onNext()) === false) return;
            onGo(next);
          }}
        >
          {busy && <Loader2 size={15} className="animate-spin" />}
          {nextLabel ? t(nextLabel) : `${t("Continue to")} ${t(stepLabel(next))}`} <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}
