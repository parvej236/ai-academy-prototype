"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, BookMarked, Check, Lock } from "lucide-react";
import { Modal, cx } from "@/components/ui";
import { fmtBDT, plans, type PlanId } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { errorText } from "@/lib/api";

const methods = ["bKash", "Nagad", "Card (SSLCommerz)", "Bank transfer"];

/* Plan cards and checkout, used on /pricing and as the gate inside the
   workspace for accounts that haven't picked a plan yet. `inline` is the
   popup version (course pages): a compact list, checkout in the same panel,
   and `onDone` once the plan is active. */
export function PlanPicker({ after, inline = false, onDone }: { after?: string; inline?: boolean; onDone?: () => void }) {
  const { user, subscribe, toast } = useStore();
  const { t, n } = useT();
  const router = useRouter();
  const [checkout, setCheckout] = useState<PlanId | null>(null);
  const [method, setMethod] = useState(methods[0]);
  const [seats, setSeats] = useState(5);
  const [paying, setPaying] = useState(false);
  const plan = plans.find((p) => p.id === checkout);
  const total = plan ? (plan.id === "firm" ? plan.price * seats : plan.price) : 0;
  const tk = (v: number) => `৳${n(v.toLocaleString("en-IN"))}`;

  const choose = (id: PlanId) => {
    if (!user) return router.push(`/signup?next=/pricing`);
    setCheckout(id);
  };

  const pay = async () => {
    setPaying(true);
    try {
      await subscribe(checkout as "monthly" | "professional" | "firm", method, plan?.id === "firm" ? seats : 1);
      setCheckout(null);
      toast(`${t(plan!.name)} ${t("plan is active. Payment received:")} ${fmtBDT(total)}`);
      onDone?.();
      if (after) router.push(after);
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setPaying(false);
    }
  };

  const payPanel = (
    <>
      {plan && (
          <div className="space-y-5">
            {plan.id === "firm" && (
              <div>
                <label className="label" htmlFor="seats">
                  {t("Seats")}
                </label>
                <input id="seats" type="number" min={5} value={seats} onChange={(e) => setSeats(Math.max(5, +e.target.value))} className="field tnum" />
                <p className="mt-1 text-xs text-faint">{t("Minimum 5 seats.")}</p>
              </div>
            )}
            <fieldset>
              <legend className="label">{t("Payment method")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {methods.map((m) => (
                  <button
                    key={m}
                    onClick={() => setMethod(m)}
                    className={cx("rounded-xl border px-3 py-3 text-left text-sm", method === m ? "border-accent/50 bg-accent/10" : "border-line bg-tint/[0.035] hover:bg-tint/5")}
                  >
                    {t(m)}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="glass-inset space-y-2 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">
                  {t(plan.name)}
                  {plan.id === "firm" && ` × ${n(seats)} ${t("seats")}`}
                </span>
                <span className="tnum">{tk(total)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-2 font-semibold">
                <span>{t("Due today")}</span>
                <span className="tnum">{tk(total)}</span>
              </div>
            </div>
            <button onClick={pay} disabled={paying} className="btn btn-primary btn-lg w-full">
              {paying ? t("Processing payment…") : `${t("Pay")} ${tk(total)} ${t("with")} ${t(method)}`}
            </button>
            <p className="text-center text-xs text-faint">{t("Demo checkout. No money is taken.")}</p>
          </div>
        )}
    </>
  );

  if (inline)
    return checkout && plan ? (
      <div>
        <button type="button" onClick={() => !paying && setCheckout(null)} className="mb-4 inline-flex items-center gap-1 text-sm text-faint hover:text-text">
          <ArrowLeft size={14} /> {t("Other plans")}
        </button>
        <p className="mb-4 font-semibold">
          {t("Subscribe to")} {t(plan.name)}
        </p>
        {payPanel}
      </div>
    ) : (
      <ul className="space-y-3">
        {plans.map((p) => {
          const hl = p.id === "professional";
          return (
            <li key={p.id} className={cx("rounded-xl border p-4", hl ? "border-accent/50 bg-accent/[0.05]" : "border-line")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold">
                    {t(p.name)}
                    {hl && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[0.7rem] font-semibold text-accent-ink">{t("Most chosen")}</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">{t(p.for)}</p>
                </div>
                <p className="shrink-0 text-right">
                  <span className="tnum font-display text-xl font-semibold">{tk(p.price)}</span>
                  <span className="ml-1 text-xs text-faint">/ {t(p.period)}</span>
                </p>
              </div>
              <ul className="mt-3 grid gap-1.5 text-xs text-muted sm:grid-cols-2">
                {p.features.slice(0, 4).map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check size={13} className="mt-0.5 shrink-0 text-accent-ink" />
                    {t(f)}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => choose(p.id)} disabled={user?.plan === p.id} className={cx("btn mt-4 w-full", hl ? "btn-primary" : "btn-glass")}>
                {user?.plan === p.id ? t("Your current plan") : `${t("Choose")} ${t(p.name)}`}
              </button>
            </li>
          );
        })}
      </ul>
    );

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const hl = p.id === "professional";
          const current = user?.plan === p.id;
          return (
            <div key={p.id} className={cx(hl ? "glass-strong edge-lit" : "glass", "flex flex-col p-6 sm:p-7")}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{t(p.name)}</h2>
                {hl && <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent-ink">{t("Most chosen")}</span>}
              </div>
              <p className="mt-2 text-sm text-muted">{t(p.for)}</p>
              <p className="mt-6">
                <span className="tnum font-display text-[2.2rem] font-semibold">{tk(p.price)}</span>
                <span className="ml-1 text-sm text-faint">/ {t(p.period)}</span>
              </p>
              <ul className="mt-6 flex-1 space-y-3 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-3">
                    <Check size={16} className="mt-0.5 shrink-0 text-accent-ink" />
                    {t(f)}
                  </li>
                ))}
              </ul>
              <button disabled={current} onClick={() => choose(p.id)} className={cx("btn btn-lg mt-8 w-full", hl ? "btn-primary" : "btn-glass")}>
                {current ? t("Your current plan") : p.id === "firm" ? t("Set up a firm workspace") : `${t("Choose")} ${t(p.name)}`}
              </button>
            </div>
          );
        })}
      </div>

      <Link href="/books" className="glass lift mt-4 flex items-center gap-4 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber">
          <BookMarked size={19} />
        </span>
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-semibold">{t("Only after books?")}</span>
          <span className="block text-muted">{t("The book stall doesn't need a plan. Every book is sold at its own price.")}</span>
        </span>
        <span className="hidden text-sm font-semibold text-accent-ink sm:block">{t("Visit the stall")}</span>
      </Link>

      <Modal open={!!checkout} onClose={() => !paying && setCheckout(null)} title={`${t("Subscribe to")} ${plan ? t(plan.name) : ""}`}>
        {payPanel}
      </Modal>
    </>
  );
}

/* Shown inside the workspace until the account has a plan. */
export function PlanGate() {
  const { user } = useStore();
  const { t } = useT();
  const first = user?.name.split(" ")[0] ?? "";
  return (
    <div className="mx-auto max-w-6xl">
      <ol className="flex flex-wrap items-center gap-2 text-xs">
        {["Account", "Verify", "Choose a plan"].map((x, i) => (
          <li key={x} className="flex items-center gap-2">
            {i > 0 && <span className={cx("h-px w-6", i <= 2 ? "bg-accent" : "bg-line")} />}
            <span className={cx("flex h-5 w-5 items-center justify-center rounded-full text-[0.65rem] font-bold", i < 2 ? "bg-accent text-on-accent" : "border-2 border-accent text-accent-ink")}>{i < 2 ? <Check size={11} strokeWidth={3} /> : 3}</span>
            <span className={i === 2 ? "font-semibold" : "text-faint"}>{t(x)}</span>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex items-start gap-4">
        <span className="mt-1 hidden h-11 w-11 shrink-0 rotate-45 items-center justify-center rounded-xl border border-accent/40 bg-accent/15 sm:flex">
          <Lock size={17} className="-rotate-45 text-accent-ink" />
        </span>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-[1.7rem]">
            {t("Welcome")}, {first}. {t("Choose a plan to open the academy.")}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            {t("Courses, the practical lab, exams, live classes and the community all come with a plan. You can change or cancel it any time.")}
          </p>
        </div>
      </div>
      <div className="mt-8">
        <PlanPicker />
      </div>
    </div>
  );
}
