"use client";

import { useEffect, useState } from "react";
import { Crown, X } from "lucide-react";
import { Avatar, Badge } from "@/components/ui";
import { inputCls } from "@/components/admin-user-form";
import { api } from "@/lib/api";
import type { InstructorOption } from "@/lib/admin-courses";
import { useT } from "@/lib/i18n";

/* Pick one or more instructors. The first one is the lead; "Make lead"
   moves someone to the top. Options are the active mentor and admin accounts. */
export function InstructorPicker({
  value,
  onChange,
  initial = [],
}: {
  value: string[];
  onChange: (ids: string[], names: string[]) => void;
  initial?: { id: string; name: string; email: string }[];
}) {
  const { t, n } = useT();
  const [options, setOptions] = useState<InstructorOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<InstructorOption[]>("/admin/instructors")
      .then(setOptions)
      .catch(() => setFailed(true));
  }, []);

  const known = new Map<string, { name: string; email: string }>(initial.map((i) => [i.id, i]));
  options?.forEach((o) => known.set(o.id, o));
  const free = (options ?? []).filter((o) => !value.includes(o.id));
  const set = (ids: string[]) => onChange(ids, ids.map((i) => known.get(i)?.name ?? ""));

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 divide-y divide-line rounded-lg border border-line">
          {value.map((id, i) => {
            const p = known.get(id);
            return (
              <li key={id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Avatar name={p?.name ?? "?"} size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p?.name ?? t("Unknown")}</span>
                  <span className="block truncate text-xs text-faint">{p?.email}</span>
                </span>
                {i === 0 ? (
                  <Badge tone="accent">{t("Lead")}</Badge>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm !h-7 !gap-1 !rounded-md !px-2 !text-xs" onClick={() => set([id, ...value.filter((x) => x !== id)])}>
                    <Crown size={13} /> {t("Make lead")}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm !h-7 !rounded-md !px-1.5 hover:!text-rose" onClick={() => set(value.filter((x) => x !== id))} aria-label={`${t("Remove")} ${p?.name ?? ""}`}>
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <select
        className={inputCls}
        value=""
        disabled={!options || free.length === 0}
        onChange={(e) => e.target.value && set([...value, e.target.value])}
        aria-label={t("Add instructor")}
      >
        <option value="">{failed ? t("Couldn't load instructors") : !options ? t("Loading…") : free.length === 0 ? t("Everyone is added") : value.length ? t("Add another instructor…") : t("Add instructor…")}</option>
        {free.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} · {o.role === "admin" ? t("Admin") : t("Mentor")} · {n(o.courses)} {t(o.courses === 1 ? "course" : "courses")}
          </option>
        ))}
      </select>
    </div>
  );
}
