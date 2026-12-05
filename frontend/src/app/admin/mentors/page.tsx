"use client";

import { useState } from "react";
import { Gauge, Pencil, Plus, Star, Trash2, UserMinus, UserRoundCog, Users } from "lucide-react";
import { Avatar, Badge, Bar, Modal, PageHeader } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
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
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { mentors as seedMentors, students as seedStudents, type Mentor } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Draft = { id?: string; name: string; kind: Mentor["kind"]; speciality: string; capacity: string };
const blank: Draft = { name: "", kind: "Mentor", speciality: "", capacity: "20" };

export default function AdminMentors() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"team" | "assign">("team");
  const [mentors, setMentors] = useState(seedMentors);
  const [students, setStudents] = useState(seedStudents);

  // team filters
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [room, setRoom] = useState("");
  const [sort, setSort] = useState("name");
  // assignment filters
  const [q2, setQ2] = useState("");
  const [mentorF, setMentorF] = useState("");
  const [groupF, setGroupF] = useState("");

  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<Mentor | null>(null);

  // mentees beyond the sample learner list, so the load figures stay realistic
  const extra = (id: string) => Math.max(0, (seedMentors.find((m) => m.id === id)?.mentees ?? 0) - seedStudents.filter((s) => s.mentor === id).length);
  const load = (id: string) => students.filter((s) => s.mentor === id).length + extra(id);
  const fill = (m: Mentor) => {
    const l = load(m.id);
    return l >= m.capacity ? "full" : l / m.capacity > 0.8 ? "near" : "room";
  };

  const team = mentors
    .filter((m) => {
      const s = q.trim().toLowerCase();
      return (!s || `${m.name} ${m.speciality}`.toLowerCase().includes(s)) && (!kind || m.kind === kind) && (!room || fill(m) === room);
    })
    .sort((a, b) => (sort === "load" ? load(b.id) / b.capacity - load(a.id) / a.capacity : sort === "rating" ? b.rating - a.rating : a.name.localeCompare(b.name)));
  const teamPage = usePaging(team);

  const groups = [...new Set(students.map((s) => s.group))].sort();
  const learners = students.filter((s) => {
    const k = q2.trim().toLowerCase();
    return (!k || `${s.name} ${s.org}`.toLowerCase().includes(k)) && (!mentorF || (mentorF === "none" ? !s.mentor : s.mentor === mentorF)) && (!groupF || s.group === groupF);
  });
  const learnerPage = usePaging(learners);

  const unassigned = students.filter((s) => !s.mentor).length;
  const assigned = mentors.reduce((sum, m) => sum + load(m.id), 0);
  const full = mentors.filter((m) => fill(m) === "full").length;

  const assign = (sid: string, mid: string) => {
    const m = mentors.find((x) => x.id === mid);
    if (m && load(mid) >= m.capacity) return toast(`${m.name} ${t("is at capacity")}`, "warn");
    setStudents(students.map((s) => (s.id === sid ? { ...s, mentor: mid || undefined } : s)));
    toast(mid ? `${t("Assigned to")} ${m?.name}. ${t("Both have been emailed.")}` : t("Mentor removed"));
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const er: Record<string, string> = {};
    const cap = Number(draft.capacity);
    if (draft.name.trim().length < 3) er.name = t("Enter the full name.");
    if (!Number.isInteger(cap) || cap < 1) er.capacity = t("Enter a whole number, 1 or more.");
    else if (draft.id && cap < load(draft.id)) er.capacity = `${t("They already have")} ${n(load(draft.id))} ${t("learners.")}`;
    setErrs(er);
    if (Object.keys(er).length) return;
    const fields = { name: draft.name.trim(), kind: draft.kind, speciality: draft.speciality.trim() || "General", capacity: cap };
    if (draft.id) {
      setMentors(mentors.map((m) => (m.id === draft.id ? { ...m, ...fields } : m)));
      toast(t("Saved"));
    } else {
      setMentors([...mentors, { id: "m" + Date.now(), mentees: 0, rating: 0, ...fields }]);
      toast(`${fields.name} ${t("added. An invitation email has been sent.")}`);
    }
    setDraft(null);
  };

  const openDraft = (m?: Mentor) => {
    setErrs({});
    setDraft(m ? { id: m.id, name: m.name, kind: m.kind, speciality: m.speciality, capacity: String(m.capacity) } : blank);
  };

  const loadCell = (m: Mentor) => {
    const l = load(m.id);
    return (
      <div className="w-full min-w-[120px]">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{t(fill(m) === "full" ? "Full" : fill(m) === "near" ? "Nearly full" : "Has room")}</span>
          <span className="tnum">
            {n(l)} / {n(m.capacity)}
          </span>
        </div>
        <Bar value={(l / m.capacity) * 100} tone={fill(m) === "full" ? "rose" : fill(m) === "near" ? "amber" : "mint"} />
      </div>
    );
  };
  const rating = (m: Mentor) =>
    m.rating ? (
      <span className="tnum inline-flex items-center gap-1">
        <Star size={13} className="fill-amber text-amber" /> {n(m.rating.toFixed(1))}
      </span>
    ) : (
      <span className="text-faint">{t("New")}</span>
    );
  const mentorSelect = (s: (typeof students)[number], wide?: boolean) => (
    <select className={wide ? `${inputCls} w-full` : "field !h-8 !w-60 !rounded-lg !text-sm"} value={s.mentor ?? ""} onChange={(e) => assign(s.id, e.target.value)} aria-label={`${t("Mentor for")} ${s.name}`}>
      <option value="">{t("No mentor")}</option>
      {mentors.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name} ({t(m.kind)}, {m.speciality})
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        title="Mentors and tutors"
        sub="Assign mentors to learners and keep an eye on capacity. Mentors write monthly text reports; tutors handle subject questions."
        actions={
          <button className={headerBtn} onClick={() => openDraft()}>
            <Plus size={16} strokeWidth={2.4} /> {t("Add mentor or tutor")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Mentors and tutors", value: n(mentors.length), icon: UserRoundCog },
          { label: "Learners assigned", value: n(assigned), icon: Users },
          { label: "Without a mentor", value: n(unassigned), icon: UserMinus, note: unassigned ? t("needs action") : "", tone: "amber" },
          { label: "At capacity", value: n(full), icon: Gauge },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "team", label: "Mentors and tutors", count: mentors.length },
          { id: "assign", label: "Assignments", count: students.length },
        ]}
      />

      {tab === "team" ? (
        <>
          <FilterBar>
            <SearchField label="Search mentors" placeholder="Name or speciality" value={q} onChange={(v) => (setQ(v), teamPage.reset())} />
            <FilterSelect any="Any type" value={kind} onChange={(v) => (setKind(v), teamPage.reset())} options={[["Mentor", "Mentor"], ["Tutor", "Tutor"]]} />
            <FilterSelect any="Any load" value={room} onChange={(v) => (setRoom(v), teamPage.reset())} options={[["room", "Has room"], ["near", "Nearly full"], ["full", "Full"]]} />
            <FilterSelect any="" value={sort} onChange={setSort} options={[["name", "Name A to Z"], ["load", "Most loaded"], ["rating", "Highest rated"]]} />
          </FilterBar>

          <ListPanel>
            <MobileList isEmpty={team.length === 0} empty="No mentors match those filters.">
              {teamPage.rows.map((m) => (
                <li key={m.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={m.name} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{m.name}</p>
                      <p className="truncate text-sm text-muted">{m.speciality}</p>
                      <div className="mt-2 flex items-center gap-2 text-sm">
                        <Badge tone={m.kind === "Mentor" ? "accent" : "orchid"}>{t(m.kind)}</Badge>
                        {rating(m)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3">{loadCell(m)}</div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={Pencil} label="Edit" onClick={() => openDraft(m)} />
                    <CardAction icon={Trash2} label="Remove" danger onClick={() => setToDelete(m)} srLabel={`${t("Remove")} ${m.name}`} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Name")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Type")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Rating")}</th>
                  <th className="w-[220px] !pl-6">{t("Load")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {teamPage.rows.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar name={m.name} size={34} />
                        <span className="min-w-0">
                          <span className="block font-medium">{m.name}</span>
                          <span className="block text-xs text-faint">{m.speciality}</span>
                        </span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap !pl-6">
                      <Badge tone={m.kind === "Mentor" ? "accent" : "orchid"}>{t(m.kind)}</Badge>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{rating(m)}</td>
                    <td className="!pl-6">{loadCell(m)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${m.name}`} onClick={() => openDraft(m)} />
                        <RowAction icon={Trash2} label="Remove" srLabel={`${t("Remove")} ${m.name}`} danger onClick={() => setToDelete(m)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {team.length === 0 && <EmptyRow cols={5} text="No mentors match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...teamPage.pager} none="No mentors" />
          </ListPanel>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search learners" placeholder="Learner name or company" value={q2} onChange={(v) => (setQ2(v), learnerPage.reset())} />
            <FilterSelect
              any="Any mentor"
              value={mentorF}
              onChange={(v) => (setMentorF(v), learnerPage.reset())}
              options={[["none", "Without a mentor"], ...mentors.map((m) => [m.id, m.name] as const)]}
            />
            <FilterSelect any="Any group" value={groupF} onChange={(v) => (setGroupF(v), learnerPage.reset())} options={groups.map((g) => [g, g] as const)} />
          </FilterBar>

          <ListPanel>
            <MobileList isEmpty={learners.length === 0} empty="No learners match those filters.">
              {learnerPage.rows.map((s) => (
                <li key={s.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={s.name} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{s.name}</span>
                        {!s.mentor && <Badge tone="amber">{t("Unassigned")}</Badge>}
                      </p>
                      <p className="truncate text-sm text-muted">
                        {s.group} · {t("Weakest")}: {s.weakest}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3">{mentorSelect(s, true)}</div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Learner")}</th>
                  <th className="!pl-6">{t("Group")}</th>
                  <th className="!pl-6">{t("Weakest area")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Mentor")}</th>
                </tr>
              </thead>
              <tbody>
                {learnerPage.rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar name={s.name} size={34} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-medium">
                            {s.name}
                            {!s.mentor && <Badge tone="amber">{t("Unassigned")}</Badge>}
                          </span>
                          <span className="block text-xs text-faint">{s.org}</span>
                        </span>
                      </span>
                    </td>
                    <td className="!pl-6 text-muted">{s.group}</td>
                    <td className="!pl-6 text-muted">{s.weakest}</td>
                    <td className="whitespace-nowrap !pl-6">{mentorSelect(s)}</td>
                  </tr>
                ))}
                {learners.length === 0 && <EmptyRow cols={4} text="No learners match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...learnerPage.pager} none="No learners" />
          </ListPanel>
        </>
      )}

      {/* add or edit */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit mentor or tutor") : t("Add mentor or tutor")}>
        {draft && (
          <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <RequiredNote />
            <Field label="Full name" error={errs.name} wide required>
              <input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Type" required>
              <select className={inputCls} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Mentor["kind"] })}>
                <option value="Mentor">{t("Mentor")}</option>
                <option value="Tutor">{t("Tutor")}</option>
              </select>
            </Field>
            <Field label="Capacity" error={errs.capacity} hint="Most learners at once." required>
              <input className={`${inputCls} tnum`} type="number" min={1} value={draft.capacity} onChange={(e) => setDraft({ ...draft, capacity: e.target.value })} />
            </Field>
            <Field label="Speciality" wide>
              <input className={inputCls} value={draft.speciality} onChange={(e) => setDraft({ ...draft, speciality: e.target.value })} placeholder={t("e.g. Bond, export incentives")} />
            </Field>
            <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{draft.id ? t("Save changes") : t("Add and invite")}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* remove */}
      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Remove this mentor?")}>
        {toDelete && (
          <div>
            <div className="flex items-center gap-3">
              <Avatar name={toDelete.name} size={40} />
              <div className="min-w-0">
                <p className="font-semibold">{toDelete.name}</p>
                <p className="truncate text-sm text-muted">
                  {t(toDelete.kind)} · {toDelete.speciality}
                </p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {n(students.filter((s) => s.mentor === toDelete.id).length)} {t("learners lose this mentor and show as unassigned. Their account itself stays; manage it from Users.")}
            </p>
            <ConfirmButtons
              confirm="Remove"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setStudents(students.map((s) => (s.mentor === toDelete.id ? { ...s, mentor: undefined } : s)));
                setMentors(mentors.filter((m) => m.id !== toDelete.id));
                toast(`${toDelete.name} ${t("removed")}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
