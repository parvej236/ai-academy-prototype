"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { ShoppingBag, Star } from "lucide-react";
import { CategoryGlyph } from "@/components/illustrations";
import { Badge, cx } from "@/components/ui";
import { getDepartment } from "@/lib/data";
import { LOW_STOCK, isDigital, type Book } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* ---------- links that QR codes carry ---------- */
export function useOrigin() {
  const [o, setO] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- origin only exists in the browser
  useEffect(() => setO(window.location.origin), []);
  return o;
}
export const bookPath = (b: Pick<Book, "id">) => `/books/${b.id}?src=qr`;
export const orderPath = (id: string) => `/books/order/${id}`;

/* ---------- QR code (SVG, crisp at any print size) ---------- */
export function QR({ value, className, label }: { value: string; className?: string; label: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    if (!value) return;
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#141210", light: "#ffffff" } }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div role="img" aria-label={label} className={cx("aspect-square bg-surface [&>svg]:block [&>svg]:h-full [&>svg]:w-full", !svg && "animate-pulse rounded-lg bg-tint/[0.06]", className)} dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
  );
}

export async function downloadQR(value: string, name: string, kind: "png" | "svg") {
  const opts = { margin: 2, errorCorrectionLevel: "M" as const, color: { dark: "#141210", light: "#ffffff" } };
  const href = kind === "png" ? await QRCode.toDataURL(value, { ...opts, width: 1024 }) : URL.createObjectURL(new Blob([await QRCode.toString(value, { ...opts, type: "svg" })], { type: "image/svg+xml" }));
  const a = document.createElement("a");
  a.href = href;
  a.download = `${name}-qr.${kind}`;
  a.click();
  if (kind === "svg") setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/* ---------- generated book cover: no stock imagery ---------- */
export function BookCover({ b, className, size = "md" }: { b: Book; className?: string; size?: "sm" | "md" | "lg" }) {
  const title = b.language === "Bangla" ? b.titleBn : b.title;
  return (
    <div
      className={cx("on-dark relative aspect-[3/4] overflow-hidden rounded-r-[10px] rounded-l-[4px] shadow-[0_1px_2px_rgba(28, 25, 23,0.12),0_14px_28px_-16px_rgba(28, 25, 23,0.55)]", className)}
      style={{ background: `hsl(${b.hue} 42% 24%)` }}
      aria-hidden
    >
      {/* spine and its crease */}
      <span className="absolute inset-y-0 left-0 w-[7%] bg-black/25" />
      <span className="absolute inset-y-0 left-[7%] w-px bg-white/15" />
      {size !== "sm" && <span className="absolute inset-x-[16%] top-[9%] h-px bg-white/30" />}
      {size === "sm" ? (
        /* thumbnails are too small for type: show the subject glyph only */
        <CategoryGlyph category={b.category} className="absolute left-[56%] top-1/2 h-[34%] w-auto -translate-x-1/2 -translate-y-1/2 opacity-85" />
      ) : (
        <>
          <div className="absolute inset-x-[16%] top-[13%] pr-2">
            <p className={cx("font-display font-semibold leading-[1.15] text-white", size === "lg" ? "text-[1.45rem]" : "line-clamp-4 text-[0.95rem]")}>{title}</p>
            <p className={cx("mt-2 text-white/70", size === "lg" ? "text-sm" : "text-[0.66rem]")}>{b.author}</p>
          </div>
          <CategoryGlyph category={b.category} className="absolute bottom-[9%] left-[16%] h-[18%] w-auto opacity-80" />
        </>
      )}
      {size !== "sm" && <span className={cx("absolute bottom-[9%] right-[8%] font-semibold uppercase tracking-[0.12em] text-white/50", size === "lg" ? "text-[0.62rem]" : "text-[0.5rem]")}>{b.edition}</span>}
    </div>
  );
}

/* ---------- price, with the cover price struck when discounted ---------- */
export function Price({ b, className }: { b: Book; className?: string }) {
  const { n } = useT();
  return (
    <span className={cx("tnum flex items-baseline gap-1.5", className)}>
      <span className="font-semibold text-text">৳{n(b.price.toLocaleString("en-IN"))}</span>
      {b.mrp > b.price && <span className="text-xs text-faint line-through">৳{n(b.mrp.toLocaleString("en-IN"))}</span>}
    </span>
  );
}

export function StockBadge({ b }: { b: Book }) {
  const { t, n } = useT();
  if (isDigital(b)) return <Badge tone="cyan">{t("Instant download")}</Badge>;
  if (b.stock === 0) return <Badge tone="rose">{t("Out of stock")}</Badge>;
  if (b.stock <= LOW_STOCK) return <Badge tone="amber">{n(b.stock)} {t("left")}</Badge>;
  return <Badge tone="mint">{t("In stock")}</Badge>;
}

export const canBuy = (b: Book) => b.status === "published" && (isDigital(b) || b.stock > 0);

/* ---------- card for the stall grid ---------- */
export function BookCard({ b }: { b: Book }) {
  const { t, n, lang } = useT();
  const { addToCart, toast } = useStore();
  const d = getDepartment(b.department)!;
  return (
    <article className="glass lift group relative flex flex-col p-4">
      <Link href={`/books/${b.id}`} className="block rounded-xl bg-tint/[0.035] px-[18%] py-5 transition-colors duration-200 group-hover:bg-tint/[0.06]">
        <BookCover b={b} />
        <span className="sr-only">{b.title}</span>
      </Link>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Badge tone="accent">{lang === "bn" ? d.nameBn : d.name}</Badge>
        <Badge>{t(b.format)}</Badge>
      </div>
      <h3 className="mt-2.5 font-semibold leading-snug">
        <Link href={`/books/${b.id}`} className="after:absolute after:inset-0 after:content-['']">
          {lang === "bn" ? b.titleBn : b.title}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-muted">{b.author}</p>
      <div className="mt-2 flex items-center gap-2 text-xs text-faint">
        {b.rating > 0 && (
          <span className="tnum flex items-center gap-1 text-muted">
            <Star size={12} className="fill-amber text-amber" /> {n(b.rating)}
          </span>
        )}
        <span>
          {n(b.pages)} {t("pages")}
        </span>
        <span>{t(b.language)}</span>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <div className="min-w-0">
          <Price b={b} />
          <div className="mt-1">
            <StockBadge b={b} />
          </div>
        </div>
        <button
          className="btn btn-glass btn-sm relative z-[1] shrink-0 !px-3"
          disabled={!canBuy(b)}
          onClick={() => {
            addToCart(b.id);
            toast(`${t("Added to cart")}: ${lang === "bn" ? b.titleBn : b.title}`);
          }}
          aria-label={`${t("Add to cart")}: ${b.title}`}
        >
          <ShoppingBag size={15} /> <span className="hidden sm:inline">{t("Add")}</span>
        </button>
      </div>
    </article>
  );
}

/* ---------- small cart link for headers ---------- */
export function CartLink({ className }: { className?: string }) {
  const { cart, ready } = useStore();
  const { t, n } = useT();
  const count = cart.reduce((s, c) => s + c.qty, 0);
  if (!ready || count === 0) return null;
  return (
    <Link href="/books/cart" className={cx("btn btn-ghost btn-sm relative !px-2.5", className)} aria-label={`${t("Cart")}, ${count}`}>
      <ShoppingBag size={18} />
      <span className="tnum absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[0.62rem] font-bold text-on-accent">{n(count)}</span>
    </Link>
  );
}

/* ---------- the stall: shelves of spines and a QR stand on the counter ---------- */
export function StallArt({ className }: { className?: string }) {
  const spines: [number, number, number, string][] = [];
  const palette = ["#0b93ab", "#f26b1d", "#9a3412", "#0b7a52", "#f2a93b", "#1c1917", "#5fb8c8", "#f7a46e", "#c4284a", "#5aae8c"];
  [70, 150].forEach((y, row) => {
    let x = 46;
    let i = row * 3;
    while (x < 330) {
      const w = 12 + ((i * 7) % 4) * 3;
      const h = 52 + ((i * 5) % 3) * 6;
      spines.push([x, y + (64 - h), w, palette[i % palette.length]]);
      x += w + 3;
      i++;
    }
  });
  return (
    <svg viewBox="0 0 480 320" className={className} aria-hidden>
      <rect width="480" height="320" fill="#eef1fb" />
      <rect x="380" y="30" width="30" height="30" rx="7" transform="rotate(45 395 45)" fill="#ffffff" />
      <rect x="430" y="80" width="12" height="12" rx="3" transform="rotate(45 436 86)" fill="#9a3412" opacity=".4" />
      {/* shelving */}
      <rect x="34" y="40" width="310" height="200" rx="6" fill="#ffffff" stroke="#e5dfd7" strokeWidth="2" />
      {[134, 214].map((y) => (
        <rect key={y} x="34" y={y} width="310" height="8" fill="#e5dfd7" />
      ))}
      {spines.map(([x, y, w, c], k) => (
        <g key={k}>
          <rect x={x} y={y} width={w} height={134 - y + (y > 134 ? 80 : 0)} rx="2" fill={c} />
          <rect x={x + 3} y={y + 8} width={w - 6} height="3" rx="1" fill="#fff" opacity=".45" />
        </g>
      ))}
      {/* counter */}
      <rect x="0" y="240" width="480" height="80" fill="#1c1917" />
      <rect x="0" y="240" width="480" height="10" fill="#f26b1d" />
      {/* a book lying on the counter */}
      <rect x="70" y="222" width="96" height="18" rx="3" fill="#0b93ab" />
      <rect x="70" y="228" width="96" height="4" fill="#ffffff" opacity=".5" />
      {/* QR stand */}
      <path d="M372 240 L384 196 H440 L452 240 Z" fill="#e5dfd7" />
      <rect x="360" y="96" width="104" height="112" rx="10" fill="#ffffff" stroke="#e5dfd7" strokeWidth="2" />
      <g fill="#141210">
        <rect x="376" y="110" width="22" height="22" rx="3" />
        <rect x="426" y="110" width="22" height="22" rx="3" />
        <rect x="376" y="160" width="22" height="22" rx="3" />
        {[
          [406, 112], [414, 120], [406, 128], [406, 142], [418, 142], [430, 142], [442, 150], [414, 152], [426, 160], [438, 168], [406, 164], [418, 172], [430, 178], [442, 182], [410, 182],
        ].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="7" height="7" rx="1.5" />
        ))}
      </g>
      <g fill="#ffffff">
        <rect x="381" y="115" width="12" height="12" rx="2" />
        <rect x="431" y="115" width="12" height="12" rx="2" />
        <rect x="381" y="165" width="12" height="12" rx="2" />
      </g>
      <g fill="#141210">
        <rect x="384" y="118" width="6" height="6" rx="1" />
        <rect x="434" y="118" width="6" height="6" rx="1" />
        <rect x="384" y="168" width="6" height="6" rx="1" />
      </g>
      <rect x="378" y="194" width="68" height="6" rx="3" fill="#f26b1d" />
    </svg>
  );
}
