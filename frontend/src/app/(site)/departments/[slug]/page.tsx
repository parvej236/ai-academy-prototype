"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronLeft, Loader2, Radio, Search } from "lucide-react";
import { CourseCard } from "@/components/course-card";
import { DeptArt } from "@/components/illustrations";
import { Avatar, Badge, Empty, cx } from "@/components/ui";
import { courseLanguages, courseTypes, departments, fmtDateTime, getDepartment, liveClasses, type CourseLanguage, type CourseType } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useCourses } from "@/lib/public-courses";

const levels = ["Foundation", "Intermediate", "Advanced"] as const;
type Sort = "popular" | "rating" | "newest" | "short";

export default function DepartmentPage() {
  const { slug } = useParams<{ slug: string }>();
  const d = getDepartment(slug);
  const { t, n, lang } = useT();
  const [cat, setCat] = useState("All");
  const [type, setType] = useState<CourseType | "Any">("Any");
  const [level, setLevel] = useState<(typeof levels)[number] | "Any">("Any");
  const [language, setLanguage] = useState<CourseLanguage | "Any">("Any");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("popular");

  const { courses, error } = useCourses();
  const all = useMemo(() => (courses ?? []).filter((c) => c.department === slug), [courses, slug]);
  const list = useMemo(() => {
    const r = all
      .filter((c) => cat === "All" || c.category === cat)
      .filter((c) => type === "Any" || c.type === type)
      .filter((c) => level === "Any" || c.level === level)
      .filter((c) => language === "Any" || c.language === language)
      .filter((c) => (c.title + c.summary + c.category + c.instructor).toLowerCase().includes(q.toLowerCase()));
    const by: Record<Sort, (a: (typeof r)[number], b: (typeof r)[number]) => number> = {
      popular: (a, b) => b.learners - a.learners,
      rating: (a, b) => b.rating - a.rating,
      newest: (a, b) => +new Date(b.updated) - +new Date(a.updated),
      short: (a, b) => a.hours - b.hours,
    };
    return [...r].sort(by[sort]);
  }, [all, cat, type, level, language, q, sort]);

  if (!d) notFound();
  const Art = DeptArt[d.id];
  const live = liveClasses.filter((l) => l.status !== "recorded" && all.some((c) => c.slug === l.course));
  const filtered = cat !== "All" || type !== "Any" || level !== "Any" || language !== "Any" || q;
  const clear = () => {
    setCat("All");
    setType("Any");
    setLevel("Any");
    setLanguage("Any");
    setQ("");
  };
  const count = (c: string) => all.filter((x) => x.category === c).length;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <Link href="/departments" className="inline-flex items-center gap-1 text-sm text-faint hover:text-text">
        <ChevronLeft size={15} /> {t("Departments")}
      </Link>

      {/* header */}
      <section className="mt-5 grid items-center gap-8 lg:grid-cols-[1fr_440px]">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="font-display text-[2.1rem] font-semibold tracking-tight sm:text-[2.7rem]">
              {lang === "bn" ? d.nameBn : d.name} {lang === "bn" ? "বিভাগ" : "department"}
            </h1>
            <span className="text-lg text-faint">{lang === "bn" ? d.name : d.nameBn}</span>
          </div>
          <p className="mt-4 max-w-2xl leading-relaxed text-muted">{t(d.description)}</p>
          <dl className="tnum mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <div>
              <dd className="text-lg font-semibold">{n(all.length)}</dd>
              <dt className="text-faint">{t("courses")}</dt>
            </div>
            <div>
              <dd className="text-lg font-semibold">{n(d.categories.length)}</dd>
              <dt className="text-faint">{t("categories")}</dt>
            </div>
            <div>
              <dd className="text-lg font-semibold">{n(d.learners.toLocaleString("en-IN"))}</dd>
              <dt className="text-faint">{t("learners")}</dt>
            </div>
            <div>
              <dd className="text-lg font-semibold">{n(all.reduce((h, c) => h + c.hours, 0))}</dd>
              <dt className="text-faint">{t("hours of content")}</dt>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-sm text-faint">{t("For")}</span>
            {d.forWho.map((w) => (
              <Badge key={w}>{t(w)}</Badge>
            ))}
          </div>
          <div className="glass mt-6 flex w-fit items-center gap-3 !rounded-2xl px-4 py-3">
            <Avatar name={d.head} size={38} />
            <div className="text-sm">
              <p className="font-semibold">{d.head}</p>
              <p className="text-xs text-faint">
                {t("Head of department")}, {d.headTitle}
              </p>
            </div>
          </div>
        </div>
        <Art className="w-full rounded-[22px]" />
      </section>

      {/* categories */}
      <nav aria-label={t("Categories")} className="thin-scroll -mx-4 mt-12 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {["All", ...d.categories.filter((c) => count(c) > 0)].map((c) => {
            const on = cat === c;
            return (
              <li key={c}>
                <button
                  onClick={() => setCat(c)}
                  aria-pressed={on}
                  className={cx(
                    "flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors duration-150",
                    on ? "border-accent bg-accent text-ink" : "border-line bg-white text-muted hover:text-text",
                  )}
                >
                  {t(c)}
                  <span className={cx("tnum text-xs", on ? "text-white/75" : "text-faint")}>{n(c === "All" ? all.length : count(c))}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* filters */}
      <div className="glass mt-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <label className="relative">
          <span className="sr-only">{t("Search courses")}</span>
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field !rounded-full pl-10" placeholder={t("Search in this department")} />
        </label>
        <select className="field !rounded-full" value={type} onChange={(e) => setType(e.target.value as CourseType | "Any")} aria-label={t("Course type")}>
          <option value="Any">{t("Any type")}</option>
          {courseTypes.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select className="field !rounded-full" value={level} onChange={(e) => setLevel(e.target.value as (typeof levels)[number] | "Any")} aria-label={t("Level")}>
          <option value="Any">{t("Any level")}</option>
          {levels.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select className="field !rounded-full" value={language} onChange={(e) => setLanguage(e.target.value as CourseLanguage | "Any")} aria-label={t("Language")}>
          <option value="Any">{t("Any language")}</option>
          {courseLanguages.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select className="field !rounded-full" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("Sort")}>
          <option value="popular">{t("Most popular")}</option>
          <option value="rating">{t("Highest rated")}</option>
          <option value="newest">{t("Recently updated")}</option>
          <option value="short">{t("Shortest first")}</option>
        </select>
      </div>

      <div className="mt-5 flex items-center justify-between text-sm">
        <p className="tnum text-muted">
          {n(list.length)} {list.length === 1 ? t("course") : t("courses")}
          {cat !== "All" && <> {lang === "bn" ? `(${t(cat)})` : `in ${cat}`}</>}
        </p>
        {filtered && (
          <button onClick={clear} className="font-semibold text-accent-ink hover:underline">
            {t("Clear filters")}
          </button>
        )}
      </div>

      {!courses ? (
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted">
          {error ? t("Couldn't load the courses. Refresh to try again.") : <><Loader2 size={16} className="animate-spin" /> {t("Loading courses…")}</>}
        </p>
      ) : list.length === 0 ? (
        <div className="glass mt-4">
          <Empty title="No courses match those filters" body="Try another category or clear the filters." action={<button className="btn btn-glass" onClick={clear}>{t("Clear filters")}</button>} />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <CourseCard key={c.slug} c={c} />
          ))}
        </div>
      )}

      {/* live classes + other departments */}
      <div className="mt-16 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <section className="glass p-6">
          <h2 className="flex items-center gap-2 font-semibold">
            <Radio size={16} className="text-orchid" /> {t("Upcoming live classes in this department")}
          </h2>
          {live.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t("No live classes scheduled yet. Subscribers are notified as soon as one is.")}</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {live.map((l) => (
                <li key={l.id} className="glass-inset flex items-center gap-4 px-4 py-3">
                  {l.status === "live" ? (
                    <Badge tone="rose" dot>
                      {t("Live now")}
                    </Badge>
                  ) : (
                    <span className="tnum w-28 shrink-0 text-xs text-faint">{fmtDateTime(l.start)}</span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{l.title}</p>
                    <p className="text-xs text-faint">{l.expert}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link href="/live" className="btn btn-glass btn-sm mt-5">
            {t("See all live classes")}
          </Link>
        </section>
        <section className="glass p-6">
          <h2 className="font-semibold">{t("Other departments")}</h2>
          <ul className="mt-4 space-y-2">
            {departments
              .filter((x) => x.id !== d.id)
              .map((x) => {
                const A = DeptArt[x.id];
                return (
                  <li key={x.id}>
                    <Link href={`/departments/${x.id}`} className="flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-tint/[0.03]">
                      <A className="h-14 w-[90px] shrink-0 rounded-xl" />
                      <div className="min-w-0">
                        <p className="font-semibold">{lang === "bn" ? x.nameBn : x.name}</p>
                        <p className="truncate text-xs text-muted">{t(x.tagline)}</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
    </div>
  );
}
