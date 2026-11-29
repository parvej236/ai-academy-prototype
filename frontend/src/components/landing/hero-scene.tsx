"use client";

import { Check, Radio } from "lucide-react";
import { useT } from "@/lib/i18n";

/* Hero visual: a port at work, with three pieces of the product placed on
   the scene where they happen: the declaration at the quay, the AI score
   at the assessment office, a live class on the wall. Flat vector, brand
   palette, no gradients. */
export function HeroScene() {
  const { t, n } = useT();
  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-[28px] border border-white bg-[#e8f4f8] shadow-[0_1px_2px_rgba(15,20,51,0.05),0_30px_70px_-34px_rgba(15,20,51,0.35)]">
        <PortIllustration />

        {/* 1. the declaration, at the quay */}
        <div className="rise absolute left-[4%] top-[7%] w-[44%] max-w-[230px] sm:w-[40%]" style={{ animationDelay: "350ms" }}>
          <div className="glass-strong !rounded-2xl p-3 sm:p-3.5">
            <p className="text-[0.62rem] font-semibold text-faint sm:text-[0.7rem]">{t("Bill of Entry, item 1")}</p>
            <p className="tnum mt-0.5 text-sm font-semibold sm:text-base">8471.30.00</p>
            <p className="hidden text-[0.7rem] text-muted sm:block">{t("Portable computers")}</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-[0.62rem] font-semibold text-mint sm:text-[0.7rem]">
              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-mint/15">
                <Check size={9} strokeWidth={3} />
              </span>
              {t("Matched to manifest line 117")}
            </p>
          </div>
        </div>

        {/* 2. the AI officer's score, by the assessment office */}
        <div className="rise absolute right-[4%] top-[30%] w-[40%] max-w-[210px]" style={{ animationDelay: "500ms" }}>
          <div className="glass-strong flex items-center gap-3 !rounded-2xl p-3 sm:p-3.5">
            <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0 -rotate-90 sm:h-12 sm:w-12" aria-hidden>
              <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(27,34,102,0.08)" strokeWidth="5" />
              <circle cx="20" cy="20" r="16" fill="none" stroke="#4646e8" strokeWidth="5" strokeLinecap="round" strokeDasharray="100.5" strokeDashoffset="8" />
            </svg>
            <div className="min-w-0">
              <p className="tnum text-sm font-semibold sm:text-base">{n(92)}/{n(100)}</p>
              <p className="text-[0.62rem] leading-tight text-muted sm:text-[0.7rem]">{t("Classification reasoning, scored by the Evaluation Engine")}</p>
            </div>
          </div>
        </div>

        {/* 3. an expert live class */}
        <div className="rise absolute bottom-[6%] left-[4%] hidden sm:block" style={{ animationDelay: "650ms" }}>
          <div className="glass-strong flex items-center gap-2.5 !rounded-full py-1.5 pl-1.5 pr-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose/10 text-rose">
              <Radio size={14} className="live-dot" />
            </span>
            <span className="text-xs">
              <span className="font-semibold">{t("Live now")}</span> <span className="text-muted">{t("What the FY27 budget changed at the border")}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PortIllustration() {
  const box = (x: number, y: number, c: string, key: string) => (
    <g key={key}>
      <rect x={x} y={y} width="58" height="30" rx="2.5" fill={c} />
      {[9, 18, 27, 36, 45].map((d) => (
        <rect key={d} x={x + d} y={y + 5} width="3" height="20" rx="1" fill="#000" fillOpacity=".14" />
      ))}
    </g>
  );
  const cyan = "#0b93ab";
  const indigo = "#4646e8";
  const orchid = "#b02fd1";
  const amber = "#f2a93b";
  const navy = "#0f1433";
  return (
    <svg viewBox="0 0 640 480" className="block h-auto w-full" aria-hidden>
      {/* sky details */}
      <rect x="0" y="0" width="640" height="480" fill="#e8f4f8" />
      <rect x="520" y="44" width="34" height="34" rx="8" transform="rotate(45 537 61)" fill="#ffffff" />
      <rect x="572" y="96" width="14" height="14" rx="3" transform="rotate(45 579 103)" fill={cyan} opacity=".6" />
      <rect x="64" y="300" width="16" height="16" rx="4" transform="rotate(45 72 308)" fill={orchid} opacity=".35" />

      {/* customs house: the assessment office, clear of the ship */}
      <rect x="508" y="206" width="118" height="118" rx="6" fill="#ffffff" stroke="#d6dcee" strokeWidth="2" />
      <rect x="508" y="206" width="118" height="20" rx="6" fill={navy} />
      <rect x="508" y="218" width="118" height="8" fill={navy} />
      {[524, 556, 588].map((x) => (
        <rect key={x} x={x} y="242" width="22" height="26" rx="3" fill="#dfe7f5" />
      ))}
      <rect x="552" y="284" width="30" height="40" rx="3" fill={indigo} />
      <rect x="566" y="180" width="3" height="26" fill={navy} />
      <path d="M569 182 L590 188 L569 194 Z" fill={cyan} />

      {/* gantry crane */}
      <rect x="120" y="96" width="12" height="228" fill={amber} />
      <rect x="196" y="96" width="12" height="228" fill={amber} />
      <rect x="92" y="92" width="330" height="14" fill={amber} />
      <path d="M120 150 L208 104 M208 150 L120 104" stroke={amber} strokeWidth="5" />
      <rect x="300" y="106" width="3" height="66" fill="#9aa6c8" />
      {box(272, 172, orchid, "lift")}

      {/* quay */}
      <rect x="0" y="324" width="640" height="10" fill="#cfd8ea" />
      {box(18, 294, indigo, "q1")}
      {box(18, 264, cyan, "q2")}
      {box(78, 294, "#ffffff", "q3")}
      <rect x="78" y="294" width="58" height="30" rx="2.5" fill="none" stroke="#d6dcee" strokeWidth="1.5" />
      {box(340, 294, amber, "q4")}

      {/* water */}
      <rect x="0" y="334" width="640" height="146" fill="#d3ebf2" />
      {/* ship */}
      <path d="M120 372 L540 372 L512 430 L150 430 Z" fill={navy} />
      <rect x="132" y="364" width="400" height="10" fill={indigo} />
      {box(160, 334, cyan, "s1")}
      {box(220, 334, "#ffffff", "s2")}
      <rect x="220" y="334" width="58" height="30" rx="2.5" fill="none" stroke="#d6dcee" strokeWidth="1.5" />
      {box(280, 334, indigo, "s3")}
      {box(340, 334, cyan, "s4")}
      {box(190, 304, indigo, "s5")}
      {box(250, 304, amber, "s6")}
      {box(310, 304, cyan, "s7")}
      <rect x="436" y="300" width="56" height="64" rx="4" fill="#ffffff" />
      {[312, 326, 340].map((y) => (
        <rect key={y} x="446" y={y} width="36" height="7" rx="2" fill={navy} opacity=".7" />
      ))}
      <rect x="456" y="282" width="10" height="18" fill={navy} />
      {/* waves */}
      {[448, 462].map((y, i) => (
        <path key={y} d={`M${30 + i * 40} ${y} H${600 - i * 50}`} stroke="#ffffff" strokeOpacity=".8" strokeWidth="3" strokeLinecap="round" strokeDasharray="26 16" />
      ))}
    </svg>
  );
}
