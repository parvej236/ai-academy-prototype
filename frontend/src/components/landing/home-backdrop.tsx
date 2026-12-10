"use client";

import { useEffect, useRef, useState } from "react";

/* Home page backdrop: a painted cross-section of the land a consignment
   crosses. Sky and sun at the top, the Chattogram hills with a tea garden
   and a tree line, a meadow, a soil cross-section with roots, then the beach
   and the sea under the footer.

   The art is painted stroke by stroke by tools/backdrop-painter and served
   from /public/paint: a detailed edge image where each layer begins, and a
   seamless tile that fills the rest of the layer behind the content. Tones
   stay light so text set directly on the page stays readable. Edge images
   never shrink below 1280px wide; on phones they crop at the sides. Images
   load eagerly at low priority: lazy loading doesn't fire reliably inside
   this clipped, absolutely positioned layer. */

/* Layer edges sit in the gap above these sections, measured live. */
const anchors = ["#journey", "#lab", "#experts"];

const tile = (name: string): React.CSSProperties => ({
  backgroundImage: `image-set(url(/paint/${name}-sm.webp) 1x, url(/paint/${name}.webp) 2x)`,
  backgroundSize: "600px 600px",
});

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
      {/* sky: brushed washes, cumulus, the sun */}
      <div className="relative bg-[#e9f2f9]" style={band(0)}>
        <Paint name="sky" w={1800} h={1650} eager />
      </div>

      {/* hills, tea garden, tree line, then meadow */}
      <div className="relative bg-[#e3eed8]" style={{ ...band(1), ...tile("meadow") }}>
        <Paint name="hills" w={2560} h={820} above={80} />
        <Edge name="trees-l" className="left-0 top-[34%] -translate-x-[12%]" />
        <Edge name="trees-r" className="right-0 top-[58%] translate-x-[14%]" />
      </div>

      {/* soil: grass fringe, topsoil and roots, then strata */}
      <div className="relative bg-[#efe3d1]" style={{ ...band(2), ...tile("soil") }}>
        <Paint name="soil-edge" w={2560} h={560} above={42} />
      </div>

      {/* beach and shallows, then open water */}
      <div className="relative bg-[#d3e7ef]" style={{ ...band(3), ...tile("sea") }}>
        <Paint name="sea-edge" w={2560} h={700} above={58} />
        {/* deeper water under the footer */}
        <div className="absolute inset-x-0 bottom-0 h-[26%] bg-[#b9d5e3]/35" />
      </div>
      {/* dark theme: the painting dims to night so light text stays readable */}
      <div className="home-veil absolute inset-0" />
    </div>
  );
}

/* A full-width painted layer (never narrower than 1280px), centred.
   `above` lifts it so that share of its height sits over the layer before. */
function Paint({ name, w, h, above = 0, eager }: { name: string; w: number; h: number; above?: number; eager?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/paint/${name}.webp`}
      srcSet={`/paint/${name}-sm.webp ${w / 2}w, /paint/${name}.webp ${w}w`}
      sizes="max(100vw, 1280px)"
      width={w}
      height={h}
      alt=""
      draggable={false}
      fetchPriority={eager ? "high" : "low"}
      decoding="async"
      className="absolute left-1/2 top-0 h-auto max-w-none select-none"
      style={{ width: "max(100%, 1280px)", transform: `translate(-50%, -${above}%)` }}
    />
  );
}

/* Tree clusters standing at the page edges on wide screens. */
function Edge({ name, className }: { name: string; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/paint/${name}.webp`}
      srcSet={`/paint/${name}-sm.webp 500w, /paint/${name}.webp 1000w`}
      sizes="420px"
      width={1000}
      height={940}
      alt=""
      draggable={false}
      fetchPriority="low"
      decoding="async"
      className={`absolute hidden h-auto w-[min(26vw,420px)] select-none lg:block ${className}`}
    />
  );
}
