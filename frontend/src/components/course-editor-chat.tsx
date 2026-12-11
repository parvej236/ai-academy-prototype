"use client";

import { AiChatPanel, type ChatReply, type Style } from "@/components/ai-chat-panel";
import type { QuizQuestion } from "@/components/ai-assist";
import type { CourseStep } from "@/components/course-steps";
import type { AdminCourseDetail } from "@/lib/admin-courses";

/* The AI chat docked beside the course editor, on every step. It sees the
   step that's open, the details form, the outline and the lesson being
   edited, and changes only what's on that step: the details on Details; the
   open lesson (title, minutes, notes, free preview, quiz questions) and the
   outline on Lessons. Each change shows in the editor at once and can be
   undone from the chat; nothing is saved until Save is pressed. */

export type OutlineLesson = { ref: string; title: string; minutes: number; kind?: string; has_video?: boolean; has_notes?: boolean; questions?: number };
export type OutlineModule = { title: string; lessons: OutlineLesson[] };

export type EditorForm = {
  step: CourseStep;
  title: string;
  summary: string;
  department_id: string;
  category: string;
  level: string;
  language: string;
  instructor_title: string;
  audience: string;
  outcomes: string;
  instructors: string[];
  learners: number;
  status: string;
  outline: OutlineModule[];
  lesson_ref: string;
  lesson_title: string;
  lesson_minutes: number;
  lesson_preview: boolean;
  lesson_body: string;
  lesson_quiz: QuizQuestion[];
};
export type EditorUpdates = Partial<EditorForm>;
type Reply = ChatReply<EditorForm> & { go_to: "" | CourseStep; open_lesson: string };

export const DETAIL_KEYS = ["title", "summary", "department_id", "category", "level", "language", "instructor_title", "audience", "outcomes"] as const;

const labels: Partial<Record<keyof EditorForm, string>> = {
  title: "Title",
  summary: "Summary",
  department_id: "Department",
  category: "Category",
  level: "Level",
  language: "Language",
  instructor_title: "Lead's title",
  audience: "Who it's for",
  outcomes: "Outcomes",
  outline: "Outline",
  lesson_title: "Lesson title",
  lesson_minutes: "Minutes",
  lesson_preview: "Free preview",
  lesson_body: "Lesson notes",
  lesson_quiz: "Quiz questions",
  lesson_ref: "",
};

const ask = (en: string, bn: string, banglish: string): Record<Style, string> => ({ en, bn, banglish });

const starters: Record<CourseStep, { text: string; tag: string }[]> = {
  details: [
    { text: "Write a clear summary and the outcomes", tag: "English" },
    { text: "কোর্সটা কাদের জন্য, সেটা লিখে দাও", tag: "বাংলা" },
    { text: "What's still missing before I publish?", tag: "English" },
  ],
  content: [
    { text: "Write the notes for this lesson", tag: "English" },
    { text: "ei lesson e 5 ta MCQ add koro", tag: "Banglish" },
    { text: "Suggest lessons missing from the outline", tag: "English" },
  ],
  enrolments: [
    { text: "What's still missing before I publish?", tag: "English" },
    { text: "Open the lessons that still need notes", tag: "English" },
  ],
};

export function CourseEditorChat({
  c,
  step,
  getForm,
  onApply,
  onGo,
  onOpenLesson,
}: {
  c: AdminCourseDetail;
  step: CourseStep;
  getForm: () => EditorForm;
  onApply: (u: EditorUpdates) => void;
  onGo: (s: CourseStep) => void;
  onOpenLesson: (ref: string) => void;
}) {
  const lessons = c.modules.flatMap((m) => m.lessons);
  // what the course still needs, from what's saved; a missing one can be tapped
  const checklist = [
    { id: "summary", label: "Summary", done: !!c.summary.trim(), ask: ask("Write a summary for this course", "কোর্সের একটা সারসংক্ষেপ লিখে দাও", "course er ekta summary likhe dao") },
    { id: "audience", label: "Who it's for", done: c.audience.length > 0, ask: ask("Fill in who this course is for", "কোর্সটা কাদের জন্য, সেটা লিখে দাও", "course ta kader jonno seta likhe dao") },
    { id: "outcomes", label: "Outcomes", done: c.outcomes.length > 0, ask: ask("Write what learners will be able to do", "শিখে কী করতে পারবে, সেটা লিখে দাও", "shikhe ki korte parbe seta likhe dao") },
    { id: "instructor", label: "Instructor", done: c.instructors.length > 0, ask: ask("", "", ""), onTap: () => onGo("details") },
    { id: "lessons", label: "Lessons", done: lessons.length > 0, ask: ask("Suggest an outline of modules and lessons", "মডিউল আর লেসনের একটা আউটলাইন বানিয়ে দাও", "module ar lesson er ekta outline banai dao") },
    { id: "notes", label: "Notes", done: lessons.length > 0 && lessons.every((l) => l.body.trim() || l.video_url), ask: ask("Which lessons still need notes? Open the first one", "কোন লেসনে এখনো নোট নেই? প্রথমটা খোলো", "kon lesson e ekhono notes nai? prothom ta kholo") },
    { id: "quiz", label: "Quizzes", done: lessons.some((l) => l.quiz?.questions?.length), ask: ask("Add a quiz to this lesson", "এই লেসনে একটা কুইজ যোগ করো", "ei lesson e ekta quiz add koro") },
  ];

  return (
    <AiChatPanel<EditorForm, Reply>
      endpoint={`/admin/courses/${c.slug}/assistant`}
      getForm={getForm}
      labels={labels}
      onApply={onApply}
      onReply={(r) => {
        if (r.go_to) onGo(r.go_to);
        if (r.open_lesson) setTimeout(() => onOpenLesson(r.open_lesson), r.go_to ? 300 : 0);
      }}
      checklist={checklist}
      checklistTitle="Course readiness"
      title="Edit this course with AI"
      ariaLabel="Course editor chat"
      launchLabel="AI chat"
      question="what shall we work on?"
      intro="I can see the step you're on. Ask me to write lesson notes, add quiz questions, add or reorder lessons, or polish the details. Changes show in the editor straight away and nothing is saved until you press Save."
      starters={starters[step]}
      hint={{ en: "Ask for a change, or ask a question", bn: "কী বদলাতে চান লিখুন, বা প্রশ্ন করুন", banglish: "ki change korte chan likhun" }}
      footNote="Enter to send, Shift+Enter for a new line. Only the course content goes to the AI."
    />
  );
}
