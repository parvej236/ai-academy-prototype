"use client";

import Link from "next/link";
import { ArrowRight, Plus, Radio } from "lucide-react";
import { SimConsole } from "@/components/landing/sim-console";
import { TourVideo } from "@/components/landing/tour-video";
import { ClearanceJourney } from "@/components/landing/clearance-journey";
import { HeroScene } from "@/components/landing/hero-scene";
import { CertifyArt, DeptArt, ExamArt, LabArt, LearnArt, LiveArt, PortScene } from "@/components/illustrations";
import { Avatar, Badge, cx } from "@/components/ui";
import { courses, departments, fmtBDT, fmtDateTime, liveClasses, mentorReports, plans } from "@/lib/data";
import { useT } from "@/lib/i18n";

const faqs: [string, string][] = [
  ["Who teaches the courses?", "Former customs officials, senior C&F agents, chartered accountants and advocates. Each department has a head who reviews every course before it's published."],
  ["Is the AI marking fair?", "The Evaluation Engine scores every answer against the examiner's rubric and keeps an audit trail. When it isn't confident, a human examiner checks the mark."],
  ["Can I study in Bangla?", "Yes. The whole site switches between English and Bangla, and each course says whether it's taught in Bangla, English or both."],
  ["Do I need a subscription for live classes?", "Yes. Live classes, the practical lab, exams and mentoring are part of the paid plans. Preview lessons are free for everyone."],
  ["Can my firm buy seats for staff?", "Yes. The Firm plan gives you a workspace, seats you can reassign, staff progress reports and one invoice."],
  ["Are the certificates recognised?", "Every certificate carries a serial number that anyone can check on the public verification page."],
];

export default function Home() {
  const { t, n, lang } = useT();
  const upcoming = liveClasses.filter((l) => l.status !== "recorded").slice(0, 3);
  const report = mentorReports[0];

  const h2 = "font-display text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-[2.15rem]";

  return (
    <>
      {/* ---------- Hero: short copy, the scene carries the page ---------- */}
      <section className="px-4 pb-20 pt-10 sm:px-6 lg:pt-16">
        <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-[0.95fr_1.2fr] lg:gap-14">
          <div>
            <h1 className="rise font-display text-[2.5rem] font-semibold leading-[1.05] tracking-tight sm:text-[3.3rem] lg:text-[3.75rem]" style={{ animationDelay: "60ms" }}>
              {t("Rehearse the assessment before the officer asks.")}
            </h1>
            <p className="rise mt-5 max-w-[30rem] text-[1.08rem] leading-relaxed text-muted" style={{ animationDelay: "140ms" }}>
              {t("Customs, VAT, tax and appeals training for Bangladesh's trade professionals, with an AI officer to practise on.")}
            </p>
            <div className="rise mt-8 flex flex-wrap gap-3" style={{ animationDelay: "220ms" }}>
              <Link href="/signup" className="btn btn-primary btn-lg">
                {t("Create your account")}
              </Link>
              <Link href="/departments" className="btn btn-glass btn-lg">
                {t("Browse departments")}
              </Link>
            </div>

            {/* the four ways in */}
            <ul className="rise mt-10 grid max-w-md grid-cols-4 gap-2" style={{ animationDelay: "300ms" }}>
              {departments.map((d) => {
                const Art = DeptArt[d.id];
                return (
                  <li key={d.id}>
                    <Link href={`/departments/${d.id}`} className="lift group block rounded-2xl border border-line bg-white p-1.5 text-center">
                      <Art className="w-full rounded-xl" />
                      <span className="block py-1.5 text-xs font-semibold">{lang === "bn" ? d.nameBn : d.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="rise tnum mt-6 text-sm text-faint" style={{ animationDelay: "360ms" }}>
              {lang === "bn"
                ? `${n("14,800")} জন পেশাজীবী প্রশিক্ষণ নিয়েছেন। লাইসেন্সিং পরীক্ষায় পাসের হার ${n("78")}%।`
                : "14,800 practitioners trained. 78% pass the C&F licensing exam."}
            </p>
          </div>
          <div className="rise" style={{ animationDelay: "160ms" }}>
            <HeroScene />
          </div>
        </div>
      </section>

      {/* ---------- Try one question from a real lab case ---------- */}
      <section className="px-4 pt-8 sm:px-6" id="try">
        <div className="mx-auto grid max-w-7xl items-start gap-8 lg:grid-cols-[0.75fr_1.25fr]">
          <div className="lg:pt-10">
            <h2 className={h2}>{t("Try one question from a real case")}</h2>
            <p className="mt-4 max-w-sm leading-relaxed text-muted">{t("The officer has opened two cartons. Pick your answer and see how the Evaluation Engine scores it.")}</p>
          </div>
          <SimConsole />
        </div>
      </section>

      {/* ---------- Ship to release (signature section) ---------- */}
      <section className="px-4 pt-32 sm:px-6" id="journey">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <h2 className={h2}>{t("Follow one consignment from ship to release")}</h2>
            <p className="mt-4 text-muted">{t("Every stage of clearance has a document, a mistake that costs money, and a course and lab case in the academy that trains for it.")}</p>
          </div>
          <div className="mt-10">
            <ClearanceJourney />
          </div>
        </div>
      </section>

      {/* ---------- Product tour video ---------- */}
      <section className="px-4 pt-32 sm:px-6" id="tour">
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className={h2}>{t("See how practitioners use AI Academy")}</h2>
            <p className="mt-4 max-w-md leading-relaxed text-muted">
              {t("A short narrated tour: a lesson, a lab case against the AI officer, an exam, your dashboard, a live class and the admin portal.")}
            </p>
            <ul className="mt-7 space-y-3 text-sm">
              {["Study with AI lecture notes", "Argue a real case with the Simulator Agent", "Get scored against the examiner's rubric", "Join expert live classes with automatic notes"].map((x) => (
                <li key={x} className="flex items-center gap-3">
                  <span className="h-2 w-2 shrink-0 rotate-45 rounded-[2px] bg-indigo" />
                  {t(x)}
                </li>
              ))}
            </ul>
          </div>
          <TourVideo />
        </div>
      </section>

      {/* ---------- How it works (a real sequence) ---------- */}
      <section className="px-4 pt-32 sm:px-6" id="lab">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <h2 className={h2}>{t("From first lesson to a certificate an employer can check")}</h2>
            <p className="mt-4 text-muted">{t("Every course follows the same path. You can't skip to the certificate.")}</p>
          </div>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-[22px] border border-line bg-line md:grid-cols-2 lg:grid-cols-4">
            {[
              { Art: LearnArt, h: "Learn", d: "Short video lessons, readings and the legal texts you will cite, written by former officials and senior practitioners." },
              { Art: LabArt, h: "Practise in the lab", d: "The Simulator Agent plays the assessing officer on a real consignment. You answer; it pushes back." },
              { Art: ExamArt, h: "Get examined", d: "Timed MCQs, mock papers, case studies and a viva board. The Examiner Agent sets fresh questions each attempt." },
              { Art: CertifyArt, h: "Get certified", d: "Pass and receive a certificate with a public serial number anyone can verify." },
            ].map((s, i) => (
              <li key={s.h} className="bg-white/90 p-5">
                <s.Art className="w-full rounded-[14px]" />
                <div className="mt-5 flex items-center justify-between px-2">
                  <h3 className="font-semibold">{t(s.h)}</h3>
                  <span className="tnum text-sm font-semibold text-faint">{n(String(i + 1).padStart(2, "0"))}</span>
                </div>
                <p className="mt-2 px-2 pb-2 text-sm leading-relaxed text-muted">{t(s.d)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- AI architecture ---------- */}
      <section className="px-4 pt-32 sm:px-6">
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 className={h2}>{t("Three agents, one standard of marking")}</h2>
            <p className="mt-4 max-w-lg leading-relaxed text-muted">
              {t(
                "Questions, simulations and grading are handled by separate agents so no single model marks its own homework. Every score keeps an audit trail an examiner can review and override.",
              )}
            </p>
            <ul className="mt-8 space-y-6">
              {[
                ["Examiner Agent", "Builds question sets from the bank, runs viva follow-ups and adapts difficulty to your weak areas."],
                ["Simulator Agent", "Plays officers, clients and bankers inside lab cases, using the case documents as its only source of facts."],
                ["Evaluation Engine", "Scores each answer against the examiner's rubric and flags low-confidence marks for a human."],
              ].map(([h, d]) => (
                <li key={h} className="flex gap-4">
                  <span className="mt-2 h-2 w-2 shrink-0 rotate-45 rounded-[2px] bg-indigo" />
                  <div>
                    <p className="font-semibold">{t(h)}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{t(d)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <AgentDiagram />
        </div>
      </section>

      {/* ---------- Departments (bento) ---------- */}
      <section className="px-4 pt-32 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className={h2}>{t("Four departments, one subscription")}</h2>
              <p className="mt-4 text-muted">{t("Customs, VAT, Tax and Judgement. Each has its own head, its own categories and courses in several formats.")}</p>
            </div>
            <Link href="/departments" className="btn btn-glass">
              {t("All departments")}
            </Link>
          </div>
          <div className="mt-10 grid gap-4 lg:grid-cols-[1.2fr_1fr_1fr] lg:grid-rows-[auto_auto]">
            {departments.map((d, i) => {
              const Art = DeptArt[d.id];
              const list = courses.filter((c) => c.department === d.id && c.status === "published").sort((x, y) => y.learners - x.learners);
              const big = i === 0;
              const wide = i === 3;
              return (
                <Link
                  key={d.id}
                  href={`/departments/${d.id}`}
                  className={cx(
                    "glass lift group flex overflow-hidden p-3",
                    big && "flex-col lg:row-span-2",
                    wide && "flex-col sm:flex-row lg:col-span-2",
                    !big && !wide && "flex-col",
                  )}
                >
                  <Art className={cx("rounded-[14px]", wide ? "w-full sm:w-[46%] sm:shrink-0" : "w-full")} />
                  <div className="flex min-w-0 flex-1 flex-col px-2 pb-2 pt-4 sm:px-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className={cx("font-display font-semibold tracking-tight", big ? "text-2xl" : "text-lg")}>{lang === "bn" ? d.nameBn : d.name}</h3>
                      <span className="tnum shrink-0 text-xs text-faint">
                        {n(list.length)} {t("courses")}
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{t(d.tagline)}</p>
                    {(big || wide) && (
                      <ul className="mt-4 space-y-1.5">
                        {list.slice(0, big ? 4 : 3).map((c) => (
                          <li key={c.slug} className="flex items-center justify-between gap-3 border-t border-line pt-1.5 text-sm">
                            <span className="truncate">{c.title}</span>
                            <span className="shrink-0 text-xs text-faint">{t(c.type)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <span className="mt-auto flex items-center gap-1.5 pt-4 text-sm font-semibold text-indigo">
                      {lang === "bn" ? `${d.nameBn} দেখুন` : `Explore ${d.name}`}
                      <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------- Live + mentor ---------- */}
      <section className="px-4 pt-32 sm:px-6" id="experts">
        <div className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="glass p-7 sm:p-9">
            <div className="flex items-start justify-between gap-6">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Radio size={16} className="text-orchid" /> {t("Expert-led live classes")}
              </div>
              <LiveArt className="hidden w-40 shrink-0 rounded-xl sm:block" />
            </div>
            <h2 className="font-display mt-4 text-2xl font-semibold tracking-tight">{t("When the rules change, an expert explains them that week")}</h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
              {t(
                "Every subscriber is notified when a session is scheduled. Recordings come with an AI transcript, lecture notes and slides, produced on the same pipeline the rest of the academy uses.",
              )}
            </p>
            <ul className="mt-7 space-y-2">
              {upcoming.map((l) => (
                <li key={l.id} className="glass-inset flex items-center gap-4 px-4 py-3">
                  {l.status === "live" ? (
                    <Badge tone="rose" dot>
                      {t("Live")}
                    </Badge>
                  ) : (
                    <span className="tnum w-24 shrink-0 text-xs text-faint">{fmtDateTime(l.start)}</span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{l.title}</p>
                    <p className="text-xs text-faint">{l.expert}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <figure className="glass flex flex-col p-7 sm:p-9">
            <figcaption className="text-sm text-muted">{t("From a mentor's monthly report")}</figcaption>
            <blockquote className="mt-5 flex-1 text-[1.02rem] leading-relaxed">&ldquo;{report.summary}&rdquo;</blockquote>
            <div className="mt-7 flex items-center gap-3">
              <Avatar name={report.author} size={38} />
              <div className="text-sm">
                <p className="font-semibold">{report.author}</p>
                <p className="text-xs text-faint">{t("Mentor, licensed C&F agent")}</p>
              </div>
            </div>
          </figure>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="px-4 pt-32 sm:px-6">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className={h2}>{t("Questions practitioners ask first")}</h2>
            <p className="mt-4 text-muted">{t("Anything else, ask in the community or write to us after you sign up.")}</p>
          </div>
          <div className="glass divide-y divide-line">
            {faqs.map(([q, a]) => (
              <details key={q} className="group px-6 py-1 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold">
                  {t(q)}
                  <Plus size={18} className="shrink-0 text-faint transition-transform duration-200 group-open:rotate-45" />
                </summary>
                <p className="pb-5 text-sm leading-relaxed text-muted">{t(a)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Closing panel ---------- */}
      <section className="px-4 pt-32 sm:px-6">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[28px] bg-[#0f1433] text-white">
          <div className="grid items-center gap-6 lg:grid-cols-[1.1fr_1fr]">
            <div className="relative z-10 p-8 sm:p-12">
              <h2 className="font-display text-[1.9rem] font-semibold leading-tight tracking-tight sm:text-[2.3rem]">{t("Start with one department. Your subscription opens all four.")}</h2>
              <p className="mt-4 max-w-md text-white/65">{t("Pay with bKash, Nagad, card or bank transfer. Firms get one invoice for every seat.")}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn btn-lg bg-white text-[#0f1433] hover:bg-white/90">
                  {t("Create your account")}
                </Link>
                <Link href="/pricing" className="btn btn-lg border border-white/25 text-white hover:bg-white/10">
                  {t("Compare plans")}
                </Link>
              </div>
              <ul className="tnum mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/70">
                {plans.map((p) => (
                  <li key={p.id}>
                    <span className="font-semibold text-white">{t(p.name)}</span> {n(fmtBDT(p.price))} / {t(p.period)}
                  </li>
                ))}
              </ul>
            </div>
            <PortScene className="w-full px-6 pb-6 lg:px-0 lg:pb-0 lg:pr-10" />
          </div>
        </div>
      </section>
    </>
  );
}

function AgentDiagram() {
  const { t } = useT();
  const node = "rounded-2xl border border-line bg-white px-4 py-3.5 text-center";
  return (
    <div
      className="glass relative p-6 sm:p-9"
      role="img"
      aria-label="Diagram: learner answers flow from the Simulator and Examiner agents to the Evaluation Engine, then to a human examiner when confidence is low"
    >
      <div className="grid grid-cols-2 gap-4">
        <div className={node}>
          <p className="text-sm font-semibold">{t("Examiner Agent")}</p>
          <p className="mt-0.5 text-xs text-faint">sets questions</p>
        </div>
        <div className={node}>
          <p className="text-sm font-semibold">{t("Simulator Agent")}</p>
          <p className="mt-0.5 text-xs text-faint">runs the case</p>
        </div>
      </div>
      <svg viewBox="0 0 400 60" className="my-1 w-full" aria-hidden>
        <path d="M100 0 C100 35, 200 25, 200 60" stroke="#4646e8" strokeOpacity=".35" strokeWidth="1.5" fill="none" />
        <path d="M300 0 C300 35, 200 25, 200 60" stroke="#4646e8" strokeOpacity=".35" strokeWidth="1.5" fill="none" />
      </svg>
      <div className="mx-auto max-w-[260px] rounded-2xl bg-indigo px-4 py-4 text-center text-white">
        <p className="text-sm font-semibold">{t("Evaluation Engine")}</p>
        <p className="mt-0.5 text-xs text-white/70">scores against the rubric</p>
      </div>
      <svg viewBox="0 0 400 40" className="my-1 w-full" aria-hidden>
        <path d="M200 0 V40" stroke="#4646e8" strokeOpacity=".4" strokeWidth="1.5" strokeDasharray="4 4" />
      </svg>
      <div className="grid grid-cols-2 gap-4">
        <div className={node}>
          <p className="text-sm font-semibold">Your result</p>
          <p className="mt-0.5 text-xs text-faint">score and feedback</p>
        </div>
        <div className={`${node} !border-amber/40`}>
          <p className="text-sm font-semibold">Human examiner</p>
          <p className="mt-0.5 text-xs text-faint">when confidence is low</p>
        </div>
      </div>
    </div>
  );
}
