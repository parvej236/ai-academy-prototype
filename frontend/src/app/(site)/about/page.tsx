"use client";

import Link from "next/link";
import { BookMarked, Clock, FlaskConical, Mail, MapPin, Phone, ScaleIcon, UsersRound } from "lucide-react";
import { DeptArt, PortScene } from "@/components/illustrations";
import { Avatar } from "@/components/ui";
import { departments } from "@/lib/data";
import { useCourses } from "@/lib/public-courses";
import { stall } from "@/lib/books";
import { useT } from "@/lib/i18n";

const principles = [
  {
    icon: UsersRound,
    h: "Practitioners teach",
    p: "Every course is written by people who have done the work: former customs officials, senior C&F agents, chartered accountants and advocates. Each department head reviews a course before it goes live.",
  },
  {
    icon: FlaskConical,
    h: "Practise before it counts",
    p: "Reading a rule is not the same as defending it in front of an assessing officer. The practical lab lets you argue a real consignment with an AI officer before you do it at the port.",
  },
  {
    icon: ScaleIcon,
    h: "Marks you can audit",
    p: "The AI scores answers against the examiner's rubric and keeps a record of why. When it isn't sure, a human examiner decides. Certificates carry a serial anyone can check.",
  },
];

export default function About() {
  const { t, n, lang } = useT();
  const { courses } = useCourses();
  const live = (courses ?? []).filter((c) => c.status === "published").length;
  const stats: [string, string][] = [
    [n("14,800"), t("practitioners trained")],
    [n(departments.length), t("departments")],
    [n(live), t("published courses")],
    [`${n(78)}%`, t("pass the C&F licensing exam")],
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      {/* intro */}
      <section className="grid items-center gap-10 lg:grid-cols-[1fr_1fr]">
        <div>
          <p className="text-sm font-semibold text-accent-ink">{t("About AI Academy")}</p>
          <h1 className="font-display mt-2 text-[2.1rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.8rem]">{t("Training for the people who move Bangladesh's trade.")}</h1>
          <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-muted">
            {t("AI Academy teaches customs, VAT, income tax and appeals to importers, exporters, C&F agents, freight forwarders and tax practitioners. It is the learning arm of Tradevics AI, and Module 13 of the Tradevics AI platform, so one account works across both.")}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/departments" className="btn btn-primary">
              {t("Browse departments")}
            </Link>
            <Link href="/books" className="btn btn-glass">
              <BookMarked size={16} /> {t("Visit the book stall")}
            </Link>
          </div>
        </div>
        <div className="relative overflow-hidden rounded-[28px] bg-[#141210] p-6 sm:p-8">
          <PortScene className="mx-auto w-full max-w-[520px]" />
        </div>
      </section>

      {/* numbers */}
      <section className="glass mt-14 grid grid-cols-2 divide-line p-2 md:grid-cols-4 md:divide-x">
        {stats.map(([v, l]) => (
          <div key={l} className="px-5 py-5">
            <p className="tnum font-display text-[1.9rem] font-semibold tracking-tight">{v}</p>
            <p className="mt-1 text-sm text-muted">{l}</p>
          </div>
        ))}
      </section>

      {/* principles */}
      <section className="mt-20">
        <h2 className="font-display text-[1.6rem] font-semibold tracking-tight sm:text-[2rem]">{t("How we teach")}</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {principles.map((x) => (
            <div key={x.h} className="glass p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                <x.icon size={20} />
              </span>
              <h3 className="mt-4 font-semibold">{t(x.h)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(x.p)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* department heads */}
      <section className="mt-20">
        <h2 className="font-display text-[1.6rem] font-semibold tracking-tight sm:text-[2rem]">{t("The people who lead each department")}</h2>
        <p className="mt-2 max-w-2xl text-muted">{t("Each head signs off every course in their department and teaches the advanced live classes.")}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {departments.map((d) => {
            const Art = DeptArt[d.id];
            return (
              <Link key={d.id} href={`/departments/${d.id}`} className="glass lift group flex flex-col overflow-hidden">
                <Art className="h-auto w-full" />
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs font-semibold text-accent-ink">{lang === "bn" ? d.nameBn : d.name}</p>
                  <div className="mt-3 flex items-center gap-3">
                    <Avatar name={d.head} size={40} />
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{d.head}</p>
                      <p className="mt-0.5 text-xs leading-snug text-muted">{t(d.headTitle)}</p>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* contact */}
      <section className="glass mt-20 grid gap-8 p-6 sm:p-8 md:grid-cols-[1.2fr_1fr]">
        <div>
          <h2 className="font-display text-[1.5rem] font-semibold tracking-tight">{t("Visit or get in touch")}</h2>
          <p className="mt-2 max-w-md text-muted">{t("Our office and book stall share a floor. Come in to browse books, ask about firm plans, or meet a mentor.")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="btn btn-primary">
              {t("Create your account")}
            </Link>
            <Link href="/pricing" className="btn btn-glass">
              {t("Compare plans")}
            </Link>
          </div>
        </div>
        <ul className="space-y-4 text-sm">
          <li className="flex gap-3">
            <MapPin size={18} className="mt-0.5 shrink-0 text-faint" />
            <span>{t(stall.address)}</span>
          </li>
          <li className="flex gap-3">
            <Clock size={18} className="mt-0.5 shrink-0 text-faint" />
            <span>{t(stall.hours)}</span>
          </li>
          <li className="flex gap-3">
            <Phone size={18} className="mt-0.5 shrink-0 text-faint" />
            <span className="tnum">{stall.phone}</span>
          </li>
          <li className="flex gap-3">
            <Mail size={18} className="mt-0.5 shrink-0 text-faint" />
            <span>hello@aiacademy.example</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
