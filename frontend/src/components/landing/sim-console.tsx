"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, FileText, RotateCcw, X } from "lucide-react";
import { labCases } from "@/lib/data";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";

// tab labels short enough to fit three across
const short: Record<string, string> = { "Commercial invoice": "Invoice", "Examination report": "Exam report" };

/* A playable slice of the practical lab, laid out as a case desk: the case
   file on the left (switchable documents with the declaration stamp), the
   officer's question on the right, and the Evaluation Engine's verdict with
   a score ring once an answer is picked. */
export function SimConsole() {
  const { t, n } = useT();
  const c = labCases[0];
  const step = c.steps[0];
  const [doc, setDoc] = useState(2); // open on the examination report
  const [pick, setPick] = useState<number | null>(null);
  const chosen = pick !== null ? step.options[pick] : null;
  const tone = !chosen ? "" : chosen.score >= 75 ? "text-mint" : chosen.score >= 40 ? "text-amber" : "text-rose";

  return (
    <div className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-xl shadow-slate-900/5">
      {/* case file header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-ink px-5 py-3.5 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <span className="tnum rounded-md border border-white/20 px-2 py-0.5 text-xs font-semibold tracking-wider text-white/80">{t("CASE")} {n("01")}</span>
          <span className="truncate text-sm font-semibold">{c.title}</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-white/65">
          <span className="hidden sm:inline">{c.port}</span>
          <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 font-semibold text-white">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-mint" />
            {t("Simulator Agent online")}
          </span>
        </div>
      </div>

      <div className="grid md:grid-cols-[0.92fr_1.08fr]">
        {/* the case file */}
        <div className="border-b border-line bg-surface-2 p-5 md:border-b-0 md:border-r">
          <div className="flex gap-1 rounded-xl border border-line bg-surface p-1" role="tablist" aria-label={t("Case documents")}>
            {c.docs.map((d, i) => (
              <button
                key={d.name}
                role="tab"
                aria-selected={doc === i}
                onClick={() => setDoc(i)}
                className={cx("min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors", doc === i ? "bg-accent text-on-accent" : "text-muted hover:bg-tint/5")}
              >
                {t(short[d.name] ?? d.name)}
              </button>
            ))}
          </div>

          <div className="relative mt-4 rounded-xl border border-line bg-surface p-4" role="tabpanel">
            <p className="flex items-center gap-2 text-xs font-semibold text-faint">
              <FileText size={14} /> {t(c.docs[doc].name)}
            </p>
            <dl className="mt-3 divide-y divide-line text-[0.82rem]">
              {c.docs[doc].rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-3 py-2">
                  <dt className="text-faint">{t(k)}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* the declaration, stamped */}
          <div className="mt-5 flex justify-end">
            <span className="rounded-md border-2 border-orchid/60 px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wider text-orchid" style={{ transform: "rotate(-3deg)" }}>
              {t("Declared 8473.30.00 · parts")}
            </span>
          </div>
        </div>

        {/* the officer and your answer */}
        <div className="flex flex-col p-5">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orchid/10 text-xs font-bold text-orchid">AC</span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-faint">{step.officer}</p>
              <p className="mt-1.5 rounded-2xl rounded-tl-sm border border-line bg-surface-2 px-4 py-3 text-[0.92rem] leading-relaxed">{step.prompt}</p>
            </div>
          </div>

          <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-faint">{t("Your answer")}</p>
          <div className="mt-2 space-y-2">
            {step.options.map((o, i) => {
              const isPick = pick === i;
              const best = o.score === 100;
              return (
                <button
                  key={i}
                  disabled={pick !== null}
                  aria-pressed={isPick}
                  onClick={() => setPick(i)}
                  className={cx(
                    "group flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left text-[0.8rem] leading-snug transition-colors",
                    pick === null && "border-line hover:border-accent/50 hover:bg-accent/5",
                    pick !== null && best && "border-mint/50 bg-mint/10",
                    pick !== null && isPick && !best && "border-rose/40 bg-rose/10",
                    pick !== null && !isPick && !best && "border-line opacity-45",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[0.7rem] font-bold",
                      pick === null && "border-line text-muted group-hover:border-accent group-hover:text-accent-ink",
                      pick !== null && best && "border-mint bg-mint text-white",
                      pick !== null && isPick && !best && "border-rose bg-rose text-white",
                      pick !== null && !isPick && !best && "border-line text-faint",
                    )}
                  >
                    {pick !== null && best ? <Check size={13} strokeWidth={3} /> : pick !== null && isPick ? <X size={13} strokeWidth={3} /> : "ABCD"[i]}
                  </span>
                  <span className="pt-0.5">{o.text}</span>
                </button>
              );
            })}
          </div>

          {chosen ? (
            <div className="pop mt-4 flex gap-4 rounded-xl border border-line bg-surface-2 p-4">
              <ScoreRing value={chosen.score} className={tone} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-faint">
                  {t("Evaluation Engine")} · {t(step.criterion)}
                </p>
                <p className="mt-1 text-[0.82rem] leading-relaxed text-muted">{chosen.feedback}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <button onClick={() => setPick(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-ink hover:underline">
                    <RotateCcw size={12} /> {t("Try another answer")}
                  </button>
                  <Link href="/signup" className="inline-flex items-center gap-1 text-xs font-semibold text-accent-ink hover:underline">
                    {t("Open the full case")} <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-faint">{t("Pick an answer to see how the examiner's rubric marks it.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* The score out of 100 as a ring; the colour comes from the text class. */
function ScoreRing({ value, className }: { value: number; className: string }) {
  const { n } = useT();
  const r = 22;
  const len = 2 * Math.PI * r;
  return (
    <div className={cx("relative h-14 w-14 shrink-0", className)} role="img" aria-label={`${value} / 100`}>
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--line-strong)" strokeWidth="5" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(len * value) / 100} ${len}`} />
      </svg>
      <span className="tnum font-display absolute inset-0 flex items-center justify-center text-base font-semibold">{n(value)}</span>
    </div>
  );
}
