"use client";

import { useEffect, useRef, useState } from "react";

/* Home page backdrop: a cross-section of the land a consignment crosses,
   sky at the top, then hills and trees, soil, and the sea under the footer.
   Each layer is a flat pale tone with an illustrated edge (no colour washes),
   kept light enough that text set directly on it stays readable. Edges use
   "xMidYMax slice" so shapes keep their proportions and crop at the sides
   on narrow screens instead of stretching. */

const sky = "#edf5fb";
const nature = "#e7f1e3";
const soil = "#f3eadf";
const sea = "#e3f1f6";
const deep = "#d6eaf1";

/* Layer edges sit in the gap above these sections, measured live. */
const anchors = ["#journey", "#lab", "#experts"];

export function HomeBackdrop() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<number[] | null>(null);

  useEffect(() => {
    const measure = () => {
      const root = ref.current?.parentElement;
      if (!root) return;
      const top = root.getBoundingClientRect().top;
      const next = anchors.map((sel) => {
        const el = document.querySelector(sel);
        // land the edge just above the section heading, inside its top padding
        return el ? el.getBoundingClientRect().top - top + 72 : NaN;
      });
      if (next.every((v) => !Number.isNaN(v))) setEdges(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, []);

  const band = (i: number): React.CSSProperties => {
    if (!edges) return { flex: [2, 2.2, 3, 2.8][i] };
    const starts = [0, ...edges];
    const end = i < 3 ? edges[i] : undefined;
    return end === undefined ? { position: "absolute", top: starts[i], bottom: 0, left: 0, right: 0 } : { position: "absolute", top: starts[i], height: end - starts[i], left: 0, right: 0 };
  };

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 -z-10 flex flex-col overflow-hidden" aria-hidden>
      {/* ---------- sky ---------- */}
      <div className="relative" style={{ ...band(0), background: sky }}>
        <svg className="absolute right-[-60px] top-[90px] h-[260px] w-[260px] sm:right-[4%]" viewBox="0 0 260 260">
          <circle cx="130" cy="130" r="120" fill="#fbf1dc" />
          <circle cx="130" cy="130" r="78" fill="#fae6c0" />
        </svg>
        <Cloud className="absolute left-[3%] top-[120px] w-[180px] opacity-90" />
        <Cloud className="absolute left-[38%] top-[60px] hidden w-[140px] opacity-80 md:block" />
        <Cloud className="absolute right-[18%] top-[620px] w-[200px] opacity-80" />
        <Cloud className="absolute left-[10%] top-[900px] hidden w-[160px] opacity-70 lg:block" />
        <Birds className="absolute left-[46%] top-[150px] w-[90px]" />
        <Birds className="absolute right-[30%] top-[760px] hidden w-[70px] md:block" />
      </div>

      {/* ---------- hills and nature ---------- */}
      <div className="relative" style={{ ...band(1), background: nature }}>
        <svg className="absolute bottom-full left-0 h-[220px] w-full" viewBox="0 0 1440 220" preserveAspectRatio="xMidYMax slice">
          {/* far range */}
          <path d="M0 120 C120 70 220 60 330 96 C440 132 520 64 640 52 C760 40 860 104 980 98 C1100 92 1180 40 1300 46 C1370 50 1410 70 1440 82 V220 H0 Z" fill="#dce9ef" />
          {/* near range */}
          <path d="M0 170 C150 130 260 120 400 146 C540 172 640 118 780 112 C920 106 1020 160 1160 150 C1280 142 1360 118 1440 124 V220 H0 Z" fill="#d8e9dc" />
          <path d="M0 196 C200 178 360 174 520 186 C680 198 860 176 1040 182 C1220 188 1340 180 1440 176 V220 H0 Z" fill={nature} />
        </svg>
        {/* treeline sitting on the near hills */}
        <svg className="absolute left-0 top-[-34px] h-[90px] w-full" viewBox="0 0 1440 90" preserveAspectRatio="xMidYMax slice">
          {trees.map(([x, s], i) => (
            <Tree key={i} x={x} s={s} />
          ))}
        </svg>
        <Birds className="absolute right-[8%] top-[18%] w-[60px] opacity-70" />
        <svg className="absolute left-[4%] top-[45%] hidden h-[120px] w-[120px] lg:block" viewBox="0 0 120 120">
          <Tree x={60} s={1.6} />
        </svg>
        <svg className="absolute right-[3%] top-[70%] hidden h-[120px] w-[160px] lg:block" viewBox="0 0 160 120">
          <Tree x={50} s={1.3} />
          <Tree x={110} s={1.6} />
        </svg>
      </div>

      {/* ---------- soil ---------- */}
      <div className="relative" style={{ ...band(2), background: soil }}>
        {/* grass edge */}
        <svg className="absolute bottom-full left-0 h-[70px] w-full" viewBox="0 0 1440 70" preserveAspectRatio="xMidYMax slice">
          <path d="M0 40 C240 22 480 30 720 36 C960 42 1200 26 1440 34 V70 H0 Z" fill="#dbe9d2" />
          <path d="M0 58 C300 48 600 54 900 52 C1140 50 1320 56 1440 54 V70 H0 Z" fill={soil} />
          {Array.from({ length: 48 }, (_, i) => {
            const x = 12 + i * 30;
            return <path key={i} d={`M${x} 46 l4 -14 l3 12 l4 -10 l2 12`} stroke="#c7ddbf" strokeWidth="2" fill="none" strokeLinecap="round" />;
          })}
        </svg>
        {/* strata */}
        <svg className="absolute inset-x-0 top-[18%] h-[60%] w-full" viewBox="0 0 1440 600" preserveAspectRatio="none">
          {[60, 190, 330, 470].map((y, i) => (
            <path key={y} d={`M0 ${y} C240 ${y - 18} 480 ${y + 16} 720 ${y} C960 ${y - 16} 1200 ${y + 18} 1440 ${y - 4}`} stroke="#eadfcf" strokeWidth={i % 2 ? 10 : 18} fill="none" />
          ))}
        </svg>
        {/* roots and pebbles */}
        <svg className="absolute left-[6%] top-0 h-[180px] w-[140px]" viewBox="0 0 140 180">
          <path d="M70 0 C68 40 52 60 40 90 M70 0 C74 46 96 70 104 110 M70 30 C60 60 70 100 62 150" stroke="#e2d3bf" strokeWidth="3" fill="none" strokeLinecap="round" />
        </svg>
        <svg className="absolute right-[10%] top-0 hidden h-[150px] w-[120px] md:block" viewBox="0 0 120 150">
          <path d="M60 0 C58 34 40 56 30 84 M60 0 C64 40 84 60 92 96" stroke="#e2d3bf" strokeWidth="3" fill="none" strokeLinecap="round" />
        </svg>
        {pebbles.map(([l, t, w], i) => (
          <span key={i} className="absolute rounded-[50%] bg-[#e6d8c5]" style={{ left: `${l}%`, top: `${t}%`, width: w, height: w * 0.62 }} />
        ))}
      </div>

      {/* ---------- shoreline and sea ---------- */}
      <div className="relative" style={{ ...band(3), background: sea }}>
        <svg className="absolute bottom-full left-0 h-[110px] w-full" viewBox="0 0 1440 110" preserveAspectRatio="xMidYMax slice">
          {/* sand */}
          <path d="M0 36 C260 20 520 30 760 40 C1000 50 1220 30 1440 38 V110 H0 Z" fill="#f0e4d1" />
          {/* first wave over the sand */}
          <path d="M0 74 C120 60 240 60 360 72 C480 84 600 84 720 72 C840 60 960 60 1080 72 C1200 84 1320 84 1440 72 V110 H0 Z" fill={sea} />
          <path d="M0 74 C120 60 240 60 360 72 C480 84 600 84 720 72 C840 60 960 60 1080 72 C1200 84 1320 84 1440 72" stroke="#ffffff" strokeWidth="3" fill="none" />
        </svg>
        {/* swell lines */}
        <svg className="absolute inset-x-0 top-[6%] h-[50%] w-full" viewBox="0 0 1440 500" preserveAspectRatio="none">
          {[40, 140, 250, 370].map((y, i) => (
            <path key={y} d={`M${i % 2 ? 80 : 0} ${y} H1440`} stroke="#ffffff" strokeOpacity=".7" strokeWidth="2.5" strokeDasharray={i % 2 ? "40 26" : "64 34"} strokeLinecap="round" />
          ))}
        </svg>
        {/* a ship on the horizon */}
        <svg className="absolute right-[6%] top-[3%] w-[150px] sm:w-[190px]" viewBox="0 0 190 60">
          <rect x="40" y="10" width="20" height="14" rx="2" fill="#c3dbe6" />
          <rect x="62" y="14" width="22" height="10" rx="2" fill="#c3dbe6" />
          <rect x="86" y="14" width="22" height="10" rx="2" fill="#c3dbe6" />
          <rect x="112" y="4" width="16" height="20" rx="2" fill="#b7d3df" />
          <path d="M20 24 H176 L164 42 H34 Z" fill="#b7d3df" />
          <path d="M10 50 H180" stroke="#ffffff" strokeOpacity=".8" strokeWidth="2.5" strokeDasharray="18 10" strokeLinecap="round" />
        </svg>
        <Fish className="absolute left-[8%] top-[46%] hidden w-[46px] md:block" />
        <Fish className="absolute right-[14%] top-[62%] w-[36px]" flip />
        {/* deeper water under the footer */}
        <div className="absolute inset-x-0 bottom-0 h-[28%]" style={{ background: deep }}>
          <svg className="absolute bottom-full left-0 h-[40px] w-full" viewBox="0 0 1440 40" preserveAspectRatio="xMidYMax slice">
            <path d="M0 20 C180 6 360 6 540 18 C720 30 900 30 1080 18 C1260 6 1350 8 1440 14 V40 H0 Z" fill={deep} />
          </svg>
        </div>
      </div>
    </div>
  );
}

/* tree positions along the hill line: [x, scale] */
const trees: [number, number][] = [
  [40, 0.9], [78, 1.2], [112, 0.8], [300, 1], [330, 1.3], [366, 0.9], [560, 0.8], [596, 1.1],
  [820, 1], [856, 1.4], [892, 0.9], [1080, 0.8], [1110, 1.1], [1290, 1.2], [1326, 0.9], [1400, 1],
];
/* pebble positions in the soil: [left %, top %, width px] */
const pebbles: [number, number, number][] = [
  [14, 32, 26], [22, 58, 16], [41, 44, 20], [57, 72, 28], [68, 36, 14], [79, 54, 22], [88, 80, 18], [33, 84, 22], [6, 70, 18], [50, 20, 12],
];

function Tree({ x, s }: { x: number; s: number }) {
  return (
    <g transform={`translate(${x} 90) scale(${s})`}>
      <rect x="-2.5" y="-22" width="5" height="22" rx="2" fill="#b9cdb6" />
      <circle cx="0" cy="-34" r="16" fill="#c6dec3" />
      <circle cx="-9" cy="-26" r="11" fill="#bfd9bc" />
      <circle cx="9" cy="-27" r="11" fill="#c9e0c5" />
    </g>
  );
}

function Cloud({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 70" className={className}>
      <path d="M30 60 C10 60 6 38 26 34 C26 16 52 10 64 24 C72 6 104 4 114 24 C130 12 156 18 156 36 C178 34 190 60 166 60 Z" fill="#ffffff" />
    </svg>
  );
}

function Birds({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 30" className={className}>
      {[
        [8, 18, 1],
        [34, 8, 0.8],
        [58, 16, 0.7],
      ].map(([x, y, s], i) => (
        <path key={i} d={`M${x} ${y} q${7 * s} ${-7 * s} ${14 * s} 0 q${7 * s} ${-7 * s} ${14 * s} 0`} stroke="#9fb4c9" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      ))}
    </svg>
  );
}

function Fish({ className, flip }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 46 20" className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M4 10 C12 0 28 0 36 10 C28 20 12 20 4 10 Z M36 10 L44 3 V17 Z" fill="#c8e0ea" />
    </svg>
  );
}
