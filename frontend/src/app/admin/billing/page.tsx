"use client";

import { useState } from "react";
import { BadgeCheck, CircleDollarSign, RefreshCw, RotateCcw, TrendingDown, TriangleAlert, Undo2, Wallet } from "lucide-react";
import { BarChart } from "@/components/charts";
import { Badge, Modal, PageHeader } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  ListTabs,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  Section,
  StatStrip,
  TableBox,
  usePaging,
} from "@/components/admin-list";
import { fmtBDT, fmtDate, payments as seedPay, plans as seedPlans, revenueByMonth } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Payment = (typeof seedPay)[number];
const payTone = { paid: "mint", failed: "rose", refunded: "neutral", pending: "amber" } as const;
const payName = { paid: "Paid", failed: "Failed", refunded: "Refunded", pending: "Pending" } as const;

export default function Billing() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"payments" | "plans">("payments");
  const [plans, setPlans] = useState(seedPlans.map((p) => ({ ...p, draft: String(p.price) })));
  const [pays, setPays] = useState<Payment[]>(seedPay);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [refund, setRefund] = useState<Payment | null>(null);

  const methods = [...new Set(pays.map((p) => p.method))].sort();
  const rows = pays.filter((p) => (!q.trim() || `${p.id} ${p.who}`.toLowerCase().includes(q.trim().toLowerCase())) && (!status || p.status === status) && (!method || p.method === method));
  const paging = usePaging(rows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const setPay = (p: Payment, s: Payment["status"], msg: string) => {
    setPays(pays.map((x) => (x.id === p.id ? { ...x, status: s } : x)));
    toast(msg, s === "refunded" ? "warn" : "ok");
  };

  // the one action that fits the payment's state
  const action = (p: Payment, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    if (p.status === "paid") return <A icon={Undo2} label="Refund" danger onClick={() => setRefund(p)} />;
    if (p.status === "failed") return <A icon={RefreshCw} label="Retry" onClick={() => setPay(p, "paid", t("Retry succeeded"))} />;
    if (p.status === "pending") return <A icon={BadgeCheck} label="Mark received" onClick={() => setPay(p, "paid", t("Bank transfer marked as received"))} />;
    return null;
  };

  return (
    <>
      <PageHeader title="Subscriptions and billing" sub="Plans, payments and refunds. Access to the academy, including live classes, requires an active subscription." />

      <StatStrip
        items={[
          { label: "Monthly recurring revenue", value: "৳12.6M", icon: Wallet, note: "+22%" },
          { label: "Active subscriptions", value: n("14,820"), icon: BadgeCheck },
          { label: "Failed payments", value: n(41), icon: TriangleAlert, note: t("auto-retry 24 h"), tone: "amber" },
          { label: "Monthly churn", value: `${n("3.2")}%`, icon: TrendingDown, note: "−0.4" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "payments", label: "Payments", count: pays.length },
          { id: "plans", label: "Plans and prices", count: plans.length },
        ]}
      />

      {tab === "payments" ? (
        <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
          <div className="min-w-0">
            <FilterBar cols="lg:grid-cols-[1.4fr_repeat(2,1fr)]">
              <SearchField label="Search payments" placeholder="Payment or customer" value={q} onChange={reset(setQ)} />
              <FilterSelect any="Any status" value={status} onChange={reset(setStatus)} options={Object.entries(payName)} />
              <FilterSelect any="Any method" value={method} onChange={reset(setMethod)} options={methods.map((m) => [m, m] as const)} />
            </FilterBar>
            <ListPanel>
              <MobileList isEmpty={rows.length === 0} empty="No payments match those filters.">
                {paging.rows.map((p) => {
                  const a = action(p, true);
                  return (
                    <li key={p.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{p.who}</p>
                          <p className="tnum text-xs text-faint">
                            {p.id} · {fmtDate(p.date)}
                          </p>
                        </div>
                        <span className="tnum font-semibold">{fmtBDT(p.amount)}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                        <Badge tone={payTone[p.status as keyof typeof payTone]} dot>
                          {t(payName[p.status as keyof typeof payName])}
                        </Badge>
                        {t(p.plan)} · {p.method}
                      </div>
                      {a && <div className="mt-3 grid">{a}</div>}
                    </li>
                  );
                })}
              </MobileList>
              <TableBox>
                <thead>
                  <tr>
                    <th className="w-px whitespace-nowrap">{t("Payment")}</th>
                    <th className="!pl-6">{t("Customer")}</th>
                    <th className="w-px whitespace-nowrap !pl-6">{t("Plan")}</th>
                    <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Amount")}</th>
                    <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                    <th className="w-px whitespace-nowrap text-right">
                      <span className="sr-only">{t("Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paging.rows.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">
                        <span className="tnum block font-medium">{p.id}</span>
                        <span className="block text-xs text-faint">{fmtDate(p.date)}</span>
                      </td>
                      <td className="!pl-6">
                        <span className="block">{p.who}</span>
                        <span className="block text-xs text-faint">{p.method}</span>
                      </td>
                      <td className="whitespace-nowrap !pl-6 text-muted">{t(p.plan)}</td>
                      <td className="tnum whitespace-nowrap !pl-6 text-right">{fmtBDT(p.amount)}</td>
                      <td className="!pl-6">
                        <Badge tone={payTone[p.status as keyof typeof payTone]} dot>
                          {t(payName[p.status as keyof typeof payName])}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap text-right">{action(p)}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && <EmptyRow cols={6} text="No payments match those filters." />}
                </tbody>
              </TableBox>
              <Pager {...paging.pager} none="No payments" />
            </ListPanel>
          </div>
          <Section title="Revenue" meta="BDT millions, by month" className="h-fit">
            <div className="p-4">
              <BarChart data={revenueByMonth.map((r) => ({ x: r.m, y: r.v }))} label={t("Revenue")} fmt={(v) => `৳${v}M`} />
            </div>
          </Section>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {plans.map((p, i) => {
            const changed = Number(p.draft) !== p.price;
            return (
              <section key={p.id} className="glass relative flex flex-col overflow-hidden !rounded-none">
                <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
                  <h2 className="font-semibold">{t(p.name)}</h2>
                  <span className="tnum text-sm text-muted">
                    {fmtBDT(p.price)} / {t(p.period)}
                  </span>
                </div>
                <div className="flex-1 p-4 sm:p-5">
                  <Field label={`${t("Price")} (BDT ${t("per")} ${t(p.period)})`}>
                    <input type="number" min={0} className={`${inputCls} tnum`} value={p.draft} onChange={(e) => setPlans(plans.map((x, j) => (j === i ? { ...x, draft: e.target.value } : x)))} />
                  </Field>
                  <p className="mb-1.5 mt-4 text-[0.8rem] font-medium">{t("Includes")}</p>
                  <ul className="space-y-1.5 text-sm text-muted">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2">
                        <CircleDollarSign size={14} className="mt-0.5 shrink-0 text-faint" />
                        {t(f)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex justify-end gap-2 border-t border-line bg-[#faf9f7] px-4 py-3 sm:px-5">
                  <button className="btn btn-ghost btn-sm !rounded-lg" disabled={!changed} onClick={() => setPlans(plans.map((x, j) => (j === i ? { ...x, draft: String(x.price) } : x)))}>
                    <RotateCcw size={14} /> {t("Reset")}
                  </button>
                  <button
                    className="btn btn-primary btn-sm !rounded-lg"
                    disabled={!changed || !(Number(p.draft) > 0)}
                    onClick={() => {
                      setPlans(plans.map((x, j) => (j === i ? { ...x, price: Number(x.draft) } : x)));
                      toast(`${t(p.name)} ${t("price set to")} ${fmtBDT(Number(p.draft))}. ${t("Applies to new and renewing subscriptions.")}`);
                    }}
                  >
                    {t("Save price")}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal open={!!refund} onClose={() => setRefund(null)} title={t("Refund this payment?")}>
        {refund && (
          <div>
            <p className="font-semibold">
              {refund.who} · <span className="tnum">{fmtBDT(refund.amount)}</span>
            </p>
            <p className="tnum mt-1 text-sm text-muted">
              {refund.id} · {t(refund.plan)} · {refund.method}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("The money goes back the way it was paid. Their subscription ends at the end of the current period.")}</p>
            <ConfirmButtons
              confirm="Refund"
              icon={Undo2}
              onCancel={() => setRefund(null)}
              onConfirm={() => {
                setPay(refund, "refunded", `${t("Refund of")} ${fmtBDT(refund.amount)} ${t("started")}`);
                setRefund(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
