"use client";

import Link from "next/link";
import { notFound, useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  FileText,
  ListChecks,
  Loader2,
  Lock,
  Paperclip,
  PlayCircle,
  Send,
  Sparkles,
} from "lucide-react";
import { Bar, cx, kindIcon } from "@/components/ui";
import { MarkdownView } from "@/components/markdown";
import { VideoPlayer } from "@/components/lesson-video";
import { QuizTaker, ResourceList, useLessonContent, type LessonContent } from "@/components/lesson-viewer";
import type { Attachment } from "@/components/attachments-field";
import { api, errorText } from "@/lib/api";
import type { Lesson } from "@/lib/data";
import { useCourse } from "@/lib/public-courses";
import { useMyLearning } from "@/lib/my-learning";
import { isStaff, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Tab = "notes" | "resources" | "quiz" | "ask";

export default function LearnPage() {
  return (
    <Suspense>
      <Learn />
    </Suspense>
  );
}

/* The learning page: the lesson's video (or a reading card) up top, its
   notes, resources, quiz and the AI tutor in tabs underneath, and the whole
   course as a playlist on the side with the learner's progress. The open
   lesson is kept in ?lesson= so it can be linked and survives a refresh. */
function Learn() {
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const { t, n } = useT();
  const { user, toast } = useStore();
  const { course: c, error } = useCourse(slug);
  const { loaded, mine, setDone } = useMyLearning(slug);
  const [tab, setTab] = useState<Tab>("notes");
  const [marking, setMarking] = useState(false);

  const lessons = c ? c.modules.flatMap((m) => m.lessons) : [];
  const done = new Set(mine?.completed ?? []);
  const fallback = lessons.find((l) => !done.has(l.id)) ?? lessons[0];
  const active = lessons.find((l) => l.id === params.get("lesson")) ?? fallback;
  const content = useLessonContent(slug, active?.id ?? "");

  if (c === null) notFound();
  if (!c || !loaded)
    return (
      <p className="flex items-center gap-2 py-16 text-sm text-muted">
        {error ? t("Couldn't load this course. Refresh to try again.") : <><Loader2 size={16} className="animate-spin" /> {t("Loading course…")}</>}
      </p>
    );

  // not enrolled (staff may look at any course)
  if (!mine && !isStaff(user))
    return (
      <div className="mx-auto max-w-lg rounded-[20px] border border-line bg-surface p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent-ink">
          <Lock size={22} />
        </span>
        <h1 className="font-display mt-4 text-xl font-semibold">{t("Enrol to start learning")}</h1>
        <p className="mt-2 text-sm text-muted">{t("This course's lessons open once you're enrolled. It's included with every plan.")}</p>
        <Link href={`/courses/${slug}`} className="btn btn-primary mt-6">
          {t("Go to the course")} <ArrowRight size={16} />
        </Link>
      </div>
    );

  if (!active) return <p className="py-16 text-sm text-muted">{t("This course has no lessons yet.")}</p>;

  const idx = lessons.findIndex((l) => l.id === active.id);
  const prev = lessons[idx - 1];
  const next = lessons[idx + 1];
  const moduleOf = c.modules.find((m) => m.lessons.some((l) => l.id === active.id));
  const isDone = done.has(active.id);
  const progress = mine?.progress ?? 0;
  const lesson = content.id === active.id ? content.lesson : undefined;

  const go = (l: Lesson) => {
    router.replace(`/app/learn/${slug}?lesson=${l.id}`, { scroll: false });
    setTab("notes");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const toggleDone = async () => {
    if (!mine) return;
    setMarking(true);
    try {
      await setDone(active.id, !isDone);
      if (!isDone) {
        if (next) go(next);
        else toast(t("You've finished every lesson in this course."));
      }
    } catch (e) {
      toast(errorText(e), "warn");
    }
    setMarking(false);
  };

  const tabs: [Tab, string, number?][] = [
    ["notes", "Notes"],
    ["resources", "Resources", lesson?.attachments.length || undefined],
    ["quiz", "Quiz", lesson?.questions.length || undefined],
    ["ask", "Ask AI"],
  ];

  return (
    <div className="-mt-2">
      {/* course bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/app/courses" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-text" aria-label={t("My courses")}>
            <ArrowLeft size={17} />
          </Link>
          <div className="min-w-0">
            <p className="text-xs text-faint">{t(c.category)}</p>
            <Link href={`/courses/${slug}`} className="block truncate font-semibold hover:text-accent-ink">
              {c.title}
            </Link>
          </div>
        </div>
        {mine && (
          <div className="flex w-full items-center gap-3 sm:w-64">
            <Bar value={progress} tone={progress >= 100 ? "mint" : "accent"} className="flex-1" />
            <span className="tnum shrink-0 text-sm font-semibold">{n(progress)}%</span>
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ---------- the lesson ---------- */}
        <div className="min-w-0">
          <Stage lesson={lesson} loading={!lesson && !content.err} err={content.err} title={active.title} onNext={next ? () => go(next) : undefined} />

          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold leading-snug tracking-tight sm:text-2xl">{active.title}</h1>
              <p className="tnum mt-1 text-sm text-muted">
                {moduleOf && <>{moduleOf.title} · </>}
                {t("Lesson")} {n(idx + 1)} {t("of")} {n(lessons.length)} · {n(active.minutes)} {t("min")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button className="btn btn-glass btn-sm !rounded-lg" disabled={!prev} onClick={() => prev && go(prev)} aria-label={t("Previous lesson")}>
                <ArrowLeft size={15} />
                <span className="hidden sm:inline">{t("Previous")}</span>
              </button>
              {mine && (
                <button className={cx("btn btn-sm !rounded-lg", isDone ? "btn-glass !text-mint" : "btn-primary")} disabled={marking} onClick={toggleDone}>
                  {marking ? <Loader2 size={15} className="animate-spin" /> : isDone ? <CheckCircle2 size={15} /> : <Check size={15} />}
                  {t(isDone ? "Completed" : next ? "Mark complete" : "Finish course")}
                </button>
              )}
              <button className="btn btn-glass btn-sm !rounded-lg" disabled={!next} onClick={() => next && go(next)} aria-label={t("Next lesson")}>
                <span className="hidden sm:inline">{t("Next")}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          {/* tabs */}
          <div className="mt-6 rounded-[20px] border border-line bg-surface">
            <div className="thin-scroll flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-3" role="tablist">
              {tabs.map(([id, label, count]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cx(
                    "-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3.5 text-sm font-semibold transition-colors",
                    tab === id ? "border-accent text-accent-ink" : "border-transparent text-muted hover:text-text",
                  )}
                >
                  {id === "ask" && <Sparkles size={14} className="text-orchid" />}
                  {t(label)}
                  {count ? <span className="tnum rounded-full bg-tint/5 px-1.5 text-xs text-faint">{n(count)}</span> : null}
                </button>
              ))}
            </div>
            <div className="p-5 sm:p-6" role="tabpanel">
              {!lesson ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  {content.err ?? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> {t("Loading lesson…")}
                    </>
                  )}
                </p>
              ) : tab === "notes" ? (
                lesson.body.trim() ? (
                  <MarkdownView text={lesson.body} hideNotes />
                ) : (
                  <Quiet icon={FileText} text="This lesson has no written notes. Everything is in the video." />
                )
              ) : tab === "resources" ? (
                <Resources slug={slug} lesson={lesson} />
              ) : tab === "quiz" ? (
                lesson.questions.length ? <QuizTaker key={lesson.id} slug={slug} lesson={lesson} /> : <Quiet icon={ListChecks} text="This lesson has no quiz." />
              ) : (
                <AskAi key={lesson.id} slug={slug} lesson={lesson} />
              )}
            </div>
          </div>
        </div>

        {/* ---------- the playlist ---------- */}
        <aside className="xl:sticky xl:top-20 xl:self-start">
          <Playlist modules={c.modules} active={active.id} done={done} progress={progress} enrolled={!!mine} onPick={go} />
        </aside>
      </div>
    </div>
  );
}

/* The top of the lesson: the video, or a card for lessons without one. */
function Stage({ lesson, loading, err, title, onNext }: { lesson?: LessonContent; loading: boolean; err?: string; title: string; onNext?: () => void }) {
  const { t } = useT();
  const mode = lesson?.kind === "quiz" || (lesson?.questions.length && !lesson.body.trim()) ? "quiz" : lesson?.kind === "video" ? "video" : "reading";
  if (lesson?.video_url)
    return (
      <div className="overflow-hidden rounded-[20px] bg-black">
        <VideoPlayer key={lesson.id} video={{ video_source: lesson.video_source, video_url: lesson.video_url, video_name: "" }} className="!max-w-none" />
      </div>
    );
  return (
    <div className="on-dark relative flex aspect-video flex-col items-center justify-center overflow-hidden rounded-[20px] bg-ink px-6 text-center">
      {loading ? (
        <Loader2 size={26} className="animate-spin text-white/70" />
      ) : err ? (
        <p className="text-sm text-white/80">{err}</p>
      ) : (
        <>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white">
            {mode === "quiz" ? <ListChecks size={26} /> : mode === "video" ? <PlayCircle size={26} /> : <BookOpenText size={26} />}
          </span>
          <p className="font-display mt-4 max-w-xl text-lg font-semibold text-white sm:text-xl">{title}</p>
          <p className="mt-1.5 text-sm text-white/65">
            {t(mode === "quiz" ? "A quiz lesson: answer it in the Quiz tab below." : mode === "video" ? "The video for this lesson isn't up yet. Use the notes and resources below." : "A reading lesson: the notes are below.")}
          </p>
          {onNext && (
            <button onClick={onNext} className="btn btn-sm mt-5 border border-white/25 text-white hover:bg-white/10">
              {t("Skip to the next lesson")} <ArrowRight size={14} />
            </button>
          )}
        </>
      )}
    </div>
  );
}

/* The course as a playlist: modules fold open, the open lesson is marked,
   finished lessons get a tick. */
function Playlist({
  modules,
  active,
  done,
  progress,
  enrolled,
  onPick,
}: {
  modules: { title: string; lessons: Lesson[] }[];
  active: string;
  done: Set<string>;
  progress: number;
  enrolled: boolean;
  onPick: (l: Lesson) => void;
}) {
  const { t, n } = useT();
  const wide = useWide();
  const total = modules.reduce((s, m) => s + m.lessons.length, 0);
  const activeModule = modules.findIndex((m) => m.lessons.some((l) => l.id === active));
  const [shut, setShut] = useState<number[]>([]);
  const activeRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
      <div className="border-b border-line p-4">
        <p className="font-semibold">{t("Course content")}</p>
        <p className="tnum mt-0.5 text-xs text-muted">
          {enrolled ? `${n(done.size)} ${t("of")} ${n(total)} ${t("lessons done")} · ${n(progress)}%` : `${n(total)} ${t("lessons")}`}
        </p>
        {enrolled && <Bar value={progress} tone={progress >= 100 ? "mint" : "accent"} className="mt-3" />}
      </div>
      <div className="thin-scroll overflow-y-auto" style={wide ? { maxHeight: "calc(100vh - 13rem)" } : undefined}>
        {modules.map((m, mi) => {
          const open = !shut.includes(mi) || mi === activeModule;
          const finished = m.lessons.filter((l) => done.has(l.id)).length;
          return (
            <div key={`${m.title}-${mi}`} className="border-b border-line last:border-b-0">
              <button
                onClick={() => setShut(open ? [...shut, mi] : shut.filter((x) => x !== mi))}
                className="flex w-full items-center justify-between gap-3 bg-surface-2 px-4 py-3 text-left"
                aria-expanded={open}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {n(mi + 1)}. {m.title}
                  </span>
                  <span className="tnum text-xs text-faint">
                    {n(finished)}/{n(m.lessons.length)}
                  </span>
                </span>
                <ChevronDown size={16} className={cx("shrink-0 text-faint transition-transform", open && "rotate-180")} />
              </button>
              {open && (
                <ul>
                  {m.lessons.map((l) => {
                    const on = l.id === active;
                    const Icon = kindIcon[l.kind];
                    return (
                      <li key={l.id}>
                        <button
                          ref={on ? activeRow : undefined}
                          onClick={() => onPick(l)}
                          aria-current={on ? "true" : undefined}
                          className={cx("relative flex w-full items-start gap-3 px-4 py-3 text-left text-sm transition-colors", on ? "bg-accent/10" : "hover:bg-tint/[0.03]")}
                        >
                          {on && <span className="absolute inset-y-0 left-0 w-[3px] bg-accent" aria-hidden />}
                          {done.has(l.id) ? (
                            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-mint" />
                          ) : on ? (
                            <PlayCircle size={17} className="mt-0.5 shrink-0 text-accent-ink" />
                          ) : (
                            <Circle size={17} className="mt-0.5 shrink-0 text-faint" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className={cx("block leading-snug", on ? "font-semibold text-accent-ink" : "text-text")}>{l.title}</span>
                            <span className="tnum mt-0.5 flex items-center gap-1.5 text-xs text-faint">
                              <Icon size={12} /> {n(l.minutes)} {t("min")}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* This lesson's files, then every other lesson's, grouped by lesson. */
function Resources({ slug, lesson }: { slug: string; lesson: LessonContent }) {
  const { t } = useT();
  const [all, setAll] = useState<{ lesson_id: string; lesson_title: string; module_title: string; attachments: Attachment[] }[] | null>(null);
  useEffect(() => {
    let live = true;
    api<typeof all>(`/courses/${slug}/resources`).then(
      (r) => live && setAll(r),
      () => live && setAll([]),
    );
    return () => {
      live = false;
    };
  }, [slug]);
  const others = (all ?? []).filter((x) => x.lesson_id !== lesson.id);

  return (
    <div className="space-y-6">
      <section>
        <p className="mb-2 text-sm font-semibold">{t("This lesson")}</p>
        {lesson.attachments.length ? <ResourceList items={lesson.attachments} /> : <Quiet icon={Paperclip} text="No files or links in this lesson." />}
      </section>
      {others.length > 0 && (
        <section>
          <p className="mb-2 text-sm font-semibold">{t("The rest of the course")}</p>
          <div className="space-y-4">
            {others.map((x) => (
              <div key={x.lesson_id}>
                <p className="mb-1.5 text-xs text-faint">
                  {x.module_title} · <span className="font-medium text-muted">{x.lesson_title}</span>
                </p>
                <ResourceList items={x.attachments} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

type Msg = { role: "user" | "tutor"; text: string };

/* The lesson tutor: a short chat about this lesson. */
function AskAi({ slug, lesson }: { slug: string; lesson: LessonContent }) {
  const { t } = useT();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [msgs, busy]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setErr("");
    setQ("");
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const r = await api<{ answer: string }>(`/courses/${slug}/lessons/${lesson.id}/ask`, { method: "POST", body: { question, history: msgs } });
      setMsgs((m) => [...m, { role: "tutor", text: r.answer }]);
    } catch (e) {
      setErr(errorText(e, "The tutor couldn't answer. Try again."));
      setMsgs((m) => m.slice(0, -1));
      setQ(question);
    }
    setBusy(false);
  };

  const starters = ["Summarise this lesson in five points", "Explain it with a real example", "Quiz me with three questions", "এই লেসনটা বাংলায় বুঝিয়ে বলো"];

  return (
    <div>
      {msgs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-2 p-5">
          <p className="flex items-center gap-2 font-semibold">
            <Sparkles size={16} className="text-orchid" /> {t("Ask the lesson tutor")}
          </p>
          <p className="mt-1 text-sm text-muted">{t("Ask anything about this lesson, in English, Bangla or Banglish. Answers come from the lesson's notes.")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {starters.map((s) => (
              <button key={s} onClick={() => send(t(s))} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:border-accent/50 hover:text-accent-ink">
                {t(s)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {msgs.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-accent px-4 py-2.5 text-sm text-on-accent">{m.text}</p>
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orchid/10 text-orchid">
                  <Sparkles size={15} />
                </span>
                <div className="min-w-0 max-w-[90%] rounded-2xl rounded-tl-sm border border-line bg-surface-2 px-4 py-3 text-sm">
                  <MarkdownView text={m.text} hideNotes />
                </div>
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-3 text-sm text-muted">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-orchid/10 text-orchid">
                <Loader2 size={15} className="animate-spin" />
              </span>
              {t("Thinking…")}
            </div>
          )}
          <div ref={end} />
        </div>
      )}

      {err && <p className="mt-3 text-sm text-rose">{err}</p>}
      <form
        className="mt-5 flex items-end gap-2 rounded-xl border border-line bg-surface p-2 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20"
        onSubmit={(e) => {
          e.preventDefault();
          void send(q);
        }}
      >
        <textarea
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(q);
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder={t("Ask about this lesson…")}
          aria-label={t("Your question")}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm"
          style={{ outline: "none" }}
        />
        <button type="submit" className="btn btn-primary !h-10 !w-10 !rounded-lg !p-0" disabled={busy || !q.trim()} aria-label={t("Send")}>
          <Send size={16} />
        </button>
      </form>
      <p className="mt-2 text-xs text-faint">{t("AI answers can be wrong. Check rates, sections and dates against the law before you rely on them.")}</p>
    </div>
  );
}

function Quiet({ icon: Icon, text }: { icon: typeof FileText; text: string }) {
  const { t } = useT();
  return (
    <p className="flex items-center gap-2.5 rounded-xl border border-dashed border-line px-4 py-6 text-sm text-muted">
      <Icon size={16} className="shrink-0 text-faint" /> {t(text)}
    </p>
  );
}

/** true at the xl breakpoint, where the playlist sits beside the player and scrolls on its own */
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const q = window.matchMedia("(min-width: 1280px)");
      q.addEventListener("change", cb);
      return () => q.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1280px)").matches,
    () => true,
  );
}
