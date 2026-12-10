"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Minus, Plus, Store, Trash2, Truck } from "lucide-react";
import { BookCover } from "@/components/books";
import { Empty, cx } from "@/components/ui";
import { COURIER_FEE, isDigital, payments, stall, type Delivery, type Payment } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Cart and checkout in one screen. No account or plan needed: books are
   sold on their own. A logged-in user gets their details filled in. */
export default function Cart() {
  const { cart, books, setCartQty, placeOrder, user, toast, ready } = useStore();
  const { t, n, lang } = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [delivery, setDelivery] = useState<Delivery>("pickup");
  const [address, setAddress] = useState("");
  const [payment, setPayment] = useState<Payment>("Cash at the stall");
  const [busy, setBusy] = useState(false);

  const lines = cart.flatMap((c) => {
    const b = books.find((x) => x.id === c.bookId);
    return b ? [{ b, qty: c.qty }] : [];
  });
  const allDigital = lines.length > 0 && lines.every((l) => isDigital(l.b));
  const mode: Delivery = allDigital ? "pickup" : delivery;
  const subtotal = lines.reduce((s, l) => s + l.b.price * l.qty, 0);
  const fee = mode === "courier" ? COURIER_FEE : 0;
  const saved = lines.reduce((s, l) => s + (l.b.mrp - l.b.price) * l.qty, 0);
  const payOpts = payments.filter((p) => !(p === "Cash at the stall" && (mode === "courier" || allDigital)));
  const pay = payOpts.includes(payment) ? payment : payOpts[0];
  const tk = (v: number) => `৳${n(v.toLocaleString("en-IN"))}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = name || user?.name || "";
    if (nm.trim().length < 2) return toast(t("Add your name for the order."), "warn");
    if (phone.replace(/\D/g, "").length < 11) return toast(t("Add an 11-digit mobile number."), "warn");
    if (mode === "courier" && address.trim().length < 8) return toast(t("Add the delivery address."), "warn");
    setBusy(true);
    const id = placeOrder({ customer: nm, phone, delivery: mode, address: mode === "courier" ? address : undefined, payment: pay });
    router.push(`/books/order/${id}?new=1`);
  };

  if (!ready) return null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <nav className="text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/books" className="hover:text-text">
          {t("Book stall")}
        </Link>{" "}
        / {t("Cart")}
      </nav>
      <h1 className="font-display mt-3 text-[1.8rem] font-semibold tracking-tight sm:text-[2.2rem]">{t("Your cart")}</h1>

      {lines.length === 0 ? (
        <div className="glass mt-6">
          <Empty
            title="Your cart is empty"
            body="Browse the stall, or scan a book's QR code to add it."
            action={
              <Link href="/books" className="btn btn-primary">
                {t("Browse books")}
              </Link>
            }
          />
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            {/* items */}
            <ul className="glass divide-y divide-line">
              {lines.map(({ b, qty }) => {
                const max = isDigital(b) ? 5 : b.stock;
                return (
                  <li key={b.id} className="flex gap-4 p-4">
                    <Link href={`/books/${b.id}`} className="w-14 shrink-0 sm:w-16">
                      <BookCover b={b} size="sm" />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link href={`/books/${b.id}`} className="font-semibold leading-snug hover:underline">
                            {lang === "bn" ? b.titleBn : b.title}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted">
                            {b.author}, {t(b.format)}
                          </p>
                        </div>
                        <span className="tnum shrink-0 font-semibold">{tk(b.price * qty)}</span>
                      </div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                        <div className="flex h-9 items-center rounded-full border border-line bg-surface">
                          <button type="button" className="flex h-9 w-9 items-center justify-center text-muted hover:text-text" onClick={() => setCartQty(b.id, qty - 1)} aria-label={t("Fewer")}>
                            <Minus size={14} />
                          </button>
                          <span className="tnum w-7 text-center text-sm font-semibold">{n(qty)}</span>
                          <button type="button" className="flex h-9 w-9 items-center justify-center text-muted hover:text-text disabled:opacity-40" disabled={qty >= max} onClick={() => setCartQty(b.id, qty + 1)} aria-label={t("More")}>
                            <Plus size={14} />
                          </button>
                        </div>
                        <button type="button" className="btn btn-ghost btn-sm !px-2 hover:!text-rose" onClick={() => setCartQty(b.id, 0)} aria-label={`${t("Remove")} ${b.title}`}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* delivery */}
            {!allDigital && (
              <fieldset className="glass p-5">
                <legend className="sr-only">{t("Delivery")}</legend>
                <p className="font-semibold">{t("How do you want them?")}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["pickup", Store, "Collect from the stall", `${t("Free")}. ${t(stall.hours)}`],
                      ["courier", Truck, "Courier to my address", `${tk(COURIER_FEE)}, ${t("2 to 4 days anywhere in Bangladesh")}`],
                    ] as const
                  ).map(([id, Icon, h, sub]) => (
                    <label key={id} className={cx("flex cursor-pointer gap-3 rounded-2xl border p-4 transition-colors", delivery === id ? "border-accent bg-accent/[0.05]" : "border-line bg-surface hover:border-accent/30")}>
                      <input type="radio" name="delivery" className="sr-only" checked={delivery === id} onChange={() => setDelivery(id)} />
                      <Icon size={19} className={delivery === id ? "text-accent-ink" : "text-faint"} />
                      <span>
                        <span className="block text-sm font-semibold">{t(h)}</span>
                        <span className="mt-0.5 block text-xs text-muted">{sub}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {delivery === "pickup" && <p className="mt-3 text-xs text-muted">{t(stall.address)}</p>}
              </fieldset>
            )}

            {/* contact */}
            <fieldset className="glass grid gap-4 p-5 sm:grid-cols-2">
              <legend className="sr-only">{t("Your details")}</legend>
              <p className="font-semibold sm:col-span-2">
                {t("Your details")}
                {!user && (
                  <span className="ml-2 text-xs font-normal text-muted">
                    {t("No account needed.")}{" "}
                    <Link href="/login?next=/books/cart" className="font-semibold text-accent-ink hover:underline">
                      {t("Log in")}
                    </Link>
                  </span>
                )}
              </p>
              <label>
                <span className="label">{t("Name")}</span>
                <input className="field" value={name || user?.name || ""} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <label>
                <span className="label">{t("Mobile number")}</span>
                <input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="01XXX-XXXXXX" />
              </label>
              {mode === "courier" && (
                <label className="sm:col-span-2">
                  <span className="label">{t("Delivery address")}</span>
                  <textarea className="field min-h-20 py-2.5" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
                </label>
              )}
            </fieldset>
          </div>

          {/* summary */}
          <aside className="glass h-fit p-5 lg:sticky lg:top-24">
            <p className="font-semibold">{t("Payment")}</p>
            <div className="mt-3 space-y-2">
              {payOpts.map((p) => (
                  <label key={p} className={cx("flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm", pay === p ? "border-accent bg-accent/[0.05] font-semibold" : "border-line bg-surface")}>
                    <input type="radio" name="payment" checked={pay === p} onChange={() => setPayment(p)} className="accent-[var(--accent)]" />
                    {t(p)}
                  </label>
                ))}
            </div>
            <dl className="tnum mt-5 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{t("Books")}</dt>
                <dd>{tk(subtotal)}</dd>
              </div>
              {saved > 0 && (
                <div className="flex justify-between text-mint">
                  <dt>{t("You save")}</dt>
                  <dd>{tk(saved)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">{t("Delivery")}</dt>
                <dd>{fee ? tk(fee) : t("Free")}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
                <dt>{t("Total")}</dt>
                <dd>{tk(subtotal + fee)}</dd>
              </div>
            </dl>
            <button className="btn btn-primary mt-5 w-full" disabled={busy}>
              {t("Place order")}
            </button>
            <p className="mt-3 text-center text-xs text-faint">{t("Books are sold separately from the subscription.")}</p>
          </aside>
        </form>
      )}
    </div>
  );
}
