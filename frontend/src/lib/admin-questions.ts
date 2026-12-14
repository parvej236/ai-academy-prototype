/* The question bank API (/admin/questions). */

import { api } from "@/lib/api";

export type QKind = "mcq" | "written";
export type QLevel = "easy" | "medium" | "hard";
export type QStatus = "draft" | "live";

export type BankQuestion = {
  id: string;
  department_id: string;
  category: string; // "" = the whole department
  kind: QKind;
  difficulty: QLevel;
  text: string;
  options: string[];
  answers: number[]; // indexes of the right options
  model_answer: string;
  marking_points: string[];
  word_limit: number | null;
  marks: number;
  explanation: string;
  status: QStatus;
  source: "manual" | "ai";
  created_by: string | null;
  author: string;
  created_at: string;
  updated_at: string;
};

export type QuestionInput = Omit<BankQuestion, "id" | "source" | "created_by" | "author" | "created_at" | "updated_at">;

export type BankFilters = {
  q?: string;
  department?: string;
  category?: string; // "-" = no category
  kind?: string;
  difficulty?: string;
  status?: string;
  source?: string;
  sort?: "new" | "old" | "updated";
  page?: number;
  size?: number;
};

export type BankPage = { items: BankQuestion[]; total: number; page: number; size: number };
export type BankStats = { total: number; live: number; drafts: number; mcq: number; written: number; by_department: Record<string, number> };
export type GenerateInput = { department_id: string; category: string; kind: QKind | "mixed"; difficulty: QLevel; count: number; focus: string; lang: "en" | "bn" };

const B = "/admin/questions";
export const listQuestions = (f: BankFilters) => api<BankPage>(B, { query: f });
export const questionStats = () => api<BankStats>(`${B}/stats`);
export const createQuestion = (q: QuestionInput) => api<BankQuestion>(B, { method: "POST", body: q });
export const updateQuestion = (id: string, q: QuestionInput) => api<BankQuestion>(`${B}/${id}`, { method: "PUT", body: q });
export const deleteQuestion = (id: string) => api<{ message: string }>(`${B}/${id}`, { method: "DELETE" });
export const bulkQuestions = (action: "approve" | "draft" | "delete" | "move", ids: string[], to?: { department_id: string; category: string }) =>
  api<{ done: number }>(`${B}/bulk`, { method: "POST", body: { action, ids, ...to } });
export const generateQuestions = (g: GenerateInput) => api<{ items: BankQuestion[]; sources: string[]; model: string }>(`${B}/generate`, { method: "POST", body: g });
export type ImportResult = { valid: number; errors: { row: number; message: string }[]; created: number };
export const importQuestions = (rows: QuestionInput[], dryRun: boolean) => api<ImportResult>(`${B}/import`, { method: "POST", body: { rows, dry_run: dryRun } });
