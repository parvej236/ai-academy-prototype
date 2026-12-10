"use client";

import type { ReactNode } from "react";
import {
  Clock,
  GraduationCap,
  Languages,
  PlayCircle,
  UserRound,
} from "lucide-react";
import { Cover } from "@/components/ui";
import { getDepartment, type DeptId } from "@/lib/data";
import { useT } from "@/lib/i18n";

/* How the course will look in the catalogue, updated as the form changes. */
export function CoursePreview({
  title,
  department,
  category,
  level,
  language,
  instructors,
  summary,
  lessons,
  hours,
  hue,
  banner,
  placeholder = "Your course title",
}: {
  title: string;
  department: DeptId;
  category: string;
  level: string;
  language: string;
  instructors: string[];
  summary?: string;
  lessons?: number;
  hours?: number;
  hue?: number;
  banner?: string;
  placeholder?: string;
}) {
  const { t, n } = useT();
  const dept = getDepartment(department);
  const code =
    (title.match(/[A-Za-z0-9]+/g) ?? [])
      .filter(
        (w) =>
          !["and", "of", "the", "for", "in", "a", "an", "to"].includes(
            w.toLowerCase(),
          ),
      )
      .slice(0, 3)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "NC";
  const row = (Icon: typeof Clock, text: ReactNode) => (
    <li className="flex items-center gap-2">
      <Icon size={14} className="shrink-0 text-faint" />{" "}
      <span className="min-w-0 truncate">{text}</span>
    </li>
  );
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <p className="border-b border-line px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-faint">
        {t("Preview")}
      </p>
      <Cover
        code={code}
        hue={hue ?? dept?.hue ?? 200}
        category={category}
        banner={banner}
        className={banner ? "aspect-[16/9]" : "h-36"}
      />
      <div className="p-4">
        <p className="text-xs font-medium text-accent-ink">
          {dept?.name} · {category}
        </p>
        <p
          className={`mt-1 font-semibold leading-snug ${title.trim() ? "" : "text-faint"}`}
        >
          {title.trim() || t(placeholder)}
        </p>
        {summary?.trim() && (
          <p className="mt-1.5 line-clamp-3 text-sm text-muted">{summary}</p>
        )}
        <ul className="mt-3 space-y-1.5 text-sm text-muted">
          {row(
            UserRound,
            instructors.filter(Boolean).length
              ? instructors.filter(Boolean).join(", ")
              : t("No instructor yet"),
          )}
          {row(GraduationCap, t(level))}
          {row(Languages, t(language))}
          {lessons !== undefined &&
            row(
              PlayCircle,
              `${n(lessons)} ${t(lessons === 1 ? "lesson" : "lessons")}${hours ? ` · ${n(hours)} ${t("h")}` : ""}`,
            )}
        </ul>
      </div>
    </div>
  );
}

/* A short numbered list, e.g. what happens after creating a course */
export function Steps({ title, steps }: { title: string; steps: string[] }) {
  const { t, n } = useT();
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-sm font-semibold">{t(title)}</p>
      <ol className="mt-3 space-y-2.5 text-sm text-muted">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-2.5">
            <span className="tnum flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/12 text-[0.7rem] font-semibold text-accent-ink">
              {n(i + 1)}
            </span>
            {t(s)}
          </li>
        ))}
      </ol>
    </div>
  );
}
