"use client";

import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Eye,
  FlaskConical,
  Gauge,
  Languages,
  ListChecks,
  Loader2,
  Lock,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { Avatar, Badge, Bar, Cover, Modal, cx, kindIcon } from "@/components/ui";
import { LessonViewer } from "@/components/lesson-viewer";
import { CourseCard } from "@/components/course-card";
import { LoginForm } from "@/components/login-form";
import { PlanPicker } from "@/components/plan-picker";
import { courseDept, labCases, lessonCount, plans, type Lesson } from "@/lib/data";
import { errorText } from "@/lib/api";
import { useCourse, useCourses } from "@/lib/public-courses";
import { useMyLearning } from "@/lib/my-learning";
import { isStaff, useStore, type User } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Gate = null | "login" | "plan";
const cheapest = Math.min(...plans.map((p) => p.price));

/* A course's public page. The card on the right walks a visitor to a seat:
   log in (popup), pick a plan (popup), enrol. Enrolled learners study right
   here: every lesson opens, with their progress kept. */
export default function CourseDetail() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { course: c, error } = useCourse(slug);
  const { courses } = useCourses();
  const { user, hasAccess, toast } = useStore();
  const { t, n, lang } = useT();
  const { loaded, mine, enrol, setDone } = useMyLearning(slug);
  const [open, setOpen] = useState<number[]>([0]);
  const [viewing, setViewing] = useState<Lesson | null>(null);
  const [gate, setGate] = useState<Gate>(null);
  const [busy, setBusy] = useState(false);
  const [marking, setMarking] = useState(false);
  // set when a visitor started enrolling and had to log in or pick a plan first
  const want = useRef(false);

  const join = async () => {
    setBusy(true);
    try {
      await enrol();
      toast(`${t("You're enrolled in")} ${c?.title ?? ""}`);
    } catch (e) {
      toast(errorText(e, "Couldn't enrol you. Try again."), "warn");
    }
    setBusy(false);
  };

  // finish what the visitor started once they're signed in with a plan
  useEffect(() => {
    if (!want.current || !user || !hasAccess || !loaded) return;
    want.current = false;
    if (!mine) void Promise.resolve().then(join);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when sign-in, plan or enrolment state changes
  }, [user, hasAccess, loaded, mine]);

  if (c === null) notFound();
  if (!c)
    return (
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 pt-16 text-sm text-muted sm:px-6">
        {error ? (
          t("Couldn't load this course. Refresh to try again.")
        ) : (
          <>
            <Loader2 size={16} className="animate-spin" /> {t("Loading course…")}
          </>
        )}
      </div>
    );

  const dept = courseDept(c);
  const lessons = c.modules.flatMap((m) => m.lessons);
  const previews = lessons.filter((l) => l.preview);
  const firstPreview = previews.find((l) => l.kind === "video") ?? previews[0];
  const staffView = c.status !== "published" && c.status !== "review";
  const isOpen = c.status === "published";
  const cases = labCases.filter((l) => l.course === c.slug);
  const totalMin = lessons.reduce((s, l) => s + l.minutes, 0);
  const quizzes = lessons.filter((l) => l.kind === "quiz").length;
  const videos = lessons.filter((l) => l.hasVideo || l.kind === "video").length;
  const enrolled = !!mine;
  const done = new Set(mine?.completed ?? []);
  const next = lessons.find((l) => !done.has(l.id)) ?? lessons[0];
  const canOpen = (l: Lesson) => enrolled || !!l.preview || staffView || isStaff(user);
  const duration = `${totalMin >= 60 ? `${n(Math.floor(totalMin / 60))} ${t("h")} ` : ""}${totalMin % 60 ? `${n(totalMin % 60)} ${t("min")}` : ""}`.trim();

  const start = () => {
    if (!isOpen) return;
    if (!user) {
      want.current = true;
      return setGate("login");
    }
    if (!hasAccess) {
      want.current = true;
      return setGate("plan");
    }
    void join();
  };
  const afterLogin = (u: User) => setGate(u.plan === "none" && !isStaff(u) ? "plan" : null);

  const idx = viewing ? lessons.findIndex((l) => l.id === viewing.id) : -1;
  const following = idx >= 0 ? lessons[idx + 1] : undefined;
  const markAndNext = async () => {
    if (!viewing) return;
    setMarking(true);
    try {
      if (!done.has(viewing.id)) await setDone(viewing.id, true);
      if (following) setViewing(following);
      else {
        setViewing(null);
        toast(t("You've finished every lesson in this course."));
      }
    } catch (e) {
      toast(errorText(e), "warn");
    }
    setMarking(false);
  };

  const related = (courses ?? []).filter((x) => x.department === c.department && x.slug !== c.slug && x.status === "published").slice(0, 3);
  const sections: [string, string][] = [
    ["overview", "Overview"],
    ["curriculum", "Curriculum"],
    ["instructor", "Instructor"],
    ...(cases.length ? [["practice", "Practice"] as [string, string]] : []),
  ];
  const allOpen = open.length === c.modules.length;

  return (
    <div className="overflow-x-clip">
      <div className="mx-auto grid max-w-7xl gap-x-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------- hero: a dark band under the header ---------- */}
        <header className="on-dark relative py-10 lg:col-start-1 lg:row-start-1 lg:py-14">
          <div className="course-hero absolute inset-y-0 -z-10" style={{ left: "-100vw", right: "-100vw" }} aria-hidden />
          {staffView && (
            <p className="mb-5 flex items-center gap-2 rounded-lg border border-amber/40 bg-amber/15 px-4 py-3 text-sm text-white">
              <Eye size={16} className="shrink-0 text-amber" />
              {t("This course isn't published. Only staff can see this preview; learners see it once it's published.")}
            </p>
          )}
          <nav className="flex flex-wrap items-center gap-1.5 text-sm text-white/60" aria-label={t("Breadcrumb")}>
            <Link href="/" className="hover:text-white">
              {t("Home")}
            </Link>
            <ChevronRight size={14} aria-hidden />
            <Link href={`/departments/${c.department}`} className="hover:text-white">
              {lang === "bn" ? dept.nameBn : dept.name}
            </Link>
            <ChevronRight size={14} aria-hidden />
            <Link href={`/departments/${c.department}?cat=${encodeURIComponent(c.category)}`} className="text-white/85 hover:text-white">
              {t(c.category)}
            </Link>
          </nav>

          <div className="mt-6 flex flex-wrap gap-2">
            {[t(c.level), t(c.language)].map((x) => (
              <span key={x} className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90">
                {x}
              </span>
            ))}
            {c.status === "review" && <span className="rounded-full bg-amber px-3 py-1 text-xs font-semibold text-white">{t("Coming soon")}</span>}
            {c.rating === 0 && c.learners === 0 && isOpen && <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-white">{t("New")}</span>}
          </div>
          <h1 className="font-display mt-4 max-w-3xl text-[2rem] font-semibold leading-tight tracking-tight text-white sm:text-[2.6rem]">{c.title}</h1>
          <p className="mt-4 max-w-2xl text-[1.05rem] leading-relaxed text-white/70">{c.summary}</p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/70">
            {c.rating > 0 && (
              <span className="tnum flex items-center gap-1.5">
                <span className="font-semibold text-amber">{n(c.rating)}</span>
                <Stars value={c.rating} />
              </span>
            )}
            <span className="tnum flex items-center gap-1.5">
              <Users size={15} /> {n(c.learners.toLocaleString("en-IN"))} {t("learners")}
            </span>
            {duration && (
              <span className="tnum flex items-center gap-1.5">
                <Clock size={15} /> {duration}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <RefreshCw size={14} /> {t("Updated")} {new Date(c.updated).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { month: "long", year: "numeric" })}
            </span>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-3 text-sm">
              <Avatar name={c.instructor} size={38} />
              <span className="leading-tight">
                <span className="block text-xs text-white/55">{t("Taught by")}</span>
                <span className="font-semibold text-white">{c.instructor}</span>
              </span>
            </span>
            {firstPreview && !enrolled && (
              <button onClick={() => setViewing(firstPreview)} className="btn btn-sm !gap-2 border border-white/25 text-white hover:bg-white/10">
                <PlayCircle size={16} /> {t(firstPreview.kind === "video" ? "Watch a free preview" : "Try a free lesson")}
              </button>
            )}
          </div>
        </header>

        {/* ---------- enrol card: over the hero's edge on wide screens, under it on phones ---------- */}
        <aside className="pt-6 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:pt-10">
          <div className="lg:sticky lg:top-24">
            <div className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-xl shadow-slate-900/10">
              <div className="relative">
                {/* the play button takes the glyph's place when there's a free preview */}
                <Cover code={c.code} hue={c.hue} category={firstPreview && !enrolled ? undefined : c.category} banner={c.banner} className={c.banner ? "aspect-[16/9]" : "h-44"} />
                {firstPreview && !enrolled && (
                  <button onClick={() => setViewing(firstPreview)} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/0 text-white transition-colors hover:bg-ink/30" aria-label={t("Watch a free preview")}>
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-ink shadow-lg">
                      <PlayCircle size={28} />
                    </span>
                    <span className="text-xs font-semibold">{t("Preview this course")}</span>
                  </button>
                )}
              </div>
              <div className="p-6">
                <EnrolPanel
                  loading={!loaded}
                  enrolled={enrolled}
                  progress={mine?.progress ?? 0}
                  doneCount={done.size}
                  total={lessons.length}
                  isOpen={isOpen}
                  signedIn={!!user}
                  hasAccess={hasAccess}
                  busy={busy}
                  onStart={start}
                  onContinue={() => next && router.push(`/app/learn/${c.slug}?lesson=${next.id}`)}
                  nextTitle={enrolled ? next?.title : undefined}
                />
                <p className="mt-6 border-t border-line pt-5 text-xs font-semibold uppercase tracking-widest text-faint">{t("This course includes")}</p>
                <ul className="mt-3 space-y-3 text-sm">
                  <Included icon={BookOpen} text={`${n(lessonCount(c))} ${t(lessonCount(c) === 1 ? "lesson" : "lessons")}${videos ? ` · ${n(videos)} ${t(videos === 1 ? "video" : "videos")}` : ""}`} />
                  {duration && <Included icon={Clock} text={`${duration} ${t("of learning")}`} />}
                  {quizzes > 0 && <Included icon={ListChecks} text={`${n(quizzes)} ${t(quizzes === 1 ? "quiz" : "quizzes")} ${t("to check yourself")}`} />}
                  <Included icon={Gauge} text={`${t(c.level)} · ${t("at your own pace")}`} />
                  <Included icon={Languages} text={`${t("Taught in")} ${t(c.language)}`} />
                  <Included icon={Award} text={t("Certificate with public verification")} />
                </ul>
              </div>
            </div>
          </div>
        </aside>

        {/* ---------- section tabs ---------- */}
        <nav className="sticky top-16 z-20 -mx-4 border-b border-line bg-paper/95 px-4 backdrop-blur sm:mx-0 sm:px-0 lg:col-start-1 lg:row-start-2" aria-label={t("Sections")}>
          <ul className="thin-scroll flex gap-6 overflow-x-auto text-sm font-semibold">
            {sections.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="block whitespace-nowrap border-b-2 border-transparent py-3.5 text-muted transition-colors hover:border-accent hover:text-text">
                  {t(label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 space-y-12 pb-4 pt-8 lg:col-start-1 lg:row-start-3">
          {/* overview */}
          <section id="overview" className="scroll-mt-32">
            {c.outcomes.length > 0 && (
              <div className="rounded-[20px] border border-line bg-surface p-6 sm:p-7">
                <h2 className="font-display text-xl font-semibold tracking-tight">{t("What you will be able to do")}</h2>
                <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                  {c.outcomes.map((o) => (
                    <li key={o} className="flex gap-3 text-sm leading-relaxed">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint/15 text-mint">
                        <Check size={12} strokeWidth={3} />
                      </span>
                      {o}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {c.audience.length > 0 && (
              <div className="mt-8">
                <h2 className="font-display text-xl font-semibold tracking-tight">{t("Who this course is for")}</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {c.audience.map((a) => (
                    <li key={a} className="flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-medium">
                      <Users size={14} className="shrink-0 text-accent-ink" /> {a}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* curriculum */}
          <section id="curriculum" className="scroll-mt-32">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-tight">{t("Course content")}</h2>
                <p className="tnum mt-1 text-sm text-muted">
                  {n(c.modules.length)} {t(c.modules.length === 1 ? "module" : "modules")} · {n(lessonCount(c))} {t(lessonCount(c) === 1 ? "lesson" : "lessons")}
                  {duration && ` · ${duration}`}
                </p>
              </div>
              {c.modules.length > 1 && (
                <button onClick={() => setOpen(allOpen ? [] : c.modules.map((_, i) => i))} className="text-sm font-semibold text-accent-ink hover:underline">
                  {t(allOpen ? "Collapse all" : "Expand all")}
                </button>
              )}
            </div>
            <div className="mt-4 divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
              {c.modules.map((m, i) => {
                const expanded = open.includes(i);
                const finished = m.lessons.filter((l) => done.has(l.id)).length;
                const mins = m.lessons.reduce((s, l) => s + l.minutes, 0);
                return (
                  <div key={`${m.title}-${i}`}>
                    <button
                      className={cx("flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-tint/[0.03]", expanded && "bg-surface-2")}
                      onClick={() => setOpen(expanded ? open.filter((x) => x !== i) : [...open, i])}
                      aria-expanded={expanded}
                    >
                      <span className="flex min-w-0 items-center gap-3.5">
                        <span className="tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-sm font-semibold text-accent-ink">{n(i + 1)}</span>
                        <span className="min-w-0">
                          <span className="block font-semibold">{m.title}</span>
                          <span className="tnum block text-xs text-faint">
                            {enrolled ? `${n(finished)}/${n(m.lessons.length)} ${t("done")}` : `${n(m.lessons.length)} ${t(m.lessons.length === 1 ? "lesson" : "lessons")}`} · {n(mins)} {t("min")}
                          </span>
                        </span>
                      </span>
                      <ChevronDown size={18} className={cx("shrink-0 text-faint transition-transform", expanded && "rotate-180")} />
                    </button>
                    {expanded && (
                      <ul className="border-t border-line py-1.5">
                        {m.lessons.map((l) => {
                          const Icon = kindIcon[l.kind];
                          const ok = canOpen(l);
                          const row = (
                            <>
                              {enrolled ? (
                                done.has(l.id) ? (
                                  <CheckCircle2 size={17} className="shrink-0 text-mint" />
                                ) : (
                                  <Circle size={17} className="shrink-0 text-faint" />
                                )
                              ) : (
                                <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", ok ? "bg-accent/10 text-accent-ink" : "bg-tint/5 text-faint")}>
                                  <Icon size={14} />
                                </span>
                              )}
                              <span className={cx("min-w-0 flex-1", ok ? "font-medium text-text" : "text-muted")}>{l.title}</span>
                              {!enrolled && l.preview && <Badge tone="accent">{t("Preview")}</Badge>}
                              {!enrolled && !l.preview && staffView && <Badge>{t("Staff view")}</Badge>}
                              {!ok && <Lock size={13} className="shrink-0 text-faint" aria-label={t("Locked")} />}
                              <span className="tnum w-14 shrink-0 text-right text-xs text-faint">
                                {n(l.minutes)} {t("min")}
                              </span>
                            </>
                          );
                          return (
                            <li key={l.id}>
                              {ok ? (
                                <button onClick={() => (enrolled ? router.push(`/app/learn/${c.slug}?lesson=${l.id}`) : setViewing(l))} className="flex w-full items-center gap-3 py-2.5 pl-5 pr-5 text-left text-sm transition-colors hover:bg-accent/5 sm:pl-[4.25rem]">
                                  {row}
                                </button>
                              ) : (
                                <div className="flex items-center gap-3 py-2.5 pl-5 pr-5 text-sm sm:pl-[4.25rem]">{row}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* instructor */}
          <section id="instructor" className="scroll-mt-32">
            <h2 className="font-display text-xl font-semibold tracking-tight">{t("Your instructor")}</h2>
            <div className="mt-4 rounded-[20px] border border-line bg-surface p-6">
              <div className="flex items-center gap-4">
                <Avatar name={c.instructor} size={64} />
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold">{c.instructor}</p>
                  {c.instructorTitle && <p className="mt-0.5 text-sm text-muted">{c.instructorTitle}</p>}
                </div>
              </div>
              <p className="mt-5 flex items-start gap-2.5 border-t border-line pt-4 text-sm text-muted">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent-ink" />
                {t("Every lesson is checked by the")} {lang === "bn" ? dept.nameBn : dept.name} {t("department head before it's published.")}
              </p>
            </div>
          </section>

          {/* practice */}
          {cases.length > 0 && (
            <section id="practice" className="scroll-mt-32">
              <h2 className="font-display text-xl font-semibold tracking-tight">{t("Practice cases in the lab")}</h2>
              <p className="mt-1 text-sm text-muted">{t("Real consignments where the Simulator Agent plays the officer and the rubric marks your answers.")}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {cases.map((l) => (
                  <div key={l.id} className="flex flex-col rounded-[20px] border border-line bg-surface p-5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orchid/10 text-orchid">
                        <FlaskConical size={17} />
                      </span>
                      <span className="text-xs text-faint">{l.port}</span>
                    </div>
                    <p className="mt-3 font-semibold">{l.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{l.brief}</p>
                    <p className="tnum mt-auto flex gap-4 pt-4 text-xs text-faint">
                      <span>
                        {n(l.minutes)} {t("min")}
                      </span>
                      <span>{t(l.difficulty)}</span>
                      <span>
                        {n(l.attempts.toLocaleString("en-IN"))} {t("attempts")}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* ---------- more from this department ---------- */}
      {related.length > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-xl font-semibold tracking-tight">
              {t("More in")} {lang === "bn" ? dept.nameBn : dept.name}
            </h2>
            <Link href={`/departments/${c.department}`} className="flex items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
              {t("See all courses")} <ArrowRight size={14} />
            </Link>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((x) => (
              <CourseCard key={x.slug} c={x} />
            ))}
          </div>
        </section>
      )}

      {/* a lesson: a free preview, or any lesson for an enrolled learner */}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title ?? ""} wide>
        {viewing && (
          <>
            <LessonViewer slug={c.slug} lessonId={viewing.id} />
            {enrolled ? (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <span className="tnum text-sm text-muted">
                  {t("Lesson")} {n(idx + 1)} {t("of")} {n(lessons.length)}
                  {done.has(viewing.id) && (
                    <span className="ml-2 inline-flex items-center gap-1 text-mint">
                      <CheckCircle2 size={14} /> {t("Completed")}
                    </span>
                  )}
                </span>
                <button className="btn btn-primary btn-sm !gap-1.5" disabled={marking} onClick={markAndNext}>
                  {marking && <Loader2 size={14} className="animate-spin" />}
                  {done.has(viewing.id) ? t(following ? "Next lesson" : "Close") : t(following ? "Mark complete and continue" : "Mark complete")}
                  {following && <ArrowRight size={14} />}
                </button>
              </div>
            ) : (
              isOpen && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/[0.05] px-4 py-3">
                  <p className="text-sm">{t("Liked it? Enrol to open every lesson and keep your progress.")}</p>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setViewing(null);
                      start();
                    }}
                  >
                    {t("Enrol in this course")}
                  </button>
                </div>
              )
            )}
          </>
        )}
      </Modal>

      {/* log in, then pick a plan, without leaving the course */}
      <Modal
        open={!!gate}
        onClose={() => {
          want.current = false;
          setGate(null);
        }}
        title={t(gate === "login" ? "Log in to enrol" : "Choose a plan to enrol")}
        wide={gate === "plan"}
      >
        <GateSteps step={gate === "login" ? 0 : 1} />
        {gate === "login" && <LoginForm compact onDone={afterLogin} signupHref={`/signup?next=${encodeURIComponent(`/courses/${c.slug}`)}`} />}
        {gate === "plan" && (
          <>
            <p className="mb-4 text-sm text-muted">{t("Every plan includes this course and every other published course. Pick one, pay, and you're enrolled straight away.")}</p>
            <PlanPicker inline onDone={() => setGate(null)} />
          </>
        )}
      </Modal>
    </div>
  );
}

/* five small stars filled to the rating */
function Stars({ value }: { value: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={i <= Math.round(value) ? "fill-amber text-amber" : "text-white/30"} />
      ))}
    </span>
  );
}

function Included({ icon: Icon, text }: { icon: typeof Clock; text: string }) {
  return (
    <li className="flex items-center gap-3 text-muted">
      <Icon size={16} className="shrink-0 text-accent-ink" /> {text}
    </li>
  );
}

/* where the visitor is in log in → plan → enrolled */
function GateSteps({ step }: { step: number }) {
  const { t, n } = useT();
  return (
    <ol className="mb-5 flex flex-wrap items-center gap-2 text-xs font-medium">
      {["Log in", "Choose a plan", "Start learning"].map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span className={cx("tnum flex h-5 w-5 items-center justify-center rounded-full", i < step ? "bg-mint/15 text-mint" : i === step ? "bg-accent text-on-accent" : "bg-tint/[0.06] text-faint")}>
            {i < step ? <Check size={11} strokeWidth={3} /> : n(i + 1)}
          </span>
          <span className={i === step ? "text-text" : "text-faint"}>{t(s)}</span>
          {i < 2 && <span className="h-px w-5 bg-line" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

/* The card's call to action, by where the visitor stands. */
function EnrolPanel(p: {
  loading: boolean;
  enrolled: boolean;
  progress: number;
  doneCount: number;
  total: number;
  isOpen: boolean;
  signedIn: boolean;
  hasAccess: boolean;
  busy: boolean;
  onStart: () => void;
  onContinue: () => void;
  nextTitle?: string;
}) {
  const { t, n } = useT();
  const tk = `৳${n(cheapest.toLocaleString("en-IN"))}`;

  if (p.loading)
    return (
      <p className="flex items-center gap-2 py-6 text-sm text-muted">
        <Loader2 size={16} className="animate-spin" /> {t("Checking your enrolment…")}
      </p>
    );

  if (p.enrolled)
    return (
      <>
        <p className="flex items-center gap-2 text-sm font-semibold text-mint">
          <CheckCircle2 size={16} /> {t("You're enrolled")}
        </p>
        <div className="mt-4 flex items-center gap-3">
          <Bar value={p.progress} tone={p.progress >= 100 ? "mint" : "accent"} className="flex-1" />
          <span className="tnum text-sm font-semibold">{n(p.progress)}%</span>
        </div>
        <p className="tnum mt-1.5 text-xs text-faint">
          {n(p.doneCount)} {t("of")} {n(p.total)} {t("lessons done")}
        </p>
        <button onClick={p.onContinue} className="btn btn-primary btn-lg mt-5 w-full">
          {t(p.progress === 0 ? "Start learning" : p.progress >= 100 ? "Review the course" : "Continue learning")} <ArrowRight size={17} />
        </button>
        {p.nextTitle && p.progress < 100 && (
          <p className="mt-2 truncate text-center text-xs text-faint">
            {t("Next")}: {p.nextTitle}
          </p>
        )}
      </>
    );

  if (!p.isOpen)
    return (
      <>
        <p className="text-sm text-muted">{t("This course isn't open for enrolment yet. Subscribers get it as soon as it opens.")}</p>
        <button disabled className="btn btn-primary btn-lg mt-5 w-full">
          {t("Opens soon")}
        </button>
      </>
    );

  return (
    <>
      {p.signedIn && p.hasAccess ? (
        // already on a plan: no prices, just say the course is theirs to take
        <div className="flex items-start gap-3 rounded-xl border border-mint/30 bg-mint/[0.07] p-3.5">
          <ShieldCheck size={20} className="mt-0.5 shrink-0 text-mint" />
          <div>
            <p className="text-sm font-semibold">{t("Your plan includes this course")}</p>
            <p className="mt-0.5 text-sm text-muted">{t("You can enrol now at no extra cost and start learning straight away.")}</p>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">{t("Included with every plan")}</p>
          <p className="mt-1">
            <span className="text-sm text-faint">{t("from")} </span>
            <span className="tnum font-display text-[1.7rem] font-semibold">{tk}</span>
            <span className="text-sm text-faint"> / {t("month")}</span>
          </p>
        </>
      )}
      <button onClick={p.onStart} disabled={p.busy} className="btn btn-primary btn-lg mt-5 w-full">
        {p.busy && <Loader2 size={17} className="animate-spin" />}
        {t(!p.signedIn ? "Log in to enrol" : !p.hasAccess ? "Get a plan to enrol" : "Enrol now")}
      </button>
      <p className="mt-2.5 text-center text-xs text-faint">
        {t(!p.signedIn ? "Log in or create an account, pick a plan, and you're in." : !p.hasAccess ? "Your account has no plan yet. Pick one and you're enrolled at once." : "One click and the course is in My courses.")}
      </p>
    </>
  );
}
