"use client";

import { PlanPicker } from "@/components/plan-picker";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export default function Pricing() {
  const { user } = useStore();
  const { t } = useT();
  return (
    <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <div className="max-w-2xl">
        <h1 className="font-display text-[2rem] font-semibold sm:text-[2.6rem]">{t("Plans")}</h1>
        <p className="mt-3 text-muted">
          {t("AI Academy is a paid platform. Every plan includes all published courses. Live classes, mentors and certificates start at Professional. Books from the stall are sold separately at their own price.")}
        </p>
      </div>

      <div className="mt-10">
        <PlanPicker after={user?.role === "student" ? "/app" : undefined} />
      </div>

      <section className="glass mt-12 grid gap-8 p-7 md:grid-cols-3">
        {[
          ["Can I cancel?", "Yes. Your access continues to the end of the paid period. Monthly plans don't renew if you cancel before the renewal date."],
          ["Who writes the courses?", "Curriculum is authored and owned by the academy's subject experts. The AI generates questions and simulations from that material, not the syllabus itself."],
          ["Do I need a plan to buy books?", "No. Books at the stall are sold at their own price to anyone, with or without an account or a plan."],
        ].map(([q, a]) => (
          <div key={q}>
            <h3 className="font-semibold">{t(q)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(a)}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
