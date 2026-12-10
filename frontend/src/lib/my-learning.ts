"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { toCourse } from "@/lib/public-courses";

/* The signed-in learner's own enrolment in one course, from the API:
   whether they're enrolled, which lessons they've finished, and the actions
   to enrol and to tick a lesson off. Signed out, there's nothing to load. */

type EnrolmentRow = {
  course: { slug: string };
  enrolled_at: string;
  completed_lessons: string[];
  total_lessons: number;
  progress: number;
};
export type MyEnrolment = { completed: string[]; total: number; progress: number };

const toMine = (r: EnrolmentRow): MyEnrolment => ({ completed: r.completed_lessons, total: r.total_lessons, progress: r.progress });

export function useMyLearning(slug: string) {
  const { user, enroll: rememberLocally } = useStore();
  const key = user ? `${user.id}:${slug}` : "";
  const [state, setState] = useState<{ key: string; mine: MyEnrolment | null } | null>(null);

  useEffect(() => {
    if (!key) return;
    let live = true;
    api<EnrolmentRow[]>("/me/enrolments").then(
      (rows) => {
        const row = rows.find((r) => r.course.slug === slug);
        if (live) setState({ key, mine: row ? toMine(row) : null });
      },
      () => live && setState({ key, mine: null }),
    );
    return () => {
      live = false;
    };
  }, [key, slug]);

  const current = state && state.key === key ? state : null;
  const loaded = !user || !!current;
  const mine = current?.mine ?? null;

  const enrol = useCallback(async () => {
    const row = await api<EnrolmentRow>("/me/enrolments", { method: "POST", body: { course_slug: slug } });
    rememberLocally(slug); // the workspace's course list still reads the local list
    setState((s) => ({ key: s?.key ?? key, mine: toMine(row) }));
    return row;
  }, [slug, key, rememberLocally]);

  const setDone = useCallback(async (lessonId: string, done: boolean) => {
    await api(`/me/progress/${lessonId}`, { method: "PUT", body: { done } });
    setState((s) => {
      if (!s?.mine) return s;
      const completed = done ? [...new Set([...s.mine.completed, lessonId])] : s.mine.completed.filter((x) => x !== lessonId);
      const total = s.mine.total || 1;
      return { ...s, mine: { ...s.mine, completed, progress: Math.round((completed.length / total) * 100) } };
    });
  }, []);

  return { loaded, mine, enrol, setDone };
}

/* Every course the signed-in learner is enrolled in, newest first, with
   their progress: the dashboard and My courses read this. */
export type MyCourse = { course: import("@/lib/data").Course; enrolledAt: string; completed: number; total: number; progress: number };

export function useMyEnrolments() {
  const { user } = useStore();
  const uid = user?.id ?? "";
  const [state, setState] = useState<{ uid: string; rows: MyCourse[] | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    api<(EnrolmentRow & { course: import("@/lib/public-courses").ApiCourse })[]>("/me/enrolments").then(
      (rows) =>
        live &&
        setState({
          uid,
          error: false,
          rows: rows.map((r) => ({ course: toCourse(r.course), enrolledAt: r.enrolled_at, completed: r.completed_lessons.length, total: r.total_lessons, progress: r.progress })),
        }),
      () => live && setState({ uid, rows: null, error: true }),
    );
    return () => {
      live = false;
    };
  }, [uid]);

  const current = state?.uid === uid ? state : null;
  return { rows: current?.rows ?? null, error: !!current?.error };
}
