"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";

/* Building blocks shared by the admin list pages (Users, Mentors and tutors,
   Community, Certificates) so they all look and behave the same:
   header button, compact stats strip, filter row, flat table panel with a
   card list on phones, row actions and pagination underneath. */

/* the main header action ("Add user", "New group"…) */
export const headerBtn = "btn btn-primary !h-9 !gap-1.5 !rounded-lg !px-3.5 !text-[0.84rem]";
/* filter selects */
export const filterCls = "field !rounded-lg";

const statCols = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" } as const;

export type Stat = { label: string; value: ReactNode; icon: LucideIcon; note?: string; tone?: "mint" | "amber" | "rose" };

/* one line per figure, so the list sits high on the page */
export function StatStrip({ items }: { items: Stat[] }) {
  const { t } = useT();
  return (
    <div className={cx("glass mb-4 grid grid-cols-2 divide-line overflow-hidden !rounded-2xl lg:divide-x", statCols[items.length as 2 | 3 | 4] ?? "lg:grid-cols-4")}>
      {items.map(({ label, value, icon: Icon, note, tone = "mint" }) => (
        <div key={label} className="flex items-center gap-3 px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent-ink">
            <Icon size={15} />
          </span>
          <span className="min-w-0">
            <span className="flex items-baseline gap-2">
              <span className="tnum font-display text-lg font-bold leading-none">{value}</span>
              {note && <span className={cx("tnum hidden truncate text-[0.7rem] font-semibold sm:inline", { mint: "text-mint", amber: "text-amber", rose: "text-rose" }[tone])}>{note}</span>}
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted">{t(label)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* Tabs for switching between lists on one page: a flat underline bar */
export function ListTabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const { t, n } = useT();
  return (
    // the base line is an inset shadow (not a border) so the active underline can sit on it without overflowing the scroll box
    <div role="tablist" className="thin-scroll mb-4 flex gap-5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--line)]">
      {tabs.map((tab) => {
        const on = tab.id === value;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.id)}
            className={cx(
              "flex shrink-0 items-center gap-2 border-b-2 pb-2.5 pt-1 text-sm transition-colors",
              on ? "border-accent font-semibold text-text" : "border-transparent font-medium text-muted hover:text-text",
            )}
          >
            {t(tab.label)}
            {tab.count !== undefined && (
              <span className={cx("tnum rounded-md px-1.5 py-px text-[0.7rem] font-semibold", on ? "bg-accent/12 text-accent-ink" : "bg-tint/[0.06] text-faint")}>{n(tab.count)}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* the filter row: pass the grid columns for large screens */
export function FilterBar({ children, cols = "lg:grid-cols-[1.6fr_repeat(3,1fr)]" }: { children: ReactNode; cols?: string }) {
  return <div className={cx("mb-4 grid grid-cols-2 gap-2 sm:gap-3", cols)}>{children}</div>;
}

export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  const { t } = useT();
  return (
    <label className="relative col-span-2 lg:col-span-1">
      <span className="sr-only">{t(label)}</span>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
      <input className="field !rounded-lg pl-10" placeholder={t(placeholder)} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* A filter select. `options` are [value, label]; the empty value means "any". */
export function FilterSelect({ value, onChange, any, options }: { value: string; onChange: (v: string) => void; any: string; options: readonly (readonly [string, string])[] }) {
  const { t } = useT();
  return (
    <select className={filterCls} value={value} aria-label={t(any)} onChange={(e) => onChange(e.target.value)}>
      {any && <option value="">{t(any)}</option>}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {t(l)}
        </option>
      ))}
    </select>
  );
}

/* the square-cornered panel that holds the phone list, the table and the pager */
export function ListPanel({ children }: { children: ReactNode }) {
  return <div className="glass relative overflow-hidden !rounded-none">{children}</div>;
}

/* phones: one card per row */
export function MobileList({ children, empty, isEmpty }: { children: ReactNode; empty: string; isEmpty: boolean }) {
  const { t } = useT();
  return (
    <ul className="divide-y divide-line md:hidden">
      {children}
      {isEmpty && <li className="px-4 py-10 text-center text-sm text-muted">{t(empty)}</li>}
    </ul>
  );
}

/* tablets and up: the table. `relative` keeps screen-reader labels inside the scroll box. */
export function TableBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative hidden overflow-x-auto md:block">
      <table className="tbl">{children}</table>
    </div>
  );
}

export function EmptyRow({ cols, text }: { cols: number; text: string }) {
  const { t } = useT();
  return (
    <tr>
      <td colSpan={cols} className="py-10 text-center text-muted">
        {t(text)}
      </td>
    </tr>
  );
}

type ActionProps = { icon: LucideIcon; label: string; srLabel?: string; onClick?: () => void; href?: string; danger?: boolean; disabled?: boolean; title?: string; iconOnly?: boolean };

/* A row action in the table: icon, with its label from xl screens up. */
export function RowAction({ icon: Icon, label, srLabel, onClick, href, danger, disabled, title, iconOnly }: ActionProps) {
  const { t } = useT();
  const cls = cx("btn btn-ghost btn-sm !h-8 !px-2.5", danger && "hover:!bg-rose/10 hover:!text-rose");
  const inner = (
    <>
      <Icon size={15} />
      {!iconOnly && <span className="hidden xl:inline">{t(label)}</span>}
    </>
  );
  if (href)
    return (
      <Link href={href} className={cls} title={title ?? t(label)} aria-label={srLabel ?? t(label)}>
        {inner}
      </Link>
    );
  return (
    <button type="button" className={cls} disabled={disabled} title={title ?? t(label)} aria-label={srLabel ?? t(label)} onClick={onClick}>
      {inner}
    </button>
  );
}

/* The same action as a full button on a phone card. */
export function CardAction({ icon: Icon, label, srLabel, onClick, href, danger, disabled }: ActionProps) {
  const { t } = useT();
  const cls = cx("btn btn-glass !h-10 !rounded-lg !text-sm", danger && "hover:!border-rose/40 hover:!text-rose");
  if (href)
    return (
      <Link href={href} className={cls} aria-label={srLabel}>
        <Icon size={15} /> {t(label)}
      </Link>
    );
  return (
    <button type="button" className={cls} disabled={disabled} onClick={onClick} aria-label={srLabel}>
      <Icon size={15} /> {t(label)}
    </button>
  );
}

export const PAGE_SIZES = [10, 20, 50] as const;

/* Page state for a list held in the browser. Call `reset()` when filters change. */
export function usePaging<T>(items: T[], initial = 10) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(initial);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const cur = Math.min(page, pages); // stay in range when the list shrinks
  return {
    rows: items.slice((cur - 1) * size, cur * size),
    pager: { total: items.length, page: cur, size, onPage: setPage, onSize: (s: number) => (setSize(s), setPage(1)) },
    reset: () => setPage(1),
  };
}

/* "Showing 1–10 of 42", rows per page, numbered pages */
export function Pager({ total, page, size, onPage, onSize, none = "Nothing to show" }: { total: number; page: number; size: number; onPage: (p: number) => void; onSize: (s: number) => void; none?: string }) {
  const { t, n } = useT();
  const pages = Math.max(1, Math.ceil(total / size));
  // page numbers with gaps: 1 … 4 5 6 … 12
  const list: (number | "gap")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) list.push(i);
    else if (list[list.length - 1] !== "gap") list.push("gap");
  }
  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
      <span className="tnum">{total === 0 ? t(none) : `${t("Showing")} ${n((page - 1) * size + 1)}–${n(Math.min(page * size, total))} ${t("of")} ${n(total)}`}</span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs">
          {t("Rows per page")}
          <select className="field !h-8 !w-auto !rounded-lg !py-0 !pl-3 !pr-8 !text-xs" value={size} onChange={(e) => onSize(Number(e.target.value))}>
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {n(s)}
              </option>
            ))}
          </select>
        </label>
        <nav className="flex items-center gap-1" aria-label={t("Pages")}>
          <button className="btn btn-ghost btn-sm !px-2" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("Previous page")}>
            <ChevronLeft size={16} />
          </button>
          {list.map((p, i) =>
            p === "gap" ? (
              <span key={`gap-${i}`} className="px-1 text-faint">
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => onPage(p)}
                aria-current={p === page ? "page" : undefined}
                className={cx("tnum h-8 min-w-8 rounded-lg px-2.5 text-xs font-semibold transition-colors", p === page ? "bg-accent text-on-accent" : "text-muted hover:bg-tint/[0.05] hover:text-text")}
              >
                {n(p)}
              </button>
            ),
          )}
          <button className="btn btn-ghost btn-sm !px-2" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("Next page")}>
            <ChevronRight size={16} />
          </button>
        </nav>
      </div>
    </div>
  );
}

/* Confirmation footer for delete/revoke dialogs */
export function ConfirmButtons({ onCancel, onConfirm, busy, confirm, cancel = "Cancel", icon: Icon, disabled }: { onCancel: () => void; onConfirm: () => void; busy?: boolean; confirm: string; cancel?: string; icon?: LucideIcon; disabled?: boolean }) {
  const { t } = useT();
  return (
    <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      <button type="button" className="btn btn-glass !rounded-lg sm:btn-ghost" disabled={busy} onClick={onCancel}>
        {t(cancel)}
      </button>
      <button type="button" className="btn btn-danger !rounded-lg" disabled={busy || disabled} onClick={onConfirm}>
        {Icon && <Icon size={15} />} {t(confirm)}
      </button>
    </div>
  );
}

/* A flat, square-cornered box with a title row, for charts and summaries */
export function Section({ title, meta, children, className, action }: { title: string; meta?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  const { t } = useT();
  return (
    <section className={cx("glass relative overflow-hidden !rounded-none", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t(title)}</h2>
          {meta && <p className="text-xs text-faint">{t(meta)}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
