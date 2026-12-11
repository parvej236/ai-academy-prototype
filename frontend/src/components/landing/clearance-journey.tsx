"use client";

import Link from "next/link";
import { useState } from "react";
import { Calculator, FileText, FlaskConical, Gavel, ScanSearch, Ship, TriangleAlert } from "lucide-react";
import { Badge, cx } from "@/components/ui";
import { getDepartment, type DeptId } from "@/lib/data";
import { useCourses } from "@/lib/public-courses";
import { useT } from "@/lib/i18n";

type Station = {
  id: string;
  icon: typeof Ship;
  name: string;
  short: string;
  what: string;
  mistake: string;
  depts: DeptId[];
  courses: string[];
  lab?: { id: string; title: string };
  doc: { title: string; rows: [string, string][] } | "duty";
};

/* One consignment, five stops. Each stop names the document, the mistake
   that costs money there, and what in the academy trains for it. */
const stations: Station[] = [
  {
    id: "arrival",
    icon: Ship,
    name: "Arrival",
    short: "Ship berths, manifest filed",
    what: "The vessel berths and the shipping agent files the Import General Manifest. Every Bill of Entry is matched to a line in it.",
    mistake: "A house BL number typed wrong in the manifest holds the declaration until the agent amends it.",
    depts: ["customs"],
    courses: ["asycuda-world", "export-procedures"],
    doc: { title: "Import General Manifest", rows: [["Rotation no.", "2026/4418"], ["Line no.", "117"], ["House BL", "SZX-BL-88214"], ["Packages", "40 cartons"]] },
  },
  {
    id: "declaration",
    icon: FileText,
    name: "Bill of Entry",
    short: "Declaration in ASYCUDA World",
    what: "The C&F agent lodges the Bill of Entry: HS code, description, value and origin for every item, with the invoice and packing list attached.",
    mistake: "Declaring complete laptops as parts under 8473.30 is a mis-declaration, with differential duty and a penalty to follow.",
    depts: ["customs"],
    courses: ["hs-classification", "asycuda-world"],
    lab: { id: "laptops-ctg", title: "Mis-declared laptop consignment" },
    doc: { title: "Bill of Entry, item 1", rows: [["HS code", "8471.30.00"], ["Description", "Portable computers"], ["Value (CFR)", "USD 47,200"], ["Origin", "China"]] },
  },
  {
    id: "assessment",
    icon: Calculator,
    name: "Assessment",
    short: "Value checked, duty stack set",
    what: "The assessing officer checks the value and works out the duty stack: customs duty, regulatory and supplementary duty, VAT, AIT and AT.",
    mistake: "Treating a database price as the value. The officer must give reasons first, and the importer can answer with evidence.",
    depts: ["customs", "vat", "tax"],
    courses: ["customs-valuation", "vat-sd-importers", "tds-ait-traders"],
    lab: { id: "fabric-valuation", title: "Under-invoiced fabric consignment" },
    doc: "duty",
  },
  {
    id: "examination",
    icon: ScanSearch,
    name: "Examination",
    short: "Cartons opened, findings recorded",
    what: "Selected consignments are examined. The officer opens cartons and records what was found against what was declared.",
    mistake: "Findings that don't match the declaration turn a routine clearance into an adjudication case.",
    depts: ["customs"],
    courses: ["customs-enforcement", "hs-classification"],
    lab: { id: "laptops-ctg", title: "Mis-declared laptop consignment" },
    doc: { title: "Examination report", rows: [["Cartons opened", "2 of 40"], ["Finding", "Complete laptops"], ["Battery", "Not fitted"], ["Matches declaration", "No"]] },
  },
  {
    id: "outcome",
    icon: Gavel,
    name: "Release or dispute",
    short: "Goods released, or the case goes on",
    what: "Once duty is paid the release order is issued. If the importer disagrees with the assessment, the dispute moves to ADR or appeal.",
    mistake: "Missing the appeal deadline or the pre-deposit closes the door on a case you could have won.",
    depts: ["judgement"],
    courses: ["cevat-tribunal-practice", "adr-revenue-disputes", "appeal-drafting"],
    doc: { title: "Next step", rows: [["Duty paid", "Release order issued"], ["Disputed", "ADR application"], ["Not settled", "Appeal to the tribunal"], ["Time limit", "Check the order date"]] },
  },
];

/* Duty stack for a ৳30,00,000 consignment, rates set for the exercise (same as the case study). */
const stack = [
  { k: "CD", v: 750000, c: "#0b93ab" },
  { k: "RD", v: 90000, c: "#5fb8c8" },
  { k: "SD", v: 1728000, c: "#0077cc" },
  { k: "VAT", v: 835200, c: "#a855f7" },
  { k: "AIT", v: 150000, c: "#0b7a52" },
  { k: "AT", v: 278400, c: "#5aae8c" },
];
const total = stack.reduce((n, s) => n + s.v, 0);

export function ClearanceJourney() {
  const { t, n, lang } = useT();
  const { courses } = useCourses();
  const [i, setI] = useState(1);
  const s = stations[i];

  return (
    <div className="glass overflow-hidden">
      {/* track */}
      <div className="relative border-b border-line px-3 pb-5 pt-6 sm:px-6">
        <div className="absolute inset-x-[10%] top-[78px] hidden h-px border-t-2 border-dashed border-tint/15 md:block" aria-hidden />
        {/* the container marker slides to the chosen stop */}
        <div className="pointer-events-none absolute inset-x-3 top-[30px] hidden sm:inset-x-6 md:block" aria-hidden>
          <div className="w-1/5 transition-transform duration-500 ease-[var(--ease-in-out)]" style={{ transform: `translateX(${i * 100}%)` }}>
            <svg viewBox="0 0 44 18" className="mx-auto h-[18px] w-11">
              <rect x="1" y="1" width="42" height="16" rx="2" fill="#0b93ab" />
              {[8, 15, 22, 29, 36].map((x) => (
                <rect key={x} x={x} y="4" width="2.5" height="10" rx="1" fill="#0a7f94" />
              ))}
            </svg>
          </div>
        </div>
        <ol className="relative grid grid-cols-5 gap-1 md:mt-6" role="tablist" aria-label={t("Clearance stages")}>
          {stations.map((st, idx) => {
            const on = idx === i;
            const done = idx < i;
            return (
              <li key={st.id} className="min-w-0">
                <button
                  role="tab"
                  aria-selected={on}
                  onClick={() => setI(idx)}
                  className="group flex w-full flex-col items-center gap-2 rounded-2xl px-1 py-2 text-center transition-colors duration-150 hover:bg-tint/[0.03]"
                >
                  <span
                    className={cx(
                      "relative flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors duration-200",
                      on ? "border-accent bg-accent text-on-accent shadow-[0_8px_20px_-8px_rgba(var(--accent-rgb),0.7)]" : done ? "border-accent/30 bg-surface text-accent-ink" : "border-line bg-surface text-faint group-hover:text-muted",
                    )}
                  >
                    <st.icon size={19} strokeWidth={1.8} />
                  </span>
                  <span className={cx("text-xs font-semibold leading-tight sm:text-sm", on ? "text-text" : "text-muted")}>{t(st.name)}</span>
                  <span className="hidden text-[0.72rem] leading-snug text-faint lg:block">{t(st.short)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* detail */}
      <div key={s.id} className="fade-in grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="tnum text-xs font-semibold text-faint">
            {lang === "bn" ? `ধাপ ${n(i + 1)} / ${n(5)}` : `Stage ${i + 1} of 5`}
          </p>
          <h3 className="font-display mt-1 text-xl font-semibold tracking-tight">{t(s.name)}</h3>
          <p className="mt-2 leading-relaxed text-muted">{t(s.what)}</p>
          <div className="mt-4 flex gap-3 rounded-2xl border border-amber/25 bg-amber/[0.06] p-4">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber" />
            <p className="text-sm leading-relaxed">
              <span className="font-semibold">{t("The mistake that costs money")}: </span>
              <span className="text-muted">{t(s.mistake)}</span>
            </p>
          </div>

          <div className="mt-5">
            <p className="text-xs font-semibold text-faint">{t("Learn it in")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {s.depts.map((d) => {
                const dep = getDepartment(d)!;
                return (
                  <Link key={d} href={`/departments/${d}`} className="hover:opacity-80">
                    <Badge tone="accent">{lang === "bn" ? dep.nameBn : dep.name}</Badge>
                  </Link>
                );
              })}
            </div>
            <ul className="mt-3 space-y-1.5">
              {s.courses.map((slug) => {
                const c = courses?.find((x) => x.slug === slug);
                if (!c) return null;
                return (
                  <li key={slug}>
                    <Link href={`/courses/${slug}`} className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm transition-colors duration-150 hover:border-accent/30">
                      <span className="truncate font-medium">{c.title}</span>
                      <span className="shrink-0 text-xs text-faint">
                        {t(c.level)}, {n(c.hours)} {t("h")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {s.lab && (
              <Link href={`/app/lab/${s.lab.id}`} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-accent-ink hover:underline">
                <FlaskConical size={15} /> {t("Practise it in the lab")}: {s.lab.title}
              </Link>
            )}
          </div>
        </div>

        {/* the document at this stage */}
        <div className="glass-inset self-start p-5">
          {s.doc === "duty" ? (
            <>
              <p className="text-xs font-semibold text-faint">{t("Duty stack on a ৳30 lakh consignment")}</p>
              <p className="tnum font-display mt-1 text-2xl font-semibold">৳{n(total.toLocaleString("en-IN"))}</p>
              <div className="mt-4 flex h-9 w-full overflow-hidden rounded-lg" role="img" aria-label={t("Duty stack breakdown")}>
                {stack.map((x) => (
                  <div key={x.k} className="h-full border-r-2 border-white last:border-r-0" style={{ width: `${(x.v / total) * 100}%`, background: x.c }} title={`${x.k}: ৳${x.v.toLocaleString("en-IN")}`} />
                ))}
              </div>
              <ul className="tnum mt-4 grid grid-cols-2 gap-x-5 gap-y-2 text-sm">
                {stack.map((x) => (
                  <li key={x.k} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} />
                      {x.k}
                    </span>
                    <span className="text-muted">৳{n(x.v.toLocaleString("en-IN"))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-faint">{t("Rates set for the exercise, not current tariff rates.")}</p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{t(s.doc.title)}</p>
                <FileText size={16} className="text-faint" />
              </div>
              <dl className="mt-3 divide-y divide-line text-sm">
                {s.doc.rows.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-faint">{t(k)}</dt>
                    <dd className={cx("tnum text-right font-medium", (v === "No" || v === "Complete laptops") && "text-rose")}>{t(v)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </div>

      {/* step controls for touch and keyboard users */}
      <div className="flex items-center justify-between border-t border-line px-5 py-3 sm:px-7">
        <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}>
          {t("Previous stage")}
        </button>
        <button className="btn btn-glass btn-sm" disabled={i === stations.length - 1} onClick={() => setI(i + 1)}>
          {t("Next stage")}
        </button>
      </div>
    </div>
  );
}
