"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { PageHeader, Switch } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { api, ApiError, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import type { AdminPlan } from "../../page";

/* Edit a plan: name, price, who it's for, the feature list and whether it's
   on sale. A new price applies to new purchases and renewals. */
export default function EditPlan() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useStore();
  const { t, n } = useT();
  const [plan, setPlan] = useState<AdminPlan | null>(null);
  const [f, setF] = useState({ name: "", price: "", for_who: "", features: "", min_seats: "1", active: true });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AdminPlan[]>("/admin/plans")
      .then((all) => {
        const p = all.find((x) => x.id === id);
        if (!p) return setErrs({ form: t("This plan doesn't exist.") });
        setPlan(p);
        setF({ name: p.name, price: String(p.price), for_who: p.for_who, features: p.features.join("\n"), min_seats: String(p.min_seats), active: p.active });
      })
      .catch((e) => setErrs({ form: errorText(e) }));
  }, [id, t]);

  const set = (k: "name" | "price" | "for_who" | "features" | "min_seats") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = t("Enter a name.");
    if (f.price === "" || !(Number(f.price) >= 0)) er.price = t("Enter a price (0 or more).");
    const features = f.features.split("\n").map((x) => x.trim()).filter(Boolean);
    if (features.length > 20) er.features = t("At most 20 lines.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api(`/admin/plans/${id}`, { method: "PUT", body: { name: f.name.trim(), price: Number(f.price), for_who: f.for_who.trim(), features, min_seats: Number(f.min_seats) || 1, active: f.active } });
      toast(t("Plan saved"));
      router.push("/admin/billing?tab=plans");
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields ?? {}).length ? { ...e.fields } : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={plan ? `${t("Edit")} ${t(plan.name)}` : "Edit plan"}
        sub={plan ? `${n(plan.subscribers)} ${t("active subscribers. A new price applies to new purchases and renewals; current plans run to their end date unchanged.")}` : undefined}
        actions={
          <Link href="/admin/billing?tab=plans" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
            <ArrowLeft size={15} /> {t("Plans")}
          </Link>
        }
      />
      {!plan && !errs.form && <p className="py-10 text-center text-sm text-muted">{t("Loading…")}</p>}
      {(plan || errs.form) && (
        <FormSheet
          onSubmit={submit}
          footer={
            <>
              <Link href="/admin/billing?tab=plans" className="btn btn-ghost !rounded-lg">
                {t("Cancel")}
              </Link>
              <button className="btn btn-primary !rounded-lg" disabled={busy || !plan}>
                <Save size={15} /> {busy ? t("Saving…") : t("Save plan")}
              </button>
            </>
          }
        >
          {errs.form && <p className="rounded-lg border border-rose/25 bg-rose/[0.06] px-3 py-2 text-sm text-rose sm:col-span-2">{errs.form}</p>}
          <Field label="Name" required error={errs.name}>
            <input className={inputCls} value={f.name} onChange={set("name")} maxLength={60} />
          </Field>
          <Field label={plan ? `${t("Price (BDT)")} / ${t(plan.period)}` : "Price (BDT)"} required error={errs.price}>
            <input className={`${inputCls} tnum`} type="number" min={0} value={f.price} onChange={set("price")} />
          </Field>
          <Field label="Who it's for" hint="One short line shown on the pricing page." wide>
            <input className={inputCls} value={f.for_who} onChange={set("for_who")} maxLength={200} />
          </Field>
          <Field label="What's included" hint="One feature per line, up to 20." error={errs.features} wide>
            <textarea className="field !min-h-36 !rounded-lg !bg-surface py-2" value={f.features} onChange={set("features")} />
          </Field>
          <Field label="Minimum seats" hint="More than 1 for team plans.">
            <input className={`${inputCls} tnum`} type="number" min={1} max={500} value={f.min_seats} onChange={set("min_seats")} />
          </Field>
          <div className="flex items-end pb-2">
            <Switch on={f.active} onChange={(v) => setF({ ...f, active: v })} label={t("On sale")} />
          </div>
          <RequiredNote />
        </FormSheet>
      )}
    </>
  );
}
