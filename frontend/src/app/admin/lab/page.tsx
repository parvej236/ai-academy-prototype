"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList, Flag, FlaskConical, Gauge, Pencil, Plus, ScanSearch, Trash2 } from "lucide-react";
import { Badge, Modal, PageHeader, StateBadge, scoreTone } from "@/components/ui";
import { Field } from "@/components/admin-user-form";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  ListTabs,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { getCase, labAttempts, labCases } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Case = (typeof labCases)[number];
type Attempt = (typeof labAttempts)[number];
const diffTone = { Hard: "rose", Medium: "amber", Easy: "mint" } as const;

export default function AdminLab() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"cases" | "audit">("cases");
  const [cases, setCases] = useState<Case[]>(labCases);
  const [attempts, setAttempts] = useState<Attempt[]>(labAttempts);
  // case filters
  const [q, setQ] = useState("");
  const [diff, setDiff] = useState("");
  const [status, setStatus] = useState("");
  // audit filters
  const [aq, setAq] = useState("");
  const [caseF, setCaseF] = useState("");
  const [reviewF, setReviewF] = useState("");

  const [edit, setEdit] = useState<Attempt | null>(null);
  const [score, setScore] = useState(0);
  const [reason, setReason] = useState("");
  const [toDelete, setToDelete] = useState<Case | null>(null);

  const caseRows = cases.filter((c) => (!q.trim() || `${c.title} ${c.port}`.toLowerCase().includes(q.trim().toLowerCase())) && (!diff || c.difficulty === diff) && (!status || c.status === status));
  const casePage = usePaging(caseRows);
  const attemptRows = attempts.filter(
    (a) =>
      (!aq.trim() || a.student.toLowerCase().includes(aq.trim().toLowerCase())) &&
      (!caseF || a.caseId === caseF) &&
      (!reviewF || (reviewF === "flagged" ? a.flagged : reviewF === "overridden" ? a.override !== null : a.override === null && !a.flagged)),
  );
  const attemptPage = usePaging(attemptRows);
  const avg = cases.length ? Math.round(cases.reduce((s, c) => s + c.avgScore, 0) / cases.length) : 0;
  const flagged = attempts.filter((a) => a.flagged).length;

  const review = (a: Attempt) => {
    setEdit(a);
    setScore(a.override ?? a.score);
    setReason("");
  };
  const finalScore = (a: Attempt) => (a.override !== null ? <Badge tone="accent">{n(a.override)} ({t("overridden")})</Badge> : <span className="text-faint">{t("Same as AI")}</span>);
  const flag = (a: Attempt) =>
    a.flagged && (
      <span title={t("Unusually fast attempt")} className="text-amber">
        <Flag size={13} aria-label={t("Flagged")} />
      </span>
    );

  return (
    <>
      <PageHeader
        title="Lab and simulator"
        sub="Build cases, configure how the Simulator Agent behaves, and audit every attempt and score."
        actions={
          <Link href="/admin/lab/new" className={headerBtn}>
            <Plus size={16} strokeWidth={2.4} /> {t("New case")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "Cases", value: n(cases.length), icon: FlaskConical },
          { label: "Attempts", value: n(cases.reduce((s, c) => s + c.attempts, 0).toLocaleString("en-IN")), icon: ClipboardList },
          { label: "Average score", value: `${n(avg)}%`, icon: Gauge },
          { label: "Flagged attempts", value: n(flagged), icon: ScanSearch, note: flagged ? t("to review") : "", tone: "amber" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "cases", label: "Cases", count: cases.length },
          { id: "audit", label: "Attempts and scoring audit", count: attempts.length },
        ]}
      />

      {tab === "cases" ? (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search cases" placeholder="Case or port" value={q} onChange={(v) => (setQ(v), casePage.reset())} />
            <FilterSelect any="Any difficulty" value={diff} onChange={(v) => (setDiff(v), casePage.reset())} options={[["Easy", "Easy"], ["Medium", "Medium"], ["Hard", "Hard"]]} />
            <FilterSelect any="Any status" value={status} onChange={(v) => (setStatus(v), casePage.reset())} options={[["published", "Published"], ["review", "In review"], ["draft", "Draft"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={caseRows.length === 0} empty="No cases match those filters.">
              {casePage.rows.map((c) => (
                <li key={c.id} className="p-4">
                  <p className="font-semibold leading-snug">{c.title}</p>
                  <p className="tnum mt-0.5 text-xs text-faint">
                    {c.port} · {n(c.steps.length)} {t("steps")} · {n(c.attempts.toLocaleString("en-IN"))} {t("attempts")}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone={diffTone[c.difficulty as keyof typeof diffTone]}>{t(c.difficulty)}</Badge>
                    <Badge tone={scoreTone(c.avgScore)}>
                      {t("Avg")} {n(c.avgScore)}%
                    </Badge>
                    <StateBadge state={c.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={Pencil} label="Edit" href={`/admin/lab/${c.id}`} />
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(c)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Case")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Difficulty")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Steps")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Attempts")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Average")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {casePage.rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="block font-medium">{c.title}</span>
                      <span className="block text-xs text-faint">{c.port}</span>
                    </td>
                    <td className="!pl-6">
                      <Badge tone={diffTone[c.difficulty as keyof typeof diffTone]}>{t(c.difficulty)}</Badge>
                    </td>
                    <td className="tnum !pl-6 text-muted">{n(c.steps.length)}</td>
                    <td className="tnum !pl-6 text-muted">{n(c.attempts.toLocaleString("en-IN"))}</td>
                    <td className="!pl-6">
                      <Badge tone={scoreTone(c.avgScore)}>{n(c.avgScore)}%</Badge>
                    </td>
                    <td className="!pl-6">
                      <StateBadge state={c.status} />
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${c.title}`} href={`/admin/lab/${c.id}`} />
                        <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${c.title}`} danger onClick={() => setToDelete(c)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {caseRows.length === 0 && <EmptyRow cols={7} text="No cases match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...casePage.pager} none="No cases" />
          </ListPanel>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search attempts" placeholder="Learner name" value={aq} onChange={(v) => (setAq(v), attemptPage.reset())} />
            <FilterSelect any="Any case" value={caseF} onChange={(v) => (setCaseF(v), attemptPage.reset())} options={cases.map((c) => [c.id, c.title] as const)} />
            <FilterSelect any="Any review state" value={reviewF} onChange={(v) => (setReviewF(v), attemptPage.reset())} options={[["flagged", "Flagged"], ["overridden", "Score changed"], ["ai", "AI score kept"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={attemptRows.length === 0} empty="No attempts match those filters.">
              {attemptPage.rows.map((a) => (
                <li key={a.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold">
                        {a.student} {flag(a)}
                      </p>
                      <p className="text-sm text-muted">{getCase(a.caseId)?.title}</p>
                      <p className="tnum text-xs text-faint">
                        {a.at} · {a.duration}
                      </p>
                    </div>
                    <Badge tone={scoreTone(a.score)}>
                      {t("AI")} {n(a.score)}
                    </Badge>
                  </div>
                  <div className="mt-2 text-sm">{finalScore(a)}</div>
                  <div className="mt-3 grid">
                    <CardAction icon={ScanSearch} label="Review" onClick={() => review(a)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Learner")}</th>
                  <th className="!pl-6">{t("Case")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("When")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Duration")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("AI score")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Final")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {attemptPage.rows.map((a) => (
                  <tr key={a.id}>
                    <td className="font-medium">
                      <span className="flex items-center gap-2">
                        {a.student} {flag(a)}
                      </span>
                    </td>
                    <td className="!pl-6 text-muted">{getCase(a.caseId)?.title}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{a.at}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{a.duration}</td>
                    <td className="!pl-6">
                      <Badge tone={scoreTone(a.score)}>{n(a.score)}</Badge>
                    </td>
                    <td className="whitespace-nowrap !pl-6">{finalScore(a)}</td>
                    <td className="whitespace-nowrap text-right">
                      <RowAction icon={ScanSearch} label="Review" srLabel={`${t("Review")} ${a.student}`} onClick={() => review(a)} />
                    </td>
                  </tr>
                ))}
                {attemptRows.length === 0 && <EmptyRow cols={7} text="No attempts match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...attemptPage.pager} none="No attempts" />
          </ListPanel>
        </>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={t("Review attempt")}>
        {edit && (
          <div className="space-y-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-line bg-surface-2 p-4 text-sm">
              <dt className="text-faint">{t("Learner")}</dt>
              <dd>{edit.student}</dd>
              <dt className="text-faint">{t("Case")}</dt>
              <dd>{getCase(edit.caseId)?.title}</dd>
              <dt className="text-faint">{t("AI score")}</dt>
              <dd className="tnum">{n(edit.score)}</dd>
              <dd className="col-span-2 mt-1 text-xs text-faint">{t("Evaluation Engine trace: 3 answers scored against 4 rubric criteria, model confidence 0.81.")}</dd>
            </dl>
            <Field label={`${t("Final score")}: ${n(score)}`}>
              <input type="range" min={0} max={100} value={score} onChange={(e) => setScore(+e.target.value)} className="w-full accent-[var(--accent)]" />
            </Field>
            <Field label="Reason" hint="Saved to the audit log. Needed when you change the AI score." required={score !== edit.score}>
              <textarea rows={3} className="field !rounded-lg !bg-surface" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost !rounded-lg" onClick={() => setEdit(null)}>
                {t("Cancel")}
              </button>
              <button
                className="btn btn-primary !rounded-lg"
                onClick={() => {
                  if (score !== edit.score && reason.trim().length < 5) return toast(t("Give a reason for changing the AI score."), "warn");
                  setAttempts(attempts.map((x) => (x.id === edit.id ? { ...x, override: score !== x.score ? score : null, flagged: false } : x)));
                  setEdit(null);
                  toast(t("Score saved and logged"));
                }}
              >
                {t("Save score")}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this case?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {n(toDelete.attempts.toLocaleString("en-IN"))} {t("past attempts and their scores stay in the audit log. Learners can no longer start this case.")}
            </p>
            <ConfirmButtons
              confirm="Delete case"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setCases(cases.filter((c) => c.id !== toDelete.id));
                toast(`${toDelete.title} ${t("deleted")}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
