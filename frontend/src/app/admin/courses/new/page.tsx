"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CircleCheck,
  FilePlus2,
  Loader2,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { PageHeader, cx } from "@/components/ui";
import {
  Field,
  FormSheet,
  RequiredNote,
  inputCls,
} from "@/components/admin-user-form";
import { InstructorPicker } from "@/components/instructor-picker";
import { CoursePreview, Steps } from "@/components/course-preview";
import { api, ApiError, errorText } from "@/lib/api";
import {
  levels,
  type AdminCourseDetail,
  type Generation,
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

type Mode = "blank" | "ai";
const areaCls = "field min-h-20 !rounded-lg !bg-white py-2.5";

/* New course: either a blank draft (title, department, instructors: the
   lessons are added in the editor), or a whole draft written by AI from a
   short brief. Both land in the course editor as a draft. */
export default function NewCourse() {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>("blank");

  const choice = (
    m: Mode,
    Icon: typeof Sparkles,
    title: string,
    sub: string,
  ) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={cx(
        "flex items-start gap-3 rounded-lg border bg-white p-4 text-left transition-colors",
        mode === m
          ? "border-accent ring-1 ring-accent"
          : "border-line hover:border-tint/30",
      )}
    >
      <span
        className={cx(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
          mode === m ? "bg-accent text-white" : "bg-accent/12 text-accent-ink",
        )}
      >
        <Icon size={17} />
      </span>
      <span>
        <span className="block font-semibold">{t(title)}</span>
        <span className="block text-sm text-muted">{t(sub)}</span>
      </span>
    </button>
  );

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/courses" className="hover:text-text">
          {t("Courses")}
        </Link>{" "}
        / {t("New course")}
      </nav>
      <PageHeader
        title="New course"
        actions={
          <Link
            href="/admin/courses"
            className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
          >
            <ArrowLeft size={15} /> {t("All courses")}
          </Link>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
        {choice(
          "blank",
          FilePlus2,
          "Start blank",
          "Name it, pick who teaches, then add lessons yourself.",
        )}
        {choice(
          "ai",
          Sparkles,
          "Write with AI",
          "Describe the course; AI drafts every module and lesson for you to review.",
        )}
        <span className="hidden xl:block" />
      </div>
      {/* both stay mounted, so switching keeps what was typed */}
      <div hidden={mode !== "blank"}>
        <BlankForm />
      </div>
      <div hidden={mode !== "ai"}>
        <AiForm />
      </div>
    </>
  );
}

/* form on the left, preview and help on the right (stacked on small screens) */
function WithSide({
  children,
  side,
}: {
  children: React.ReactNode;
  side: React.ReactNode;
}) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      {children}
      <aside className="space-y-4 xl:sticky xl:top-20">{side}</aside>
    </div>
  );
}

/* department, category, type, level and language: the same in both forms */
type Basics = {
  department_id: DeptId;
  category: string;
  type: string;
  level: string;
  language: string;
};
const firstBasics: Basics = {
  department_id: "customs",
  category: departments[0].categories[0],
  type: "Video course",
  level: "Foundation",
  language: "Bilingual",
};

function BasicFields({ v, set }: { v: Basics; set: (v: Basics) => void }) {
  const { t } = useT();
  return (
    <>
      <Field label="Department" required>
        <select
          className={inputCls}
          value={v.department_id}
          onChange={(e) =>
            set({
              ...v,
              department_id: e.target.value as DeptId,
              category: getDepartment(e.target.value as DeptId)!.categories[0],
            })
          }
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Category" required>
        <select
          className={inputCls}
          value={v.category}
          onChange={(e) => set({ ...v, category: e.target.value })}
        >
          {getDepartment(v.department_id)!.categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Field label="Type">
        <select
          className={inputCls}
          value={v.type}
          onChange={(e) => set({ ...v, type: e.target.value })}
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
            value={v.level}
            onChange={(e) => set({ ...v, level: e.target.value })}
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
            value={v.language}
            onChange={(e) => set({ ...v, language: e.target.value })}
          >
            {courseLanguages.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </>
  );
}

function BlankForm() {
  const { t } = useT();
  const router = useRouter();
  const { toast } = useStore();
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [basics, setBasics] = useState(firstBasics);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 5)
      return setErrs({
        title: t("Give the course a title of at least 5 characters."),
      });
    setErrs({});
    setBusy(true);
    try {
      const c = await api<AdminCourseDetail>("/admin/courses", {
        method: "POST",
        body: {
          ...basics,
          title: title.trim(),
          summary: summary.trim(),
          instructor_ids: teachers,
        },
      });
      toast(`${t("Created")} ${c.title}`);
      router.push(`/admin/courses/${c.slug}`);
    } catch (err) {
      setErrs(
        err instanceof ApiError && Object.keys(err.fields).length
          ? err.fields
          : { form: errorText(err, "Couldn't create the course.") },
      );
      setBusy(false);
    }
  };

  return (
    <WithSide
      side={
        <>
          <CoursePreview
            title={title}
            department={basics.department_id}
            category={basics.category}
            type={basics.type}
            level={basics.level}
            language={basics.language}
            instructors={names}
            summary={summary}
          />
          <Steps
            title="What happens next"
            steps={[
              "Create the course as a draft",
              "Add modules and lessons, each with a video (upload or link) and notes",
              "Send it for review",
              "An admin publishes it for learners",
            ]}
          />
        </>
      }
    >
      <FormSheet
        className="w-full"
        onSubmit={submit}
        footer={
          <>
            {errs.form && (
              <span className="mr-auto text-sm text-rose">{errs.form}</span>
            )}
            <Link href="/admin/courses" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />}{" "}
              {t("Create course")}
            </button>
          </>
        }
      >
        <RequiredNote />
        <Field label="Title" error={errs.title} wide required>
          <input
            className={inputCls}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("e.g. HS classification in practice")}
            autoComplete="off"
            autoFocus
          />
        </Field>
        <BasicFields v={basics} set={setBasics} />
        <Field
          label="Instructors"
          error={errs.instructor_ids}
          hint="The first one is the lead. You can add more later."
          wide
        >
          <InstructorPicker
            value={teachers}
            onChange={(ids, ns) => (setTeachers(ids), setNames(ns))}
          />
        </Field>
        <Field
          label="Summary"
          hint="Optional. One or two sentences learners see on the course page."
          wide
        >
          <textarea
            className={areaCls}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </Field>
      </FormSheet>
    </WithSide>
  );
}

function AiForm() {
  const { t, n } = useT();
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [basics, setBasics] = useState(firstBasics);
  const [size, setSize] = useState({ modules: 5, lessons_per_module: 4 });
  const [audience, setAudience] = useState("");
  const [notes, setNotes] = useState("");
  const [teachers, setTeachers] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Generation | null>(null);

  // check the job every 3 seconds until it's finished
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;
    const id = setTimeout(async () => {
      try {
        setJob(await api<Generation>(`/admin/courses/generate/${job.id}`));
      } catch {
        setJob({ ...job }); // try again on the next tick
      }
    }, 3000);
    return () => clearTimeout(id);
  }, [job]);

  useEffect(() => {
    if (job?.status === "done" && job.course_slug)
      router.push(`/admin/courses/${job.course_slug}`);
  }, [job, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 5)
      return setErrs({ topic: t("Describe the topic in a few words.") });
    setErrs({});
    setBusy(true);
    try {
      setJob(
        await api<Generation>("/admin/courses/generate", {
          method: "POST",
          body: {
            ...basics,
            ...size,
            topic: topic.trim(),
            audience: audience.trim(),
            notes: notes.trim(),
            instructor_ids: teachers,
          },
        }),
      );
    } catch (err) {
      setErrs(
        err instanceof ApiError && Object.keys(err.fields).length
          ? err.fields
          : {
              form: errorText(err, "Couldn't start writing the course."),
              code: err instanceof ApiError ? err.code : "",
            },
      );
    }
    setBusy(false);
  };

  if (job) {
    const failed = job.status === "failed";
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-center sm:p-12">
        {failed ? (
          <TriangleAlert size={28} className="mx-auto text-rose" />
        ) : job.status === "done" ? (
          <CircleCheck size={28} className="mx-auto text-mint" />
        ) : (
          <Loader2 size={28} className="mx-auto animate-spin text-accent" />
        )}
        <p className="mt-3 font-semibold">
          {failed
            ? t("The course couldn't be written")
            : job.status === "done"
              ? t("Done. Opening the course…")
              : t("Writing your course…")}
        </p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          {failed
            ? job.error
            : `${n(size.modules)} ${t("modules")} × ${n(size.lessons_per_module)} ${t("lessons")}. ${t("This usually takes one to three minutes. You can leave this page; the draft will appear in the course list.")}`}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          {failed ? (
            <button
              className="btn btn-primary !rounded-lg"
              onClick={() => setJob(null)}
            >
              {t("Change the brief and try again")}
            </button>
          ) : (
            <Link href="/admin/courses" className="btn btn-ghost !rounded-lg">
              {t("Back to courses")}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const range = (a: number, b: number) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i);
  return (
    <WithSide
      side={
        <>
          <CoursePreview
            title={topic}
            placeholder="AI writes the title from your topic"
            department={basics.department_id}
            category={basics.category}
            type={basics.type}
            level={basics.level}
            language={basics.language}
            instructors={names}
            lessons={size.modules * size.lessons_per_module}
          />
          <Steps
            title="How AI writing works"
            steps={[
              "AI writes the title, summary, outcomes and every lesson: notes, video scripts, quizzes and a lab",
              "It's saved as a draft, marked as written by AI",
              "Add your lesson videos and check every [Verify] note against the current law",
              "Send it for review, then publish",
            ]}
          />
        </>
      }
    >
      <FormSheet
        className="w-full"
        onSubmit={submit}
        footer={
          <>
            <span className="mr-auto text-sm">
              {errs.form ? (
                <span className="text-rose">
                  {errs.form}{" "}
                  {errs.code === "ai_unavailable" && (
                    <Link href="/admin/ai" className="font-semibold underline">
                      {t("Set up the key")}
                    </Link>
                  )}
                </span>
              ) : (
                <span className="text-faint">
                  {t(
                    "Saved as a draft for an expert to check before publishing.",
                  )}
                </span>
              )}
            </span>
            <Link href="/admin/courses" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              {busy ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Sparkles size={15} />
              )}{" "}
              {t("Write the course")}
            </button>
          </>
        }
      >
        <RequiredNote />
        <Field
          label="What should the course teach?"
          error={errs.topic}
          wide
          required
        >
          <input
            className={inputCls}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={t(
              "e.g. Bonded warehouse procedures for garment exporters",
            )}
            autoComplete="off"
          />
        </Field>
        <BasicFields v={basics} set={setBasics} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Modules">
            <select
              className={inputCls}
              value={size.modules}
              onChange={(e) => setSize({ ...size, modules: +e.target.value })}
            >
              {range(2, 12).map((x) => (
                <option key={x} value={x}>
                  {n(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lessons each">
            <select
              className={inputCls}
              value={size.lessons_per_module}
              onChange={(e) =>
                setSize({ ...size, lessons_per_module: +e.target.value })
              }
            >
              {range(2, 8).map((x) => (
                <option key={x} value={x}>
                  {n(x)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          label="Instructors"
          error={errs.instructor_ids}
          hint="Optional. The first one is the lead."
          wide
        >
          <InstructorPicker
            value={teachers}
            onChange={(ids, ns) => (setTeachers(ids), setNames(ns))}
          />
        </Field>
        <Field
          label="Who is it for?"
          hint="Optional, e.g. new C&F agent staff."
          wide
        >
          <input
            className={inputCls}
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Anything AI should cover or avoid?"
          hint="Optional. Laws, forms or cases to include."
          wide
        >
          <textarea
            className={areaCls}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </FormSheet>
    </WithSide>
  );
}
