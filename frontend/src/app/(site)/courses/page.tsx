"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { CourseCard } from "@/components/course-card";
import { Empty, Tabs } from "@/components/ui";
import { courseTypes, departments, type CourseType, type DeptId } from "@/lib/data";
import { useCourses } from "@/lib/public-courses";
import { useT } from "@/lib/i18n";

const levels = ["Any level", "Foundation", "Intermediate", "Advanced"] as const;

/* Every course across the four departments, for people who know what they're looking for. */
export default function CoursesPage() {
  const { t, n, lang } = useT();
  const [dept, setDept] = useState<DeptId | "all">("all");
  const [cat, setCat] = useState("All");
  const [type, setType] = useState<CourseType | "Any">("Any");
  const [level, setLevel] = useState<(typeof levels)[number]>("Any level");
  const [q, setQ] = useState("");
  const { courses, error } = useCourses();

  const cats = dept === "all" ? [] : departments.find((d) => d.id === dept)!.categories;
  const list = useMemo(
    () =>
      (courses ?? [])
        .filter((c) => c.status === "published" || c.status === "review")
        .filter((c) => dept === "all" || c.department === dept)
        .filter((c) => cat === "All" || c.category === cat)
        .filter((c) => type === "Any" || c.type === type)
        .filter((c) => level === "Any level" || c.level === level)
        .filter((c) => (c.title + c.summary + c.audience.join(" ") + c.category).toLowerCase().includes(q.toLowerCase())),
    [courses, dept, cat, type, level, q],
  );
  const clear = () => {
    setDept("all");
    setCat("All");
    setType("Any");
    setLevel("Any level");
    setQ("");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h1 className="font-display text-[2rem] font-semibold tracking-tight sm:text-[2.6rem]">{t("All courses")}</h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Every course across the four departments. Preview lessons are open to everyone.")}{" "}
        <Link href="/departments" className="font-semibold text-accent-ink hover:underline">
          {t("Browse by department")}
        </Link>
      </p>

      <Tabs
        className="mt-8"
        value={dept}
        onChange={(v) => {
          setDept(v);
          setCat("All");
        }}
        tabs={[{ id: "all" as const, label: t("All departments") }, ...departments.map((d) => ({ id: d.id, label: lang === "bn" ? d.nameBn : d.name }))]}
      />

      <div className="glass mt-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <label className="relative sm:col-span-2 lg:col-span-1">
          <span className="sr-only">{t("Search courses")}</span>
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field !rounded-full pl-10" placeholder={t("Search by topic, e.g. valuation, VDS, writ")} />
        </label>
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="field !rounded-full" aria-label={t("Category")} disabled={dept === "all"}>
          <option value="All">{dept === "all" ? t("Pick a department first") : t("Any category")}</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {t(c)}
            </option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value as CourseType | "Any")} className="field !rounded-full" aria-label={t("Course type")}>
          <option value="Any">{t("Any type")}</option>
          {courseTypes.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value as (typeof levels)[number])} className="field !rounded-full" aria-label={t("Level")}>
          {levels.map((l) => (
            <option key={l} value={l}>
              {t(l)}
            </option>
          ))}
        </select>
      </div>

      {courses && (
        <p className="tnum mt-5 text-sm text-muted">
          {n(list.length)} {list.length === 1 ? t("course") : t("courses")}
        </p>
      )}

      {!courses ? (
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted">
          {error ? t("Couldn't load the courses. Refresh to try again.") : <><Loader2 size={16} className="animate-spin" /> {t("Loading courses…")}</>}
        </p>
      ) : list.length === 0 ? (
        <div className="glass mt-4">
          <Empty title="No courses match those filters" body="Clear the search or pick a different department." action={<button className="btn btn-glass" onClick={clear}>{t("Clear filters")}</button>} />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <CourseCard key={c.slug} c={c} showDept={dept === "all"} />
          ))}
        </div>
      )}
    </div>
  );
}
