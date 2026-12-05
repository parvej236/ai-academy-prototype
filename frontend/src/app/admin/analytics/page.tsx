"use client";

import { useState } from "react";
import { Clock, Gauge, TrendingUp, Users } from "lucide-react";
import { BarChart, BarList, LineChart } from "@/components/charts";
import { Badge, PageHeader, scoreTone } from "@/components/ui";
import { EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, SearchField, Section, StatStrip, TableBox, filterCls, usePaging } from "@/components/admin-list";
import { exams, questionBank } from "@/lib/data";
import { useT } from "@/lib/i18n";

const distribution = [
  { x: "0–20", y: 18 },
  { x: "20–40", y: 64 },
  { x: "40–60", y: 210 },
  { x: "60–80", y: 388 },
  { x: "80–100", y: 172 },
];
const topicPerf = [
  { name: "Procedures", value: 81 },
  { name: "Classification", value: 72 },
  { name: "Customs Act", value: 68 },
  { name: "VAT & SD", value: 61 },
  { name: "Valuation", value: 57 },
  { name: "Origin", value: 52 },
];
const viva = [
  { panel: "Batch A, 18 Nov", candidates: 24, avg: 66, pass: 71, strongest: "Procedures", weakest: "Licence suspension" },
  { panel: "Batch B, 11 Nov", candidates: 19, avg: 61, pass: 63, strongest: "Bill of Entry", weakest: "Provisional assessment" },
  { panel: "Batch C, 4 Nov", candidates: 22, avg: 69, pass: 77, strongest: "Duty stack", weakest: "Section 82" },
];
const feedback = [
  { name: "Questions were clear", value: 86 },
  { name: "Feedback helped me improve", value: 79 },
  { name: "Time was enough", value: 64 },
  { name: "Lab felt like a real assessment", value: 88 },
];
const comments = [
  "The laptop case felt exactly like my last assessment at Chattogram.",
  "Mock paper 1 needs five more minutes. The valuation questions are long.",
  "Viva feedback told me which section I forgot. Very useful.",
];

// Sample item statistics: stable per question, harder items answered correctly less often.
const items = questionBank.map((q) => {
  const h = [...q.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
  const base = q.difficulty === "Easy" ? 82 : q.difficulty === "Medium" ? 63 : 41;
  const pCorrect = Math.max(18, Math.min(96, base + ((h % 21) - 10)));
  const discrimination = Math.round((0.08 + ((h >> 3) % 46) / 100) * 100) / 100;
  return { ...q, pCorrect, discrimination, review: pCorrect < 40 || discrimination < 0.2 };
});

export default function Analytics() {
  const { t, n } = useT();
  const [exam, setExam] = useState(exams[1].id);
  const [tab, setTab] = useState<"exams" | "items" | "viva" | "feedback">("exams");
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState("");
  const [flag, setFlag] = useState("");

  const itemRows = items.filter((x) => (!q.trim() || x.text.toLowerCase().includes(q.trim().toLowerCase())) && (!topic || x.topic === topic) && (!flag || (flag === "review" ? x.review : !x.review)));
  const paging = usePaging(itemRows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const reviewBadge = (r: boolean) => (r ? <Badge tone="amber">{t("Review")}</Badge> : <span className="text-faint">{t("OK")}</span>);

  return (
    <>
      <PageHeader
        title="Analytics"
        sub="Exam results, question quality, viva-board performance and learner feedback."
        actions={
          <select className={`${filterCls} !h-9 !w-auto max-w-[260px] !text-[0.84rem]`} value={exam} onChange={(e) => setExam(e.target.value)} aria-label={t("Exam")}>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        }
      />

      <StatStrip
        items={[
          { label: "Attempts, last 30 days", value: n(852), icon: Users },
          { label: "Average score", value: `${n(64)}%`, icon: Gauge, note: `+${n(3)}` },
          { label: "Pass rate (mark 65%)", value: `${n(71)}%`, icon: TrendingUp },
          { label: "Median time, of 20 min", value: `${n(16)} ${t("min")}`, icon: Clock },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "exams", label: "Results" },
          { id: "items", label: "Question analysis", count: items.filter((x) => x.review).length },
          { id: "viva", label: "Viva board", count: viva.length },
          { id: "feedback", label: "Feedback" },
        ]}
      />

      {tab === "exams" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Score distribution" meta="Number of attempts by score band">
            <div className="p-4">
              <BarChart data={distribution} label={t("Score distribution")} />
            </div>
          </Section>
          <Section title="Average score by topic" meta="Where learners lose marks">
            <div className="p-4 sm:p-5">
              <BarList data={topicPerf.map((x) => ({ ...x, name: t(x.name) }))} />
            </div>
          </Section>
          <Section title="Pass rate over time" meta="Weekly, %" className="lg:col-span-2">
            <div className="p-4">
              <LineChart
                data={["W38", "W39", "W40", "W41", "W42", "W43", "W44", "W45", "W46"].map((w, i) => ({ x: w, y: [58, 61, 63, 62, 66, 68, 67, 70, 71][i] }))}
                unit="%"
                max={100}
                label={t("Pass rate over time")}
              />
            </div>
          </Section>
        </div>
      )}

      {tab === "items" && (
        <>
          <p className="mb-3 text-sm text-muted">{t("Items answered correctly by under 40%, or with discrimination below 0.2, should be reviewed.")}</p>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search questions" placeholder="Search question text" value={q} onChange={reset(setQ)} />
            <FilterSelect any="Any topic" value={topic} onChange={reset(setTopic)} options={[...new Set(items.map((x) => x.topic))].map((x) => [x, x] as const)} />
            <FilterSelect any="All questions" value={flag} onChange={reset(setFlag)} options={[["review", "Needs review"], ["ok", "OK"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={itemRows.length === 0} empty="No questions match those filters.">
              {paging.rows.map((x) => (
                <li key={x.id} className="p-4">
                  <p className="font-medium leading-snug">{x.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge>{t(x.topic)}</Badge>
                    <Badge tone={scoreTone(x.pCorrect)}>
                      {n(x.pCorrect)}% {t("correct")}
                    </Badge>
                    <span className="tnum">
                      {t("Discrimination")} {n(x.discrimination.toFixed(2))}
                    </span>
                    {reviewBadge(x.review)}
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Question")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Topic")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("% correct")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Discrimination")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Action")}</th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((x) => (
                  <tr key={x.id}>
                    <td className="max-w-lg">
                      <span className="line-clamp-2">{x.text}</span>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{t(x.topic)}</td>
                    <td className="!pl-6">
                      <Badge tone={scoreTone(x.pCorrect)}>{n(x.pCorrect)}%</Badge>
                    </td>
                    <td className="tnum !pl-6 text-muted">{n(x.discrimination.toFixed(2))}</td>
                    <td className="!pl-6">{reviewBadge(x.review)}</td>
                  </tr>
                ))}
                {itemRows.length === 0 && <EmptyRow cols={5} text="No questions match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No questions" />
          </ListPanel>
        </>
      )}

      {tab === "viva" && (
        <>
          <p className="mb-3 text-sm text-muted">{t("Scored by the Evaluation Engine, moderated by the examiner panel.")}</p>
          <ListPanel>
            <MobileList isEmpty={false} empty="">
              {viva.map((v) => (
                <li key={v.panel} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">{v.panel}</p>
                    <Badge tone={scoreTone(v.avg)}>
                      {t("Avg")} {n(v.avg)}%
                    </Badge>
                  </div>
                  <p className="tnum mt-1 text-sm text-muted">
                    {n(v.candidates)} {t("candidates")} · {t("pass rate")} {n(v.pass)}%
                  </p>
                  <p className="mt-1 text-xs text-faint">
                    {t("Strongest")}: {v.strongest} · {t("Weakest")}: {v.weakest}
                  </p>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Board")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Candidates")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Average")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Pass rate")}</th>
                  <th className="!pl-6">{t("Strongest topic")}</th>
                  <th className="!pl-6">{t("Weakest topic")}</th>
                </tr>
              </thead>
              <tbody>
                {viva.map((v) => (
                  <tr key={v.panel}>
                    <td className="font-medium">{v.panel}</td>
                    <td className="tnum !pl-6 text-muted">{n(v.candidates)}</td>
                    <td className="!pl-6">
                      <Badge tone={scoreTone(v.avg)}>{n(v.avg)}%</Badge>
                    </td>
                    <td className="tnum !pl-6 text-muted">{n(v.pass)}%</td>
                    <td className="!pl-6 text-muted">{v.strongest}</td>
                    <td className="!pl-6 text-muted">{v.weakest}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          </ListPanel>
        </>
      )}

      {tab === "feedback" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Learner feedback" meta="% agree, 1,204 responses">
            <div className="p-4 sm:p-5">
              <BarList data={feedback.map((x) => ({ ...x, name: t(x.name) }))} />
            </div>
          </Section>
          <Section title="Recent comments">
            <ul className="divide-y divide-line text-sm text-muted">
              {comments.map((c) => (
                <li key={c} className="px-4 py-3.5 sm:px-5">
                  &ldquo;{c}&rdquo;
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
