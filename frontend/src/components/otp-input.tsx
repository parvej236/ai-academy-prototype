"use client";

import { useRef } from "react";
import { useT } from "@/lib/i18n";

/* Six boxes for a one-time code: typing moves forward, backspace moves back,
   pasting or SMS/email autofill fills them all, and `onComplete` fires when
   the sixth digit lands. */
export function OtpInput({ value, onChange, onComplete, disabled }: { value: string[]; onChange: (v: string[]) => void; onComplete?: (code: string) => void; disabled?: boolean }) {
  const { t } = useT();
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const put = (i: number, raw: string) => {
    const ds = raw.replace(/\D/g, "").slice(0, 6 - i).split("");
    const next = [...value];
    if (!ds.length) {
      next[i] = "";
      return onChange(next);
    }
    ds.forEach((d, k) => (next[i + k] = d));
    onChange(next);
    refs.current[Math.min(5, i + ds.length)]?.focus();
    if (next.every(Boolean)) onComplete?.(next.join(""));
  };

  return (
    <div className="flex justify-between gap-2">
      {value.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          onChange={(e) => put(i, e.target.value)}
          onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && refs.current[i - 1]?.focus()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoFocus={i === 0}
          aria-label={`${t("Digit")} ${i + 1}`}
          className="field tnum font-display !h-14 !w-12 text-center !text-xl sm:!w-14"
        />
      ))}
    </div>
  );
}

export const emptyCode = () => ["", "", "", "", "", ""];

/* Development only: the backend echoes codes when there's no SMTP. */
export function DevCode({ code }: { code: string | null }) {
  const { t } = useT();
  if (!code) return null;
  return (
    <p className="mt-3 rounded-xl border border-dashed border-accent/40 bg-accent/[0.06] px-3 py-2 text-center text-xs text-muted">
      {t("Development mode: your code is")} <span className="tnum font-semibold text-text">{code}</span>
    </p>
  );
}
