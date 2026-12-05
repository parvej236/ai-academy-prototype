/* Shapes for the course-management API (/admin/courses). */

import type { DeptId } from "@/lib/data";

export type CourseState =
  "draft" | "review" | "scheduled" | "published" | "archived";
export type LessonKind = "video" | "reading" | "quiz" | "lab";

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
export type LessonFile = { url: string; name: string; size: number };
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
