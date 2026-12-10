/* Published courses from the API, in the shape the site's components use.
   One shared fetch of the course list per page load. */

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Course, CourseLanguage, CourseType, DeptId, Lesson, PublishState } from "@/lib/data";

type ApiLesson = { id: string; title: string; kind: Lesson["kind"]; minutes: number; preview: boolean; has_video: boolean };
export type ApiCourse = {
  slug: string;
  code: string;
  title: string;
  summary: string;
  department_id: string;
  category: string;
  type: string;
  language: string;
  level: string;
  hours: number;
  rating: number;
  learners: number;
  instructor: string;
  instructor_title: string;
  hue: number;
  banner_url?: string;
  status: string;
  updated_at: string;
  lesson_count: number;
  ai_generated: boolean;
  audience?: string[];
  outcomes?: string[];
  modules?: { title: string; lessons: ApiLesson[] }[];
};

export const toCourse = (c: ApiCourse): Course => ({
  slug: c.slug,
  code: c.code,
  title: c.title,
  summary: c.summary,
  department: c.department_id as DeptId,
  category: c.category,
  type: c.type as CourseType,
  language: c.language as CourseLanguage,
  level: c.level as Course["level"],
  hours: c.hours,
  rating: c.rating,
  learners: c.learners,
  instructor: c.instructor,
  instructorTitle: c.instructor_title,
  audience: c.audience ?? [],
  outcomes: c.outcomes ?? [],
  hue: c.hue,
  banner: c.banner_url || undefined,
  status: c.status as PublishState,
  updated: c.updated_at.slice(0, 10),
  lessonTotal: c.lesson_count,
  modules: (c.modules ?? []).map((m) => ({ title: m.title, lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, kind: l.kind, minutes: l.minutes, preview: l.preview, hasVideo: l.has_video })) })),
});

let listCache: Promise<Course[]> | null = null;
const loadList = () => (listCache ??= api<ApiCourse[]>("/courses").then((r) => r.map(toCourse)).catch((e) => ((listCache = null), Promise.reject(e))));

/* every visible course (published, and "coming soon" ones in review) */
export function useCourses(): { courses: Course[] | null; error: boolean } {
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    loadList().then(
      (c) => live && setCourses(c),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, []);
  return { courses, error };
}

/* one course with its modules; null when it doesn't exist (or isn't public) */
export function useCourse(slug: string): { course: Course | null | undefined; error: boolean } {
  const [state, setState] = useState<{ slug: string; course: Course | null | undefined; error: boolean }>({ slug, course: undefined, error: false });
  useEffect(() => {
    let live = true;
    api<ApiCourse>(`/courses/${slug}`).then(
      (c) => live && setState({ slug, course: toCourse(c), error: false }),
      (e) => live && setState({ slug, course: e instanceof ApiError && e.status === 404 ? null : undefined, error: !(e instanceof ApiError && e.status === 404) }),
    );
    return () => {
      live = false;
    };
  }, [slug]);
  return state.slug === slug ? { course: state.course, error: state.error } : { course: undefined, error: false };
}
