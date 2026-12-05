"use client";

import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";

/* Plain form building blocks for the admin user pages: one bordered sheet
   with the fields in a simple two-column grid. */

export function FormSheet({ children, footer, onSubmit, className = "max-w-3xl" }: { children: ReactNode; footer: ReactNode; onSubmit: (e: React.FormEvent) => void; className?: string }) {
  return (
    <form onSubmit={onSubmit} noValidate className={`${className} rounded-lg border border-line bg-white`}>
      <div className="grid gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-6">{children}</div>
      <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-line bg-[#faf9f7] px-4 py-3 sm:px-6 sm:py-4">{footer}</div>
    </form>
  );
}

export function Field({ label, error, hint, wide, required, children }: { label: string; error?: string; hint?: string; wide?: boolean; required?: boolean; children: ReactNode }) {
  const { t } = useT();
  return (
    <label className={wide ? "block sm:col-span-2" : "block"}>
      <span className="mb-1.5 block text-[0.8rem] font-medium text-text">
        {t(label)}
        {required && (
          <span className="ml-0.5 text-rose" aria-hidden>
            *
          </span>
        )}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-rose">{error}</span> : hint && <span className="mt-1 block text-xs text-faint">{t(hint)}</span>}
    </label>
  );
}

/* a "* Required" note for the top of a form */
export function RequiredNote() {
  const { t } = useT();
  return (
    <p className="text-xs text-faint sm:col-span-2">
      <span className="text-rose">*</span> {t("Required")}
    </p>
  );
}

/* inputs and selects share one quiet style */
export const inputCls = "field !h-10 !rounded-lg !bg-white";
