"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CircleCheck, Loader2, Sparkles, TriangleAlert } from "lucide-react";
import { PageHeader, cx } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import { InstructorPicker } from "@/components/instructor-picker";
import { CourseChat, type CourseDraft } from "@/components/course-chat";
import { api, ApiError, errorText } from "@/lib/api";
import { levels, uploadCourseBanner, type AdminCourseDetail, type Generation } from "@/lib/admin-courses";
import { CourseSteps } from "@/components/course-steps";
import { BannerField } from "@/components/course-banner-field";
import { courseLanguages, departments, getDepartment, type DeptId } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

/* New course, step 1 of 4 (Details). Fill the form yourself, or plan it in
   the AI chat, which asks questions and fills the form as you answer. Save
   and continue creates the draft and opens step 2 (Lessons) in the course
   editor; Write with AI drafts every module and lesson instead. */

const areaCls = "field min-h-20 !rounded-lg !bg-surface py-2.5";
const first: CourseDraft = {
  title: "",
  summary: "",
  department_id: "customs",
  category: departments[0].categories[0],
  type: "Video course",
  level: "Foundation",
  language: "Bilingual",
  modules: 5,
  lessons_per_module: 4,
  audience: "",
  notes: "",
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export default function NewCourse() {
  const { departments } = useDepartments();
  const { t, n } = useT();
  const router = useRouter();
  const { toast } = useStore();
  const [d, setD] = useState<CourseDraft>(first);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "blank" | "ai">("");
  const [banner, setBanner] = useState<File | null>(null);
  const [job, setJob] = useState<Generation | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // the AI chat filled some fields: apply them and highlight them briefly
  const apply = (u: Partial<CourseDraft>) => {
    setD((v) => ({ ...v, ...u }));
    setErrs({});
    setFlash(new Set(Object.keys(u)));
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(new Set()), 2200);
  };
  const hi = (k: keyof CourseDraft, cls = inputCls) => cx(cls, "transition-shadow duration-500", flash.has(k) && "!border-accent ring-2 ring-accent/40");
  const set = <K extends keyof CourseDraft>(k: K, v: CourseDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  // check the AI job every 3 seconds until it's finished
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "failed") return;
    const id = setTimeout(async () => {
      try {
        setJob(await api<Generation>(`/admin/courses/generate/${job.id}`));
      } catch {
        setJob({ ...job });
      }
    }, 3000);
    return () => clearTimeout(id);
  }, [job]);
  // a banner picked before the course existed is sent once it does; a failed
  // upload doesn't stop the flow, it can be added again under Details
  const sendBanner = async (slug: string) => {
    if (!banner) return;
    try {
      await uploadCourseBanner(slug, banner);
    } catch (e) {
      toast(`${t("The banner wasn't saved")}: ${errorText(e)}`, "warn");
    }
  };
  const doneSlug = job?.status === "done" ? job.course_slug : null;
  useEffect(() => {
    if (!doneSlug) return;
    let live = true;
    (async () => {
      await sendBanner(doneSlug);
      if (live) router.push(`/admin/courses/${doneSlug}?tab=content`);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when the job finishes
  }, [doneSlug]);

  const check = () => {
    if (d.title.trim().length < 5) {
      setErrs({ title: t("Give the course a title of at least 5 characters, or describe it in the chat.") });
      document.getElementById("course-title")?.focus();
      return false;
    }
    setErrs({});
    return true;
  };
  const fail = (err: unknown, fallback: string) =>
    setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: errorText(err, fallback), code: err instanceof ApiError ? err.code : "" });

  const createBlank = async () => {
    if (!check()) return;
    setBusy("blank");
    try {
      const c = await api<AdminCourseDetail>("/admin/courses", {
        method: "POST",
        body: { title: d.title.trim(), summary: d.summary.trim(), department_id: d.department_id, category: d.category, level: d.level, language: d.language, instructor_ids: teachers },
      });
      await sendBanner(c.slug);
      toast(`${t("Draft saved")}: ${c.title}`);
      router.push(`/admin/courses/${c.slug}?tab=content`);
    } catch (err) {
      fail(err, "Couldn't create the course.");
      setBusy("");
    }
  };

  const writeWithAi = async () => {
    if (!check()) return;
    setBusy("ai");
    try {
      const notes = [d.summary.trim() && `Summary: ${d.summary.trim()}`, d.notes.trim()].filter(Boolean).join("\n").slice(0, 1500);
      setJob(
        await api<Generation>("/admin/courses/generate", {
          method: "POST",
          body: {
            topic: d.title.trim().slice(0, 300),
            department_id: d.department_id,
            category: d.category,
            level: d.level,
            language: d.language,
            modules: d.modules,
            lessons_per_module: d.lessons_per_module,
            audience: d.audience.trim().slice(0, 500),
            notes,
            instructor_ids: teachers,
          },
        }),
      );
    } catch (err) {
      fail(err, "Couldn't start writing the course.");
    }
    setBusy("");
  };

  const back = (
    <Link href="/admin/courses" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("All courses")}
    </Link>
  );

  if (job) {
    const failed = job.status === "failed";
    return (
      <>
        <PageHeader title="New course" actions={back} />
        <div className="rounded-lg border border-line bg-surface p-6 text-center sm:p-12">
          {failed ? <TriangleAlert size={28} className="mx-auto text-rose" /> : job.status === "done" ? <CircleCheck size={28} className="mx-auto text-mint" /> : <Loader2 size={28} className="mx-auto animate-spin text-accent" />}
          <p className="mt-3 font-semibold">{failed ? t("The course couldn't be written") : job.status === "done" ? t("Done. Opening the course…") : t("Writing your course…")}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {failed
              ? job.error
              : `${n(d.modules)} ${t("modules")} × ${n(d.lessons_per_module)} ${t("lessons")}. ${t("This usually takes one to three minutes. You can leave this page; the draft will appear in the course list.")}`}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {failed ? (
              <>
                <button className="btn btn-primary !rounded-lg" onClick={writeWithAi}>
                  {t("Try again")}
                </button>
                <button className="btn btn-ghost !rounded-lg" onClick={() => setJob(null)}>
                  {t("Change the brief")}
                </button>
              </>
            ) : (
              <Link href="/admin/courses" className="btn btn-ghost !rounded-lg">
                {t("Back to courses")}
              </Link>
            )}
          </div>
        </div>
      </>
    );
  }

  const dept = getDepartment(d.department_id as DeptId);
  const cats = dept ? (dept.categories.includes(d.category) ? dept.categories : [...dept.categories, d.category]) : [d.category];

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/courses" className="hover:text-text">
          {t("Courses")}
        </Link>{" "}
        / {t("New course")}
      </nav>
      <PageHeader title="New course" sub="Fill in the form, or describe the course in the AI chat and it fills the form for you." actions={back} />
      <div className="max-w-4xl">
        <CourseSteps current="details" locked notes={{ details: t("Title, banner, instructors") }} />
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          createBlank();
        }}
        className="max-w-4xl rounded-lg border border-line bg-surface"
      >
        <div className="grid gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-6">
          <RequiredNote />
          <BannerField file={banner} onFile={setBanner} />
          <Field label="Title" error={errs.title} wide required>
            <input id="course-title" className={hi("title")} value={d.title} onChange={(e) => set("title", e.target.value)} placeholder={t("e.g. HS classification in practice")} autoComplete="off" />
          </Field>
          <Field label="Department" required>
            <select
              className={hi("department_id")}
              value={d.department_id}
              onChange={(e) => setD({ ...d, department_id: e.target.value, category: getDepartment(e.target.value as DeptId)?.categories[0] ?? "" })}
            >
              {departments.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Category" required>
            <select className={hi("category")} value={d.category} onChange={(e) => set("category", e.target.value)}>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <Field label="Level">
              <select className={hi("level")} value={d.level} onChange={(e) => set("level", e.target.value)}>
                {levels.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language">
              <select className={hi("language")} value={d.language} onChange={(e) => set("language", e.target.value)}>
                {courseLanguages.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Instructors" error={errs.instructor_ids} hint="Optional. The first one is the lead; you can add more later." wide>
            <InstructorPicker value={teachers} onChange={(ids) => setTeachers(ids)} />
          </Field>
          <Field label="Summary" hint="Optional. One or two sentences learners see on the course page." wide>
            <textarea className={hi("summary", areaCls)} value={d.summary} onChange={(e) => set("summary", e.target.value)} />
          </Field>
        </div>

        {/* only used when AI writes the course */}
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles size={14} className="text-accent-ink" /> {t("For Write with AI")}
          </p>
          <p className="text-xs text-faint">{t("Only Write with AI uses these, to size and aim the lessons. If you add the lessons yourself, skip them.")}</p>
          <div className="mt-3 grid gap-x-5 gap-y-4 sm:grid-cols-2">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Modules">
                <select className={hi("modules")} value={d.modules} onChange={(e) => set("modules", +e.target.value)}>
                  {range(2, 12).map((x) => (
                    <option key={x} value={x}>
                      {n(x)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Lessons each">
                <select className={hi("lessons_per_module")} value={d.lessons_per_module} onChange={(e) => set("lessons_per_module", +e.target.value)}>
                  {range(2, 8).map((x) => (
                    <option key={x} value={x}>
                      {n(x)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Who is it for?" hint="e.g. new C&F agent staff">
              <input className={hi("audience")} value={d.audience} onChange={(e) => set("audience", e.target.value)} autoComplete="off" />
            </Field>
            <Field label="Anything to cover or avoid?" hint="Laws, SROs, forms or cases to include." wide>
              <textarea className={hi("notes", areaCls)} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-line bg-surface-2 px-4 py-3 sm:px-6 sm:py-4">
          {errs.form ? (
            <span className="mr-auto text-sm text-rose">
              {errs.form}{" "}
              {(errs.code === "ai_unavailable" || errs.code === "agent_off") && (
                <Link href="/admin/ai" className="font-semibold underline">
                  {t("Open AI agents")}
                </Link>
              )}
            </span>
          ) : (
            <span className="mr-auto text-xs text-faint">{t("It's saved as a draft. Nothing is published yet.")}</span>
          )}
          <button type="button" className="btn btn-glass !rounded-lg" disabled={!!busy} onClick={writeWithAi}>
            {busy === "ai" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {t("Write with AI")}
          </button>
          <button type="submit" className="btn btn-primary !rounded-lg" disabled={!!busy}>
            {busy === "blank" && <Loader2 size={15} className="animate-spin" />} {t("Save and continue to Lessons")} <ArrowRight size={15} />
          </button>
        </div>
      </form>

      <CourseChat draft={d} onApply={apply} onWrite={writeWithAi} onBlank={createBlank} busy={!!busy} />
    </>
  );
}
