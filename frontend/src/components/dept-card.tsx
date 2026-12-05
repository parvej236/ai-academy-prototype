"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DeptArt } from "@/components/illustrations";
import { Avatar } from "@/components/ui";
import { type Department } from "@/lib/data";
import { useCourses } from "@/lib/public-courses";
import { useT } from "@/lib/i18n";

/* Compact department card: illustration on the left, facts on the right.
   Used on the departments page and the home page. */
export function DeptCard({ d, showHead = false }: { d: Department; showHead?: boolean }) {
  const { t, n, lang } = useT();
  const Art = DeptArt[d.id];
  const { courses } = useCourses();
  const count = (courses ?? []).filter((c) => c.department === d.id).length;
  return (
    <Link href={`/departments/${d.id}`} className="glass lift group flex items-stretch gap-4 overflow-hidden p-3">
      <Art className="h-auto w-[38%] max-w-[200px] shrink-0 self-center rounded-[14px] sm:w-[40%]" />
      <div className="flex min-w-0 flex-1 flex-col py-1 pr-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display truncate text-lg font-semibold tracking-tight">{lang === "bn" ? d.nameBn : d.name}</h3>
          <span className="shrink-0 text-xs text-faint">{lang === "bn" ? d.name : d.nameBn}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-sm leading-snug text-muted">{t(d.tagline)}</p>
        <p className="tnum mt-2 text-xs text-faint">
          {n(count)} {t("courses")}, {n(d.categories.length)} {t("categories")}, {n(d.learners.toLocaleString("en-IN"))} {t("learners")}
        </p>
        <ul className="mt-2.5 hidden flex-wrap gap-1.5 sm:flex">
          {d.categories.slice(0, 3).map((c) => (
            <li key={c} className="rounded-full border border-line bg-white px-2 py-0.5 text-[0.72rem] text-muted">
              {t(c)}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          {showHead ? (
            <span className="flex min-w-0 items-center gap-2 text-xs">
              <Avatar name={d.head} size={22} />
              <span className="truncate text-muted">{d.head}</span>
            </span>
          ) : (
            <span />
          )}
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-accent-ink">
            {t("Explore")}
            <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
