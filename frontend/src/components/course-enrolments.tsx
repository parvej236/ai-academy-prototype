"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Check, Gauge, Loader2, Search, UserMinus, UserPlus, Users } from "lucide-react";
import { Avatar, Badge, Bar, Modal, cx } from "@/components/ui";
import { ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn, usePaging } from "@/components/admin-list";
import { api, errorText } from "@/lib/api";
import { enrolCandidates, enrolLearners, removeEnrolment, type CourseEnrolment, type EnrolCandidate } from "@/lib/admin-courses";
import { fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* The course editor's Enrolments tab: who is enrolled and how far they've
   got. An admin can enrol learners by hand and take them off the course. */
export function CourseEnrolments({ slug, canManage = false, onChange }: { slug: string; canManage?: boolean; onChange?: () => void }) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [rows, setRows] = useState<CourseEnrolment[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [adding, setAdding] = useState(false);
  const [dropping, setDropping] = useState<CourseEnrolment | null>(null);
  const [busy, setBusy] = useState(false);

  const added = (fresh: CourseEnrolment[]) => {
    setRows(fresh);
    setAdding(false);
    onChange?.();
  };
  const drop = async () => {
    if (!dropping) return;
    setBusy(true);
    try {
      await removeEnrolment(slug, dropping.user_id);
      setRows((r) => (r ?? []).filter((x) => x.user_id !== dropping.user_id));
      toast(`${dropping.name} ${t("was taken off the course")}`);
      setDropping(null);
      onChange?.();
    } catch (e) {
      toast(errorText(e), "warn");
    }
    setBusy(false);
  };

  useEffect(() => {
    api<CourseEnrolment[]>(`/admin/courses/${slug}/enrolments`).then(setRows, (e) => setErr(errorText(e, "Couldn't load enrolments.")));
  }, [slug]);

  const all = rows ?? [];
  const done = (r: CourseEnrolment) => !!r.completed_at || r.progress >= 100;
  const list = all.filter(
    (r) => (!q.trim() || `${r.name} ${r.email}`.toLowerCase().includes(q.trim().toLowerCase())) && (!state || (state === "done" ? done(r) : state === "active" ? !done(r) && r.progress > 0 : r.progress === 0)),
  );
  const paging = usePaging(list);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());
  const avg = all.length ? Math.round(all.reduce((s, r) => s + r.progress, 0) / all.length) : 0;

  return (
    <>
      <StatStrip
        items={[
          { label: "Enrolled", value: rows ? n(all.length) : "—", icon: Users },
          { label: "Completed", value: rows ? n(all.filter(done).length) : "—", icon: BadgeCheck },
          { label: "Average progress", value: rows ? `${n(avg)}%` : "—", icon: Gauge },
        ]}
      />

      <FilterBar cols={canManage ? "lg:grid-cols-[1.6fr_1fr_auto]" : "lg:grid-cols-[1.6fr_1fr]"}>
        <SearchField label="Search learners" placeholder="Name or email" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any progress" value={state} onChange={reset(setState)} options={[["new", "Not started"], ["active", "In progress"], ["done", "Completed"]]} />
        {canManage && (
          <button type="button" className={cx(headerBtn, "self-end")} onClick={() => setAdding(true)}>
            <UserPlus size={15} /> {t("Enrol learners")}
          </button>
        )}
      </FilterBar>

      {err && <p className="mb-3 text-sm text-rose">{err}</p>}

      <ListPanel>
        <MobileList isEmpty={!!rows && list.length === 0} empty={all.length ? "No learners match those filters." : "No one is enrolled yet."}>
          {paging.rows.map((r) => (
            <li key={r.user_id} className="flex items-center gap-3 p-4">
              <Avatar name={r.name} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.name}</span>
                <span className="block truncate text-xs text-faint">{r.email}</span>
                <Bar value={r.progress} tone={done(r) ? "mint" : "accent"} className="mt-2" />
              </span>
              <span className="tnum shrink-0 text-xs text-muted">{n(r.progress)}%</span>
              {canManage && <RowAction icon={UserMinus} label="Remove" iconOnly danger onClick={() => setDropping(r)} />}
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Learner")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Enrolled")}</th>
              <th className="min-w-[12rem]">{t("Progress")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Status")}</th>
              {canManage && <th className="w-px" aria-label={t("Actions")} />}
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((r) => (
              <tr key={r.user_id}>
                <td className="min-w-[16rem]">
                  <span className="flex items-center gap-3">
                    <Avatar name={r.name} size={30} />
                    <span className="min-w-0">
                      <span className="block font-medium">{r.name}</span>
                      <span className="block text-xs text-faint">{r.email}</span>
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-4 text-muted">{fmtDate(r.enrolled_at.slice(0, 10))}</td>
                <td>
                  <span className="flex items-center gap-3">
                    <Bar value={r.progress} tone={done(r) ? "mint" : "accent"} />
                    <span className="tnum w-24 shrink-0 text-xs text-muted">
                      {n(r.progress)}% · {n(r.completed_lessons)} {t("lessons")}
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-4">
                  {done(r) ? (
                    <Badge tone="mint" dot>
                      {t("Completed")}
                    </Badge>
                  ) : r.progress > 0 ? (
                    <Badge tone="accent" dot>
                      {t("In progress")}
                    </Badge>
                  ) : (
                    <Badge dot>{t("Not started")}</Badge>
                  )}
                </td>
                {canManage && (
                  <td className="w-px whitespace-nowrap text-right">
                    <RowAction icon={UserMinus} label="Remove" danger onClick={() => setDropping(r)} />
                  </td>
                )}
              </tr>
            ))}
            {rows && list.length === 0 && <EmptyRow cols={canManage ? 5 : 4} text={all.length ? "No learners match those filters." : "No one is enrolled yet."} />}
            {!rows && !err && <EmptyRow cols={canManage ? 5 : 4} text="Loading…" />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none="No learners" />
      </ListPanel>

      {adding && <EnrolDialog slug={slug} onClose={() => setAdding(false)} onDone={added} />}
      <Modal open={!!dropping} onClose={() => setDropping(null)} title={t("Remove from the course")}>
        <p className="text-sm text-muted">
          {t("Take")} <strong className="text-text">{dropping?.name}</strong> {t("off this course? They lose access at once. Their lesson progress is kept, so enrolling them again picks up where they left off.")}
        </p>
        <ConfirmButtons onCancel={() => setDropping(null)} onConfirm={drop} busy={busy} confirm="Remove" icon={UserMinus} />
      </Modal>
    </>
  );
}

/* Search active users who aren't on the course yet, tick several, enrol them. */
function EnrolDialog({ slug, onClose, onDone }: { slug: string; onClose: () => void; onDone: (rows: CourseEnrolment[]) => void }) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<EnrolCandidate[] | null>(null);
  const [picked, setPicked] = useState<EnrolCandidate[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const h = setTimeout(() => {
      enrolCandidates(slug, q.trim()).then(
        (r) => live && (setFound(r), setErr("")),
        (e) => live && setErr(errorText(e)),
      );
    }, 250);
    return () => ((live = false), clearTimeout(h));
  }, [slug, q]);

  const isOn = (u: EnrolCandidate) => picked.some((p) => p.user_id === u.user_id);
  const toggle = (u: EnrolCandidate) => setPicked((p) => (isOn(u) ? p.filter((x) => x.user_id !== u.user_id) : [...p, u]));
  const save = async () => {
    setBusy(true);
    try {
      const rows = await enrolLearners(
        slug,
        picked.map((p) => p.user_id),
      );
      toast(`${n(picked.length)} ${t(picked.length === 1 ? "learner enrolled" : "learners enrolled")}`);
      onDone(rows);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t("Enrol learners")}>
      <label className="relative block">
        <span className="sr-only">{t("Search people")}</span>
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
        <input className="field !rounded-lg !pl-9" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Name, email or phone")} />
      </label>
      {picked.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <button key={p.user_id} type="button" className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent-ink hover:bg-accent/15" onClick={() => toggle(p)} title={t("Remove")}>
              {p.name} <span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}
      <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line thin-scroll">
        {found === null && !err && (
          <li className="flex items-center gap-2 p-4 text-sm text-muted">
            <Loader2 size={15} className="animate-spin" /> {t("Loading…")}
          </li>
        )}
        {found?.length === 0 && <li className="p-4 text-sm text-muted">{t(q.trim() ? "No one matches. People already on the course aren't listed." : "Everyone active is already enrolled.")}</li>}
        {found?.map((u) => {
          const on = isOn(u);
          return (
            <li key={u.user_id}>
              <button type="button" onClick={() => toggle(u)} aria-pressed={on} className={cx("flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors", on ? "bg-accent/10" : "hover:bg-tint/[0.04]")}>
                <Avatar name={u.name} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{u.name}</span>
                  <span className="block truncate text-xs text-faint">{[u.email, u.phone].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded border", on ? "border-accent bg-accent text-on-accent" : "border-line")}>{on && <Check size={13} strokeWidth={3} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-faint">{t("Enrolling gives them the course without a payment. It shows in the audit log.")}</p>
      {err && <p className="mt-3 text-sm text-rose">{err}</p>}
      <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <button type="button" className="btn btn-glass !rounded-lg sm:btn-ghost" disabled={busy} onClick={onClose}>
          {t("Cancel")}
        </button>
        <button type="button" className="btn btn-primary !rounded-lg" disabled={busy || picked.length === 0} onClick={save}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} {picked.length ? `${t("Enrol")} ${n(picked.length)}` : t("Enrol")}
        </button>
      </div>
    </Modal>
  );
}
