"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BadgeCheck, BookOpen, Check, Languages, Plus, Radio, Users } from "lucide-react";
import { SimConsole } from "@/components/landing/sim-console";
import { ClearanceJourney } from "@/components/landing/clearance-journey";
import { DeptCard } from "@/components/dept-card";
import { CertifyArt, DeptArtFor, ExamArt, LabArt, LearnArt, LiveArt, PortScene } from "@/components/illustrations";
import { Avatar, Badge } from "@/components/ui";
import { fmtBDT, fmtDateTime, labCases, liveClasses, mentorReports, plans } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

const faqs: [string, string][] = [
  ["Who teaches the courses?", "Former customs officials, senior C&F agents, chartered accountants and advocates. Each department has a head who reviews every course before it's published."],
  ["Is the AI marking fair?", "The Evaluation Engine scores every answer against the examiner's rubric and keeps an audit trail. When it isn't confident, a human examiner checks the mark."],
  ["Can I study in Bangla?", "Yes. The whole site switches between English and Bangla, and each course says whether it's taught in Bangla, English or both."],
  ["Do I need a subscription for live classes?", "Yes. Live classes, the practical lab, exams and mentoring are part of the paid plans. Preview lessons are free for everyone."],
  ["Can my firm buy seats for staff?", "Yes. The Firm plan gives you a workspace, seats you can reassign, staff progress reports and one invoice."],
  ["Are the certificates recognised?", "Every certificate carries a serial number that anyone can check on the public verification page."],
];

/* One home page section. Sections stay transparent so the painted
   sky-to-sea backdrop shows through; the cards on top carry the surface. */
function Band({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="px-4 py-24 sm:px-6 lg:py-28">
      <div className="mx-auto max-w-7xl">{children}</div>
    </section>
  );
}

/* Section heading: a small label, the title and one line of context. */
function Head({ label, title, sub, action, center }: { label: string; title: string; sub?: string; action?: React.ReactNode; center?: boolean }) {
  const { t } = useT();
  return (
    <div className={`flex flex-wrap items-end justify-between gap-6 ${center ? "flex-col !items-center text-center" : ""}`}>
      <div className={`max-w-2xl ${center ? "mx-auto" : ""}`}>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent-ink">{t(label)}</p>
        <h2 className="font-display mt-3 text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-[2.15rem]">{t(title)}</h2>
        {sub && <p className="mt-4 text-[1.02rem] leading-relaxed text-muted">{t(sub)}</p>}
      </div>
      {action}
    </div>
  );
}

export default function Home() {
  const { departments } = useDepartments();
  const { t, n, lang } = useT();
  const upcoming = liveClasses.filter((l) => l.status !== "recorded").slice(0, 3);
  const report = mentorReports[0];

  const stats = [
    { icon: Users, value: `${n("14,800")}+`, label: "practitioners trained" },
    { icon: BadgeCheck, value: `${n("78")}%`, label: "pass the C&F licensing exam" },
    { icon: BookOpen, value: n(departments.length || 4), label: "departments in one plan" },
    { icon: Languages, value: "বাংলা + EN", label: "learn in Bangla or English" },
  ];

  return (
    <>
      {/* ---------- Hero: one plain sentence, the scene carries the page ---------- */}
      <section className="px-4 pb-16 pt-10 sm:px-6 lg:pt-16">
        <div className="mx-auto grid max-w-7xl items-center gap-8 lg:grid-cols-[0.9fr_1.3fr] lg:gap-10">
          <div>
            <p className="rise inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-semibold text-muted" style={{ animationDelay: "20ms" }}>
              <span className="h-1.5 w-1.5 rounded-full bg-orchid" />
              {t("Customs · VAT · Tax · Judgement")}
            </p>
            <h1 className="rise font-display mt-5 text-[2.5rem] font-semibold leading-[1.05] tracking-tight sm:text-[3.1rem] lg:text-[3rem] xl:text-[3.35rem]" style={{ animationDelay: "60ms" }}>
              {t("Learn customs, VAT and tax the practical way.")}
            </h1>
            <p className="rise mt-5 max-w-[30rem] text-[1.08rem] leading-relaxed text-muted" style={{ animationDelay: "140ms" }}>
              {t("Short lessons from experts, real cases to practise on, and an AI tutor that answers your questions.")}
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
              {departments.map((d) => (
                <li key={d.id}>
                  <Link href={`/departments/${d.id}`} className="lift group block rounded-2xl border border-line bg-surface p-1.5 text-center">
                    <DeptArtFor id={d.id} hue={d.hue} cover={d.cover} className="w-full rounded-xl" />
                    <span className="block py-1.5 text-xs font-semibold">{lang === "bn" ? d.nameBn : d.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="rise lg:-mr-6 xl:-mr-12" style={{ animationDelay: "160ms" }}>
            {/* served as-is: recompressing blurs the small text in the artwork */}
            <Image
              src="/hero_image_trasparent.webp"
              alt={t("AI Academy: customs, VAT and income tax courses, an AI tutor answering a VAT question, and a container ship at port")}
              width={2000}
              height={1293}
              priority
              unoptimized
              sizes="(min-width: 1280px) 720px, (min-width: 1024px) 56vw, 100vw"
              className="h-auto w-full select-none"
              draggable={false}
            />
          </div>
        </div>

        {/* proof, in one quiet strip */}
        <ul className="rise mx-auto mt-14 grid max-w-7xl grid-cols-2 overflow-hidden rounded-[22px] border border-line bg-surface lg:grid-cols-4" style={{ animationDelay: "380ms" }}>
          {stats.map((s, i) => (
            <li key={s.label} className={`flex items-center gap-4 px-5 py-5 sm:px-7 ${i % 2 ? "border-l border-line" : ""} ${i > 1 ? "border-t border-line lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
              <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-ink sm:flex">
                <s.icon size={19} />
              </span>
              <div className="min-w-0">
                <p className="tnum font-display whitespace-nowrap text-xl font-semibold tracking-tight sm:text-2xl">{s.value}</p>
                <p className="text-xs leading-snug text-muted sm:text-sm">{t(s.label)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- Try one question from a real lab case ---------- */}
      <section className="px-4 pb-16 pt-8 sm:px-6" id="try">
        <div className="mx-auto grid max-w-7xl items-start gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-14">
          <div className="lg:pt-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent-ink">{t("Try it now")}</p>
            <h2 className="font-display mt-3 text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-[2.15rem]">{t("Try one question from a real case")}</h2>
            <p className="mt-4 max-w-md text-[1.02rem] leading-relaxed text-muted">{t("A real consignment from the practical lab. Read the case file, answer the officer, and see your mark straight away.")}</p>
            <ol className="mt-8 space-y-4">
              {[
                ["Read the case file", "Invoice, packing list and the examiner's report."],
                ["Answer the officer", "Pick the reply you would give at the desk."],
                ["Get your mark", "Scored against the examiner's rubric, with the reason."],
              ].map(([h, d], i) => (
                <li key={h} className="flex gap-4">
                  <span className="tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-surface text-sm font-semibold text-accent-ink">{n(i + 1)}</span>
                  <div>
                    <p className="font-semibold">{t(h)}</p>
                    <p className="mt-0.5 text-sm text-muted">{t(d)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <dl className="tnum mt-8 flex gap-8 border-t border-line pt-6 text-sm">
              <div>
                <dt className="text-faint">{t("Attempts")}</dt>
                <dd className="font-display mt-0.5 text-xl font-semibold">{n(labCases[0].attempts.toLocaleString("en-IN"))}</dd>
              </div>
              <div>
                <dt className="text-faint">{t("Average score")}</dt>
                <dd className="font-display mt-0.5 text-xl font-semibold">{n(labCases[0].avgScore)}%</dd>
              </div>
              <div>
                <dt className="text-faint">{t("Full case")}</dt>
                <dd className="font-display mt-0.5 text-xl font-semibold">
                  {n(labCases[0].minutes)} {t("min")}
                </dd>
              </div>
            </dl>
          </div>
          <SimConsole />
        </div>
      </section>

      {/* ---------- Ship to release (signature section) ---------- */}
      <Band id="journey">
        <Head label="Real work, real stages" title="Follow one consignment from ship to release" sub="Every stage of clearance has a document, a mistake that costs money, and a course and lab case in the academy that trains for it." />
        <div className="mt-12">
          <ClearanceJourney />
        </div>
      </Band>

      {/* ---------- How it works (a real sequence) ---------- */}
      <Band id="lab">
        <Head label="How you learn" title="From first lesson to a certificate an employer can check" sub="Every course follows the same path. You can't skip to the certificate." />
        <ol className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            { Art: LearnArt, h: "Learn", d: "Short video lessons, readings and the legal texts you will cite, written by former officials and senior practitioners." },
            { Art: LabArt, h: "Practise in the lab", d: "The Simulator Agent plays the assessing officer on a real consignment. You answer; it pushes back." },
            { Art: ExamArt, h: "Get examined", d: "Timed MCQs, mock papers, case studies and a viva board. The Examiner Agent sets fresh questions each attempt." },
            { Art: CertifyArt, h: "Get certified", d: "Pass and receive a certificate with a public serial number anyone can verify." },
          ].map((s, i) => (
            <li key={s.h} className="flex flex-col rounded-[22px] border border-line bg-surface p-4">
              <s.Art className="w-full rounded-[14px]" />
              <div className="mt-5 flex items-center gap-3 px-1">
                <span className="tnum flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">{n(i + 1)}</span>
                <h3 className="font-semibold">{t(s.h)}</h3>
              </div>
              <p className="mt-2.5 px-1 pb-1 text-sm leading-relaxed text-muted">{t(s.d)}</p>
            </li>
          ))}
        </ol>
      </Band>

      {/* ---------- AI architecture ---------- */}
      <Band>
        <div className="grid items-center gap-14 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <Head label="AI you can trust" title="Three agents, one standard of marking" sub="Questions, simulations and grading are handled by separate agents so no single model marks its own homework. Every score keeps an audit trail an examiner can review and override." />
            <ul className="mt-9 space-y-5">
              {[
                ["Examiner Agent", "Builds question sets from the bank, runs viva follow-ups and adapts difficulty to your weak areas."],
                ["Simulator Agent", "Plays officers, clients and bankers inside lab cases, using the case documents as its only source of facts."],
                ["Evaluation Engine", "Scores each answer against the examiner's rubric and flags low-confidence marks for a human."],
              ].map(([h, d]) => (
                <li key={h} className="flex gap-4">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orchid/10 text-orchid">
                    <Check size={14} strokeWidth={2.5} />
                  </span>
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
      </Band>

      {/* ---------- Departments ---------- */}
      <Band>
        <Head
          label="Departments"
          title="Every department, one subscription"
          sub="Customs, VAT, Tax and Judgement. Each has its own head, its own categories and courses in several formats."
          action={
            <Link href="/departments" className="btn btn-glass">
              {t("All departments")} <ArrowRight size={16} />
            </Link>
          }
        />
        <div className="mt-12 grid gap-4 lg:grid-cols-2">
          {departments.map((d) => (
            <DeptCard key={d.id} d={d} />
          ))}
        </div>
      </Band>

      {/* ---------- Live + mentor ---------- */}
      <Band id="experts">
        <Head label="Learn from experts" title="Real people behind every course" sub="Live classes when the rules change, and a mentor who follows your progress every month." />
        <div className="mt-12 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="rounded-[22px] border border-line bg-surface-2 p-7 sm:p-9">
            <div className="flex items-start justify-between gap-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted">
                <Radio size={16} className="text-orchid" /> {t("Expert-led live classes")}
              </div>
              <LiveArt className="hidden w-36 shrink-0 rounded-xl sm:block" />
            </div>
            <h3 className="font-display mt-4 text-2xl font-semibold tracking-tight">{t("When the rules change, an expert explains them that week")}</h3>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
              {t("Every subscriber is notified when a session is scheduled. Recordings come with an AI transcript, lecture notes and slides, produced on the same pipeline the rest of the academy uses.")}
            </p>
            <ul className="mt-7 space-y-2">
              {upcoming.map((l) => (
                <li key={l.id} className="flex items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3">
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
          <figure className="flex flex-col rounded-[22px] border border-line bg-surface-2 p-7 sm:p-9">
            <figcaption className="text-sm font-semibold text-muted">{t("From a mentor's monthly report")}</figcaption>
            <span className="font-display mt-4 text-5xl leading-none text-orchid" aria-hidden>
              &ldquo;
            </span>
            <blockquote className="mt-1 flex-1 text-[1.05rem] leading-relaxed">{report.summary}</blockquote>
            <div className="mt-7 flex items-center gap-3 border-t border-line pt-5">
              <Avatar name={report.author} size={40} />
              <div className="text-sm">
                <p className="font-semibold">{report.author}</p>
                <p className="text-xs text-faint">{t("Mentor, licensed C&F agent")}</p>
              </div>
            </div>
          </figure>
        </div>
      </Band>

      {/* ---------- FAQ ---------- */}
      <Band>
        <div className="grid items-start gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <Head label="FAQ" title="Questions practitioners ask first" sub="Anything else, ask in the community or write to us after you sign up." />
          <div className="divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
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

        {/* ---------- Closing panel ---------- */}
        <div className="relative mt-24 overflow-hidden rounded-[28px] bg-ink text-white lg:mt-28">
          <div className="grid items-center gap-6 lg:grid-cols-[1.1fr_1fr]">
            <div className="relative z-10 p-8 sm:p-12">
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-300">{t("Get started")}</p>
              <h2 className="font-display mt-3 text-[1.9rem] font-semibold leading-tight tracking-tight sm:text-[2.3rem]">{t("Start with one department. Your subscription opens all four.")}</h2>
              <p className="mt-4 max-w-md text-white/65">{t("Pay with bKash, Nagad, card or bank transfer. Firms get one invoice for every seat.")}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn btn-lg bg-white text-ink hover:bg-white/90">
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
      </Band>
    </>
  );
}

function AgentDiagram() {
  const { t } = useT();
  const node = "rounded-2xl border border-line bg-surface px-4 py-3.5 text-center";
  return (
    <div
      className="relative rounded-[22px] border border-line bg-surface-2 p-6 sm:p-9"
      role="img"
      aria-label="Diagram: learner answers flow from the Simulator and Examiner agents to the Evaluation Engine, then to a human examiner when confidence is low"
    >
      <div className="grid grid-cols-2 gap-4">
        <div className={node}>
          <p className="text-sm font-semibold">{t("Examiner Agent")}</p>
          <p className="mt-0.5 text-xs text-faint">{t("sets questions")}</p>
        </div>
        <div className={node}>
          <p className="text-sm font-semibold">{t("Simulator Agent")}</p>
          <p className="mt-0.5 text-xs text-faint">{t("runs the case")}</p>
        </div>
      </div>
      <svg viewBox="0 0 400 60" className="my-1 w-full" aria-hidden>
        <path d="M100 0 C100 35, 200 25, 200 60" stroke="var(--accent)" strokeOpacity=".45" strokeWidth="1.5" fill="none" />
        <path d="M300 0 C300 35, 200 25, 200 60" stroke="var(--accent)" strokeOpacity=".45" strokeWidth="1.5" fill="none" />
      </svg>
      <div className="mx-auto max-w-[260px] rounded-2xl bg-accent px-4 py-4 text-center text-on-accent">
        <p className="text-sm font-semibold">{t("Evaluation Engine")}</p>
        <p className="mt-0.5 text-xs opacity-75">{t("scores against the rubric")}</p>
      </div>
      <svg viewBox="0 0 400 40" className="my-1 w-full" aria-hidden>
        <path d="M200 0 V40" stroke="var(--accent)" strokeOpacity=".5" strokeWidth="1.5" strokeDasharray="4 4" />
      </svg>
      <div className="grid grid-cols-2 gap-4">
        <div className={node}>
          <p className="text-sm font-semibold">{t("Your result")}</p>
          <p className="mt-0.5 text-xs text-faint">{t("score and feedback")}</p>
        </div>
        <div className={`${node} !border-orchid/40`}>
          <p className="text-sm font-semibold">{t("Human examiner")}</p>
          <p className="mt-0.5 text-xs text-faint">{t("when confidence is low")}</p>
        </div>
      </div>
    </div>
  );
}
