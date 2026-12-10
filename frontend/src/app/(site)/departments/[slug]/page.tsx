"use client";

import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { BookOpen, ChevronLeft, Clock, Layers, Loader2, Radio, Search, SlidersHorizontal, Users } from "lucide-react";
import { CourseCard } from "@/components/course-card";
import { DeptArtFor } from "@/components/illustrations";
import { Badge, Empty, cx } from "@/components/ui";
import { courseLanguages, fmtDateTime, getDepartment, liveClasses, type CourseLanguage } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";
import { useCourses } from "@/lib/public-courses";

const levels = ["Foundation", "Intermediate", "Advanced"] as const;
type Sort = "popular" | "rating" | "newest" | "short";

export default function DepartmentPage() {
  return (
    <Suspense>
      <Department />
    </Suspense>
  );
}

/* One department: what it covers, then its courses with a category list
   on the side and search, level, language and sort above the grid. */
function Department() {
  const { departments, loaded } = useDepartments();
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const d = getDepartment(slug);
  const { t, n, lang } = useT();
  const [cat, setCat] = useState(() => params.get("cat") || "All");
  const [level, setLevel] = useState<(typeof levels)[number] | "Any">("Any");
  const [language, setLanguage] = useState<CourseLanguage | "Any">("Any");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("popular");

  const { courses, error } = useCourses();
  const all = useMemo(() => (courses ?? []).filter((c) => c.department === slug && (c.status === "published" || c.status === "review")), [courses, slug]);
  const list = useMemo(() => {
    const r = all
      .filter((c) => cat === "All" || c.category === cat)
      .filter((c) => level === "Any" || c.level === level)
      .filter((c) => language === "Any" || c.language === language)
      .filter((c) => (c.title + c.summary + c.category + c.instructor).toLowerCase().includes(q.trim().toLowerCase()));
    const by: Record<Sort, (a: (typeof r)[number], b: (typeof r)[number]) => number> = {
      popular: (a, b) => b.learners - a.learners,
      rating: (a, b) => b.rating - a.rating,
      newest: (a, b) => +new Date(b.updated) - +new Date(a.updated),
      short: (a, b) => a.hours - b.hours,
    };
    return [...r].sort(by[sort]);
  }, [all, cat, level, language, q, sort]);

  // a department added in the admin panel isn't in the seeded list: wait for the live one
  if (!d && !loaded)
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-faint">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  if (!d) notFound();

  const name = lang === "bn" ? d.nameBn : d.name;
  const live = liveClasses.filter((l) => l.status !== "recorded" && all.some((c) => c.slug === l.course));
  const filtered = cat !== "All" || level !== "Any" || language !== "Any" || !!q;
  const clear = () => {
    setCat("All");
    setLevel("Any");
    setLanguage("Any");
    setQ("");
  };
  const count = (c: string) => all.filter((x) => x.category === c).length;
  const hours = Math.round(all.reduce((h, c) => h + c.hours, 0));
  const cats = ["All", ...d.categories.filter((c) => count(c) > 0)];
  const stats: [typeof BookOpen, string, string][] = [
    [BookOpen, n(all.length), all.length === 1 ? "course" : "courses"],
    [Layers, n(cats.length - 1), cats.length === 2 ? "category" : "categories"],
    [Users, n(d.learners.toLocaleString("en-IN")), "learners"],
    [Clock, n(hours.toLocaleString("en-IN")), "hours of content"],
  ];

  return (
    <div className="overflow-x-clip">
      {/* hero band */}
      <section className="relative">
        <div className="absolute inset-y-0 -z-10 border-b border-line bg-surface" style={{ left: "-100vw", right: "-100vw" }} aria-hidden />
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
          <Link href="/departments" className="inline-flex items-center gap-1 text-sm text-faint hover:text-text">
            <ChevronLeft size={15} /> {t("All departments")}
          </Link>
          <div className="mt-6 grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_460px]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">{t("Department")}</p>
              <h1 className="font-display mt-2 text-[2.2rem] font-semibold leading-tight tracking-tight sm:text-[2.9rem]">
                {name} <span className="text-[0.55em] font-medium text-faint">{lang === "bn" ? d.name : d.nameBn}</span>
              </h1>
              {d.tagline && <p className="mt-3 text-lg text-text">{t(d.tagline)}</p>}
              <p className="mt-3 max-w-2xl leading-relaxed text-muted">{t(d.description)}</p>
              {d.forWho.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-faint">{t("Made for")}</span>
                  {d.forWho.map((w) => (
                    <Badge key={w}>{t(w)}</Badge>
                  ))}
                </div>
              )}
            </div>
            <DeptArtFor id={d.id} hue={d.hue} cover={d.cover} className="w-full rounded-2xl" />
          </div>
          <dl className="mt-10 grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-paper lg:grid-cols-4">
            {stats.map(([Icon, value, label], i) => (
              <div key={label} className={cx("flex items-center gap-3 px-5 py-4", i % 2 === 1 && "border-l border-line", i >= 2 && "border-t border-line lg:border-t-0", i === 2 && "lg:border-l")}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                  <Icon size={18} />
                </span>
                <div>
                  <dd className="tnum text-xl font-semibold">{value}</dd>
                  <dt className="text-xs text-faint">{t(label)}</dt>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* categories: a side list on wide screens, a chip row on phones */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="mb-3 hidden text-xs font-semibold uppercase tracking-wide text-faint lg:block">{t("Categories")}</h2>
            <nav aria-label={t("Categories")} className="thin-scroll -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <ul className="flex w-max gap-2 lg:w-auto lg:flex-col lg:gap-0.5">
                {cats.map((c) => {
                  const on = cat === c;
                  return (
                    <li key={c}>
                      <button
                        onClick={() => setCat(c)}
                        aria-pressed={on}
                        className={cx(
                          "flex w-full items-center justify-between gap-3 rounded-full border px-3.5 py-2 text-left text-sm font-medium transition-colors lg:rounded-lg lg:border-transparent",
                          on ? "border-accent bg-accent text-on-accent lg:bg-accent/10 lg:text-accent-ink" : "border-line bg-surface text-muted hover:text-text lg:bg-transparent lg:hover:bg-tint/[0.04]",
                        )}
                      >
                        <span className="truncate">{t(c === "All" ? "All courses" : c)}</span>
                        <span className={cx("tnum text-xs", on ? "opacity-80" : "text-faint")}>{n(c === "All" ? all.length : count(c))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>

          <div className="min-w-0">
            {/* toolbar */}
            <div className="grid gap-3 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
              <label className="relative sm:col-span-2 lg:col-span-1">
                <span className="sr-only">{t("Search courses")}</span>
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
                <input value={q} onChange={(e) => setQ(e.target.value)} className="field !rounded-xl pl-10" placeholder={t("Search in this department")} />
              </label>
              <select className="field !rounded-xl" value={level} onChange={(e) => setLevel(e.target.value as (typeof levels)[number] | "Any")} aria-label={t("Level")}>
                <option value="Any">{t("Any level")}</option>
                {levels.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
              <select className="field !rounded-xl" value={language} onChange={(e) => setLanguage(e.target.value as CourseLanguage | "Any")} aria-label={t("Language")}>
                <option value="Any">{t("Any language")}</option>
                {courseLanguages.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
              <select className="field !rounded-xl" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("Sort")}>
                <option value="popular">{t("Most popular")}</option>
                <option value="rating">{t("Highest rated")}</option>
                <option value="newest">{t("Recently updated")}</option>
                <option value="short">{t("Shortest first")}</option>
              </select>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 text-sm">
              <p className="tnum flex items-center gap-2 text-muted">
                <SlidersHorizontal size={14} className="text-faint" />
                {n(list.length)} {list.length === 1 ? t("course") : t("courses")}
                {cat !== "All" && <span className="text-faint">· {t(cat)}</span>}
              </p>
              {filtered && (
                <button onClick={clear} className="font-semibold text-accent-ink hover:underline">
                  {t("Clear filters")}
                </button>
              )}
            </div>

            {!courses ? (
              <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted">
                {error ? (
                  t("Couldn't load the courses. Refresh to try again.")
                ) : (
                  <>
                    <Loader2 size={16} className="animate-spin" /> {t("Loading courses…")}
                  </>
                )}
              </p>
            ) : list.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-surface">
                <Empty
                  title={all.length ? "No courses match those filters" : "No courses here yet"}
                  body={all.length ? "Try another category or clear the filters." : "Courses for this department are being written. Subscribers hear as soon as one opens."}
                  action={
                    all.length ? (
                      <button className="btn btn-glass" onClick={clear}>
                        {t("Clear filters")}
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((c) => (
                  <CourseCard key={c.slug} c={c} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* live classes + other departments */}
        <div className="mt-16 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <section className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="flex items-center gap-2 font-semibold">
              <Radio size={16} className="text-orchid" /> {t("Upcoming live classes in this department")}
            </h2>
            {live.length === 0 ? (
              <p className="mt-3 text-sm text-muted">{t("No live classes scheduled yet. Subscribers are notified as soon as one is.")}</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {live.map((l) => (
                  <li key={l.id} className="flex items-center gap-4 rounded-xl border border-line px-4 py-3">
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
          <section className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-semibold">{t("Other departments")}</h2>
            <ul className="mt-4 space-y-1">
              {departments
                .filter((x) => x.id !== d.id)
                .map((x) => (
                  <li key={x.id}>
                    <Link href={`/departments/${x.id}`} className="flex items-center gap-4 rounded-xl p-2 transition-colors hover:bg-tint/[0.03]">
                      <DeptArtFor id={x.id} hue={x.hue} cover={x.cover} className="h-14 w-[90px] shrink-0 rounded-lg" />
                      <div className="min-w-0">
                        <p className="font-semibold">{lang === "bn" ? x.nameBn : x.name}</p>
                        <p className="truncate text-xs text-muted">{t(x.tagline)}</p>
                      </div>
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
