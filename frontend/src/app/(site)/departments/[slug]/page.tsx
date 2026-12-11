"use client";

import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowRight, BookOpen, ChevronRight, Clock, LayoutGrid, Layers, List, Loader2, Radio, Search, Users, X } from "lucide-react";
import { CourseCard, CourseRow } from "@/components/course-card";
import { DeptArtFor } from "@/components/illustrations";
import { Badge, Empty, cx } from "@/components/ui";
import { courseLanguages, fmtDateTime, getDepartment, liveClasses, type CourseLanguage } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";
import { useCourses } from "@/lib/public-courses";

const levels = ["Foundation", "Intermediate", "Advanced"] as const;
type Level = (typeof levels)[number];
type Sort = "popular" | "rating" | "newest" | "short";

export default function DepartmentPage() {
  return (
    <Suspense>
      <Department />
    </Suspense>
  );
}

/* One department: what it covers and its figures, then its courses with one
   filter panel (search, category, level, language) beside the results, which
   can be shown as cards or as a list. */
function Department() {
  const { departments, loaded } = useDepartments();
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const d = getDepartment(slug);
  const { t, n, lang } = useT();
  const [cat, setCat] = useState(() => params.get("cat") || "All");
  const [level, setLevel] = useState<Level | "Any">("Any");
  const [language, setLanguage] = useState<CourseLanguage | "Any">("Any");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("popular");
  const [view, setView] = useState<"grid" | "list">("grid");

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
  const clear = () => {
    setCat("All");
    setLevel("Any");
    setLanguage("Any");
    setQ("");
  };
  const count = (c: string) => all.filter((x) => x.category === c).length;
  const hours = Math.round(all.reduce((h, c) => h + c.hours, 0));
  const cats = d.categories.filter((c) => count(c) > 0);
  const stats: [typeof BookOpen, string, string][] = [
    [BookOpen, n(all.length), all.length === 1 ? "course" : "courses"],
    [Layers, n(cats.length), cats.length === 1 ? "category" : "categories"],
    [Users, n(d.learners.toLocaleString("en-IN")), "learners"],
    [Clock, n(hours.toLocaleString("en-IN")), "hours of content"],
  ];
  // what is filtering the list right now, each removable on its own
  const chips: [string, () => void][] = [
    ...(cat !== "All" ? [[t(cat), () => setCat("All")] as [string, () => void]] : []),
    ...(level !== "Any" ? [[t(level), () => setLevel("Any")] as [string, () => void]] : []),
    ...(language !== "Any" ? [[t(language), () => setLanguage("Any")] as [string, () => void]] : []),
    ...(q.trim() ? [[`“${q.trim()}”`, () => setQ("")] as [string, () => void]] : []),
  ];

  return (
    <div className="overflow-x-clip">
      {/* ---------- hero ---------- */}
      <section className="relative">
        <div className="absolute inset-y-0 -z-10 border-b border-line bg-surface" style={{ left: "-100vw", right: "-100vw" }} aria-hidden />
        <div className="mx-auto max-w-7xl px-4 pb-6 pt-6 sm:px-6 lg:pb-8">
          <nav aria-label={t("Breadcrumb")} className="flex items-center gap-1.5 text-sm text-faint">
            <Link href="/" className="hover:text-text">
              {t("Home")}
            </Link>
            <ChevronRight size={14} />
            <Link href="/departments" className="hover:text-text">
              {t("Departments")}
            </Link>
            <ChevronRight size={14} />
            <span className="font-medium text-text">{name}</span>
          </nav>

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_480px]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-accent-ink">{t("Department")}</p>
              <h1 className="font-display mt-3 text-[2.3rem] font-semibold leading-tight tracking-tight sm:text-[3rem]">
                {name} <span className="text-[0.5em] font-medium text-faint">{lang === "bn" ? d.name : d.nameBn}</span>
              </h1>
              {d.tagline && <p className="mt-3 text-lg font-medium">{t(d.tagline)}</p>}
              <p className="mt-3 max-w-2xl leading-relaxed text-muted">{t(d.description)}</p>
              {d.forWho.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-faint">{t("Made for")}</span>
                  {d.forWho.map((w) => (
                    <Badge key={w}>{t(w)}</Badge>
                  ))}
                </div>
              )}
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#courses" className="btn btn-primary">
                  {t("Browse courses")} <ArrowRight size={16} />
                </a>
                <Link href="/pricing" className="btn btn-glass">
                  {t("See plans")}
                </Link>
              </div>
            </div>
            <DeptArtFor id={d.id} hue={d.hue} cover={d.cover} className="w-full rounded-[22px] shadow-xl shadow-slate-900/10" />
          </div>

          <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-[20px] border border-line bg-paper lg:grid-cols-4">
            {stats.map(([Icon, value, label], i) => (
              <div key={label} className={cx("flex items-center gap-3.5 px-5 py-4", i % 2 === 1 && "border-l border-line", i >= 2 && "border-t border-line lg:border-t-0", i === 2 && "lg:border-l")}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                  <Icon size={18} />
                </span>
                <div>
                  <dd className="tnum font-display text-xl font-semibold">{value}</dd>
                  <dt className="text-xs text-faint">{t(label)}</dt>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ---------- courses ---------- */}
      <section id="courses" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-8 sm:px-6">
        <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">
          {t("Courses in")} {name}
        </h2>

        <div className="mt-4 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* filter panel */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[20px] border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <p className="text-sm font-semibold">{t("Filters")}</p>
                {chips.length > 0 && (
                  <button onClick={clear} className="text-xs font-semibold text-accent-ink hover:underline">
                    {t("Clear all")}
                  </button>
                )}
              </div>

              <div className="space-y-5 p-4">
                <label className="relative block">
                  <span className="sr-only">{t("Search courses")}</span>
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} className="field !rounded-xl !py-2 pl-9 text-sm" placeholder={t("Search in this department")} />
                </label>

                <fieldset>
                  <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">{t("Category")}</legend>
                  <ul className="thin-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
                    {["All", ...cats].map((c) => {
                      const on = cat === c;
                      return (
                        <li key={c} className="shrink-0">
                          <button
                            onClick={() => setCat(c)}
                            aria-pressed={on}
                            className={cx(
                              "flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors",
                              on ? "bg-accent font-semibold text-on-accent" : "text-muted hover:bg-tint/5 hover:text-text",
                            )}
                          >
                            <span className="truncate">{t(c === "All" ? "All courses" : c)}</span>
                            <span className={cx("tnum rounded-full px-1.5 text-xs", on ? "bg-white/20" : "text-faint")}>{n(c === "All" ? all.length : count(c))}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>

                <fieldset>
                  <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">{t("Level")}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {levels.map((x) => (
                      <Pill key={x} on={level === x} onClick={() => setLevel(level === x ? "Any" : x)}>
                        {t(x)}
                      </Pill>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">{t("Language")}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {courseLanguages.map((x) => (
                      <Pill key={x} on={language === x} onClick={() => setLanguage(language === x ? "Any" : x)}>
                        {t(x)}
                      </Pill>
                    ))}
                  </div>
                </fieldset>
              </div>
            </div>
          </aside>

          <div className="min-w-0">
            {/* results bar */}
            <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-line bg-surface px-4 py-2.5">
              <p className="tnum text-sm">
                <span className="font-semibold">{n(list.length)}</span> <span className="text-muted">{list.length === 1 ? t("course") : t("courses")}</span>
              </p>
              {chips.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {chips.map(([label, off]) => (
                    <li key={label}>
                      <button onClick={off} className="inline-flex items-center gap-1 rounded-full bg-accent/10 py-0.5 pl-2.5 pr-1.5 text-xs font-semibold text-accent-ink hover:bg-accent/15">
                        {label} <X size={12} aria-label={t("Remove")} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="ml-auto flex items-center gap-2">
                <label className="flex items-center gap-2 text-sm text-faint">
                  <span className="hidden sm:inline">{t("Sort by")}</span>
                  <select className="field !w-auto !rounded-lg !py-1.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("Sort")}>
                    <option value="popular">{t("Most popular")}</option>
                    <option value="rating">{t("Highest rated")}</option>
                    <option value="newest">{t("Recently updated")}</option>
                    <option value="short">{t("Shortest first")}</option>
                  </select>
                </label>
                <div className="hidden rounded-lg border border-line p-0.5 sm:flex" role="group" aria-label={t("View")}>
                  {(
                    [
                      ["grid", LayoutGrid, "Cards"],
                      ["list", List, "List"],
                    ] as const
                  ).map(([v, Icon, label]) => (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      aria-pressed={view === v}
                      aria-label={t(label)}
                      title={t(label)}
                      className={cx("flex h-8 w-8 items-center justify-center rounded-md transition-colors", view === v ? "bg-accent/10 text-accent-ink" : "text-faint hover:text-text")}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {!courses ? (
              <p className="mt-12 flex items-center justify-center gap-2 text-sm text-muted">
                {error ? (
                  t("Couldn't load the courses. Refresh to try again.")
                ) : (
                  <>
                    <Loader2 size={16} className="animate-spin" /> {t("Loading courses…")}
                  </>
                )}
              </p>
            ) : list.length === 0 ? (
              <div className="mt-4 rounded-[20px] border border-line bg-surface">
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
            ) : view === "list" ? (
              <div className="mt-4 space-y-3">
                {list.map((c) => (
                  <CourseRow key={c.slug} c={c} />
                ))}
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
      </section>

      {/* ---------- live classes + other departments ---------- */}
      <section className="mx-auto mt-14 max-w-7xl px-4 sm:px-6">
        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          <div className="rounded-[20px] border border-line bg-surface p-6 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-semibold">
                <Radio size={16} className="text-orchid" /> {t("Upcoming live classes in this department")}
              </h2>
              <Link href="/live" className="flex shrink-0 items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
                {t("See all")} <ArrowRight size={14} />
              </Link>
            </div>
            {live.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{t("No live classes scheduled yet. Subscribers are notified as soon as one is.")}</p>
            ) : (
              <ul className="mt-5 divide-y divide-line">
                {live.map((l) => (
                  <li key={l.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                    {l.status === "live" ? (
                      <Badge tone="rose" dot>
                        {t("Live now")}
                      </Badge>
                    ) : (
                      <span className="tnum w-28 shrink-0 text-xs font-medium text-faint">{fmtDateTime(l.start)}</span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{l.title}</p>
                      <p className="text-xs text-faint">{l.expert}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-[20px] border border-line bg-surface p-6 sm:p-7">
            <h2 className="font-semibold">{t("Other departments")}</h2>
            <ul className="mt-4 grid gap-2">
              {departments
                .filter((x) => x.id !== d.id)
                .map((x) => (
                  <li key={x.id}>
                    <Link href={`/departments/${x.id}`} className="group flex items-center gap-4 rounded-xl border border-transparent p-2 transition-colors hover:border-line hover:bg-surface-2">
                      <DeptArtFor id={x.id} hue={x.hue} cover={x.cover} className="h-14 w-[90px] shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{lang === "bn" ? x.nameBn : x.name}</p>
                        <p className="truncate text-xs text-muted">{t(x.tagline)}</p>
                      </div>
                      <ArrowRight size={16} className="shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent-ink" />
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

/* A toggle chip in the filter panel: pressing the active one clears it. */
function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cx("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", on ? "border-accent bg-accent text-on-accent" : "border-line text-muted hover:border-accent/40 hover:text-text")}
    >
      {children}
    </button>
  );
}
