"use client";

import { useState } from "react";
import { BadgeCheck, Download, Gauge, Plus, UserX, Users } from "lucide-react";
import { Avatar, Badge, Bar, Modal, PageHeader } from "@/components/ui";
import { Field, inputCls } from "@/components/admin-user-form";
import { EmptyRow, FilterBar, FilterSelect, ListPanel, MobileList, Pager, SearchField, StatStrip, TableBox, headerBtn, usePaging } from "@/components/admin-list";
import { courses, fmtDate, students } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const planTone = { none: "rose", monthly: "neutral", professional: "accent", firm: "orchid" } as const;
const planName = { none: "No plan", monthly: "Monthly", professional: "Professional", firm: "Firm" } as const;

export default function Enrolments() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState("");
  const [group, setGroup] = useState("");
  const [sort, setSort] = useState("name");
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const published = courses.filter((c) => c.status === "published");
  const [course, setCourse] = useState(published[0]?.slug ?? "");

  const groups = [...new Set(students.map((s) => s.group))].sort();
  const rows = students
    .filter((s) => (!q.trim() || `${s.name} ${s.org} ${s.email}`.toLowerCase().includes(q.trim().toLowerCase())) && (!plan || s.plan === plan) && (!group || s.group === group))
    .sort((a, b) => (sort === "progress" ? b.progress - a.progress : sort === "active" ? b.lastActive.localeCompare(a.lastActive) : a.name.localeCompare(b.name)));
  const paging = usePaging(rows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const pageIds = paging.rows.map((r) => r.id);
  const allSel = pageIds.length > 0 && pageIds.every((id) => sel.includes(id));
  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const avg = Math.round(students.reduce((s, x) => s + x.progress, 0) / students.length);

  const box = "h-4 w-4 accent-[var(--accent)]";

  return (
    <>
      <PageHeader
        title="Enrolments"
        sub="Who is enrolled, on which plan, and how far they've got. Tick learners to enrol them in a course."
        actions={
          <>
            <button className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => toast(`${t("Exported")} ${n(rows.length)} ${t("rows to CSV")}`)}>
              <Download size={15} /> {t("Export CSV")}
            </button>
            <button className={headerBtn} disabled={!sel.length} onClick={() => setOpen(true)}>
              <Plus size={16} strokeWidth={2.4} /> {t("Enrol selected")} {sel.length > 0 && `(${n(sel.length)})`}
            </button>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Learners", value: n(students.length), icon: Users },
          { label: "With a plan", value: n(students.filter((s) => s.plan !== "none").length), icon: BadgeCheck },
          { label: "No plan", value: n(students.filter((s) => s.plan === "none").length), icon: UserX },
          { label: "Average progress", value: `${n(avg)}%`, icon: Gauge },
        ]}
      />

      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(3,1fr)]">
        <SearchField label="Search learners" placeholder="Name, company or email" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any plan" value={plan} onChange={reset(setPlan)} options={Object.entries(planName)} />
        <FilterSelect any="Any group" value={group} onChange={reset(setGroup)} options={groups.map((g) => [g, g] as const)} />
        <FilterSelect any="" value={sort} onChange={setSort} options={[["name", "Name A to Z"], ["progress", "Most progress"], ["active", "Recently active"]]} />
      </FilterBar>

      {sel.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 border border-accent/30 bg-accent/[0.06] px-4 py-2.5 text-sm">
          <span className="font-semibold">
            {n(sel.length)} {t("selected")}
          </span>
          <button className="text-accent-ink hover:underline" onClick={() => setSel([])}>
            {t("Clear")}
          </button>
        </div>
      )}

      <ListPanel>
        <MobileList isEmpty={rows.length === 0} empty="No learners match those filters.">
          {paging.rows.map((s) => (
            <li key={s.id} className="p-4">
              <label className="flex items-start gap-3">
                <input type="checkbox" className={`${box} mt-3`} checked={sel.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`${t("Select")} ${s.name}`} />
                <Avatar name={s.name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="block truncate text-sm text-muted">{s.email}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-faint">
                    <Badge tone={planTone[s.plan]}>{t(planName[s.plan])}</Badge>
                    {s.group} · {t("Active")} {fmtDate(s.lastActive)}
                  </span>
                  <span className="mt-2.5 flex items-center gap-2">
                    <Bar value={s.progress} className="flex-1" />
                    <span className="tnum text-xs text-muted">{n(s.progress)}%</span>
                  </span>
                </span>
              </label>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th className="w-10">
                <input type="checkbox" className={box} checked={allSel} onChange={() => setSel(allSel ? sel.filter((id) => !pageIds.includes(id)) : [...new Set([...sel, ...pageIds])])} aria-label={t("Select all on this page")} />
              </th>
              <th>{t("Learner")}</th>
              <th className="!pl-6">{t("Company")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Group")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Plan")}</th>
              <th className="w-[170px] !pl-6">{t("Progress")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Last active")}</th>
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((s) => (
              <tr key={s.id} className={sel.includes(s.id) ? "[&>td]:!bg-accent/[0.05]" : undefined}>
                <td>
                  <input type="checkbox" className={box} checked={sel.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`${t("Select")} ${s.name}`} />
                </td>
                <td>
                  <span className="flex items-center gap-3">
                    <Avatar name={s.name} size={34} />
                    <span className="min-w-0">
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-xs text-faint">{s.email}</span>
                    </span>
                  </span>
                </td>
                <td className="!pl-6 text-muted">{s.org}</td>
                <td className="whitespace-nowrap !pl-6 text-muted">{s.group}</td>
                <td className="whitespace-nowrap !pl-6">
                  <Badge tone={planTone[s.plan]}>{t(planName[s.plan])}</Badge>
                </td>
                <td className="!pl-6">
                  <span className="flex items-center gap-2">
                    <Bar value={s.progress} className="flex-1" />
                    <span className="tnum w-9 text-right text-xs text-muted">{n(s.progress)}%</span>
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(s.lastActive)}</td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={7} text="No learners match those filters." />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none="No learners" />
      </ListPanel>

      <Modal open={open} onClose={() => setOpen(false)} title={`${t("Enrol")} ${n(sel.length)} ${sel.length === 1 ? t("learner") : t("learners")}`}>
        <Field label="Course" hint="Learners without a plan are enrolled but can only open preview lessons until they subscribe." required>
          <select className={inputCls} value={course} onChange={(e) => setCourse(e.target.value)}>
            {published.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn btn-ghost !rounded-lg" onClick={() => setOpen(false)}>
            {t("Cancel")}
          </button>
          <button
            className="btn btn-primary !rounded-lg"
            onClick={() => {
              toast(`${t("Enrolled")} ${n(sel.length)} ${t("in")} ${courses.find((c) => c.slug === course)?.title}`);
              setSel([]);
              setOpen(false);
            }}
          >
            {t("Enrol learners")}
          </button>
        </div>
      </Modal>
    </>
  );
}
