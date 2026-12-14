/* Bulk add for the question bank: turns a CSV file or pasted text into
   question rows. The server checks every row (POST /admin/questions/import),
   so these parsers only reshape what people wrote; they never drop a row. */

import type { QKind, QLevel, QStatus, QuestionInput } from "@/lib/admin-questions";

export type ImportDefaults = { department_id: string; category: string; status: QStatus };
export type DeptRef = { id: string; name: string; nameBn: string };
/* one parsed question; `at` says where it came from, for the preview */
export type ImportRow = { at: string; q: QuestionInput };

const LETTERS = "ABCDEF";
const BN_LETTERS = "কখগঘঙচ"; // ক খ গ ঘ ঙ চ, as Bangla question papers number options

/* ---------- CSV ---------- */

/* RFC 4180: quoted cells may hold commas, quotes ("") and line breaks */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
/* header name → field; several spellings accepted */
const HEADERS: Record<string, string> = {
  type: "kind", kind: "kind", questiontype: "kind",
  question: "text", text: "text", questiontext: "text",
  answer: "answer", answers: "answer", correct: "answer", correctanswer: "answer", rightanswer: "answer",
  modelanswer: "model_answer", markingpoints: "points", points: "points",
  wordlimit: "word_limit", words: "word_limit",
  difficulty: "difficulty", level: "difficulty",
  marks: "marks", mark: "marks",
  explanation: "explanation",
  department: "department", dept: "department",
  category: "category",
  status: "status", state: "status",
};
const optionCol = (h: string) => {
  const m = norm(h).match(/^(?:option)?([a-f])$/);
  return m ? LETTERS.indexOf(m[1].toUpperCase()) : -1;
};

export const CSV_TEMPLATE = [
  ["type", "question", "option_a", "option_b", "option_c", "option_d", "answer", "model_answer", "marking_points", "word_limit", "difficulty", "marks", "explanation", "department", "category"],
  ["mcq", "Which General Interpretative Rule is applied first?", "GRI 1", "GRI 3", "GRI 5", "GRI 6", "A", "", "", "", "easy", "1", "Headings and section or chapter notes decide first.", "Customs", ""],
  ["mcq", "Which of these are added to the price actually paid? (tick all)", "Royalties paid as a condition of sale", "Buying commission", "Packing costs borne by the buyer", "Post-import transport", "A,C", "", "", "", "medium", "2", "", "Customs", ""],
  ["written", "Explain how you would respond when the assessing officer reclassifies your client's goods.", "", "", "", "", "", "Ask for the reasons in writing, check the headings and notes, then appeal.", "Asks for reasons in writing | Cites headings and notes | Names the appeal route", "250", "hard", "8", "", "Customs", ""],
]
  .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
  .join("\r\n");

/* the department column may hold the id, the English or the Bangla name */
const findDept = (v: string, depts: DeptRef[]) => {
  const x = v.trim().toLowerCase();
  return depts.find((d) => d.id === x || d.name.toLowerCase() === x || d.nameBn === v.trim())?.id ?? v.trim();
};

/* "B", "a, c", "2", "ক", "Option B" → indexes */
export function answerIndexes(v: string, options: string[]): number[] {
  const out = new Set<number>();
  for (const part of v.split(/[,;/|&\s]+|\band\b/i).map((p) => p.trim().replace(/^option\s*/i, "").replace(/[.)]$/, "")).filter(Boolean)) {
    const up = part.toUpperCase();
    if (up.length === 1 && LETTERS.includes(up)) out.add(LETTERS.indexOf(up));
    else if (BN_LETTERS.includes(part) && part.length === 1) out.add(BN_LETTERS.indexOf(part));
    else if (/^\d$/.test(part) && +part >= 1) out.add(+part - 1);
    else {
      const i = options.findIndex((o) => o.trim().toLowerCase() === part.toLowerCase());
      if (i >= 0) out.add(i);
    }
  }
  return [...out].sort();
}

const level = (v: string, fallback: QLevel): QLevel => {
  const x = v.trim().toLowerCase();
  return x.startsWith("e") || x === "সহজ" ? "easy" : x.startsWith("h") || x === "কঠিন" ? "hard" : x.startsWith("m") || x === "মাঝারি" ? "medium" : fallback;
};
const num = (v: string) => (v.trim() && !isNaN(+v) ? Math.round(+v) : null);

function make(d: ImportDefaults, p: Partial<QuestionInput> & { text: string; kind: QKind }): QuestionInput {
  return {
    department_id: d.department_id,
    category: d.category,
    difficulty: "medium",
    options: [],
    answers: [],
    model_answer: "",
    marking_points: [],
    word_limit: null,
    marks: p.kind === "written" ? 5 : 1,
    explanation: "",
    status: d.status,
    ...p,
  };
}

export function fromCsv(text: string, d: ImportDefaults, depts: DeptRef[]): { rows: ImportRow[]; problem?: string } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { rows: [], problem: "The file is empty." };
  const cols = head.map((h) => (optionCol(h) >= 0 ? `opt${optionCol(h)}` : HEADERS[norm(h)] ?? ""));
  if (!cols.includes("text")) return { rows: [], problem: "Couldn't find a “question” column. Start from the template." };
  const rows = body.map((cells, i) => {
    const get = (k: string) => cells[cols.indexOf(k)]?.trim() ?? "";
    const options = [0, 1, 2, 3, 4, 5].map((j) => get(`opt${j}`));
    while (options.length && !options[options.length - 1]) options.pop();
    const rawKind = get("kind").toLowerCase();
    const kind: QKind = rawKind.startsWith("w") || rawKind === "লিখিত" || (!rawKind && options.length === 0) ? "written" : "mcq";
    const answer = get("answer");
    const words = num(get("word_limit"));
    const marks = num(get("marks"));
    const status = get("status").toLowerCase();
    return {
      at: `Row ${i + 2}`, // the header is row 1, as a spreadsheet numbers them
      q: make(d, {
        kind,
        text: get("text"),
        department_id: get("department") ? findDept(get("department"), depts) : d.department_id,
        category: get("department") || get("category") ? get("category") : d.category,
        difficulty: level(get("difficulty"), "medium"),
        options: kind === "mcq" ? options : [],
        answers: kind === "mcq" ? answerIndexes(answer, options) : [],
        model_answer: kind === "written" ? get("model_answer") || answer : "",
        marking_points: kind === "written" ? get("points").split(/\s*[|\n]\s*/).filter(Boolean) : [],
        word_limit: kind === "written" && words ? words : null,
        ...(marks ? { marks } : {}),
        explanation: get("explanation"),
        ...(status.startsWith("d") ? { status: "draft" as const } : status.startsWith("l") ? { status: "live" as const } : {}),
      }),
    };
  });
  return { rows };
}

/* ---------- pasted text ----------
   1. Which rule is applied first?
   A) GRI 1
   B) GRI 3
   Answer: A
   Explanation: …

   2. Explain how you would …
   Answer: a model answer, over as many lines as needed
   Points:
   - asks for reasons in writing
   - cites headings and notes
   Marks: 8
*/
const START = /^\s*(?:(?:Q(?:uestion)?|প্রশ্ন)\s*\d*\s*[.:)-]|\d+\s*[.)]|[০-৯]+\s*[.)])\s*/i;
const OPTION = /^\s*\(?([A-Fa-f]|[কখগঘঙচ])\s*[.)]\s+(.*)$/;
const KEY = /^\s*(answer|ans|correct|উত্তর|model answer|explanation|ব্যাখ্যা|marks?|নম্বর|difficulty|level|points|marking points|word limit|words|category|type)\s*[:：]\s*(.*)$/i;
const RIGHT_MARK = /\s*(?:\*|✓|✔|\(correct\)|\(right\))\s*$/i;

type Block = { at: number; lines: string[] };

/* Numbered text: a numbered line ("1.", "Q2:", "প্রশ্ন ৩)") starts a question,
   unless it follows an Answer/Explanation/Points line with no blank line in
   between (numbered steps in a model answer). Text without numbers: blank
   lines separate the questions. */
function blocks(lines: string[]): Block[] {
  const numbered = lines.some((l) => START.test(l));
  const out: Block[] = [];
  let cur: Block | null = null;
  let inKey = false;
  let blank = true;
  lines.forEach((line, i) => {
    const empty = !line.trim();
    if (empty) {
      blank = true;
      if (!numbered) cur = null;
      return;
    }
    const opens = !cur || (numbered && START.test(line) && (blank || !inKey));
    if (opens) {
      cur = { at: i + 1, lines: [] };
      out.push(cur);
      inKey = false;
    }
    cur!.lines.push(line);
    if (KEY.test(line)) inKey = true;
    else if (OPTION.test(line)) inKey = false;
    blank = false;
  });
  return out;
}

const keyName = (k: string): string => {
  const x = k.toLowerCase();
  if (/^(answer|ans|correct|উত্তর|model answer)$/.test(x)) return "answer";
  if (/^(explanation|ব্যাখ্যা)$/.test(x)) return "explanation";
  if (/^(marks?|নম্বর)$/.test(x)) return "marks";
  if (/^(difficulty|level)$/.test(x)) return "difficulty";
  if (x.includes("points")) return "points";
  if (x.includes("word")) return "words";
  return x; // category, type
};

export function fromText(text: string, d: ImportDefaults): ImportRow[] {
  const lines = text.replace(/\r/g, "").split("\n");
  return blocks(lines).map(({ at, lines: ls }) => {
    const q: string[] = [];
    const options: string[] = [];
    const marked: number[] = [];
    const fields: Record<string, string[]> = {};
    let key = "";
    ls.forEach((raw, i) => {
      const line = i === 0 ? raw.replace(START, "") : raw;
      const k = line.match(KEY);
      const opt = !key && line.match(OPTION);
      if (k) {
        key = keyName(k[1]);
        fields[key] = k[2].trim() ? [k[2].trim()] : [];
      } else if (opt) {
        let body = opt[2].trim();
        if (RIGHT_MARK.test(body)) {
          body = body.replace(RIGHT_MARK, "");
          marked.push(options.length);
        }
        options.push(body);
      } else if (key) {
        fields[key].push(line.trim());
      } else {
        q.push(line.trim());
      }
    });
    const f = (k: string) => (fields[k] ?? []).join("\n").trim();
    const type = f("type").toLowerCase();
    const kind: QKind = type.startsWith("w") || type === "লিখিত" || (!type && options.length === 0) ? "written" : "mcq";
    const marks = num(f("marks"));
    const words = num(f("words"));
    return {
      at: `Line ${at}`,
      q: make(d, {
        kind,
        text: q.join("\n"),
        ...(f("category") ? { category: f("category") } : {}),
        difficulty: level(f("difficulty"), "medium"),
        options: kind === "mcq" ? options : [],
        answers: kind === "mcq" ? (marked.length ? marked : answerIndexes(f("answer"), options)) : [],
        model_answer: kind === "written" ? f("answer") : "",
        marking_points: kind === "written" ? (fields.points ?? []).map((p) => p.replace(/^[-•*]\s*/, "").trim()).filter(Boolean) : [],
        word_limit: kind === "written" && words ? words : null,
        ...(marks ? { marks } : {}),
        explanation: f("explanation"),
      }),
    };
  });
}
