"use client";

/* The AI mascot, used by the course-planning chat: an orange speech-bubble head with a black visor,
   two eyes that blink now and then, and an antenna topped with the brand
   diamond. `tone` swaps the colours for dark backgrounds. */
export function AiMark({ size = 28, tone = "orange", className = "" }: { size?: number; tone?: "orange" | "dark"; className?: string }) {
  // the theme colour: orange on the site, blue in the workspaces
  const body = tone === "orange" ? "var(--accent)" : "#ffffff";
  const visor = "#141210";
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} aria-hidden>
      {/* antenna */}
      <path d="M20 4.5 V9.5" stroke={tone === "orange" ? visor : "#ffffff"} strokeWidth="2" strokeLinecap="round" />
      <rect x="17.4" y="1" width="5.2" height="5.2" rx="1.2" transform="rotate(45 20 3.6)" style={{ fill: tone === "orange" ? visor : "var(--accent)" }} />
      {/* head: a speech bubble with a tail at the lower left */}
      <path d="M9 9.5 H31 C34.6 9.5 37 11.9 37 15.5 V26 C37 29.6 34.6 32 31 32 H17 L10.5 37.5 C9.8 38.1 8.8 37.6 8.9 36.7 L9.6 32 C5.9 31.7 3 29.4 3 26 V15.5 C3 11.9 5.4 9.5 9 9.5 Z" style={{ fill: body }} />
      {/* visor */}
      <rect x="8" y="14" width="24" height="12.5" rx="6.25" fill={visor} />
      {/* eyes */}
      <g className="mark-eyes" fill="#ffffff">
        <rect x="13.2" y="17.2" width="3.6" height="6" rx="1.8" />
        <rect x="23.2" y="17.2" width="3.6" height="6" rx="1.8" />
      </g>
      {/* a glint on the visor */}
      <path d="M11 16.6 C11.8 15.8 12.8 15.4 14 15.4" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
