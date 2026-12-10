"use client";

import { FilePlus2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AiChatPanel, type ChatReply, type Style } from "@/components/ai-chat-panel";
import { useT } from "@/lib/i18n";

/* The planning chat beside New course. The AI asks short questions, fills
   the form as the admin answers, and writes the course when they say so
   ("write it", "লিখে দাও", "likhe dao"). See AiChatPanel for the chat itself. */

export type CourseDraft = {
  title: string;
  summary: string;
  department_id: string;
  category: string;
  type: string;
  level: string;
  language: string;
  modules: number;
  lessons_per_module: number;
  audience: string;
  notes: string;
};
type Reply = ChatReply<CourseDraft> & { action: "none" | "write" | "blank" };

export const draftLabels: Record<keyof CourseDraft, string> = {
  title: "Title",
  summary: "Summary",
  department_id: "Department",
  category: "Category",
  type: "Type",
  level: "Level",
  language: "Language",
  modules: "Modules",
  lessons_per_module: "Lessons each",
  audience: "Who it's for",
  notes: "Cover or avoid",
};

/* what the course still needs, shown as chips above the chat; a missing
   one can be tapped to have the AI ask about it */
const checklist: { id: string; label: string; keys: (keyof CourseDraft)[]; ask: Record<Style, string>; done: (d: CourseDraft, touched: Set<string>) => boolean }[] = [
  { id: "topic", label: "Topic", keys: ["title"], ask: { en: "Help me with the topic and title", bn: "টপিক আর টাইটেল ঠিক করতে সাহায্য করো", banglish: "topic ar title ta thik korte help koro" }, done: (d) => d.title.trim().length >= 5 },
  { id: "audience", label: "Who it's for", keys: ["audience"], ask: { en: "Who should this course be for?", bn: "কোর্সটা কাদের জন্য হবে?", banglish: "course ta kader jonno hobe?" }, done: (d) => !!d.audience.trim() },
  { id: "dept", label: "Department", keys: ["department_id", "category"], ask: { en: "Which department and category fit best?", bn: "কোন বিভাগ আর ক্যাটাগরি ঠিক হবে?", banglish: "kon department ar category ta thik hobe?" }, done: (_, t) => t.has("department_id") || t.has("category") },
  { id: "level", label: "Level", keys: ["level"], ask: { en: "Help me choose the level", bn: "লেভেল ঠিক করতে সাহায্য করো", banglish: "level ta thik korte help koro" }, done: (_, t) => t.has("level") },
  { id: "language", label: "Language", keys: ["language"], ask: { en: "Which language should it be taught in?", bn: "কোন ভাষায় পড়ানো হবে?", banglish: "kon bhashay porano hobe?" }, done: (_, t) => t.has("language") },
  { id: "size", label: "Size", keys: ["modules", "lessons_per_module"], ask: { en: "How many modules and lessons should it have?", bn: "কয়টা মডিউল আর লেসন হবে?", banglish: "koyta module ar lesson hobe?" }, done: (_, t) => t.has("modules") || t.has("lessons_per_module") },
  { id: "cover", label: "What to cover", keys: ["notes"], ask: { en: "What laws, SROs or cases should it cover?", bn: "কোন আইন, এসআরও বা কেস রাখতে হবে?", banglish: "kon law, SRO ba case rakhte hobe?" }, done: (d) => !!d.notes.trim() },
];

const starters: { text: string; tag: string }[] = [
  { text: "A course on HS classification for new C&F staff", tag: "English" },
  { text: "আমদানিকারকদের জন্য ভ্যাট রিটার্ন জমা দেওয়ার একটা কোর্স", tag: "বাংলা" },
  { text: "ami income tax basics er upor ekta course banate chai", tag: "Banglish" },
];

const isWrite = (s: string) => /write with ai|^write it|লিখে দাও|লিখ|likhe dao|likho|lekho/i.test(s.trim());

export function CourseChat({ draft, onApply, onWrite, onBlank, busy }: { draft: CourseDraft; onApply: (u: Partial<CourseDraft>) => void; onWrite: () => void; onBlank: () => void; busy: boolean }) {
  const { t } = useT();
  const [initial] = useState(draft); // the defaults the form started with
  // fields the admin or the AI has set (the form starts with defaults)
  const touched = new Set((Object.keys(draft) as (keyof CourseDraft)[]).filter((k) => draft[k] !== initial[k]));
  // the handlers from the latest render, so "write it" uses the form after this turn's changes
  const latest = useRef({ onWrite, onBlank });
  useEffect(() => {
    latest.current = { onWrite, onBlank };
  });

  return (
    <AiChatPanel<CourseDraft, Reply>
      endpoint="/admin/courses/assistant"
      form={draft}
      labels={draftLabels}
      onApply={onApply}
      onReply={(r) => {
        // "write it" / "লিখে দাও": start once the form has taken the last changes
        if (r.action === "write") setTimeout(() => latest.current.onWrite(), 400);
        if (r.action === "blank") setTimeout(() => latest.current.onBlank(), 400);
      }}
      checklist={checklist.map((c) => ({ id: c.id, label: c.label, ask: c.ask, done: c.done(draft, touched) }))}
      checklistTitle="Course brief"
      title="Plan this course with AI"
      ariaLabel="Course planning chat"
      launchLabel="Plan with AI"
      question="what should this course teach?"
      intro="Write the way you like: English, বাংলা, or Banglish. I'll ask a few short questions, fill in the form as we go, and write the course when you say so."
      starters={starters}
      hint={{ en: "Describe the course, or answer the question", bn: "কোর্সের কথা লিখুন, বা প্রশ্নের উত্তর দিন", banglish: "course er kotha likhun, ba uttor din" }}
      footNote="Enter to send, Shift+Enter for a new line. Only the course brief goes to the AI."
      quickAction={(s, r) => (r.ready && isWrite(s) ? onWrite : null)}
      extra={(r, isLast) =>
        r.ready &&
        isLast && (
          <div className="mt-2.5 rounded-lg border border-accent/40 bg-accent/[0.06] p-3">
            <p className="text-sm font-semibold">{t("Ready to write")}</p>
            <p className="mt-0.5 text-xs text-muted">{t("Check the form, then let AI draft every module and lesson, or start a blank draft. You can also just say “write it”.")}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button className="btn btn-primary btn-sm !rounded-lg" disabled={busy} onClick={onWrite}>
                <Sparkles size={14} /> {t("Write with AI")}
              </button>
              <button className="btn btn-glass btn-sm !rounded-lg" disabled={busy} onClick={onBlank}>
                <FilePlus2 size={14} /> {t("Create blank draft")}
              </button>
            </div>
          </div>
        )
      }
    />
  );
}
