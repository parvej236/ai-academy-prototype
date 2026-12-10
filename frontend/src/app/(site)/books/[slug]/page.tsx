"use client";

import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, Download, MapPin, Minus, Plus, ScanLine, ShoppingBag, Star, X } from "lucide-react";
import { BookCard, BookCover, Price, QR, StockBadge, bookPath, canBuy, downloadQR, useOrigin } from "@/components/books";
import { Badge } from "@/components/ui";
import { getCourse, getDepartment } from "@/lib/data";
import { isDigital, stall } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export default function BookDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { books, ready, addToCart, toast } = useStore();
  const { t, n, lang } = useT();
  const router = useRouter();
  const origin = useOrigin();
  const [qty, setQty] = useState(1);
  const [scanned, setScanned] = useState(false);
  const b = books.find((x) => x.id === slug);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?src=qr once, without a Suspense boundary
    setScanned(new URLSearchParams(window.location.search).get("src") === "qr");
  }, []);

  if (!b) {
    if (ready) notFound();
    return null;
  }
  if (b.status !== "published" && ready) notFound();

  const d = getDepartment(b.department)!;
  const course = b.course ? getCourse(b.course) : undefined;
  const title = lang === "bn" ? b.titleBn : b.title;
  const more = books.filter((x) => x.department === b.department && x.id !== b.id && x.status === "published").slice(0, 4);
  const max = isDigital(b) ? 5 : Math.max(1, b.stock);
  const url = origin + bookPath(b);

  const add = (go: boolean) => {
    addToCart(b.id, qty);
    if (go) return router.push("/books/cart");
    toast(`${t("Added to cart")}: ${title}`);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-10">
      {scanned && (
        <div className="pop mb-6 flex items-start gap-3 rounded-2xl border border-cyan/25 bg-cyan/[0.07] p-4 text-sm">
          <ScanLine size={18} className="mt-0.5 shrink-0 text-cyan" />
          <p className="flex-1">
            <span className="font-semibold">{t("You scanned this copy at the stall.")}</span>{" "}
            <span className="text-muted">{t("Buy it here and collect it at the counter, or pick it up and pay there.")}</span>
          </p>
          <button className="text-faint hover:text-text" onClick={() => setScanned(false)} aria-label={t("Close")}>
            <X size={16} />
          </button>
        </div>
      )}

      <nav className="text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/books" className="hover:text-text">
          {t("Book stall")}
        </Link>{" "}
        / <span>{lang === "bn" ? d.nameBn : d.name}</span>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr] lg:gap-12">
        {/* cover + QR */}
        <div className="space-y-4">
          <div className="glass flex justify-center px-10 py-10 sm:px-16">
            <BookCover b={b} size="lg" className="w-full max-w-[260px]" />
          </div>
          <div className="glass flex items-center gap-4 p-4">
            <QR value={url} label={`${t("QR code for")} ${b.title}`} className="w-28 shrink-0 rounded-lg border border-line p-1.5" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold">{t("This book's QR code")}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{t("The same code is printed on every copy at the stall. Scan it to open this page.")}</p>
              <p className="tnum mt-2 text-xs text-faint">{b.sku}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button className="btn btn-ghost btn-sm !h-8 !px-2 !text-xs" onClick={() => downloadQR(url, b.id, "png")} disabled={!origin}>
                  <Download size={13} /> PNG
                </button>
                <button className="btn btn-ghost btn-sm !h-8 !px-2 !text-xs" onClick={() => downloadQR(url, b.id, "svg")} disabled={!origin}>
                  <Download size={13} /> SVG
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* details */}
        <div className="min-w-0">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="accent">{lang === "bn" ? d.nameBn : d.name}</Badge>
            <Badge>{t(b.category)}</Badge>
            <Badge>{t(b.format)}</Badge>
          </div>
          <h1 className="font-display mt-3 text-[1.8rem] font-semibold leading-tight tracking-tight sm:text-[2.3rem]">{title}</h1>
          <p className="mt-1 text-sm text-faint">{lang === "bn" ? b.title : b.titleBn}</p>
          <p className="mt-3 text-muted">
            {t("by")} <span className="font-medium text-text">{b.author}</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {b.rating > 0 && (
              <span className="tnum flex items-center gap-1">
                <Star size={14} className="fill-amber text-amber" /> {n(b.rating)}
              </span>
            )}
            <span className="tnum">
              {n(b.sold.toLocaleString("en-IN"))} {t("sold")}
            </span>
            <span>
              {t(b.edition)}, {n(b.year)}
            </span>
          </div>

          {/* buy box */}
          <div className="glass mt-6 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Price b={b} className="text-2xl [&>span:first-child]:text-[1.6rem]" />
              <StockBadge b={b} />
            </div>
            <p className="mt-1 text-xs text-faint">{t("Sold at its own price. No subscription needed.")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="flex h-10 items-center rounded-full border border-line bg-surface">
                <button className="flex h-10 w-10 items-center justify-center text-muted hover:text-text disabled:opacity-40" onClick={() => setQty(Math.max(1, qty - 1))} disabled={qty <= 1} aria-label={t("Fewer")}>
                  <Minus size={15} />
                </button>
                <span className="tnum w-8 text-center text-sm font-semibold" aria-live="polite">
                  {n(qty)}
                </span>
                <button className="flex h-10 w-10 items-center justify-center text-muted hover:text-text disabled:opacity-40" onClick={() => setQty(Math.min(max, qty + 1))} disabled={qty >= max} aria-label={t("More")}>
                  <Plus size={15} />
                </button>
              </div>
              <button className="btn btn-glass" disabled={!canBuy(b)} onClick={() => add(false)}>
                <ShoppingBag size={16} /> {t("Add to cart")}
              </button>
              <button className="btn btn-primary" disabled={!canBuy(b)} onClick={() => add(true)}>
                {t("Buy now")}
              </button>
            </div>
            {!isDigital(b) && (
              <p className="mt-4 flex items-center gap-2 text-xs text-muted">
                <MapPin size={14} className="shrink-0 text-faint" /> {t("At the stall")}: {t(b.shelf)}, {t(stall.address)}
              </p>
            )}
          </div>

          <h2 className="mt-8 font-semibold">{t("About this book")}</h2>
          <p className="mt-2 leading-relaxed text-muted">{b.summary}</p>

          <h2 className="mt-7 font-semibold">{t("Contents")}</h2>
          <ol className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {b.contents.map((c, i) => (
              <li key={c} className="flex gap-3 border-b border-line py-2.5 text-sm">
                <span className="tnum w-5 shrink-0 text-faint">{n(i + 1)}</span>
                {c}
              </li>
            ))}
          </ol>

          <h2 className="mt-7 font-semibold">{t("Details")}</h2>
          <dl className="mt-2 grid gap-x-6 text-sm sm:grid-cols-2">
            {(
              [
                ["Format", t(b.format)],
                ["Language", t(b.language)],
                ["Pages", n(b.pages)],
                ["Edition", `${t(b.edition)}, ${n(b.year)}`],
                ["ISBN", b.isbn],
                ["Publisher", t(b.publisher)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line py-2.5">
                <dt className="text-faint">{t(k)}</dt>
                <dd className="tnum text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>

          {course && (
            <Link href={`/courses/${course.slug}`} className="glass lift mt-7 flex items-center gap-4 p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                <BookOpen size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-faint">{t("Goes with the course")}</span>
                <span className="block truncate font-semibold">{course.title}</span>
              </span>
              <span className="text-sm font-semibold text-accent-ink">{t("View course")}</span>
            </Link>
          )}
        </div>
      </div>

      {more.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display text-xl font-semibold tracking-tight">
            {t("More from")} {lang === "bn" ? d.nameBn : d.name}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {more.map((x) => (
              <BookCard key={x.id} b={x} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
