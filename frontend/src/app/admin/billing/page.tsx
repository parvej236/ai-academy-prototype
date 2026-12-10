"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, CalendarPlus, CircleSlash, Clock, Gift, Pencil, Play, TrendingDown, Undo2, Wallet } from "lucide-react";
import { BarChart } from "@/components/charts";
import { Badge, Modal } from "@/components/ui";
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
  headerBtn,
} from "@/components/admin-list";
import { PageHeader } from "@/components/ui";
import { fmtBDT, fmtDate } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { Page } from "@/lib/admin-users";

/* Admin → Subscriptions and billing. Figures, payments and subscriptions
   come from the API; refunds, office payments, extensions and price changes
   are saved and logged. */

type Stats = {
  active_subscriptions: number;
  revenue_month: number;
  revenue_last_month: number;
  pending_payments: number;
  refunded_month: number;
  cancelled_30d: number;
  churn_percent: number;
  revenue_by_month: { month: string; amount: number }[];
  by_plan: { plan_id: string; name: string; active: number }[];
};
type Payment = { id: string; reference: string; amount: number; method: string; status: string; kind: string; what: string; user_id: string | null; customer: string; email: string | null; created_at: string };
type Sub = { id: string; user_id: string; customer: string; email: string; plan_id: string; plan_name: string; status: string; seats: number; started_at: string; current_period_end: string; live: boolean };
export type AdminPlan = { id: string; name: string; price: number; period: string; months: number; for_who: string; features: string[]; min_seats: number; active: boolean; position: number; subscribers: number };

const payTone = { paid: "mint", failed: "rose", refunded: "neutral", pending: "amber" } as const;
const payName = { paid: "Paid", failed: "Failed", refunded: "Refunded", pending: "Pending" } as const;
const subTone = { active: "mint", cancelled: "amber", expired: "neutral" } as const;
const subName = { active: "Active", cancelled: "Cancelled, runs to end", expired: "Ended" } as const;
const month = (m: string) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "short" });
const short = (n: number) => (n >= 1_000_000 ? `৳${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `৳${Math.round(n / 1000)}k` : `৳${n}`);

export default function Billing() {
  const { t, n } = useT();
  const [tab, setTab] = useState<"payments" | "subscriptions" | "plans">("payments");
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");

  const loadStats = useCallback(() => {
    api<Stats>("/admin/billing/stats")
      .then(setStats)
      .catch((e) => setErr(errorText(e, "Couldn't load billing figures.")));
  }, []);

  useEffect(() => {
    loadStats();
    const q = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?tab= once on mount
    if (q === "subscriptions" || q === "plans") setTab(q);
  }, [loadStats]);

  const change = stats && stats.revenue_last_month ? Math.round(((stats.revenue_month - stats.revenue_last_month) / stats.revenue_last_month) * 100) : null;

  return (
    <>
      <PageHeader
        title="Subscriptions and billing"
        sub="Plans, payments and refunds. Record a payment taken at the office, or give someone a plan, from Give a plan."
        actions={
          <Link href="/admin/billing/give" className={headerBtn}>
            <Gift size={15} /> {t("Give a plan")}
          </Link>
        }
      />

      {err && <p className="mb-4 rounded-lg border border-rose/25 bg-rose/[0.06] px-4 py-3 text-sm text-rose">{err}</p>}

      <StatStrip
        items={[
          { label: "Revenue this month", value: stats ? fmtBDT(stats.revenue_month) : "—", icon: Wallet, note: change === null ? "" : `${change >= 0 ? "+" : ""}${n(change)}%`, tone: change !== null && change < 0 ? "rose" : "mint" },
          { label: "Active plans", value: stats ? n(stats.active_subscriptions) : "—", icon: BadgeCheck },
          { label: "Waiting for payment", value: stats ? n(stats.pending_payments) : "—", icon: Clock, tone: "amber", note: stats?.pending_payments ? t("check bank transfers") : "" },
          { label: "Cancelled, last 30 days", value: stats ? n(stats.cancelled_30d) : "—", icon: TrendingDown, note: stats ? `${n(stats.churn_percent)}% ${t("churn")}` : "", tone: "amber" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "payments", label: "Payments" },
          { id: "subscriptions", label: "Subscriptions", count: stats?.active_subscriptions },
          { id: "plans", label: "Plans and prices", count: stats?.by_plan.length },
        ]}
      />

      {tab === "payments" && (
        <div className="grid gap-4 2xl:grid-cols-3">
          <div className="min-w-0 2xl:col-span-2">
            <Payments onChange={loadStats} />
          </div>
          <div className="grid content-start gap-4 md:grid-cols-2 2xl:grid-cols-1">
            <Section title="Revenue" meta="Paid, by month (BDT)">
              <div className="p-4">{stats && <BarChart data={stats.revenue_by_month.map((r) => ({ x: month(r.month), y: r.amount }))} label={t("Revenue")} fmt={short} />}</div>
            </Section>
            <Section title="Active plans by type">
              <ul className="divide-y divide-line">
                {stats?.by_plan.map((p) => (
                  <li key={p.plan_id} className="flex items-center justify-between px-4 py-2.5 text-sm sm:px-5">
                    {t(p.name)}
                    <span className="tnum font-semibold">{n(p.active)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </div>
      )}
      {tab === "subscriptions" && <Subscriptions onChange={loadStats} />}
      {tab === "plans" && <Plans />}

    </>
  );
}

/* ---------- payments ---------- */
function Payments({ onChange }: { onChange: () => void }) {
  const { toast } = useStore();
  const { t } = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [kind, setKind] = useState("");
  const [methods, setMethods] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<Page<Payment> | null>(null);
  const [err, setErr] = useState("");
  const [refund, setRefund] = useState<Payment | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr("");
      setData(await api<Page<Payment>>("/admin/payments", { query: { q, status, method, kind, page, size } }));
    } catch (e) {
      setErr(errorText(e, "Couldn't load payments."));
    }
  }, [q, status, method, kind, page, size]);

  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);
  useEffect(() => {
    api<string[]>("/admin/payments/methods").then(setMethods).catch(() => {});
  }, []);

  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  const markPaid = async (p: Payment) => {
    try {
      await api(`/admin/payments/${p.id}/mark-paid`, { method: "POST" });
      toast(t("Marked as received"));
      load();
      onChange();
    } catch (e) {
      toast(errorText(e), "err");
    }
  };
  const action = (p: Payment, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    if (p.status === "paid" && p.amount > 0) return <A icon={Undo2} label="Refund" danger onClick={() => (setReason(""), setRefund(p))} />;
    if (p.status === "pending" || p.status === "failed") return <A icon={BadgeCheck} label="Mark received" onClick={() => markPaid(p)} />;
    return null;
  };

  return (
    <div className="min-w-0">
      <FilterBar cols="lg:grid-cols-[1.4fr_repeat(3,1fr)]">
        <SearchField label="Search payments" placeholder="Name, email, reference or order" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any status" value={status} onChange={reset(setStatus)} options={Object.entries(payName)} />
        <FilterSelect any="Any method" value={method} onChange={reset(setMethod)} options={methods.map((m) => [m, m] as const)} />
        <FilterSelect any="Plans and books" value={kind} onChange={reset(setKind)} options={[["subscription", "Plans only"], ["book", "Books only"]]} />
      </FilterBar>
      {err && <p className="mb-3 text-sm text-rose">{err}</p>}
      <ListPanel>
        <MobileList isEmpty={!!data && data.items.length === 0} empty="No payments match those filters.">
          {data?.items.map((p) => {
            const a = action(p, true);
            return (
              <li key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.customer}</p>
                    <p className="tnum text-xs text-faint">
                      {p.reference} · {fmtDate(p.created_at)}
                    </p>
                  </div>
                  <span className="tnum font-semibold">{fmtBDT(p.amount)}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <Badge tone={payTone[p.status as keyof typeof payTone]} dot>
                    {t(payName[p.status as keyof typeof payName] ?? p.status)}
                  </Badge>
                  {t(p.what)} · {p.method}
                </div>
                {a && <div className="mt-3 grid">{a}</div>}
              </li>
            );
          })}
          {!data && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th className="w-px whitespace-nowrap">{t("Date")}</th>
              <th className="!pl-6">{t("Customer")}</th>
              <th className="!pl-6">{t("For")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Amount")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap">
                  <span className="block">{fmtDate(p.created_at)}</span>
                  <span className="tnum block text-xs text-faint">{p.reference}</span>
                </td>
                <td className="!pl-6">
                  <span className="block font-medium">{p.customer}</span>
                  <span className="block text-xs text-faint">{p.email ?? t("No account")}</span>
                </td>
                <td className="!pl-6">
                  <span className="block">{t(p.what)}</span>
                  <span className="block text-xs text-faint">{p.method}</span>
                </td>
                <td className="tnum whitespace-nowrap !pl-6 text-right">{fmtBDT(p.amount)}</td>
                <td className="!pl-6">
                  <Badge tone={payTone[p.status as keyof typeof payTone]} dot>
                    {t(payName[p.status as keyof typeof payName] ?? p.status)}
                  </Badge>
                </td>
                <td className="whitespace-nowrap text-right">{action(p)}</td>
              </tr>
            ))}
            {data && data.items.length === 0 && <EmptyRow cols={6} text="No payments match those filters." />}
            {!data && !err && <EmptyRow cols={6} text="Loading…" />}
          </tbody>
        </TableBox>
        {data && <Pager total={data.total} page={page} size={size} none="No payments" onPage={setPage} onSize={(v) => (setSize(v), setPage(1))} />}
      </ListPanel>

      <Modal open={!!refund} onClose={() => !busy && setRefund(null)} title={t("Refund this payment?")}>
        {refund && (
          <div>
            <p className="font-semibold">
              {refund.customer} · <span className="tnum">{fmtBDT(refund.amount)}</span>
            </p>
            <p className="tnum mt-1 text-sm text-muted">
              {refund.reference} · {t(refund.what)} · {refund.method}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {refund.kind === "subscription" ? t("Their plan ends now, because the money that paid for it goes back. They're told by notification.") : t("The payment is marked refunded. Return the money the way it was paid.")}
            </p>
            <div className="mt-4">
              <Field label="Reason" hint="Optional. Kept in the audit log.">
                <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
              </Field>
            </div>
            <ConfirmButtons
              confirm="Refund"
              icon={Undo2}
              busy={busy}
              onCancel={() => setRefund(null)}
              onConfirm={async () => {
                setBusy(true);
                try {
                  await api(`/admin/payments/${refund.id}/refund`, { method: "POST", body: { reason } });
                  toast(`${t("Refunded")} ${fmtBDT(refund.amount)}`, "warn");
                  setRefund(null);
                  load();
                  onChange();
                } catch (e) {
                  toast(errorText(e), "err");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------- subscriptions ---------- */
function Subscriptions({ onChange }: { onChange: () => void }) {
  const { toast } = useStore();
  const { t } = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [plan, setPlan] = useState("");
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<Page<Sub> | null>(null);
  const [err, setErr] = useState("");
  const [act, setAct] = useState<{ s: Sub; action: "extend" | "cancel" | "resume" | "end_now" } | null>(null);
  const [days, setDays] = useState("30");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr("");
      setData(await api<Page<Sub>>("/admin/subscriptions", { query: { q, status, plan, page, size } }));
    } catch (e) {
      setErr(errorText(e, "Couldn't load subscriptions."));
    }
  }, [q, status, plan, page, size]);
  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);
  useEffect(() => {
    api<AdminPlan[]>("/admin/plans").then(setPlans).catch(() => {});
  }, []);

  const reset = (set: (v: string) => void) => (v: string) => (set(v), setPage(1));
  const actions = (s: Sub, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    if (!s.live) return null;
    return (
      <>
        <A icon={CalendarPlus} label="Extend" onClick={() => (setDays("30"), setAct({ s, action: "extend" }))} />
        {s.status === "active" && <A icon={CircleSlash} label="Cancel" danger onClick={() => setAct({ s, action: "cancel" })} />}
        {s.status === "cancelled" && <A icon={Play} label="Resume" onClick={() => setAct({ s, action: "resume" })} />}
      </>
    );
  };
  const words = {
    extend: ["Extend this plan", "Add days to the end date. Nothing is charged."],
    cancel: ["Cancel this plan?", "It won't renew. They keep access until the end date and are told by notification."],
    resume: ["Resume this plan?", "It goes back to renewing as normal."],
    end_now: ["End this plan now?", "They lose access at once. Refund the payment separately if needed."],
  } as const;

  return (
    <>
      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
        <SearchField label="Search subscriptions" placeholder="Name, email or mobile" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any status" value={status} onChange={reset(setStatus)} options={Object.entries(subName)} />
        <FilterSelect any="Any plan" value={plan} onChange={reset(setPlan)} options={plans.map((p) => [p.id, p.name] as const)} />
      </FilterBar>
      {err && <p className="mb-3 text-sm text-rose">{err}</p>}
      <ListPanel>
        <MobileList isEmpty={!!data && data.items.length === 0} empty="No subscriptions match those filters.">
          {data?.items.map((s) => (
            <li key={s.id} className="p-4">
              <p className="font-semibold">{s.customer}</p>
              <p className="truncate text-xs text-faint">{s.email}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                <Badge tone={subTone[s.status as keyof typeof subTone]} dot>
                  {t(subName[s.status as keyof typeof subName])}
                </Badge>
                {t(s.plan_name)} · {t("until")} {fmtDate(s.current_period_end)}
              </div>
              {s.live && <div className="mt-3 grid grid-cols-2 gap-2">{actions(s, true)}</div>}
            </li>
          ))}
          {!data && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Subscriber")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Plan")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Started")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Ends")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/admin/users/${s.user_id}`} className="block font-medium hover:text-accent-ink hover:underline">
                    {s.customer}
                  </Link>
                  <span className="block text-xs text-faint">{s.email}</span>
                </td>
                <td className="whitespace-nowrap !pl-6">
                  {t(s.plan_name)}
                  {s.seats > 1 && <span className="text-xs text-faint"> · {s.seats} {t("seats")}</span>}
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(s.started_at)}</td>
                <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(s.current_period_end)}</td>
                <td className="whitespace-nowrap !pl-6">
                  <Badge tone={subTone[s.status as keyof typeof subTone]} dot>
                    {t(subName[s.status as keyof typeof subName])}
                  </Badge>
                </td>
                <td className="whitespace-nowrap text-right">
                  <span className="inline-flex gap-1">{actions(s)}</span>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && <EmptyRow cols={6} text="No subscriptions match those filters." />}
            {!data && !err && <EmptyRow cols={6} text="Loading…" />}
          </tbody>
        </TableBox>
        {data && <Pager total={data.total} page={page} size={size} none="No subscriptions" onPage={setPage} onSize={(v) => (setSize(v), setPage(1))} />}
      </ListPanel>

      <Modal open={!!act} onClose={() => !busy && setAct(null)} title={act ? t(words[act.action][0]) : ""}>
        {act && (
          <div>
            <p className="font-semibold">
              {act.s.customer} · {t(act.s.plan_name)}
            </p>
            <p className="mt-1 text-sm text-muted">
              {t("Ends")} {fmtDate(act.s.current_period_end)}
            </p>
            <p className="mt-3 text-sm text-muted">{t(words[act.action][1])}</p>
            {act.action === "extend" && (
              <div className="mt-4 max-w-[200px]">
                <Field label="Days to add" required>
                  <input className={`${inputCls} tnum`} type="number" min={1} max={1095} value={days} onChange={(e) => setDays(e.target.value)} />
                </Field>
              </div>
            )}
            {act.action === "cancel" && (
              <button className="mt-3 text-xs text-rose hover:underline" onClick={() => setAct({ ...act, action: "end_now" })}>
                {t("End it now instead")}
              </button>
            )}
            <ConfirmButtons
              confirm={act.action === "extend" ? "Extend" : act.action === "resume" ? "Resume" : act.action === "end_now" ? "End now" : "Cancel plan"}
              cancel="Back"
              busy={busy}
              disabled={act.action === "extend" && !(Number(days) >= 1)}
              onCancel={() => setAct(null)}
              onConfirm={async () => {
                setBusy(true);
                try {
                  await api(`/admin/subscriptions/${act.s.id}`, { method: "POST", body: { action: act.action, days: Number(days) || 30 } });
                  toast(t("Saved"));
                  setAct(null);
                  load();
                  onChange();
                } catch (e) {
                  toast(errorText(e), "err");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------- plans ---------- */
function Plans() {
  const { t, n } = useT();
  const [plans, setPlans] = useState<AdminPlan[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api<AdminPlan[]>("/admin/plans")
      .then(setPlans)
      .catch((e) => setErr(errorText(e)));
  }, []);
  if (err) return <p className="text-sm text-rose">{err}</p>;
  if (!plans) return <p className="py-10 text-center text-sm text-muted">{t("Loading…")}</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {plans.map((p) => (
        <section key={p.id} className="flex flex-col rounded-lg border border-line bg-surface">
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div>
              <h2 className="flex items-center gap-2 font-semibold">
                {t(p.name)}
                {!p.active && <Badge>{t("Not on sale")}</Badge>}
              </h2>
              <p className="text-xs text-faint">{t(p.for_who)}</p>
            </div>
            <span className="tnum whitespace-nowrap text-right font-semibold">
              {fmtBDT(p.price)}
              <span className="block text-xs font-normal text-faint">/ {t(p.period)}</span>
            </span>
          </header>
          <ul className="flex-1 space-y-1.5 px-4 py-3 text-sm text-muted sm:px-5">
            {p.features.map((f) => (
              <li key={f} className="flex gap-2">
                <BadgeCheck size={14} className="mt-0.5 shrink-0 text-faint" />
                {t(f)}
              </li>
            ))}
            {!p.features.length && <li className="text-faint">{t("No features listed")}</li>}
          </ul>
          <footer className="flex items-center justify-between gap-2 border-t border-line bg-surface-2 px-4 py-2.5 sm:px-5">
            <span className="text-xs text-faint">
              {n(p.subscribers)} {t(p.subscribers === 1 ? "active subscriber" : "active subscribers")}
            </span>
            <Link href={`/admin/billing/plans/${p.id}`} className="btn btn-glass btn-sm !rounded-lg">
              <Pencil size={14} /> {t("Edit")}
            </Link>
          </footer>
        </section>
      ))}
    </div>
  );
}
