"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DeptArt } from "@/components/illustrations";
import { Avatar } from "@/components/ui";
import { courses, departments } from "@/lib/data";
import { useT } from "@/lib/i18n";

export default function Departments() {
  const { t, n, lang } = useT();
  return (
    <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <div className="max-w-2xl">
        <h1 className="font-display text-[2rem] font-semibold tracking-tight sm:text-[2.6rem]">{t("Departments")}</h1>
        <p className="mt-3 text-muted">
          {t("Four departments, each led by a practitioner who has worked the area for years. Pick the one that matches the work on your desk.")}
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {departments.map((d) => {
          const Art = DeptArt[d.id];
          const list = courses.filter((c) => c.department === d.id && c.status !== "draft");
          return (
            <Link key={d.id} href={`/departments/${d.id}`} className="glass lift group flex flex-col overflow-hidden">
              <div className="p-3 pb-0">
                <Art className="w-full rounded-[16px]" />
              </div>
              <div className="flex flex-1 flex-col p-6 pt-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-2xl font-semibold tracking-tight">{lang === "bn" ? d.nameBn : d.name}</h2>
                  <span className="text-sm text-faint" lang={lang === "bn" ? "en" : "bn"}>
                    {lang === "bn" ? d.name : d.nameBn}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{t(d.tagline)}</p>

                <dl className="tnum mt-5 grid grid-cols-3 gap-3 border-y border-line py-4 text-sm">
                  <div>
                    <dd className="font-semibold">{n(list.length)}</dd>
                    <dt className="text-xs text-faint">{t("courses")}</dt>
                  </div>
                  <div>
                    <dd className="font-semibold">{n(d.categories.length)}</dd>
                    <dt className="text-xs text-faint">{t("categories")}</dt>
                  </div>
                  <div>
                    <dd className="font-semibold">{n(d.learners.toLocaleString("en-IN"))}</dd>
                    <dt className="text-xs text-faint">{t("learners")}</dt>
                  </div>
                </dl>

                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {d.categories.slice(0, 5).map((c) => (
                    <li key={c} className="rounded-full border border-line bg-white px-2.5 py-1 text-xs text-muted">
                      {t(c)}
                    </li>
                  ))}
                  {d.categories.length > 5 && <li className="px-1 py-1 text-xs text-faint">+{n(d.categories.length - 5)}</li>}
                </ul>

                <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={d.head} size={32} />
                    <div className="min-w-0 text-xs">
                      <p className="truncate font-semibold text-text">{d.head}</p>
                      <p className="truncate text-faint">{t("Head of department")}</p>
                    </div>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-indigo">
                    {t("Explore")}
                    <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      <p className="mt-10 text-center text-sm text-muted">
        {t("Looking for something specific?")}{" "}
        <Link href="/courses" className="font-semibold text-indigo hover:underline">
          {t("Search all courses")}
        </Link>
      </p>
    </div>
  );
}
