"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Eye,
  Film,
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
import { ListTabs, Section } from "@/components/admin-list";
import { InstructorPicker } from "@/components/instructor-picker";
import { CoursePreview } from "@/components/course-preview";
import { LessonVideoField } from "@/components/lesson-video";
import { MarkdownEditor } from "@/components/markdown";
import { AiTextMenu } from "@/components/ai-assist";
import { AttachmentsField } from "@/components/attachments-field";
import { QuizBuilder, emptyQuiz, quizProblem } from "@/components/quiz-builder";
import { api, ApiError, errorText } from "@/lib/api";
import {
  levels,
  toPayload,
  type AdminCourseDetail,
  type AdminLesson,
  type AdminModule,
  type CourseDraft,
  type CourseState,
  type LessonKind,
  type LessonVideo,
} from "@/lib/admin-courses";
import {
  courseLanguages,
  courseTypes,
  departments,
  getDepartment,
  type DeptId,
} from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const kinds: LessonKind[] = ["video", "reading", "quiz", "lab"];
const flow: CourseState[] = ["draft", "review", "scheduled", "published"];
const areaCls = "field min-h-20 !rounded-lg !bg-white py-2.5";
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
      quiz:
        l.kind === "quiz"
          ? { ...emptyQuiz(), ...l.quiz, questions: l.quiz?.questions ?? [] }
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

/* The course editor: lessons (instructors and admins), details and
   instructors (admins), and publishing. */
export default function CourseEditor() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useT();
  const [c, setC] = useState<AdminCourseDetail | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"content" | "details" | "publishing">(
    "content",
  );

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
          <>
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
          </>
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

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "content", label: "Lessons", count: c.lesson_count },
          { id: "details", label: "Details" },
          { id: "publishing", label: "Publishing" },
        ]}
      />

      {tab === "content" && <ContentTab c={c} onSaved={setC} />}
      {tab === "details" && <DetailsTab c={c} onSaved={setC} />}
      {tab === "publishing" && <PublishingTab c={c} reload={load} />}
    </>
  );
}

const kindInfo: Record<LessonKind, [string, string]> = {
  video: ["Video", "Upload or link a video, with notes"],
  reading: ["Reading", "Notes and handouts to read"],
  quiz: ["Quiz", "Choice and written questions"],
  lab: ["Lab", "A practice case with tasks"],
};

/* The content area of a lesson, by type */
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
  const { t } = useT();
  const ai = (writeLabel: string, writeAction: "write" | "lab" = "write") =>
    !locked && (
      <AiTextMenu
        slug={slug}
        lessonTitle={lesson.title}
        kind={lesson.kind}
        text={lesson.body}
        onApply={(body) => update({ body })}
        writeLabel={writeLabel}
        writeAction={writeAction}
      />
    );
  const heading = (title: string, sub?: string) => (
    <p className="mb-1.5 text-[0.8rem] font-medium">
      {t(title)}{" "}
      {sub && <span className="font-normal text-faint">· {t(sub)}</span>}
    </p>
  );

  if (lesson.kind === "video")
    return (
      <div className="space-y-5">
        <div>
          {heading("Video")}
          <LessonVideoField
            value={lesson}
            disabled={locked}
            onChange={onVideo}
            onDuration={onDuration}
          />
        </div>
        <div>
          {heading(
            "Notes under the video",
            "summary, key points or transcript",
          )}
          <MarkdownEditor
            value={lesson.body}
            onChange={(body) => update({ body })}
            disabled={locked}
            minRows={10}
            placeholder={t("Key points learners read under the video…")}
            toolbarEnd={ai("Write notes with AI")}
          />
        </div>
      </div>
    );

  if (lesson.kind === "reading")
    return (
      <div className="space-y-5">
        <div>
          {heading("Reading")}
          <MarkdownEditor
            value={lesson.body}
            onChange={(body) => update({ body })}
            disabled={locked}
            minRows={18}
            placeholder={t(
              "Write the lesson, or paste it in. Use the toolbar for headings and lists…",
            )}
            toolbarEnd={ai("Write the reading with AI")}
          />
        </div>
        <div>
          {heading("Files to read or download", "optional")}
          <AttachmentsField
            value={lesson.attachments}
            onChange={(attachments) => update({ attachments })}
            disabled={locked}
          />
        </div>
      </div>
    );

  if (lesson.kind === "quiz")
    return (
      <div className="space-y-5">
        <div>
          {heading("Instructions", "optional, shown above the questions")}
          <MarkdownEditor
            value={lesson.body}
            onChange={(body) => update({ body })}
            disabled={locked}
            minRows={3}
            placeholder={t("e.g. Answer all questions. You need 60% to pass.")}
          />
        </div>
        <div>
          {heading("Questions")}
          <QuizBuilder
            value={lesson.quiz ?? emptyQuiz()}
            onChange={(quiz) => update({ quiz })}
            disabled={locked}
            slug={slug}
            lessonTitle={lesson.title}
            material={material}
          />
        </div>
      </div>
    );

  return (
    <div className="space-y-5">
      <div>
        {heading("Scenario and tasks")}
        <MarkdownEditor
          value={lesson.body}
          onChange={(body) => update({ body })}
          disabled={locked}
          minRows={16}
          placeholder={t(
            "## Scenario\nThe facts of the case…\n\n## Your tasks\n1. …",
          )}
          toolbarEnd={ai("Write a case with AI", "lab")}
        />
      </div>
      <div>
        {heading(
          "Case documents",
          "invoices, notices, forms learners work from",
        )}
        <AttachmentsField
          value={lesson.attachments}
          onChange={(attachments) => update({ attachments })}
          disabled={locked}
        />
      </div>
    </div>
  );
}

function ContentTab({
  c,
  onSaved,
}: {
  c: AdminCourseDetail;
  onSaved: (c: AdminCourseDetail) => void;
}) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [initial] = useState(() => toModules(c));
  const [mods, setMods] = useState(initial);
  const [sel, setSel] = useState<string | null>(
    initial[0]?.lessons[0]?.key ?? null,
  );
  const editor = useRef<HTMLElement>(null);
  // on phones the editor sits below the outline: bring it into view
  const pick = (k: string) => {
    setSel(k);
    if (window.matchMedia("(max-width: 1023px)").matches)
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
    const l: AdminLesson = {
      key: key(),
      title: "",
      kind: "video",
      minutes: 10,
      preview: false,
      body: "",
      video_source: "",
      video_url: "",
      video_name: "",
      attachments: [],
    };
    updMod(mi, { lessons: [...mods[mi].lessons, l] });
    pick(l.key);
  };
  const removeLesson = () => {
    if (!pos) return;
    const [mi, li] = pos;
    const rest = mods[mi].lessons.filter((_, j) => j !== li);
    updMod(mi, { lessons: rest });
    setSel(rest[li]?.key ?? rest[li - 1]?.key ?? null);
  };

  const save = async () => {
    const missing = mods.findIndex((m) => !m.title.trim());
    if (missing >= 0) return toast(t("Every module needs a title."), "warn");
    const untitled = mods
      .flatMap((m) => m.lessons)
      .find((l) => !l.title.trim());
    if (untitled) {
      setSel(untitled.key);
      return toast(t("Give this lesson a title."), "warn");
    }
    for (const l of mods.flatMap((m) => m.lessons)) {
      const bad = l.kind === "quiz" && l.quiz ? quizProblem(l.quiz) : null;
      if (bad) {
        setSel(l.key);
        return toast(
          `${l.title || t("Quiz")}: ${t("question")} ${bad.index + 1}: ${t(bad.message)}`,
          "warn",
        );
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
            kind: l.kind,
            minutes: l.minutes,
            preview: l.preview,
            body: l.body,
            video_source: l.video_source,
            video_url: l.video_url,
            video_name: l.video_name,
            quiz: l.kind === "quiz" ? (l.quiz ?? emptyQuiz()) : null,
            attachments: l.kind === "quiz" ? [] : l.attachments,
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
    } catch (e) {
      toast(errorText(e, "Couldn't save the lessons."), "warn");
    }
    setBusy(false);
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
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        {/* outline */}
        <section className="rounded-lg border border-line bg-white lg:sticky lg:top-20">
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
                <div className="flex items-center gap-2 bg-[#faf9f7] px-3 py-2">
                  <span className="tnum w-5 text-center text-xs font-semibold text-faint">
                    {n(mi + 1)}
                  </span>
                  <input
                    value={m.title}
                    onChange={(e) => updMod(mi, { title: e.target.value })}
                    className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold hover:border-line focus:border-accent focus:bg-white focus:outline-none"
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
                    const Icon = kindIcon[l.kind];
                    return (
                      <li key={l.key}>
                        <button
                          onClick={() => pick(l.key)}
                          className={cx(
                            "flex w-full items-center gap-2.5 border-l-2 py-2 pl-4 pr-3 text-left text-sm",
                            sel === l.key
                              ? "border-accent bg-accent/8 font-medium"
                              : "border-transparent hover:bg-[#faf9f7]",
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
                    className="flex w-full items-center gap-1.5 py-2 pl-[3.25rem] text-sm font-medium text-accent-ink hover:bg-[#faf9f7]"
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
            className="scroll-mt-20 rounded-lg border border-line bg-white"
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
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-[0.8rem] font-medium">
                  {t("Lesson type")}
                </p>
                <div
                  className="grid grid-cols-2 gap-2 md:grid-cols-4"
                  role="radiogroup"
                  aria-label={t("Lesson type")}
                >
                  {kinds.map((k) => {
                    const Icon = kindIcon[k];
                    const on = lesson.kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={locked}
                        onClick={() =>
                          updLesson({
                            kind: k,
                            quiz:
                              k === "quiz" && !lesson.quiz?.questions
                                ? emptyQuiz()
                                : lesson.quiz,
                          })
                        }
                        className={cx(
                          "flex items-start gap-2 rounded-lg border px-3 py-2 text-left",
                          on
                            ? "border-accent bg-accent/8 ring-1 ring-accent"
                            : "border-line bg-white hover:border-accent/40",
                        )}
                      >
                        <Icon
                          size={16}
                          className={cx(
                            "mt-0.5 shrink-0",
                            on ? "text-accent-ink" : "text-faint",
                          )}
                        />
                        <span>
                          <span className="block text-sm font-medium">
                            {t(kindInfo[k][0])}
                          </span>
                          <span className="block text-xs leading-snug text-faint">
                            {t(kindInfo[k][1])}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {lesson.kind !== "video" && lesson.video_url && (
                  <p className="mt-1.5 text-xs text-amber">
                    {t(
                      "This lesson's video will be removed when you save, because only video lessons have one.",
                    )}
                  </p>
                )}
              </div>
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
          <section className="flex min-h-80 flex-col items-center justify-center rounded-lg border border-dashed border-line bg-white p-8 text-center">
            <Film size={26} className="text-faint" />
            <p className="mt-2 font-semibold">
              {t(total ? "Pick a lesson to edit" : "No lessons yet")}
            </p>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {t(
                "Add lessons of four kinds: a video with notes, a reading with files, a quiz, or a practice lab. AI can help write each one.",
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
        <div className="sticky bottom-0 z-10 flex items-center gap-3 rounded-lg border border-line bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur">
          <button
            className="btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-4 !text-[0.84rem]"
            onClick={save}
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
        </div>
      )}
    </div>
  );
}

function DetailsTab({
  c,
  onSaved,
}: {
  c: AdminCourseDetail;
  onSaved: (c: AdminCourseDetail) => void;
}) {
  const { t } = useT();
  const { toast } = useStore();
  const [d, setD] = useState(() => toDraft(c));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState(() => c.instructors.map((i) => i.name));
  const set = <K extends keyof CourseDraft>(k: K, v: CourseDraft[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  if (!c.can_manage)
    return (
      <Section title="Details">
        <p className="px-4 py-4 text-sm text-muted sm:px-5">
          {t("Only an admin can change the course details and instructors.")}
        </p>
      </Section>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <FormSheet
        className="w-full"
        onSubmit={submit}
        footer={
          <>
            {errs.form && (
              <span className="mr-auto text-sm text-rose">{errs.form}</span>
            )}
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />}{" "}
              {t("Save changes")}
            </button>
          </>
        }
      >
        <RequiredNote />
        <Field label="Title" error={errs.title} wide required>
          <input
            className={inputCls}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Department" required>
          <select
            className={inputCls}
            value={d.department_id}
            onChange={(e) =>
              setD({
                ...d,
                department_id: e.target.value as DeptId,
                category: getDepartment(e.target.value as DeptId)!
                  .categories[0],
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
            className={inputCls}
            value={d.category}
            onChange={(e) => set("category", e.target.value)}
          >
            {[
              ...new Set([
                d.category,
                ...getDepartment(d.department_id)!.categories,
              ]),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="Type">
          <select
            className={inputCls}
            value={d.type}
            onChange={(e) => set("type", e.target.value)}
          >
            {courseTypes.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Level">
            <select
              className={inputCls}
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
              className={inputCls}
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
            className={inputCls}
            value={d.instructor_title}
            onChange={(e) => set("instructor_title", e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Summary" wide>
          <textarea
            className={areaCls}
            value={d.summary}
            onChange={(e) => set("summary", e.target.value)}
          />
        </Field>
        <Field label="Who it's for" hint="One per line." wide>
          <textarea
            className={areaCls}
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
            className={areaCls}
            value={d.outcomes}
            onChange={(e) => set("outcomes", e.target.value)}
          />
        </Field>
      </FormSheet>
      <aside className="xl:sticky xl:top-20">
        <CoursePreview
          title={d.title}
          department={d.department_id}
          category={d.category}
          type={d.type}
          level={d.level}
          language={d.language}
          instructors={names}
          summary={d.summary}
          lessons={c.lesson_count}
          hours={c.hours}
          hue={c.hue}
        />
      </aside>
    </div>
  );
}

function PublishingTab({
  c,
  reload,
}: {
  c: AdminCourseDetail;
  reload: () => Promise<void>;
}) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const admin = c.can_manage;

  const go = async (to: CourseState, msg: string) => {
    setBusy(true);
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
    setBusy(false);
  };
  const btn = (
    to: CourseState,
    label: string,
    msg: string,
    primary = false,
  ) => (
    <button
      key={to + label}
      className={cx(
        "btn !h-9 !rounded-lg !px-3.5 !text-[0.84rem]",
        primary ? "btn-primary" : "btn-glass",
      )}
      disabled={busy}
      onClick={() => go(to, msg)}
    >
      {t(label)}
    </button>
  );

  const actions: Record<CourseState, React.ReactNode[]> = {
    draft: [
      btn("review", "Send to review", "Sent to review.", true),
      admin &&
        btn(
          "published",
          "Publish now",
          "Published. Subscribers can now see the course.",
        ),
    ],
    review: admin
      ? [
          btn(
            "published",
            "Approve and publish",
            "Published. Subscribers can now see the course.",
            true,
          ),
          btn("scheduled", "Approve and schedule", "Scheduled."),
          btn("draft", "Return to draft", "Moved back to draft."),
        ]
      : [btn("draft", "Take back to draft", "Moved back to draft.")],
    scheduled: admin
      ? [
          btn("published", "Publish now", "Published.", true),
          btn("review", "Cancel schedule", "Schedule cancelled."),
        ]
      : [],
    published: admin
      ? [
          btn("draft", "Unpublish", "Moved back to draft."),
          btn("archived", "Archive", "Archived."),
        ]
      : [],
    archived: admin
      ? [btn("draft", "Restore as draft", "Restored as a draft.", true)]
      : [],
  };

  const checks = [
    {
      ok: c.lesson_count > 0,
      label: `${n(c.lesson_count)} ${t(c.lesson_count === 1 ? "lesson" : "lessons")}`,
      need: "Add at least one lesson",
    },
    {
      ok: c.instructors.length > 0,
      label: c.instructors.map((i) => i.name).join(", "),
      need: "Add an instructor (Details tab)",
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Section title="Status" meta="Draft → review → published">
        <div className="space-y-4 p-4 sm:p-5">
          <ol className="flex flex-wrap gap-2">
            {flow.map((s, i) => (
              <li
                key={s}
                className={cx(
                  "rounded-md border px-2.5 py-1 text-xs font-semibold",
                  flow.indexOf(c.status) >= i
                    ? "border-accent/40 bg-accent/10 text-accent-ink"
                    : "border-line text-faint",
                )}
              >
                {n(i + 1)}. {t(s[0].toUpperCase() + s.slice(1))}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            {actions[c.status].filter(Boolean)}
          </div>
          {!admin && (
            <p className="text-xs text-faint">
              {t(
                "Instructors can send a draft for review. An admin publishes it.",
              )}
            </p>
          )}
        </div>
      </Section>
      <Section title="Before publishing">
        <ul className="divide-y divide-line text-sm">
          {checks.map((x) => (
            <li
              key={x.need}
              className="flex items-center gap-2.5 px-4 py-3 sm:px-5"
            >
              <span
                className={cx(
                  "h-2 w-2 shrink-0 rounded-full",
                  x.ok ? "bg-mint" : "bg-rose",
                )}
              />
              {x.ok ? x.label : t(x.need)}
            </li>
          ))}
          {c.ai_generated && (
            <li className="flex items-center gap-2.5 px-4 py-3 sm:px-5">
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber" />
              {t(
                "Written by AI: check every [Verify: …] note against the current law.",
              )}
            </li>
          )}
        </ul>
      </Section>
    </div>
  );
}
