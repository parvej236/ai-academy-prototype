"use client";

import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Type, Upload } from "lucide-react";
import { Badge, Modal, cx } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { errorText } from "@/lib/api";
import { importQuestions, type ImportResult, type QStatus } from "@/lib/admin-questions";
import { CSV_TEMPLATE, fromCsv, fromText, type DeptRef, type ImportRow } from "@/lib/question-import";
import { useT } from "@/lib/i18n";

type Mode = "paste" | "csv";
const MAX_ROWS = 1000;

const EXAMPLE = `1. Which General Interpretative Rule is applied first?
A) GRI 1
B) GRI 3
C) GRI 6
Answer: A
Explanation: Headings and notes decide first.

2. Which of these are added to the price actually paid?
A) Royalties paid as a condition of sale *
B) Buying commission
C) Packing costs borne by the buyer *

3. Explain how you would respond when your client's goods are reclassified.
Answer: Ask for the reasons in writing, check the headings and notes, then appeal.
Points:
- asks for reasons in writing
- cites headings and notes
- names the appeal route
Marks: 8
Difficulty: hard`;

/* Bulk add: paste numbered questions or upload a CSV, see every question
   checked by the server, then add the ones that passed. */
export function QuestionImport({
  open,
  onClose,
  departments,
  initial,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  departments: (DeptRef & { categories: string[] })[];
  initial: { department_id: string; category: string };
  onDone: (created: number) => void;
}) {
  const { t, n, lang } = useT();
  const [mode, setMode] = useState<Mode>("paste");
  const [dept, setDept] = useState(initial.department_id);
  const [cat, setCat] = useState(initial.category);
  const [status, setStatus] = useState<QStatus>("live");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cats = departments.find((d) => d.id === dept)?.categories ?? [];

  const reset = () => (setRows(null), setCheck(null), setErr(""));
  const close = () => {
    if (busy) return;
    reset();
    setText("");
    setFile(null);
    onClose();
  };

  const readFile = (f: File | undefined) => {
    if (!f) return;
    setErr("");
    if (!/\.(csv|txt)$/i.test(f.name)) return setErr(t("Use a .csv file. In Excel or Google Sheets: File → Save as / Download → CSV."));
    if (f.size > 5_000_000) return setErr(t("That file is too big (5 MB at most)."));
    f.text().then((s) => setFile({ name: f.name, text: s }), () => setErr(t("Couldn't read that file.")));
  };

  const parse = async () => {
    setErr("");
    const defaults = { department_id: dept, category: cat, status };
    let parsed: ImportRow[];
    if (mode === "csv") {
      if (!file) return setErr(t("Choose a CSV file first."));
      const out = fromCsv(file.text, defaults, departments);
      if (out.problem) return setErr(t(out.problem));
      parsed = out.rows;
    } else {
      if (!text.trim()) return setErr(t("Paste some questions first."));
      parsed = fromText(text, defaults);
    }
    if (!parsed.length) return setErr(t("No questions found. Check the format below."));
    if (parsed.length > MAX_ROWS) return setErr(`${t("At most")} ${n(MAX_ROWS)} ${t("questions at a time. Split the list.")}`);
    setBusy(true);
    try {
      setCheck(await importQuestions(parsed.map((r) => r.q), true));
      setRows(parsed);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!rows) return;
    setBusy(true);
    try {
      const r = await importQuestions(rows.map((x) => x.q), false);
      onDone(r.created);
      setBusy(false);
      close();
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + CSV_TEMPLATE], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "question-bank-template.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const errAt = new Map(check?.errors.map((e) => [e.row, e.message]) ?? []);
  const deptLabel = (id: string) => {
    const d = departments.find((x) => x.id === id);
    return d ? (lang === "bn" ? d.nameBn : d.name) : id;
  };

  return (
    <Modal open={open} onClose={close} title={t("Add questions in bulk")} wide>
      {!rows ? (
        <div className="grid gap-4">
          {/* how */}
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("How to add them")}>
            {(
              [
                ["paste", Type, "Paste text", "Numbered questions, as you'd type them"],
                ["csv", FileSpreadsheet, "Upload a CSV", "From Excel or Google Sheets"],
              ] as const
            ).map(([m, Icon, label, sub]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => (setMode(m), setErr(""))}
                className={cx("flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors", mode === m ? "border-accent bg-accent/10 font-semibold" : "border-line hover:bg-tint/[0.04]")}
              >
                <Icon size={17} className="shrink-0 text-accent-ink" />
                <span>
                  {t(label)}
                  <span className="block text-xs font-normal text-muted">{t(sub)}</span>
                </span>
              </button>
            ))}
          </div>

          {/* where they go */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Department">
              <select className={inputCls} value={dept} onChange={(e) => (setDept(e.target.value), setCat(""))}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === "bn" ? d.nameBn : d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category">
              <select className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)}>
                <option value="">{t("Whole department (no category)")}</option>
                {cats.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Add them as">
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as QStatus)}>
                <option value="live">{t("Live")}</option>
                <option value="draft">{t("Drafts to review")}</option>
              </select>
            </Field>
          </div>
          <p className="-mt-2 text-xs text-faint">{mode === "csv" ? t("Rows with their own department or category columns keep them; the rest go here.") : t("A question can name its own category with a “Category:” line; the rest go here.")}</p>

          {mode === "paste" ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[0.8rem] font-medium">{t("Questions")}</span>
                <button type="button" className="text-xs font-semibold text-accent-ink hover:underline" onClick={() => setText(EXAMPLE)}>
                  {t("Fill in an example")}
                </button>
              </div>
              <textarea rows={12} className="field thin-scroll !rounded-lg !bg-surface font-mono !text-[0.82rem] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} spellCheck={false} />
              <details className="mt-2 text-xs leading-relaxed text-muted">
                <summary className="cursor-pointer font-semibold text-text">{t("How to write them")}</summary>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  <li>{t("Number each question (1. or Q1:), or leave a blank line between them.")}</li>
                  <li>{t("Options start with A) B) C) (or ক) খ) গ)). Mark right ones with * at the end, or add an Answer: line such as Answer: B or Answer: A, C.")}</li>
                  <li>{t("A question without options is written: its Answer: is the model answer, and Points: lines starting with - are the marking points.")}</li>
                  <li>{t("Optional lines: Explanation:, Marks:, Difficulty: (easy, medium, hard), Word limit:, Category:.")}</li>
                </ul>
              </details>
            </div>
          ) : (
            <div>
              <div
                className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-center"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  readFile(e.dataTransfer.files[0]);
                }}
              >
                <Upload size={22} className="text-faint" />
                {file ? (
                  <p className="text-sm font-semibold">{file.name}</p>
                ) : (
                  <p className="text-sm text-muted">{t("Drop a CSV file here, or")}</p>
                )}
                <button type="button" className="btn btn-glass btn-sm !rounded-lg" onClick={() => fileInput.current?.click()}>
                  {file ? t("Choose another file") : t("Choose a file")}
                </button>
                <input ref={fileInput} type="file" accept=".csv,text/csv" hidden onChange={(e) => (readFile(e.target.files?.[0]), (e.target.value = ""))} />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>{t("Columns: type, question, option_a to option_f, answer (A or A,C), model_answer, marking_points (split with |), word_limit, difficulty, marks, explanation, department, category.")}</span>
                <button type="button" className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline" onClick={downloadTemplate}>
                  <Download size={13} /> {t("Download the template")}
                </button>
              </div>
            </div>
          )}

          {err && <p className="text-sm text-rose">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost !rounded-lg" disabled={busy} onClick={close}>
              {t("Cancel")}
            </button>
            <button type="button" className="btn btn-primary !rounded-lg" disabled={busy} onClick={parse}>
              {busy && <Loader2 size={15} className="animate-spin" />} {t("Check questions")}
            </button>
          </div>
        </div>
      ) : (
        <div>
          {/* the check */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-mint">
              <CheckCircle2 size={16} /> {n(check?.valid ?? 0)} {t("ready to add")}
            </span>
            {!!check?.errors.length && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose">
                <AlertCircle size={16} /> {n(check.errors.length)} {t("with problems, they'll be skipped")}
              </span>
            )}
          </div>
          <ol className="thin-scroll mt-3 max-h-[52vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {rows.map((r, i) => {
              const bad = errAt.get(i);
              return (
                <li key={i} className={cx("flex gap-3 px-3 py-2.5 text-sm", bad && "bg-rose/[0.05]")}>
                  <span className="tnum w-16 shrink-0 pt-0.5 text-xs text-faint">{t(r.at.split(" ")[0])} {n(+r.at.split(" ")[1])}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium leading-snug">{r.q.text || <em className="text-faint">{t("(no question text)")}</em>}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <Badge tone={r.q.kind === "mcq" ? "accent" : "orchid"}>{t(r.q.kind === "mcq" ? "MCQ" : "Written")}</Badge>
                      {r.q.kind === "mcq" && (
                        <span>
                          {n(r.q.options.length)} {t("options")} · {t("answer")} {r.q.answers.map((a) => String.fromCharCode(65 + a)).join(", ") || "–"}
                        </span>
                      )}
                      <span>
                        {deptLabel(r.q.department_id)}
                        {r.q.category && ` · ${r.q.category}`}
                      </span>
                      <span>
                        · {n(r.q.marks)} {t(r.q.marks === 1 ? "mark" : "marks")}
                      </span>
                    </span>
                    {bad && <span className="mt-1 block text-xs font-medium text-rose">{bad}</span>}
                  </span>
                  {bad ? <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-mint" />}
                </li>
              );
            })}
          </ol>
          {err && <p className="mt-3 text-sm text-rose">{err}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost !rounded-lg" disabled={busy} onClick={reset}>
              {t("Back and edit")}
            </button>
            <button type="button" className="btn btn-primary !rounded-lg" disabled={busy || !check?.valid} onClick={commit}>
              {busy && <Loader2 size={15} className="animate-spin" />} {t("Add")} {n(check?.valid ?? 0)} {t(check?.valid === 1 ? "question" : "questions")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
