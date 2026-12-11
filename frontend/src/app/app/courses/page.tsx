"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Compass, Loader2, Search } from "lucide-react";
import { ListTabs } from "@/components/admin-list";
import { Badge, Bar, Cover, Empty, PageHeader } from "@/components/ui";
import { courseDept } from "@/lib/data";
import { useMyEnrolments } from "@/lib/my-learning";
import { useT } from "@/lib/i18n";

type Tab = "active" | "done" | "all";

/* The courses the learner is enrolled in, from the API, with progress.
   Each opens on its course page, where the lessons are. */
export default function MyCourses() {
  const { t, n, lang } = useT();
  const { rows, error } = useMyEnrolments();
  const [tab, setTab] = useState<Tab>("active");
  const [q, setQ] = useState("");

  const all = useMemo(() => rows ?? [], [rows]);
  const active = all.filter((r) => r.progress < 100);
  const done = all.filter((r) => r.progress >= 100);
  const list = (tab === "active" ? active : tab === "done" ? done : all).filter((r) => `${r.course.title} ${r.course.category} ${r.course.instructor}`.toLowerCase().includes(q.trim().toLowerCase()));

  const browse = (
    <Link href="/courses" className="btn btn-glass !h-10 !gap-1.5 !rounded-lg">
      <Compass size={16} /> {t("Browse courses")}
    </Link>
  );

  return (
    <>
      <PageHeader title="My courses" sub="The courses you're enrolled in and how far you've got." actions={browse} />

      {!rows ? (
        <p className="flex items-center gap-2 text-sm text-muted">{error ? t("Couldn't load your courses. Refresh to try again.") : <><Loader2 size={16} className="animate-spin" /> {t("Loading your courses…")}</>}</p>
      ) : all.length === 0 ? (
        <div className="glass">
          <Empty title="You're not enrolled in anything yet" body="Every published course is included in your plan. Open one and press Enrol to start." action={browse} />
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <ListTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "active", label: "In progress", count: active.length },
                { id: "done", label: "Completed", count: done.length },
                { id: "all", label: "All", count: all.length },
              ]}
            />
            <label className="relative w-full sm:w-72">
              <span className="sr-only">{t("Search my courses")}</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input className="field !rounded-lg pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search my courses")} />
            </label>
          </div>

          {list.length === 0 ? (
            <div className="glass">
              <Empty title={q ? "No courses match that search" : tab === "done" ? "Nothing finished yet" : "Nothing in progress"} body={q ? "Try another word." : "Your other courses are under the other tabs."} />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.map(({ course: c, progress, completed, total }) => {
                const finished = progress >= 100;
                return (
                  <Link key={c.slug} href={`/app/learn/${c.slug}`} className="glass lift flex flex-col overflow-hidden">
                    <Cover code={c.code} hue={c.hue} banner={c.banner} category={c.category} className={c.banner ? "aspect-[16/9]" : "h-32"} />
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-accent-ink">
                          {lang === "bn" ? courseDept(c).nameBn : courseDept(c).name} · {t(c.category)}
                        </span>
                        {finished && (
                          <Badge tone="mint" dot>
                            {t("Completed")}
                          </Badge>
                        )}
                      </div>
                      <h2 className="mt-2 font-semibold leading-snug">{c.title}</h2>
                      <p className="mt-1 text-xs text-faint">{c.instructor}</p>
                      <div className="mt-auto pt-5">
                        <div className="flex items-center gap-3">
                          <Bar value={progress} tone={finished ? "mint" : "accent"} className="flex-1" />
                          <span className="tnum text-xs font-semibold">{n(progress)}%</span>
                        </div>
                        <p className="mt-3 flex items-center justify-between text-xs text-muted">
                          <span className="tnum">
                            {n(completed)} {t("of")} {n(total)} {t("lessons done")}
                          </span>
                          <span className="flex items-center gap-1 font-semibold text-accent-ink">
                            {t(finished ? "Review" : progress ? "Continue" : "Start")} <ArrowRight size={13} />
                          </span>
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}
