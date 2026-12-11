"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  FileText,
  Film,
  ListChecks,
  Paperclip,
  PlayCircle,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Badge,
  PageHeader,
  StateBadge,
  Switch,
  cx,
  kindIcon,
} from "@/components/ui";
import {
  Field,
  FormSheet,
  RequiredNote,
  inputCls,
} from "@/components/admin-user-form";
import { Section } from "@/components/admin-list";
import { CourseSteps, StepNav, STEPS, type CourseStep } from "@/components/course-steps";
import { BannerField } from "@/components/course-banner-field";
import { InstructorPicker } from "@/components/instructor-picker";
import { CoursePreview } from "@/components/course-preview";
import { CourseEnrolments } from "@/components/course-enrolments";
import { LessonVideoField } from "@/components/lesson-video";
import { MarkdownEditor } from "@/components/markdown";
import { AiTextMenu } from "@/components/ai-assist";
import { AttachmentsField } from "@/components/attachments-field";
import { QuizBuilder, emptyQuiz, quizProblem } from "@/components/quiz-builder";
import { CourseEditorChat, DETAIL_KEYS, type EditorForm, type EditorUpdates, type OutlineModule } from "@/components/course-editor-chat";
import { api, ApiError, errorText } from "@/lib/api";
import {
  levels,
  toPayload,
  type AdminCourseDetail,
  type AdminLesson,
  type AdminModule,
  type CourseDraft,
  type CourseState,
  lessonKind,
  type LessonKind,
  type LessonVideo,
} from "@/lib/admin-courses";
import { courseLanguages, getDepartment, type DeptId } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

const areaCls = "field min-h-20 !rounded-lg !bg-surface py-2.5";
let keySeq = 0;
const key = () => `k${++keySeq}`;

const toModules = (c: AdminCourseDetail): AdminModule[] =>
  c.modules.map((m) => ({
    key: key(),
    title: m.title,
    lessons: m.lessons.map((l) => ({
      ...l,
      kind: l.kind as LessonKind,
      key: key(),
      attachments: l.attachments ?? [],
      quiz: l.quiz?.questions?.length
        ? { ...emptyQuiz(), ...l.quiz, questions: l.quiz.questions }
        : undefined,
    })),
  }));
const toDraft = (c: AdminCourseDetail): CourseDraft => ({
  title: c.title,
  summary: c.summary,
  department_id: c.department_id,
  category: c.category,
  type: c.type,
  language: c.language,
  level: c.level,
  instructor_title: c.instructor_title,
  audience: c.audience.join("\n"),
  outcomes: c.outcomes.join("\n"),
  instructor_ids: c.instructors.map((i) => i.user_id),
});

/* How the AI chat reads and changes the step that's open: each step
   registers itself here while it's on screen. */
type Bridge = {
  details?: { get: () => CourseDraft; apply: (u: EditorUpdates) => void };
  content?: { get: () => { outline: OutlineModule[]; lesson: AdminLesson | null }; apply: (u: EditorUpdates) => void; open: (ref: string) => boolean };
};
type Register = <K extends keyof Bridge>(part: K, api: Bridge[K]) => void;
const LESSON_KEYS = ["lesson_title", "lesson_minutes", "lesson_preview", "lesson_body", "lesson_quiz"] as const;

const blankLesson = (title = "", minutes = 10): AdminLesson => ({
  key: key(),
  title,
  kind: "reading",
  minutes,
  preview: false,
  body: "",
  video_source: "",
  video_url: "",
  video_name: "",
  attachments: [],
});

/* The course editor: lessons (instructors and admins), details and
   instructors (admins), and publishing. The AI chat sits beside every step. */
export default function CourseEditorPage() {
  return (
    <Suspense>
      <CourseEditor />
    </Suspense>
  );
}

function CourseEditor() {
  const { slug } = useParams<{ slug: string }>();
  const { t, n } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [c, setC] = useState<AdminCourseDetail | null>(null);
  const [err, setErr] = useState("");
  const bridge = useRef<Bridge>({});
  const register = useCallback<Register>((part, api) => {
    bridge.current[part] = api;
  }, []);
  const [openId, setOpenId] = useState<string | null>(null); // a lesson the chat asked to open from another step
  const asked = params.get("tab") as CourseStep | null;
  const [tab, setTabState] = useState<CourseStep>(asked && STEPS.some((s) => s.id === asked) ? asked : "details");
  // the step lives in the address too, so a reload or a shared link opens it
  const setTab = (s: CourseStep) => {
    setTabState(s);
    router.replace(`/admin/courses/${slug}?tab=${s}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const load = useCallback(
    () =>
      api<AdminCourseDetail>(`/admin/courses/${slug}`)
        .then(setC)
        .catch((e) => setErr(errorText(e, "Couldn't load the course."))),
    [slug],
  );
  useEffect(() => {
    api<AdminCourseDetail>(`/admin/courses/${slug}`)
      .then(setC)
      .catch((e) => setErr(errorText(e, "Couldn't load the course.")));
  }, [slug]);

  const back = (
    <Link
      href="/admin/courses"
      className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
    >
      <ArrowLeft size={15} /> {t("All courses")}
    </Link>
  );

  // what the chat sees: the open step's live form, or what's saved for the others
  const getForm = (): EditorForm => {
    const course = c!;
    const det = bridge.current.details?.get() ?? toDraft(course);
    const con = bridge.current.content?.get();
    const l = con?.lesson ?? null;
    return {
      step: tab,
      title: det.title,
      summary: det.summary,
      department_id: det.department_id,
      category: det.category,
      level: det.level,
      language: det.language,
      instructor_title: det.instructor_title,
      audience: det.audience,
      outcomes: det.outcomes,
      instructors: course.instructors.map((i) => i.name),
      learners: course.learners,
      status: course.status,
      outline:
        con?.outline ??
        course.modules.map((m) => ({
          title: m.title,
          lessons: m.lessons.map((x) => ({ ref: x.id, title: x.title, minutes: x.minutes, kind: x.kind, has_video: !!x.video_url, has_notes: !!x.body.trim(), questions: x.quiz?.questions?.length ?? 0 })),
        })),
      lesson_ref: l?.key ?? "",
      lesson_title: l?.title ?? "",
      lesson_minutes: l?.minutes ?? 0,
      lesson_preview: l?.preview ?? false,
      lesson_body: l?.body ?? "",
      lesson_quiz: l?.quiz?.questions ?? [],
    };
  };
  const applyAi = (u: EditorUpdates) => {
    if (DETAIL_KEYS.some((k) => k in u)) bridge.current.details?.apply(u);
    if ("outline" in u || LESSON_KEYS.some((k) => k in u)) bridge.current.content?.apply(u);
  };
  // a ref is an editor key on the Lessons step, or a saved lesson id elsewhere
  const openLesson = (ref: string) => {
    if (bridge.current.content?.open(ref)) return;
    setOpenId(ref);
    if (tab !== "content") setTab("content");
  };

  if (!c)
    return (
      <>
        <PageHeader title="Course" actions={back} />
        <p className="text-sm text-muted">{err || t("Loading…")}</p>
      </>
    );

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/courses" className="hover:text-text">
          {t("Courses")}
        </Link>{" "}
        / {c.title}
      </nav>
      <PageHeader
        title={c.title}
        sub={`${getDepartment(c.department_id)?.name ?? ""} · ${c.category} · ${c.instructors.map((i) => i.name).join(", ") || t("No instructor yet")}`}
        actions={
          <div className="flex flex-col items-end gap-2">
            <PublishActions c={c} reload={load} />
            <div className="flex flex-wrap justify-end gap-2">
            <Link
              href={`/courses/${c.slug}`}
              target="_blank"
              className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
              title={t(
                c.status === "published"
                  ? "Open the course page"
                  : "See the course page as learners will",
              )}
            >
              <Eye size={15} />{" "}
              {t(c.status === "published" ? "View on site" : "Preview")}
            </Link>
            {back}
            </div>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StateBadge state={c.status} />
        {c.ai_generated && (
          <Badge tone="cyan">
            <Sparkles size={12} /> {t("Written by AI")}
          </Badge>
        )}
      </div>

      <div className="editor-room">
      <CourseSteps
        current={tab}
        onPick={setTab}
        notes={{
          details: c.instructors.length ? t("Title, banner, instructors") : t("Instructor needed"),
          content: `${n(c.lesson_count)} ${t(c.lesson_count === 1 ? "lesson" : "lessons")}`,
          enrolments: `${n(c.learners)} ${t(c.learners === 1 ? "learner" : "learners")}`,
        }}
        done={{
          details: c.instructors.length > 0 && !!c.summary,
          content: c.lesson_count > 0,
          enrolments: c.learners > 0,
        }}
      />

      {tab === "content" && <ContentTab c={c} onSaved={setC} onGo={setTab} register={register} openId={openId} />}
      {tab === "details" && <DetailsTab c={c} onSaved={setC} onGo={setTab} register={register} />}
      {tab === "enrolments" && (
        <>
          <CourseEnrolments slug={c.slug} canManage={c.can_manage} onChange={load} />
          <StepNav step="enrolments" onGo={setTab} />
        </>
      )}
      </div>

      <CourseEditorChat c={c} step={tab} getForm={getForm} onApply={applyAi} onGo={setTab} onOpenLesson={openLesson} />
    </>
  );
}

/* Everything a lesson can hold, each part optional: a video, notes,
   resources learners download (files and links) and a quiz at the end. */
function LessonBody({
  lesson,
  slug,
  locked,
  material,
  update,
  onVideo,
  onDuration,
}: {
  lesson: AdminLesson;
  slug: string;
  locked: boolean;
  material: string;
  update: (p: Partial<AdminLesson>) => void;
  onVideo: (v: LessonVideo) => void;
  onDuration: (mins: number) => void;
}) {
  const { t, n } = useT();
  const part = (icon: React.ReactNode, title: string, sub: string, children: React.ReactNode, end?: React.ReactNode) => (
    <section className="rounded-lg border border-line">
      <header className="flex items-center gap-2.5 border-b border-line bg-surface-2 px-4 py-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent-ink">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t(title)}</span>
          <span className="block text-xs text-faint">{t(sub)}</span>
        </span>
        {end}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );

  return (
    <div className="space-y-4">
      {part(
        <PlayCircle size={15} />,
        "Video",
        "Optional. Upload a file, or link YouTube, Vimeo or a direct video.",
        <LessonVideoField value={lesson} disabled={locked} onChange={onVideo} onDuration={onDuration} />,
      )}
      {part(
        <FileText size={15} />,
        "Lesson notes",
        "Optional. The reading, or key points under the video.",
        <MarkdownEditor
          value={lesson.body}
          onChange={(body) => update({ body })}
          disabled={locked}
          minRows={10}
          placeholder={t("Write the lesson, or paste it in. Use the toolbar for headings and lists…")}
          toolbarEnd={
            !locked && (
              <AiTextMenu
                slug={slug}
                lessonTitle={lesson.title}
                kind={lessonKind(lesson)}
                text={lesson.body}
                onApply={(body) => update({ body })}
                writeLabel="Write notes with AI"
              />
            )
          }
        />,
      )}
      {part(
        <Paperclip size={15} />,
        "Resources",
        "Slides, PDFs, forms and links learners can open or download.",
        <AttachmentsField
          value={lesson.attachments}
          onChange={(attachments) => update({ attachments })}
          disabled={locked}
          hint="PowerPoint, PDF, Word, Excel, text or images · up to 50 MB each"
        />,
        lesson.attachments.length > 0 && <span className="tnum text-xs text-muted">{n(lesson.attachments.length)}</span>,
      )}
      {lesson.quiz
        ? part(
            <ListChecks size={15} />,
            "Quiz",
            "Learners answer it at the end of the lesson.",
            <QuizBuilder value={lesson.quiz} onChange={(quiz) => update({ quiz })} disabled={locked} slug={slug} lessonTitle={lesson.title} material={[lesson.body, material].filter(Boolean).join("\n\n").slice(0, 12000)} />,
            !locked && (
              <button type="button" className="btn btn-ghost btn-sm !h-8 !gap-1 !rounded-md !px-2 text-xs hover:!text-rose" onClick={() => update({ quiz: undefined })}>
                <Trash2 size={13} /> {t("Remove quiz")}
              </button>
            ),
          )
        : !locked && (
            <button
              type="button"
              onClick={() => update({ quiz: emptyQuiz() })}
              className="flex w-full items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3.5 text-left hover:border-accent hover:bg-accent/5"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent-ink">
                <ListChecks size={15} />
              </span>
              <span>
                <span className="block text-sm font-semibold">{t("Add a quiz")}</span>
                <span className="block text-xs text-faint">{t("Choice and written questions learners answer after the lesson.")}</span>
              </span>
              <Plus size={16} className="ml-auto text-faint" />
            </button>
          )}
    </div>
  );
}

function ContentTab({
  c,
  onSaved,
  onGo,
  register,
  openId,
}: {
  c: AdminCourseDetail;
  onSaved: (c: AdminCourseDetail) => void;
  onGo: (s: CourseStep) => void;
  register: Register;
  openId: string | null;
}) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [initial] = useState(() => toModules(c));
  const [mods, setMods] = useState(initial);
  const [sel, setSel] = useState<string | null>(
    () => initial.flatMap((m) => m.lessons).find((l) => l.id === openId)?.key ?? initial[0]?.lessons[0]?.key ?? null,
  );
  const editor = useRef<HTMLElement>(null);
  const pick = (k: string) => {
    setSel(k);
    // when the editor sits below the outline (narrow room), scroll to it
    const box = editor.current?.getBoundingClientRect();
    if (box && box.top > window.innerHeight * 0.6)
      setTimeout(
        () =>
          editor.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        0,
      );
  };
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoMin, setAutoMin] = useState<string | null>(null); // lesson whose minutes follow its new video
  const locked = !c.can_manage && c.status === "published";

  // warn before leaving with unsaved lessons
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = (next: AdminModule[]) => (setMods(next), setDirty(true));
  const updMod = (mi: number, patch: Partial<AdminModule>) =>
    edit(mods.map((m, i) => (i === mi ? { ...m, ...patch } : m)));
  const where = (k: string | null) => {
    for (let mi = 0; mi < mods.length; mi++) {
      const li = mods[mi].lessons.findIndex((l) => l.key === k);
      if (li >= 0) return [mi, li] as const;
    }
    return null;
  };
  const pos = where(sel);
  const lesson = pos ? mods[pos[0]].lessons[pos[1]] : null;
  const updLesson = (patch: Partial<AdminLesson>) =>
    pos &&
    updMod(pos[0], {
      lessons: mods[pos[0]].lessons.map((l, j) =>
        j === pos[1] ? { ...l, ...patch } : l,
      ),
    });

  // move a lesson up or down, across module boundaries too
  const move = (dir: -1 | 1) => {
    if (!pos) return;
    const [mi, li] = pos;
    const next = mods.map((m) => ({ ...m, lessons: [...m.lessons] }));
    const [item] = next[mi].lessons.splice(li, 1);
    if (li + dir >= 0 && li + dir <= next[mi].lessons.length)
      next[mi].lessons.splice(li + dir, 0, item);
    else if (dir === -1 && mi > 0) next[mi - 1].lessons.push(item);
    else if (dir === 1 && mi < next.length - 1)
      next[mi + 1].lessons.unshift(item);
    else return;
    edit(next);
  };
  const addLesson = (mi: number) => {
    const l = blankLesson();
    updMod(mi, { lessons: [...mods[mi].lessons, l] });
    pick(l.key);
  };

  // the AI chat reads the outline and the open lesson, and changes them
  useEffect(() => {
    register("content", {
      get: () => ({
        outline: mods.map((m) => ({
          title: m.title,
          lessons: m.lessons.map((l) => ({ ref: l.key, title: l.title, minutes: l.minutes, kind: lessonKind(l), has_video: !!l.video_url, has_notes: !!l.body.trim(), questions: l.quiz?.questions.length ?? 0 })),
        })),
        lesson,
      }),
      apply: (u) => {
        if (locked) return;
        let next = mods;
        if (u.outline) {
          const byKey = new Map(mods.flatMap((m) => m.lessons).map((l) => [l.key, l]));
          next = u.outline.map((m, i) => ({
            key: mods[i]?.key ?? key(),
            title: m.title,
            lessons: m.lessons.map((o) => {
              const old = byKey.get(o.ref);
              return old ? { ...old, title: o.title, minutes: o.minutes } : blankLesson(o.title, o.minutes);
            }),
          }));
        }
        const target = u.lesson_ref;
        if (target) {
          const patch: Partial<AdminLesson> = {};
          if (u.lesson_title !== undefined) patch.title = u.lesson_title;
          if (u.lesson_minutes !== undefined) patch.minutes = u.lesson_minutes;
          if (u.lesson_preview !== undefined) patch.preview = u.lesson_preview;
          if (u.lesson_body !== undefined) patch.body = u.lesson_body;
          next = next.map((m) => ({
            ...m,
            lessons: m.lessons.map((l) => {
              if (l.key !== target) return l;
              const out = { ...l, ...patch };
              if (u.lesson_quiz !== undefined) out.quiz = u.lesson_quiz.length ? { ...(l.quiz ?? emptyQuiz()), questions: u.lesson_quiz } : undefined;
              return out;
            }),
          }));
          if (next.some((m) => m.lessons.some((l) => l.key === target))) setSel(target);
        }
        edit(next);
      },
      open: (ref) => {
        const l = mods.flatMap((m) => m.lessons).find((x) => x.key === ref || x.id === ref);
        if (l) pick(l.key);
        return !!l;
      },
    });
    return () => register("content", undefined);
  });
  const removeLesson = () => {
    if (!pos) return;
    const [mi, li] = pos;
    const rest = mods[mi].lessons.filter((_, j) => j !== li);
    updMod(mi, { lessons: rest });
    setSel(rest[li]?.key ?? rest[li - 1]?.key ?? null);
  };

  // true when the lessons were saved (or there was nothing to save)
  const save = async (): Promise<boolean> => {
    const missing = mods.findIndex((m) => !m.title.trim());
    if (missing >= 0) return (toast(t("Every module needs a title."), "warn"), false);
    const untitled = mods
      .flatMap((m) => m.lessons)
      .find((l) => !l.title.trim());
    if (untitled) {
      setSel(untitled.key);
      toast(t("Give this lesson a title."), "warn");
      return false;
    }
    for (const l of mods.flatMap((m) => m.lessons)) {
      const bad = l.quiz ? quizProblem(l.quiz) : null;
      if (bad) {
        setSel(l.key);
        toast(
          `${l.title || t("Quiz")}: ${t("question")} ${bad.index + 1}: ${t(bad.message)}`,
          "warn",
        );
        return false;
      }
    }
    setBusy(true);
    try {
      const body = {
        modules: mods.map((m) => ({
          title: m.title.trim(),
          lessons: m.lessons.map((l) => ({
            id: l.id,
            title: l.title.trim(),
            minutes: l.minutes,
            preview: l.preview,
            body: l.body,
            video_source: l.video_source,
            video_url: l.video_url,
            video_name: l.video_name,
            quiz: l.quiz?.questions.length ? l.quiz : null,
            attachments: l.attachments,
          })),
        })),
      };
      const saved = await api<AdminCourseDetail>(
        `/admin/courses/${c.slug}/curriculum`,
        { method: "PUT", body },
      );
      onSaved(saved);
      // keep the same lesson selected after the keys are rebuilt
      const flat = mods.flatMap((m) => m.lessons.map((l) => l.key));
      const idx = flat.indexOf(sel ?? "");
      const next = toModules(saved);
      setMods(next);
      setSel(next.flatMap((m) => m.lessons.map((l) => l.key))[idx] ?? null);
      setDirty(false);
      toast(t("Lessons saved"));
      setBusy(false);
      return true;
    } catch (e) {
      toast(errorText(e, "Couldn't save the lessons."), "warn");
      setBusy(false);
      return false;
    }
  };

  const total = mods.reduce((s, m) => s + m.lessons.length, 0);
  const minutes = mods.reduce(
    (s, m) => s + m.lessons.reduce((a, l) => a + l.minutes, 0),
    0,
  );
  const videos = mods.reduce(
    (s, m) => s + m.lessons.filter((l) => l.video_url).length,
    0,
  );
  const smallBtn = "btn btn-ghost btn-sm !h-8 !rounded-md !px-1.5";

  return (
    <div className="space-y-4">
      {locked && (
        <p className="rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-sm">
          {t(
            "This course is live. Ask an admin to move it back to draft before changing lessons.",
          )}
        </p>
      )}
      <div className="editor-lessons">
        {/* outline */}
        <section className="editor-outline rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">{t("Outline")}</p>
            <p className="tnum text-xs text-faint">
              {n(total)} {t(total === 1 ? "lesson" : "lessons")} · {n(videos)}{" "}
              {t(videos === 1 ? "video" : "videos")} ·{" "}
              {n(Math.round((minutes / 60) * 10) / 10)} {t("h")}
            </p>
          </div>
          <div className="max-h-[calc(100vh-14rem)] overflow-y-auto">
            {mods.map((m, mi) => (
              <div key={m.key} className="border-b border-line last:border-b-0">
                <div className="flex items-center gap-2 bg-surface-2 px-3 py-2">
                  <span className="tnum w-5 text-center text-xs font-semibold text-faint">
                    {n(mi + 1)}
                  </span>
                  <input
                    value={m.title}
                    onChange={(e) => updMod(mi, { title: e.target.value })}
                    className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                    placeholder={t("Module title")}
                    aria-label={t("Module title")}
                    disabled={locked}
                  />
                  {mods.length > 1 && !locked && (
                    <button
                      className={`${smallBtn} hover:!text-rose`}
                      onClick={() => edit(mods.filter((_, i) => i !== mi))}
                      aria-label={`${t("Remove module")} ${mi + 1}`}
                      title={t("Remove module")}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <ul>
                  {m.lessons.map((l, li) => {
                    const Icon = kindIcon[lessonKind(l)];
                    return (
                      <li key={l.key}>
                        <button
                          onClick={() => pick(l.key)}
                          className={cx(
                            "flex w-full items-center gap-2.5 border-l-2 py-2 pl-4 pr-3 text-left text-sm",
                            sel === l.key
                              ? "border-accent bg-accent/8 font-medium"
                              : "border-transparent hover:bg-surface-2",
                          )}
                        >
                          <span className="tnum w-7 shrink-0 text-xs text-faint">
                            {n(mi + 1)}.{n(li + 1)}
                          </span>
                          <Icon size={15} className="shrink-0 text-faint" />
                          <span
                            className={cx(
                              "min-w-0 flex-1 truncate",
                              !l.title && "italic text-faint",
                            )}
                          >
                            {l.title || t("Untitled lesson")}
                          </span>
                          {l.video_url && (
                            <Film
                              size={13}
                              className="shrink-0 text-accent"
                              aria-label={t("Has video")}
                            />
                          )}
                          {l.preview && (
                            <Eye
                              size={13}
                              className="shrink-0 text-mint"
                              aria-label={t("Free preview")}
                            />
                          )}
                          <span className="tnum shrink-0 text-xs text-faint">
                            {n(l.minutes)}m
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!locked && (
                  <button
                    className="flex w-full items-center gap-1.5 py-2 pl-[3.25rem] text-sm font-medium text-accent-ink hover:bg-surface-2"
                    onClick={() => addLesson(mi)}
                  >
                    <Plus size={14} /> {t("Add lesson")}
                  </button>
                )}
              </div>
            ))}
          </div>
          {!locked && (
            <div className="border-t border-line p-3">
              <button
                className="btn btn-glass !h-9 w-full !gap-1.5 !rounded-lg !text-[0.84rem]"
                onClick={() =>
                  edit([
                    ...mods,
                    {
                      key: key(),
                      title: `${t("Module")} ${n(mods.length + 1)}`,
                      lessons: [],
                    },
                  ])
                }
              >
                <Plus size={15} /> {t("Add module")}
              </button>
            </div>
          )}
        </section>

        {/* the selected lesson */}
        {lesson && pos ? (
          <section
            ref={editor}
            className="scroll-mt-20 rounded-lg border border-line bg-surface"
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
              <p className="text-sm text-muted">
                {t("Module")} {n(pos[0] + 1)} · {t("Lesson")} {n(pos[1] + 1)}
              </p>
              {!locked && (
                <span className="ml-auto flex">
                  <button
                    className={smallBtn}
                    onClick={() => move(-1)}
                    aria-label={t("Move up")}
                    title={t("Move up")}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className={smallBtn}
                    onClick={() => move(1)}
                    aria-label={t("Move down")}
                    title={t("Move down")}
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    className={`${smallBtn} !gap-1 !px-2 hover:!text-rose`}
                    onClick={removeLesson}
                  >
                    <Trash2 size={14} />{" "}
                    <span className="text-xs">{t("Delete")}</span>
                  </button>
                </span>
              )}
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-[1fr_8rem] sm:p-5">
              <Field label="Lesson title" required>
                <input
                  className={inputCls}
                  value={lesson.title}
                  onChange={(e) => updLesson({ title: e.target.value })}
                  placeholder={t("e.g. Reading the HS nomenclature")}
                  disabled={locked}
                  autoComplete="off"
                />
              </Field>
              <Field label="Minutes">
                <input
                  type="number"
                  min={0}
                  className={`${inputCls} tnum`}
                  value={lesson.minutes}
                  onChange={(e) =>
                    updLesson({ minutes: Math.max(0, +e.target.value || 0) })
                  }
                  disabled={locked}
                />
              </Field>
              <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
                <Switch
                  on={lesson.preview}
                  onChange={(v) => !locked && updLesson({ preview: v })}
                  label={t("Free preview")}
                />
                <span>
                  {t("Free preview")}{" "}
                  <span className="text-faint">
                    · {t("anyone can open this lesson without a plan")}
                  </span>
                </span>
              </label>
              <div className="sm:col-span-2">
                <LessonBody
                  key={lesson.key}
                  lesson={lesson}
                  slug={c.slug}
                  locked={locked}
                  material={mods[pos[0]].lessons
                    .filter((l) => l.key !== lesson.key && l.body.trim())
                    .map((l) => `## ${l.title}\n${l.body}`)
                    .join("\n\n")
                    .slice(0, 12000)}
                  update={updLesson}
                  onVideo={(v) => {
                    updLesson(v);
                    setAutoMin(v.video_url ? lesson.key : null);
                  }}
                  onDuration={(mins) => {
                    if (autoMin === lesson.key) {
                      setAutoMin(null);
                      if (mins !== lesson.minutes) updLesson({ minutes: mins });
                    }
                  }}
                />
              </div>
            </div>
          </section>
        ) : (
          <section className="flex min-h-80 flex-col items-center justify-center rounded-lg border border-dashed border-line bg-surface p-8 text-center">
            <Film size={26} className="text-faint" />
            <p className="mt-2 font-semibold">
              {t(total ? "Pick a lesson to edit" : "No lessons yet")}
            </p>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {t(
                "Each lesson can hold a video, notes, resources learners download, and a quiz. AI can help write the notes and questions.",
              )}
            </p>
            {!locked && mods.length > 0 && (
              <button
                className="btn btn-primary mt-4 !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]"
                onClick={() => addLesson(mods.length - 1)}
              >
                <Plus size={15} /> {t("Add a lesson")}
              </button>
            )}
          </section>
        )}
      </div>

      {!locked && (
        <div className="sticky bottom-0 z-10 flex items-center gap-3 rounded-lg border border-line bg-surface/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur">
          <button
            className="btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-4 !text-[0.84rem]"
            onClick={() => void save()}
            disabled={!dirty || busy}
          >
            {busy ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Save size={15} />
            )}{" "}
            {t("Save lessons")}
          </button>
          <span
            className={cx(
              "text-sm",
              dirty ? "font-medium text-amber" : "text-faint",
            )}
          >
            {t(dirty ? "Unsaved changes" : "All changes saved")}
          </span>
          <span className="ml-auto flex items-center gap-2">
            <button type="button" className="btn btn-ghost !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => onGo("details")}>
              <ArrowLeft size={15} /> {t("Details")}
            </button>
            <button
              type="button"
              className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]"
              disabled={busy}
              onClick={async () => {
                if (!dirty || (await save())) onGo("enrolments");
              }}
            >
              {t(dirty ? "Save and continue" : "Continue to Enrolments")} <ArrowRight size={15} />
            </button>
          </span>
        </div>
      )}
      {locked && <StepNav step="content" onGo={onGo} />}
    </div>
  );
}

function DetailsTab({
  c,
  onSaved,
  onGo,
  register,
}: {
  c: AdminCourseDetail;
  onSaved: (c: AdminCourseDetail) => void;
  onGo: (s: CourseStep) => void;
  register: Register;
}) {
  const { departments } = useDepartments();
  const { t } = useT();
  const { toast } = useStore();
  const [d, setD] = useState(() => toDraft(c));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState(() => c.instructors.map((i) => i.name));
  const after = useRef(false); // continue to Lessons once saved
  const set = <K extends keyof CourseDraft>(k: K, v: CourseDraft[K]) =>
    setD((x) => ({ ...x, [k]: v }));
  // fields the AI chat just filled, highlighted for a moment
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  useEffect(() => {
    register("details", {
      get: () => d,
      apply: (u) => {
        if (!c.can_manage) return;
        const patch = Object.fromEntries(DETAIL_KEYS.filter((k) => u[k] !== undefined).map((k) => [k, u[k]])) as Partial<CourseDraft>;
        setD((x) => ({ ...x, ...patch }));
        setErrs({});
        setFlash(new Set(Object.keys(patch)));
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(new Set()), 2200);
      },
    });
    return () => register("details", undefined);
  });
  const hi = (k: keyof CourseDraft, cls = inputCls) => cx(cls, "transition-shadow duration-500", flash.has(k) && "!border-accent ring-2 ring-accent/40");

  if (!c.can_manage)
    return (
      <>
        <Section title="Details">
          <p className="px-4 py-4 text-sm text-muted sm:px-5">
            {t("Only an admin can change the course details and instructors.")}
          </p>
        </Section>
        <StepNav step="details" onGo={onGo} />
      </>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = after.current;
    after.current = false;
    if (d.title.trim().length < 5)
      return setErrs({
        title: t("Give the course a title of at least 5 characters."),
      });
    setErrs({});
    setBusy(true);
    try {
      onSaved(
        await api<AdminCourseDetail>(`/admin/courses/${c.slug}`, {
          method: "PUT",
          body: toPayload(d),
        }),
      );
      toast(t("Details saved"));
      if (next) onGo("content");
    } catch (err) {
      setErrs(
        err instanceof ApiError && Object.keys(err.fields).length
          ? err.fields
          : { form: errorText(err, "Couldn't save the details.") },
      );
    }
    setBusy(false);
  };

  return (
    <div className="editor-details">
      <FormSheet
        className="w-full"
        onSubmit={submit}
        footer={
          <>
            {errs.form && (
              <span className="mr-auto text-sm text-rose">{errs.form}</span>
            )}
            <button className="btn btn-glass !rounded-lg" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />}{" "}
              {t("Save changes")}
            </button>
            <button className="btn btn-primary !rounded-lg" disabled={busy} onClick={() => (after.current = true)}>
              {t("Save and continue")} <ArrowRight size={15} />
            </button>
          </>
        }
      >
        <RequiredNote />
        <BannerField course={c} onSaved={onSaved} />
        <Field label="Title" error={errs.title} wide required>
          <input
            className={hi("title")}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Department" required>
          <select
            className={hi("department_id")}
            value={d.department_id}
            onChange={(e) =>
              setD({
                ...d,
                department_id: e.target.value as DeptId,
                category: getDepartment(e.target.value as DeptId)?.categories[0] ?? "",
              })
            }
          >
            {departments.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" required>
          <select
            className={hi("category")}
            value={d.category}
            onChange={(e) => set("category", e.target.value)}
          >
            {[
              ...new Set([
                d.category,
                ...(getDepartment(d.department_id)?.categories ?? []),
              ]),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Field label="Level">
            <select
              className={hi("level")}
              value={d.level}
              onChange={(e) => set("level", e.target.value)}
            >
              {levels.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Language">
            <select
              className={hi("language")}
              value={d.language}
              onChange={(e) => set("language", e.target.value)}
            >
              {courseLanguages.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          label="Instructors"
          error={errs.instructor_ids}
          hint="The first one is the lead; their name shows on the course page."
          wide
        >
          <InstructorPicker
            value={d.instructor_ids}
            onChange={(v, ns) => (set("instructor_ids", v), setNames(ns))}
            initial={c.instructors.map((i) => ({
              id: i.user_id,
              name: i.name,
              email: i.email,
            }))}
          />
        </Field>
        <Field
          label="Lead's title"
          hint="Optional, e.g. Former Deputy Commissioner of Customs."
          wide
        >
          <input
            className={hi("instructor_title")}
            value={d.instructor_title}
            onChange={(e) => set("instructor_title", e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Summary" wide>
          <textarea
            className={hi("summary", areaCls)}
            value={d.summary}
            onChange={(e) => set("summary", e.target.value)}
          />
        </Field>
        <Field label="Who it's for" hint="One per line." wide>
          <textarea
            className={hi("audience", areaCls)}
            value={d.audience}
            onChange={(e) => set("audience", e.target.value)}
          />
        </Field>
        <Field
          label="What learners will be able to do"
          hint="One per line."
          wide
        >
          <textarea
            className={hi("outcomes", areaCls)}
            value={d.outcomes}
            onChange={(e) => set("outcomes", e.target.value)}
          />
        </Field>
      </FormSheet>
      <aside>
        <CoursePreview
          title={d.title}
          department={d.department_id}
          category={d.category}
          level={d.level}
          language={d.language}
          instructors={names}
          summary={d.summary}
          lessons={c.lesson_count}
          hours={c.hours}
          hue={c.hue}
          banner={c.banner_url || undefined}
        />
      </aside>
    </div>
  );
}

/* The status buttons in the page header: what can happen next to this
   course, given its state and who is looking. Anything still missing before
   publishing shows as a short note under them. */
function PublishActions({
  c,
  reload,
}: {
  c: AdminCourseDetail;
  reload: () => Promise<void>;
}) {
  const { t } = useT();
  const { toast } = useStore();
  const [busy, setBusy] = useState<CourseState | null>(null);
  const admin = c.can_manage;

  const go = async (to: CourseState, msg: string) => {
    setBusy(to);
    try {
      await api(`/admin/courses/${c.slug}/status`, {
        method: "PATCH",
        body: { status: to },
      });
      await reload();
      toast(t(msg));
    } catch (e) {
      toast(errorText(e, "Couldn't change the status."), "warn");
    }
    setBusy(null);
  };
  const btn = (
    to: CourseState,
    label: string,
    msg: string,
    primary = false,
  ) => (
    <button
      key={to + label}
      type="button"
      className={cx(
        "btn !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]",
        primary ? "btn-primary" : "btn-glass",
      )}
      disabled={!!busy}
      onClick={() => go(to, msg)}
    >
      {busy === to && <Loader2 size={15} className="animate-spin" />}
      {t(label)}
    </button>
  );

  const actions: Record<CourseState, React.ReactNode[]> = {
    draft: [
      btn("review", "Send to review", "Sent to review.", !admin),
      admin &&
        btn(
          "published",
          "Publish now",
          "Published. Subscribers can now see the course.",
          true,
        ),
    ],
    review: admin
      ? [
          btn("draft", "Return to draft", "Moved back to draft."),
          btn("scheduled", "Approve and schedule", "Scheduled."),
          btn(
            "published",
            "Approve and publish",
            "Published. Subscribers can now see the course.",
            true,
          ),
        ]
      : [btn("draft", "Take back to draft", "Moved back to draft.")],
    scheduled: admin
      ? [
          btn("review", "Cancel schedule", "Schedule cancelled."),
          btn("published", "Publish now", "Published.", true),
        ]
      : [],
    published: admin
      ? [
          btn("archived", "Archive", "Archived."),
          btn("draft", "Unpublish", "Moved back to draft."),
        ]
      : [],
    archived: admin
      ? [btn("draft", "Restore as draft", "Restored as a draft.", true)]
      : [],
  };
  const shown = actions[c.status].filter(Boolean);

  // only worth saying while the course isn't live yet
  const missing =
    c.status === "published" || c.status === "archived"
      ? []
      : [
          c.lesson_count === 0 && "a lesson",
          c.instructors.length === 0 && "an instructor",
        ].filter(Boolean);

  if (!shown.length && !missing.length) return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">{shown}</div>
      {missing.length > 0 && (
        <p className="text-xs text-amber">
          {t("Before publishing, add")}{" "}
          {missing.map((m) => t(m as string)).join(t(" and "))}
        </p>
      )}
      {!admin && c.status === "draft" && (
        <p className="text-xs text-faint">
          {t("An admin publishes it after review.")}
        </p>
      )}
    </div>
  );
}
