/* Shapes for the course-management API (/admin/courses). */

import { refreshDepartments } from "@/lib/departments";
import { api } from "@/lib/api";
import { uploadWithProgress } from "@/lib/upload";
import type { DeptId } from "@/lib/data";

export type CourseState =
  "draft" | "review" | "scheduled" | "published" | "archived";
/* Lessons have no type field: one lesson can hold a video, notes, resources
   and a quiz together. The kind only picks the outline icon and is worked out
   from the content, the same way the server does it. */
export type LessonKind = "video" | "reading" | "quiz";

export type CourseInstructor = {
  user_id: string;
  name: string;
  email: string;
  role: "lead" | "co";
  org: string;
};
export type InstructorOption = {
  id: string;
  name: string;
  email: string;
  role: string;
  org: string;
  courses: number;
};

export type AdminCourse = {
  slug: string;
  code: string;
  title: string;
  summary: string;
  department_id: DeptId;
  category: string;
  type: string;
  language: string;
  level: string;
  hours: number;
  rating: number;
  learners: number;
  hue: number;
  banner_url: string;
  status: CourseState;
  ai_generated: boolean;
  instructor: string;
  instructor_title: string;
  instructors: CourseInstructor[];
  module_count: number;
  lesson_count: number;
  created_at: string;
  updated_at: string;
};

export type VideoSource = "" | "upload" | "youtube" | "vimeo" | "link";
export type LessonVideo = {
  video_source: VideoSource;
  video_url: string;
  video_name: string;
};
export type LessonFile = { kind?: "file" | "link"; url: string; name: string; size: number };
export type LessonQuiz = {
  pass_mark: number;
  shuffle: boolean;
  questions: import("@/components/ai-assist").QuizQuestion[];
};
export type AdminLesson = {
  id?: string;
  key: string;
  title: string;
  kind: LessonKind;
  minutes: number;
  preview: boolean;
  body: string;
  quiz?: LessonQuiz;
  attachments: LessonFile[];
} & LessonVideo;
export const lessonKind = (l: { video_url: string; body: string; attachments: unknown[]; quiz?: { questions?: unknown[] } }): LessonKind =>
  l.video_url ? "video" : l.quiz?.questions?.length && !l.attachments.length && l.body.trim().length < 500 ? "quiz" : "reading";
export type AdminModule = {
  key: string;
  title: string;
  lessons: AdminLesson[];
};
export type AdminCourseDetail = AdminCourse & {
  audience: string[];
  outcomes: string[];
  modules: {
    id: string;
    title: string;
    lessons: (Omit<AdminLesson, "key" | "id" | "quiz"> & {
      id: string;
      quiz: Partial<LessonQuiz>;
    })[];
  }[];
  can_manage: boolean;
};

export type CourseStats = {
  total: number;
  by_status: Record<string, number>;
  ai_generated: number;
  without_instructor: number;
};

export type Generation = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  model: string;
  error: string;
  course_slug: string | null;
  request: Record<string, unknown>;
  created_at: string;
  finished_at: string | null;
};

export const levels = ["Foundation", "Intermediate", "Advanced"] as const;

/* The details form, shared by "New course" and the editor's Details tab */
export type CourseDraft = {
  title: string;
  summary: string;
  department_id: DeptId;
  category: string;
  type: string;
  language: string;
  level: string;
  instructor_title: string;
  audience: string;
  outcomes: string;
  instructor_ids: string[];
};

export const toPayload = (d: CourseDraft) => ({
  ...d,
  title: d.title.trim(),
  summary: d.summary.trim(),
  audience: d.audience
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean),
  outcomes: d.outcomes
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean),
});

/* /admin/departments: each department with its categories and how many
   courses and books use each. listed=false: a course uses the category but
   the department doesn't list it. */
export type CategoryCount = { name: string; courses: number; published: number; books: number; listed: boolean };
export type AdminDepartment = {
  id: DeptId;
  name: string;
  name_bn: string;
  tagline: string;
  description: string;
  cover_url: string;
  hue: number;
  learners: number;
  for_who: string[];
  position: number;
  courses: number;
  published: number;
  books: number;
  categories: CategoryCount[];
};
export type DepartmentInput = Partial<Pick<AdminDepartment, "name" | "name_bn" | "tagline" | "description" | "hue" | "for_who" | "position">> & { categories?: string[] };

/* /admin/courses/{slug}/enrolments */
export type CourseEnrolment = {
  user_id: string;
  name: string;
  email: string;
  enrolled_at: string;
  completed_at: string | null;
  completed_lessons: number;
  progress: number;
};

/* shared loader for the Departments and Categories pages */
/* course banner and hand enrolment (admins) */
const courseUrl = (slug: string) => `/admin/courses/${encodeURIComponent(slug)}`;
export const uploadCourseBanner = (slug: string, file: File, onProgress: (pct: number) => void = () => {}) => uploadWithProgress<AdminCourseDetail>(`${courseUrl(slug)}/banner`, file, onProgress);
export const removeCourseBanner = (slug: string) => api<AdminCourseDetail>(`${courseUrl(slug)}/banner`, { method: "DELETE" });
export type EnrolCandidate = { user_id: string; name: string; email: string; phone: string | null };
export const enrolCandidates = (slug: string, q: string) => api<EnrolCandidate[]>(`${courseUrl(slug)}/enrol-candidates?q=${encodeURIComponent(q)}`);
export const enrolLearners = (slug: string, userIds: string[]) => api<CourseEnrolment[]>(`${courseUrl(slug)}/enrolments`, { method: "POST", body: { user_ids: userIds } });
export const removeEnrolment = (slug: string, userId: string) => api<{ message: string }>(`${courseUrl(slug)}/enrolments/${userId}`, { method: "DELETE" });

export const loadDepartments = () => api<AdminDepartment[]>("/admin/departments");
export const loadDepartment = (id: string) => loadDepartments().then((all) => all.find((d) => d.id === id) ?? null);

/* changes; each answers with the department as it now stands. The live
   department list (lib/departments.ts) is refreshed so the course forms and
   the website pick the change up at once. */
const after = <T,>(p: Promise<T>) => p.then((r) => (refreshDepartments(), r));
const deptUrl = (id: string) => `/admin/departments/${encodeURIComponent(id)}`;
export const createDepartment = (body: DepartmentInput) => after(api<AdminDepartment>("/admin/departments", { method: "POST", body }));
export const updateDepartment = (id: string, body: DepartmentInput) => after(api<AdminDepartment>(deptUrl(id), { method: "PATCH", body }));
export const deleteDepartment = (id: string) => after(api<{ message: string }>(deptUrl(id), { method: "DELETE" }));
export const uploadDepartmentCover = (id: string, file: File, onProgress: (pct: number) => void = () => {}) => after(uploadWithProgress<AdminDepartment>(`${deptUrl(id)}/cover`, file, onProgress));
export const removeDepartmentCover = (id: string) => after(api<AdminDepartment>(`${deptUrl(id)}/cover`, { method: "DELETE" }));
export const addCategory = (id: string, name: string) => after(api<AdminDepartment>(`${deptUrl(id)}/categories`, { method: "POST", body: { name } }));
/* rename, and/or move to another department (its courses and books follow); answers with the department it now belongs to */
export const renameCategory = (id: string, old: string, name: string, toDept?: string) =>
  after(api<AdminDepartment>(`${deptUrl(id)}/categories`, { method: "PATCH", body: { old, new: name, department_id: toDept ?? null } }));
export const deleteCategory = (id: string, name: string) => after(api<AdminDepartment>(`${deptUrl(id)}/categories?name=${encodeURIComponent(name)}`, { method: "DELETE" }));
