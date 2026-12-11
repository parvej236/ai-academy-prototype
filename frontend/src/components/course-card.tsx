"use client";

import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Languages,
  PlayCircle,
  Star,
  Users,
} from "lucide-react";
import { Cover, cx } from "@/components/ui";
import { courseDept, lessonCount, type Course } from "@/lib/data";
import { useT } from "@/lib/i18n";

/* One course card used by the department pages and the catalogue: the cover
   with the level on it, category and title, the instructor, then a footer
   row with the rating, learners and length. */
export function CourseCard({
  c,
  href,
  showDept = false,
}: {
  c: Course;
  href?: string;
  showDept?: boolean;
}) {
  const { t, n, lang } = useT();
  const d = courseDept(c);
  return (
    <Link
      href={href ?? `/courses/${c.slug}`}
      className="lift group flex flex-col overflow-hidden rounded-[20px] border border-line bg-surface"
    >
      <div className="relative">
        <Cover
          code={c.code}
          hue={c.hue}
          banner={c.banner}
          category={c.category}
          className="h-36"
        />
        <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-ink">
          {t(c.level)}
        </span>
        {c.status === "review" && (
          <span className="absolute right-3 top-3">
            <span className="rounded-full bg-amber px-2.5 py-0.5 text-xs font-semibold text-white">{t("Coming soon")}</span>
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="truncate text-xs font-semibold text-accent-ink">
          {showDept && <>{lang === "bn" ? d.nameBn : d.name} · </>}
          {t(c.category)}
        </p>
        <h3 className="mt-1.5 line-clamp-2 font-semibold leading-snug transition-colors group-hover:text-accent-ink">
          {c.title}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">
          {c.summary}
        </p>
        {c.instructor && (
          <p className="mt-3 truncate text-xs text-faint">{c.instructor}</p>
        )}
        <div className="mt-auto pt-4">
          <div className="flex items-center gap-3 border-t border-line pt-3.5 text-xs text-muted">
            {c.learners > 0 ? (
              <span className="tnum flex items-center gap-1 font-semibold text-text">
                <Star size={13} className="fill-amber text-amber" />{" "}
                {n(c.rating)}
              </span>
            ) : null}
            {c.learners > 0 && (
              <span className="tnum flex items-center gap-1">
                <Users size={13} /> {n(c.learners.toLocaleString("en-IN"))}
              </span>
            )}
            <span className="tnum flex items-center gap-1">
              <Clock size={13} /> {n(c.hours)} {t("h")}
            </span>
            <ArrowRight
              size={15}
              className="ml-auto text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent-ink"
            />
          </div>
        </div>
      </div>
    </Link>
  );
}

/* The same course as one wide row, for the list view. */
export function CourseRow({ c, href }: { c: Course; href?: string }) {
  const { t, n } = useT();
  return (
    <Link
      href={href ?? `/courses/${c.slug}`}
      className="lift group flex flex-col overflow-hidden rounded-[20px] border border-line bg-surface sm:flex-row"
    >
      <div className="relative sm:w-56 sm:shrink-0">
        <Cover
          code={c.code}
          hue={c.hue}
          banner={c.banner}
          category={c.category}
          className="h-32 sm:h-full sm:min-h-36"
        />
        {c.status === "review" && (
          <span className="absolute right-3 top-3">
            <span className="rounded-full bg-amber px-2.5 py-0.5 text-xs font-semibold text-white">{t("Coming soon")}</span>
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <p className="text-xs font-semibold text-accent-ink">
          {t(c.category)}{" "}
          <span className="font-normal text-faint">· {t(c.level)}</span>
        </p>
        <h3 className="mt-1.5 font-semibold leading-snug transition-colors group-hover:text-accent-ink">
          {c.title}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">
          {c.summary}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-4 text-xs text-muted">
          {c.instructor && (
            <span className="truncate text-faint">{c.instructor}</span>
          )}
          {c.learners > 0 && (
            <span className="tnum flex items-center gap-1 font-semibold text-text">
              <Star size={13} className="fill-amber text-amber" /> {n(c.rating)}
            </span>
          )}
          <span className="tnum flex items-center gap-1">
            <PlayCircle size={13} /> {n(lessonCount(c))} {t("lessons")}
          </span>
          <span className="tnum flex items-center gap-1">
            <Clock size={13} /> {n(c.hours)} {t("h")}
          </span>
          <span className="flex items-center gap-1">
            <Languages size={13} /> {t(c.language)}
          </span>
          <span
            className={cx(
              "ml-auto hidden items-center gap-1 font-semibold text-accent-ink sm:flex",
            )}
          >
            {t("View course")}{" "}
            <ArrowRight
              size={14}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </span>
        </div>
      </div>
    </Link>
  );
}
