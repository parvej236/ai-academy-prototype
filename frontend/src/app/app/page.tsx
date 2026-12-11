"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Award, BookOpen, CalendarClock, CheckCircle2, ClipboardCheck, Compass, FlaskConical, Gauge, Loader2, MessagesSquare, PlayCircle, Radio, Sparkles } from "lucide-react";
import { StatStrip } from "@/components/admin-list";
import { Badge, Bar, Cover, Panel, PanelHead, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { courseDept, plans } from "@/lib/data";
import { useMyEnrolments, type MyCourse } from "@/lib/my-learning";
import { isStaff, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Sub = { plan_id: string; status: string; current_period_end: string; cancel_at_period_end: boolean } | null;
type Live = { id: string; title: string; expert: string; starts_at: string; minutes: number; status: string; is_registered: boolean };

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

/* The student's home: where they left off, their courses and progress, their
   plan, and what's coming up. Everything here is their own data. */
export default function Dashboard() {
  const { user } = useStore();
  const { t, n, lang } = useT();
  const { rows, error } = useMyEnrolments();
  const [sub, setSub] = useState<Sub | undefined>(undefined);
  const [live, setLive] = useState<Live[] | null>(null);

  useEffect(() => {
    let on = true;
    api<Sub>("/me/subscription").then(
      (s) => on && setSub(s),
      () => on && setSub(null),
    );
    api<Live[]>("/live").then(
      (l) => on && setLive(l.filter((x) => x.status !== "recorded" && new Date(x.starts_at).getTime() + x.minutes * 60000 > Date.now()).slice(0, 3)),
      () => on && setLive([]),
    );
    return () => {
      on = false;
    };
  }, []);

  const mine = rows ?? [];
  const active = mine.filter((r) => r.progress < 100);
  const finished = mine.filter((r) => r.progress >= 100);
  const lessonsDone = mine.reduce((s, r) => s + r.completed, 0);
  const avg = mine.length ? Math.round(mine.reduce((s, r) => s + r.progress, 0) / mine.length) : 0;
  const resume = [...active].sort((a, b) => b.progress - a.progress)[0] ?? mine[0];
  const plan = plans.find((p) => p.id === (sub?.plan_id ?? user?.plan));
  const dateFmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", opts);

  return (
    <div className="space-y-6">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-faint">{dateFmt(new Date().toISOString(), { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="font-display mt-1 text-2xl font-semibold sm:text-[1.75rem]">
            {t(greeting())}, {user?.name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {!rows ? t("Loading your learning…") : mine.length ? `${t("You have")} ${n(active.length)} ${t(active.length === 1 ? "course in progress" : "courses in progress")}.` : t("Pick your first course to get started.")}
          </p>
        </div>
        <Link href="/courses" className="btn btn-glass !h-10 !gap-1.5 !rounded-lg">
          <Compass size={16} /> {t("Browse courses")}
        </Link>
      </div>

      <StatStrip
        items={[
          { label: "Courses enrolled", value: rows ? n(mine.length) : "—", icon: BookOpen },
          { label: "Lessons completed", value: rows ? n(lessonsDone) : "—", icon: CheckCircle2 },
          { label: "Average progress", value: rows ? `${n(avg)}%` : "—", icon: Gauge },
          { label: "Courses finished", value: rows ? n(finished.length) : "—", icon: Award },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-6">
          {/* continue learning */}
          {!rows ? (
            <Panel className="flex items-center gap-2 p-6 text-sm text-muted">
              {error ? t("Couldn't load your courses. Refresh to try again.") : <><Loader2 size={16} className="animate-spin" /> {t("Loading your courses…")}</>}
            </Panel>
          ) : resume ? (
            <Panel lit className="overflow-hidden">
              <div className="grid sm:grid-cols-[260px_minmax(0,1fr)]">
                <Cover code={resume.course.code} hue={resume.course.hue} banner={resume.course.banner} category={resume.course.category} className="h-40 sm:h-full" />
                <div className="flex flex-col p-6">
                  <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink">{t(resume.progress >= 100 ? "Completed" : resume.progress > 0 ? "Continue where you left off" : "Ready to start")}</p>
                  <h2 className="font-display mt-1.5 text-xl font-semibold leading-snug">{resume.course.title}</h2>
                  <p className="mt-1 text-sm text-muted">
                    {lang === "bn" ? courseDept(resume.course).nameBn : courseDept(resume.course).name} · {t(resume.course.category)} · {resume.course.instructor}
                  </p>
                  <div className="mt-auto pt-5">
                    <div className="flex items-center gap-3">
                      <Bar value={resume.progress} tone={resume.progress >= 100 ? "mint" : "accent"} className="flex-1" />
                      <span className="tnum text-sm font-semibold">{n(resume.progress)}%</span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="tnum text-xs text-faint">
                        {n(resume.completed)} {t("of")} {n(resume.total)} {t("lessons done")}
                      </span>
                      <Link href={`/app/learn/${resume.course.slug}`} className="btn btn-primary !h-10 !gap-1.5 !rounded-lg">
                        <PlayCircle size={16} /> {t(resume.progress === 0 ? "Start learning" : "Continue learning")}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          ) : (
            <Panel lit className="p-8 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/12 text-accent-ink">
                <Sparkles size={22} />
              </span>
              <h2 className="font-display mt-4 text-xl font-semibold">{t("Start your first course")}</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted">{t("Every published course is included in your plan. Open one, press Enrol, and it shows up here with your progress.")}</p>
              <Link href="/courses" className="btn btn-primary mt-5 !rounded-lg">
                {t("Browse courses")} <ArrowRight size={16} />
              </Link>
            </Panel>
          )}

          {/* my courses */}
          {mine.length > 0 && (
            <Panel>
              <PanelHead
                title="My courses"
                meta={`${n(mine.length)} ${t(mine.length === 1 ? "course" : "courses")}`}
                action={
                  <Link href="/app/courses" className="btn btn-ghost btn-sm">
                    {t("View all")}
                  </Link>
                }
              />
              <ul className="divide-y divide-line">
                {mine.slice(0, 5).map((r) => (
                  <CourseRow key={r.course.slug} r={r} />
                ))}
              </ul>
            </Panel>
          )}
        </div>

        {/* side column */}
        <div className="space-y-6">
          <Panel>
            <PanelHead title="Your plan" />
            <div className="px-5 pb-5">
              {sub === undefined ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Loader2 size={15} className="animate-spin" /> {t("Loading…")}
                </p>
              ) : plan && sub ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-display text-lg font-semibold">{t(plan.name)}</p>
                    <Badge tone={sub.cancel_at_period_end ? "amber" : "mint"} dot>
                      {t(sub.cancel_at_period_end ? "Ends soon" : "Active")}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {t(sub.cancel_at_period_end ? "Access until" : "Renews on")} {dateFmt(sub.current_period_end, { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                  <Link href="/app/settings" className="btn btn-glass btn-sm mt-4 w-full !rounded-lg">
                    {t("Manage plan")}
                  </Link>
                </>
              ) : isStaff(user) ? (
                <p className="text-sm text-muted">{t("Staff accounts can open every course without a plan.")}</p>
              ) : (
                <>
                  <p className="text-sm text-muted">{t("You don't have a plan yet. Every plan opens all published courses.")}</p>
                  <Link href="/pricing" className="btn btn-primary btn-sm mt-4 w-full !rounded-lg">
                    {t("See plans")}
                  </Link>
                </>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHead
              title="Coming up live"
              action={
                <Link href="/app/live" className="btn btn-ghost btn-sm">
                  {t("All")}
                </Link>
              }
            />
            <div className="px-5 pb-5">
              {!live ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Loader2 size={15} className="animate-spin" /> {t("Loading…")}
                </p>
              ) : live.length === 0 ? (
                <p className="text-sm text-muted">{t("No live classes scheduled right now.")}</p>
              ) : (
                <ul className="space-y-3">
                  {live.map((l) => (
                    <li key={l.id}>
                      <Link href={`/app/live/${l.id}`} className="flex gap-3 rounded-xl border border-line p-3 transition-colors hover:border-accent/40">
                        <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", l.status === "live" ? "bg-rose/12 text-rose" : "bg-accent/10 text-accent-ink")}>
                          {l.status === "live" ? <Radio size={17} className="live-dot" /> : <CalendarClock size={17} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{l.title}</span>
                          <span className="block truncate text-xs text-faint">
                            {l.status === "live" ? t("Live now") : new Date(l.starts_at).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {l.expert}
                          </span>
                        </span>
                        {l.is_registered && <Badge tone="mint">{t("Booked")}</Badge>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHead title="Practice and progress" />
            <div className="grid grid-cols-2 gap-3 px-5 pb-5">
              {(
                [
                  ["/app/lab", FlaskConical, "Practical lab", "Real cases"],
                  ["/app/exams", ClipboardCheck, "Exams", "Mock papers"],
                  ["/app/certificates", Award, "Certificates", "Earned so far"],
                  ["/app/community", MessagesSquare, "Community", "Ask and answer"],
                ] as const
              ).map(([href, Icon, label, sub2]) => (
                <Link key={href} href={href} className="rounded-xl border border-line p-3.5 transition-colors hover:border-accent/40 hover:bg-accent/[0.03]">
                  <Icon size={18} className="text-accent-ink" />
                  <span className="mt-2 block text-sm font-semibold">{t(label)}</span>
                  <span className="block text-xs text-faint">{t(sub2)}</span>
                </Link>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function CourseRow({ r }: { r: MyCourse }) {
  const { t, n } = useT();
  const done = r.progress >= 100;
  return (
    <li>
      <Link href={`/app/learn/${r.course.slug}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-tint/[0.03]">
        <Cover code={r.course.code} hue={r.course.hue} banner={r.course.banner} category={r.course.category} className="h-12 w-20 shrink-0 overflow-hidden rounded-lg [&>span:last-child]:hidden" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{r.course.title}</span>
          <span className="mt-1.5 flex items-center gap-3">
            <Bar value={r.progress} tone={done ? "mint" : "accent"} className="max-w-56 flex-1" />
            <span className="tnum text-xs text-muted">
              {n(r.completed)}/{n(r.total)}
            </span>
          </span>
        </span>
        {done ? (
          <Badge tone="mint" dot>
            {t("Completed")}
          </Badge>
        ) : (
          <span className="tnum hidden text-sm font-semibold sm:block">{n(r.progress)}%</span>
        )}
        <ArrowRight size={16} className="shrink-0 text-faint" />
      </Link>
    </li>
  );
}
