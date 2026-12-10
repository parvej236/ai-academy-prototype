"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Eye,
  Film,
  FlaskConical,
  Gauge,
  Languages,
  ListChecks,
  Loader2,
  Lock,
  PlayCircle,
  Star,
  Users,
} from "lucide-react";
import { Avatar, Badge, Bar, Cover, Modal, cx, kindIcon } from "@/components/ui";
import { LessonViewer } from "@/components/lesson-viewer";
import { LoginForm } from "@/components/login-form";
import { PlanPicker } from "@/components/plan-picker";
import { courseDept, labCases, lessonCount, plans, type Lesson } from "@/lib/data";
import { errorText } from "@/lib/api";
import { useCourse } from "@/lib/public-courses";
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
  const { course: c, error } = useCourse(slug);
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

  return (
    <div className="overflow-x-clip">
      <div className="mx-auto grid max-w-7xl gap-x-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* hero band */}
        <header className="relative py-10 lg:col-start-1 lg:row-start-1 lg:py-12">
          <div className="absolute inset-y-0 -z-10 border-b border-line bg-surface" style={{ left: "-100vw", right: "-100vw" }} aria-hidden />
          {staffView && (
            <p className="mb-5 flex items-center gap-2 rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-sm">
              <Eye size={16} className="shrink-0 text-amber" />
              {t("This course isn't published. Only staff can see this preview; learners see it once it's published.")}
            </p>
          )}
          <nav className="flex flex-wrap items-center gap-1.5 text-sm text-faint" aria-label={t("Breadcrumb")}>
            <Link href="/departments" className="hover:text-text">
              {t("Departments")}
            </Link>
            <span aria-hidden>/</span>
            <Link href={`/departments/${c.department}`} className="hover:text-text">
              {lang === "bn" ? dept.nameBn : dept.name}
            </Link>
            <span aria-hidden>/</span>
            <Link href={`/departments/${c.department}?cat=${encodeURIComponent(c.category)}`} className="text-muted hover:text-text">
              {t(c.category)}
            </Link>
          </nav>

          <div className="mt-5 flex flex-wrap gap-2">
            <Badge tone="accent">{lang === "bn" ? dept.nameBn : dept.name}</Badge>
            <Badge>{t(c.level)}</Badge>
            <Badge>{t(c.language)}</Badge>
            {c.status === "review" && <Badge tone="amber">{t("Coming soon")}</Badge>}
            {c.rating === 0 && c.learners === 0 && isOpen && <Badge tone="mint">{t("New")}</Badge>}
          </div>
          <h1 className="font-display mt-4 max-w-3xl text-[1.9rem] font-semibold leading-tight tracking-tight sm:text-[2.5rem]">{c.title}</h1>
          <p className="mt-4 max-w-2xl text-[1.04rem] leading-relaxed text-muted">{c.summary}</p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
            {c.rating > 0 && (
              <span className="tnum flex items-center gap-1.5">
                <Star size={15} className="fill-amber text-amber" /> <span className="font-semibold text-text">{n(c.rating)}</span> {t("rating")}
              </span>
            )}
            <span className="tnum flex items-center gap-1.5">
              <Users size={15} /> {n(c.learners.toLocaleString("en-IN"))} {t("learners")}
            </span>
            <span className="tnum flex items-center gap-1.5">
              <BookOpen size={15} /> {n(lessonCount(c))} {t(lessonCount(c) === 1 ? "lesson" : "lessons")}
            </span>
            {duration && (
              <span className="tnum flex items-center gap-1.5">
                <Clock size={15} /> {duration}
              </span>
            )}
            <span>
              {t("Updated")} {new Date(c.updated).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { month: "long", year: "numeric" })}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-2.5 text-sm">
              <Avatar name={c.instructor} size={32} />
              <span>
                <span className="text-faint">{t("Taught by")}</span> <span className="font-semibold">{c.instructor}</span>
              </span>
            </span>
            {firstPreview && !enrolled && (
              <button onClick={() => setViewing(firstPreview)} className="btn btn-glass btn-sm !gap-2">
                <PlayCircle size={16} className="text-accent" /> {t(firstPreview.kind === "video" ? "Watch a free preview" : "Try a free lesson")}
              </button>
            )}
          </div>
        </header>

        {/* enrol card: beside the hero on wide screens, under it on phones */}
        <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-10">
          <div className="lg:sticky lg:top-24">
            <div className="glass-strong edge-lit overflow-hidden">
              <Cover code={c.code} hue={c.hue} category={c.category} banner={c.banner} className={c.banner ? "aspect-[16/9]" : "h-40"} />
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
                  onContinue={() => next && setViewing(next)}
                  nextTitle={enrolled ? next?.title : undefined}
                />
                <ul className="mt-6 space-y-3 border-t border-line pt-5 text-sm">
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

        <main className="min-w-0 pb-4 pt-10 lg:col-start-1">
          {c.outcomes.length > 0 && (
            <section className="rounded-2xl border border-line bg-surface p-6">
              <h2 className="text-lg font-semibold">{t("What you will be able to do")}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {c.outcomes.map((o) => (
                  <li key={o} className="flex gap-3 text-sm leading-relaxed">
                    <Check size={16} className="mt-0.5 shrink-0 text-mint" />
                    {o}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-lg font-semibold">{t("Course content")}</h2>
              <p className="tnum text-sm text-faint">
                {n(c.modules.length)} {t(c.modules.length === 1 ? "module" : "modules")} · {n(lessonCount(c))} {t(lessonCount(c) === 1 ? "lesson" : "lessons")}
                {duration && ` · ${duration}`}
              </p>
            </div>
            <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {c.modules.map((m, i) => {
                const expanded = open.includes(i);
                const finished = m.lessons.filter((l) => done.has(l.id)).length;
                return (
                  <div key={`${m.title}-${i}`}>
                    <button
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-tint/[0.03]"
                      onClick={() => setOpen(expanded ? open.filter((x) => x !== i) : [...open, i])}
                      aria-expanded={expanded}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="tnum flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-tint/[0.05] text-xs font-semibold text-muted">{n(i + 1)}</span>
                        <span className="font-semibold">{m.title}</span>
                      </span>
                      <span className="tnum flex shrink-0 items-center gap-3 text-xs text-faint">
                        {enrolled ? `${n(finished)}/${n(m.lessons.length)}` : `${n(m.lessons.length)} ${t(m.lessons.length === 1 ? "lesson" : "lessons")}`}
                        <ChevronDown size={16} className={cx("transition-transform", expanded && "rotate-180")} />
                      </span>
                    </button>
                    {expanded && (
                      <ul className="pb-2">
                        {m.lessons.map((l) => {
                          const Icon = kindIcon[l.kind];
                          const ok = canOpen(l);
                          const row = (
                            <>
                              {enrolled ? (
                                done.has(l.id) ? (
                                  <CheckCircle2 size={16} className="shrink-0 text-mint" />
                                ) : (
                                  <Circle size={16} className="shrink-0 text-faint" />
                                )
                              ) : (
                                <Icon size={16} className={cx("shrink-0", ok ? "text-accent" : "text-faint")} />
                              )}
                              <span className={cx("min-w-0 flex-1", ok && "font-medium", ok && !enrolled && "text-accent-ink")}>{l.title}</span>
                              {l.hasVideo && <Film size={13} className="shrink-0 text-faint" aria-label={t("Video")} />}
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
                                <button onClick={() => setViewing(l)} className="flex w-full items-center gap-3 py-2.5 pl-14 pr-5 text-left text-sm hover:bg-tint/[0.03]">
                                  {row}
                                </button>
                              ) : (
                                <div className="flex items-center gap-3 py-2.5 pl-14 pr-5 text-sm text-muted">{row}</div>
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

          {c.audience.length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">{t("Who this course is for")}</h2>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {c.audience.map((a) => (
                  <li key={a} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
                    <Users size={15} className="shrink-0 text-accent-ink" /> {a}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-10">
            <h2 className="text-lg font-semibold">{t("Your instructor")}</h2>
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-line bg-surface p-5">
              <Avatar name={c.instructor} size={52} />
              <div>
                <p className="font-semibold">{c.instructor}</p>
                {c.instructorTitle && <p className="mt-0.5 text-sm text-muted">{c.instructorTitle}</p>}
              </div>
            </div>
          </section>

          {cases.length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">{t("Practice cases in the lab")}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {cases.map((l) => (
                  <div key={l.id} className="rounded-2xl border border-line bg-surface p-5">
                    <div className="flex items-center gap-2 text-xs text-faint">
                      <FlaskConical size={14} className="text-orchid" /> {l.port}
                    </div>
                    <p className="mt-2 font-semibold">{l.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted">{l.brief}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>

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
      <p className="text-sm text-muted">{t("Included with every plan")}</p>
      <p className="mt-1">
        <span className="text-sm text-faint">{t("from")} </span>
        <span className="tnum font-display text-[1.7rem] font-semibold">{tk}</span>
        <span className="text-sm text-faint"> / {t("month")}</span>
      </p>
      <button onClick={p.onStart} disabled={p.busy} className="btn btn-primary btn-lg mt-5 w-full">
        {p.busy && <Loader2 size={17} className="animate-spin" />}
        {t(!p.signedIn ? "Log in to enrol" : !p.hasAccess ? "Get a plan to enrol" : "Enrol now")}
      </button>
      <p className="mt-2.5 text-center text-xs text-faint">
        {t(!p.signedIn ? "Log in or create an account, pick a plan, and you're in." : !p.hasAccess ? "Your account has no plan yet. Pick one and you're enrolled at once." : "Your plan includes this course. Enrolling is free.")}
      </p>
    </>
  );
}
