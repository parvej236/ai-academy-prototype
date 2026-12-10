"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, CircleCheck, Download, MapPin, ShieldCheck } from "lucide-react";
import { BookCover, QR, downloadQR, orderPath, useOrigin } from "@/components/books";
import { Badge, Empty, cx } from "@/components/ui";
import { fmtDateTime } from "@/lib/data";
import { isDigital, orderTone, stall, type OrderStatus } from "@/lib/books";
import { can, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const label: Record<OrderStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  ready: "Ready to collect",
  shipped: "With the courier",
  completed: "Completed",
  cancelled: "Cancelled",
};

/* Order receipt. The QR on it opens this page: the customer shows it at the
   counter, and staff signed in as admin can hand the books over from here. */
export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { bookOrders, books, user, setOrderStatus, toast, ready } = useStore();
  const { t, n, lang } = useT();
  const origin = useOrigin();
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?new=1 once
    setFresh(new URLSearchParams(window.location.search).get("new") === "1");
  }, []);

  if (!ready) return null;
  const o = bookOrders.find((x) => x.id === id);
  if (!o)
    return (
      <div className="mx-auto max-w-xl px-4 pt-14">
        <div className="glass">
          <Empty title="We couldn't find that order" body="Check the order number, or ask at the stall counter." action={<Link href="/books" className="btn btn-glass">{t("Back to the stall")}</Link>} />
        </div>
      </div>
    );

  const url = origin + orderPath(o.id);
  const isAdmin = can(user, "books");
  const tk = (v: number) => `৳${n(v.toLocaleString("en-IN"))}`;
  const steps: OrderStatus[] = o.delivery === "pickup" ? ["pending", "paid", "ready", "completed"] : ["paid", "shipped", "completed"];
  const at = steps.indexOf(o.status);
  const digitalOnly = o.items.every((i) => {
    const b = books.find((x) => x.id === i.bookId);
    return b && isDigital(b);
  });

  return (
    <div className="mx-auto max-w-5xl px-4 pt-10 sm:px-6 sm:pt-14">
      {fresh && (
        <div className="pop mb-6 flex items-center gap-3 rounded-2xl border border-mint/25 bg-mint/[0.07] p-4">
          <CircleCheck size={22} className="shrink-0 text-mint" />
          <p className="text-sm">
            <span className="font-semibold">{t("Order placed.")}</span>{" "}
            <span className="text-muted">
              {digitalOnly ? t("Your eBooks are ready to download.") : o.delivery === "pickup" ? t("Show the QR code below at the stall counter to collect your books.") : t("We'll text you when the courier picks it up.")}
            </span>
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-faint">{t("Book order")}</p>
          <h1 className="font-display tnum text-[1.8rem] font-semibold tracking-tight">{o.id}</h1>
          <p className="mt-1 text-sm text-muted">{fmtDateTime(o.at)}</p>
        </div>
        <Badge tone={orderTone[o.status]} dot>
          {t(label[o.status])}
        </Badge>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          {/* progress */}
          {o.status !== "cancelled" && (
            <ol className="glass grid p-5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }}>
              {steps.map((s, i) => (
                <li key={s} className="relative flex flex-col items-center text-center">
                  {i > 0 && <span className={cx("absolute right-1/2 top-3.5 h-0.5 w-full", i <= at ? "bg-accent" : "bg-line")} />}
                  <span className={cx("relative flex h-7 w-7 items-center justify-center rounded-full border-2", i <= at ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-faint")}>
                    {i <= at ? <Check size={14} strokeWidth={3} /> : <span className="tnum text-xs">{n(i + 1)}</span>}
                  </span>
                  <span className={cx("mt-2 text-xs leading-tight", i <= at ? "font-semibold" : "text-muted")}>{t(label[s])}</span>
                </li>
              ))}
            </ol>
          )}

          <ul className="glass divide-y divide-line">
            {o.items.map((i) => {
              const b = books.find((x) => x.id === i.bookId);
              return (
                <li key={i.bookId} className="flex items-center gap-4 p-4">
                  {b && <BookCover b={b} size="sm" className="w-12 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium leading-snug">{b ? (lang === "bn" ? b.titleBn : b.title) : i.bookId}</p>
                    <p className="tnum text-xs text-muted">
                      {n(i.qty)} × {tk(i.price)}
                    </p>
                  </div>
                  {b && isDigital(b) && o.status !== "pending" && o.status !== "cancelled" ? (
                    <button className="btn btn-glass btn-sm" onClick={() => toast(t("Download starts once the backend is connected."))}>
                      <Download size={14} /> PDF
                    </button>
                  ) : (
                    <span className="tnum font-semibold">{tk(i.qty * i.price)}</span>
                  )}
                </li>
              );
            })}
            <li className="tnum flex justify-between p-4 font-semibold">
              <span>{t("Total")}</span>
              <span>{tk(o.total)}</span>
            </li>
          </ul>

          <dl className="glass grid gap-x-6 p-5 text-sm sm:grid-cols-2">
            {(
              [
                ["Name", o.customer],
                ["Mobile number", o.phone],
                ["Payment", t(o.payment)],
                ["Delivery", o.delivery === "pickup" ? t("Collect from the stall") : `${t("Courier")}: ${o.address}`],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line py-2.5 last:border-0 sm:[&:nth-last-child(2)]:border-0">
                <dt className="text-faint">{t(k)}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <aside className="space-y-4">
          <div className="glass p-5 text-center">
            <QR value={url} label={`${t("QR code for order")} ${o.id}`} className="mx-auto w-48 rounded-xl border border-line p-2" />
            <p className="mt-3 font-semibold">{o.delivery === "pickup" ? t("Show this at the counter") : t("Your order code")}</p>
            <p className="mt-1 text-xs text-muted">{t("Save it or take a screenshot. Staff scan it to find your order.")}</p>
            <button className="btn btn-ghost btn-sm mt-2" onClick={() => downloadQR(url, o.id, "png")} disabled={!origin}>
              <Download size={14} /> {t("Save QR")}
            </button>
          </div>
          {o.delivery === "pickup" && (
            <p className="flex gap-2 px-1 text-xs text-muted">
              <MapPin size={14} className="mt-0.5 shrink-0 text-faint" />
              {t(stall.address)}. {t(stall.hours)}
            </p>
          )}

          {isAdmin && (
            <div className="glass p-5">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck size={16} className="text-accent-ink" /> {t("Stall staff")}
              </p>
              <label className="mt-3 block">
                <span className="label">{t("Order status")}</span>
                <select
                  className="field"
                  value={o.status}
                  onChange={(e) => {
                    setOrderStatus(o.id, e.target.value as OrderStatus);
                    toast(`${o.id}: ${t(label[e.target.value as OrderStatus])}`);
                  }}
                >
                  {(Object.keys(label) as OrderStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {t(label[s])}
                    </option>
                  ))}
                </select>
              </label>
              {o.status !== "completed" && o.status !== "cancelled" && (
                <button
                  className="btn btn-primary mt-3 w-full"
                  onClick={() => {
                    setOrderStatus(o.id, "completed");
                    toast(`${o.id}: ${t("handed over")}`);
                  }}
                >
                  {t("Mark handed over")}
                </button>
              )}
              <Link href="/admin/books/orders" className="mt-3 block text-center text-xs font-semibold text-accent-ink hover:underline">
                {t("All book orders")}
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
