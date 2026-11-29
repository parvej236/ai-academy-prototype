"use client";

import Link from "next/link";
import { DeptCard } from "@/components/dept-card";
import { departments } from "@/lib/data";
import { useT } from "@/lib/i18n";

export default function Departments() {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <div className="max-w-2xl">
        <h1 className="font-display text-[2rem] font-semibold tracking-tight sm:text-[2.6rem]">{t("Departments")}</h1>
        <p className="mt-3 text-muted">
          {t("Four departments, each led by a practitioner who has worked the area for years. Pick the one that matches the work on your desk.")}
        </p>
      </div>

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        {departments.map((d) => (
          <DeptCard key={d.id} d={d} showHead />
        ))}
      </div>

      <p className="mt-10 text-center text-sm text-muted">
        {t("Looking for something specific?")}{" "}
        <Link href="/courses" className="font-semibold text-accent-ink hover:underline">
          {t("Search all courses")}
        </Link>
      </p>
    </div>
  );
}
