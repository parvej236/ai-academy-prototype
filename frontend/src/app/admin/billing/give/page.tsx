"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CircleCheck, Gift } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { fmtBDT, fmtDate } from "@/lib/data";
import { api, ApiError, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { AdminPlan } from "../page";

/* Give a plan: record a payment taken at the office (cash, bank, bKash…) or
   give complimentary access. Any current plan is replaced. */
const methods = [
  ["cash", "Cash"],
  ["bank", "Bank transfer"],
  ["bkash", "bKash"],
  ["nagad", "Nagad"],
  ["card", "Card"],
  ["complimentary", "Complimentary (free)"],
] as const;

export default function GivePlan() {
  const { toast } = useStore();
  const { t } = useT();
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [f, setF] = useState({ email: "", plan_id: "", months: "1", seats: "1", payment: "cash", amount: "", reference: "", note: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ customer: string; plan_name: string; current_period_end: string; user_id: string } | null>(null);

  useEffect(() => {
    api<AdminPlan[]>("/admin/plans")
      .then((p) => {
        setPlans(p);
        const first = p.find((x) => x.active);
        if (first) setF((v) => ({ ...v, plan_id: first.id, months: String(first.months || 1), amount: String(first.price) }));
      })
      .catch((e) => setErrs({ form: errorText(e) }));
  }, []);

  const plan = plans.find((p) => p.id === f.plan_id);
  const free = f.payment === "complimentary";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const pickPlan = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const p = plans.find((x) => x.id === e.target.value);
    setF({ ...f, plan_id: e.target.value, months: p ? String(p.months || 1) : f.months, amount: p ? String(p.price) : f.amount });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = t("Enter a valid email address.");
    if (!f.plan_id) er.plan_id = t("Pick a plan.");
    const months = Number(f.months);
    if (!(months >= 1 && months <= 36)) er.months = t("Between 1 and 36 months.");
    if (!free && !(Number(f.amount) > 0)) er.amount = t("Enter the amount received.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ customer: string; plan_name: string; current_period_end: string; user_id: string }>("/admin/subscriptions", {
        method: "POST",
        body: { email: f.email.trim(), plan_id: f.plan_id, months, seats: Number(f.seats) || 1, payment: f.payment, amount: free ? 0 : Number(f.amount), reference: f.reference.trim(), note: f.note.trim() },
      });
      setDone(r);
      toast(`${r.customer} ${t("now has")} ${t(r.plan_name)}`);
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields ?? {}).length ? { ...e.fields } : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Link href="/admin/billing?tab=subscriptions" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("Subscriptions")}
    </Link>
  );

  if (done)
    return (
      <>
        <PageHeader title="Plan given" actions={back} />
        <div className="max-w-xl rounded-lg border border-line bg-surface p-6">
          <p className="flex items-center gap-2 font-semibold">
            <CircleCheck size={20} className="text-mint" /> {done.customer} · {t(done.plan_name)}
          </p>
          <p className="mt-1 text-sm text-muted">
            {t("Active until")} {fmtDate(done.current_period_end)}. {t("They were told by notification, and the payment is in the Payments list.")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn btn-primary btn-sm !rounded-lg" onClick={() => (setDone(null), setF({ ...f, email: "", reference: "", note: "" }))}>
              <Gift size={14} /> {t("Give another")}
            </button>
            <Link href={`/admin/users/${done.user_id}`} className="btn btn-glass btn-sm !rounded-lg">
              {t("Open their account")}
            </Link>
          </div>
        </div>
      </>
    );

  return (
    <>
      <PageHeader title="Give a plan" sub="For a payment taken at the office, or free access. It replaces any plan they have now." actions={back} />
      <FormSheet
        onSubmit={submit}
        footer={
          <>
            <Link href="/admin/billing?tab=subscriptions" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg" disabled={busy}>
              <Gift size={15} /> {busy ? t("Saving…") : t("Give plan")}
            </button>
          </>
        }
      >
        {errs.form && <p className="rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-sm text-rose sm:col-span-2">{errs.form}</p>}
        <Field label="Account email" required error={errs.email} hint="They need an account first." wide>
          <input className={inputCls} type="email" value={f.email} onChange={set("email")} autoComplete="off" />
        </Field>
        <Field label="Plan" required error={errs.plan_id}>
          <select className={inputCls} value={f.plan_id} onChange={pickPlan}>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {t(p.name)} · {fmtBDT(p.price)} / {t(p.period)}
                {!p.active ? ` (${t("not on sale")})` : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Months" required error={errs.months}>
          <input className={`${inputCls} tnum`} type="number" min={1} max={36} value={f.months} onChange={set("months")} />
        </Field>
        {plan && plan.min_seats > 1 && (
          <Field label="Seats" hint={`${t("At least")} ${plan.min_seats}`}>
            <input className={`${inputCls} tnum`} type="number" min={plan.min_seats} max={500} value={f.seats} onChange={set("seats")} />
          </Field>
        )}
        <Field label="Paid by" required>
          <select className={inputCls} value={f.payment} onChange={set("payment")}>
            {methods.map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </select>
        </Field>
        {!free && (
          <>
            <Field label="Amount received (BDT)" required error={errs.amount}>
              <input className={`${inputCls} tnum`} type="number" min={1} value={f.amount} onChange={set("amount")} />
            </Field>
            <Field label="Reference" hint="Receipt, transaction or bank slip number.">
              <input className={inputCls} value={f.reference} onChange={set("reference")} maxLength={80} />
            </Field>
          </>
        )}
        <Field label="Note" hint="Optional. Kept in the audit log." wide>
          <textarea className="field !min-h-20 !rounded-lg !bg-surface py-2" value={f.note} onChange={set("note")} maxLength={300} />
        </Field>
        <RequiredNote />
      </FormSheet>
    </>
  );
}
