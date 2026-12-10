"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Clock, MapPin, PackageCheck, QrCode, ScanLine, Search, ShoppingBag, Truck } from "lucide-react";
import { BookCard, StallArt } from "@/components/books";
import { Empty, Tabs } from "@/components/ui";
import { type DeptId } from "@/lib/data";
import { bookFormats, stall, type BookFormat } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

const sorts = ["Faculty picks", "Best selling", "Newest", "Price: low to high", "Price: high to low"] as const;

/* The book stall: faculty-written books sold at their own price, separate from
   the subscription. Anyone can buy, with or without an account. */
export default function BookStall() {
  const { departments } = useDepartments();
  const { t, n, lang } = useT();
  const { books, cart } = useStore();
  const [dept, setDept] = useState<DeptId | "all">("all");
  const [format, setFormat] = useState<BookFormat | "Any">("Any");
  const [sort, setSort] = useState<(typeof sorts)[number]>("Faculty picks");
  const [q, setQ] = useState("");
  const inCart = cart.reduce((s, c) => s + c.qty, 0);

  const list = useMemo(() => {
    const l = books
      .filter((b) => b.status === "published")
      .filter((b) => dept === "all" || b.department === dept)
      .filter((b) => format === "Any" || b.format === format)
      .filter((b) => (b.title + b.titleBn + b.author + b.category + b.isbn + b.sku).toLowerCase().includes(q.toLowerCase()));
    const by: Record<(typeof sorts)[number], (a: (typeof l)[number], b: (typeof l)[number]) => number> = {
      "Faculty picks": (a, b) => Number(!!b.featured) - Number(!!a.featured) || b.sold - a.sold,
      "Best selling": (a, b) => b.sold - a.sold,
      Newest: (a, b) => b.year - a.year,
      "Price: low to high": (a, b) => a.price - b.price,
      "Price: high to low": (a, b) => b.price - a.price,
    };
    return [...l].sort(by[sort]);
  }, [books, dept, format, sort, q]);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
      {/* intro */}
      <section className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr]">
        <div>
          <h1 className="font-display text-[2rem] font-semibold tracking-tight sm:text-[2.6rem]">{t("Book stall")}</h1>
          <p className="mt-3 max-w-xl text-muted">
            {t("Reference books, workbooks and case digests written by the academy's faculty. Books are sold at their own price and don't need a subscription. Order online and collect from the stall, or have them sent by courier.")}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/books/scan" className="btn btn-primary">
              <ScanLine size={17} /> {t("Scan a book's QR code")}
            </Link>
            <Link href="/books/cart" className="btn btn-glass">
              <ShoppingBag size={17} /> {t("Cart")}
              {inCart > 0 && <span className="tnum rounded-full bg-accent px-1.5 text-xs font-bold text-on-accent">{n(inCart)}</span>}
            </Link>
          </div>
          <ul className="mt-6 space-y-1.5 text-sm text-muted">
            <li className="flex items-center gap-2">
              <MapPin size={15} className="shrink-0 text-faint" /> {t(stall.address)}
            </li>
            <li className="flex items-center gap-2">
              <Clock size={15} className="shrink-0 text-faint" /> {t(stall.hours)}
            </li>
          </ul>
        </div>
        <div className="overflow-hidden rounded-[24px] border border-white shadow-[0_1px_2px_rgba(28, 25, 23,0.05),0_24px_60px_-34px_rgba(28, 25, 23,0.35)]">
          <StallArt className="block h-auto w-full" />
        </div>
      </section>

      {/* filters */}
      <Tabs
        className="mt-12"
        value={dept}
        onChange={setDept}
        tabs={[{ id: "all" as const, label: t("All departments") }, ...departments.map((d) => ({ id: d.id, label: lang === "bn" ? d.nameBn : d.name }))]}
      />
      <div className="glass mt-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1.8fr_1fr_1fr]">
        <label className="relative sm:col-span-2 lg:col-span-1">
          <span className="sr-only">{t("Search books")}</span>
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field !rounded-full pl-10" placeholder={t("Title, author, ISBN or code")} />
        </label>
        <select value={format} onChange={(e) => setFormat(e.target.value as BookFormat | "Any")} className="field !rounded-full" aria-label={t("Format")}>
          <option value="Any">{t("Any format")}</option>
          {bookFormats.map((f) => (
            <option key={f} value={f}>
              {t(f)}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as (typeof sorts)[number])} className="field !rounded-full" aria-label={t("Sort")}>
          {sorts.map((s) => (
            <option key={s} value={s}>
              {t(s)}
            </option>
          ))}
        </select>
      </div>

      <p className="tnum mt-5 text-sm text-muted">
        {n(list.length)} {list.length === 1 ? t("book") : t("books")}
      </p>
      {list.length === 0 ? (
        <div className="glass mt-4">
          <Empty
            title="No books match that search"
            body="Try a different title, or clear the filters."
            action={
              <button
                className="btn btn-glass"
                onClick={() => {
                  setQ("");
                  setDept("all");
                  setFormat("Any");
                }}
              >
                {t("Clear filters")}
              </button>
            }
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map((b) => (
            <BookCard key={b.id} b={b} />
          ))}
        </div>
      )}

      {/* how it works */}
      <section className="mt-16">
        <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{t("How the stall works")}</h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {[
            { icon: QrCode, h: "Scan any copy", p: "Every book on the shelf carries a QR code. Scan it with your phone camera to see the contents, price and whether it's in stock." },
            { icon: Truck, h: "Order your way", p: "Buy online and collect from the stall, or have it sent by courier anywhere in Bangladesh. eBooks download straight away." },
            { icon: PackageCheck, h: "Show your order QR", p: "Your order comes with its own QR code. Show it at the counter and the stall hands over your books." },
          ].map((s, i) => (
            <li key={s.h} className="glass p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent-ink">
                  <s.icon size={19} />
                </span>
                <span className="tnum text-xs font-semibold text-faint">
                  {lang === "bn" ? `ধাপ ${n(i + 1)}` : `Step ${i + 1}`}
                </span>
              </div>
              <h3 className="mt-3 font-semibold">{t(s.h)}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t(s.p)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
