"use client";

import Link from "next/link";
import { ArrowRight, Award, ClipboardCheck, FlaskConical, PlayCircle, Search } from "lucide-react";
import { DeptArtFor } from "@/components/illustrations";
import { type Department } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";
import { useCourses } from "@/lib/public-courses";

/* What every department comes with, whichever one you pick. */
const INCLUDED = [
  { icon: PlayCircle, h: "Lessons you can follow", p: "Short videos, readings and the legal texts, in Bangla and English." },
  { icon: FlaskConical, h: "A practical lab", p: "Real consignments and returns where an AI officer questions your answers." },
  { icon: ClipboardCheck, h: "Exams that count", p: "Timed papers, case studies and a viva, marked against a published rubric." },
  { icon: Award, h: "A certificate to show", p: "Pass and get a certificate with a serial number anyone can verify." },
] as const;

export default function Departments() {
  const { departments } = useDepartments();
  const { courses } = useCourses();
  const { t, n } = useT();

  const count = (id: string) => (courses ?? []).filter((c) => c.department === id).length;
  const stats = [
    [n(departments.length), t("departments")],
    [courses ? n(courses.length) : "—", t("courses")],
    [n(departments.reduce((s, d) => s + d.categories.length, 0)), t("categories")],
    [n(departments.reduce((s, d) => s + d.learners, 0).toLocaleString("en-IN")), t("learners")],
  ] as const;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      {/* header */}
      <header className="grid gap-8 border-b border-line pb-10 pt-14 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-16">
        <div>
          <p className="text-sm font-semibold text-accent-ink">{t("Departments")}</p>
          <h1 className="font-display mt-3 text-[2.1rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.8rem]">{t("Pick the area of trade law you work in")}</h1>
          <p className="mt-4 max-w-xl text-[1.05rem] leading-relaxed text-muted">
            {t("Each department has its own courses, practical labs and exams, written by people who do the work every day. Start with the one that matches the files on your desk.")}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
          {stats.map(([v, label]) => (
            <div key={label} className="bg-surface px-5 py-4">
              <dd className="tnum font-display text-2xl font-semibold tracking-tight">{v}</dd>
              <dt className="mt-0.5 text-sm text-muted">{label}</dt>
            </div>
          ))}
        </dl>
      </header>

      {/* the departments */}
      <section aria-label={t("All departments")} className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {departments.map((d) => (
          <DepartmentTile key={d.id} d={d} courses={courses ? count(d.id) : null} />
        ))}
      </section>

      {/* what every department includes */}
      <section className="mt-20">
        <h2 className="font-display text-[1.5rem] font-semibold tracking-tight sm:text-[1.8rem]">{t("Every department includes")}</h2>
        <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {INCLUDED.map(({ icon: Icon, h, p }) => (
            <div key={h} className="bg-surface p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                <Icon size={19} />
              </span>
              <h3 className="mt-4 font-semibold">{t(h)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(p)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* not sure where to start */}
      <section className="mt-16 flex flex-col gap-6 rounded-2xl border border-line bg-surface p-6 sm:p-8 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{t("Not sure which department?")}</h2>
          <p className="mt-2 text-muted">{t("Search every course by topic, law or form number, or see what a subscription covers.")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/courses" className="btn btn-primary btn-lg">
            <Search size={17} /> {t("Search all courses")}
          </Link>
          <Link href="/pricing" className="btn btn-glass btn-lg">
            {t("See pricing")}
          </Link>
        </div>
      </section>
    </div>
  );
}

/* One department: cover photo, name, what it covers, a few categories. */
function DepartmentTile({ d, courses }: { d: Department; courses: number | null }) {
  const { t, n, lang } = useT();
  const other = lang === "bn" ? d.name : d.nameBn;
  return (
    <Link href={`/departments/${d.id}`} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-xl hover:shadow-black/5">
      <div className="overflow-hidden border-b border-line">
        <DeptArtFor id={d.id} hue={d.hue} cover={d.cover} className="w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-semibold tracking-tight">{lang === "bn" ? d.nameBn : d.name}</h2>
          {other && other !== d.name && <span className="shrink-0 text-xs text-faint">{other}</span>}
        </div>
        <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-muted">{t(d.tagline)}</p>

        <p className="tnum mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-faint">
          <span>
            {courses === null ? "—" : n(courses)} {t(courses === 1 ? "course" : "courses")}
          </span>
          <span aria-hidden>·</span>
          <span>
            {n(d.categories.length)} {t("categories")}
          </span>
        </p>

        {d.categories.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {d.categories.slice(0, 3).map((c) => (
              <li key={c} className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[0.72rem] text-muted">
                {t(c)}
              </li>
            ))}
            {d.categories.length > 3 && <li className="px-1 py-0.5 text-[0.72rem] text-faint">+{n(d.categories.length - 3)}</li>}
          </ul>
        )}

        <span className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-semibold text-accent-ink">
          {t("Explore the department")}
          <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}
