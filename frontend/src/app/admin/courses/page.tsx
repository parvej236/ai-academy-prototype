"use client";

import Link from "next/link";
import { useState } from "react";
import { BookCheck, FilePen, Hourglass, LibraryBig, Pencil, Plus, Trash2 } from "lucide-react";
import { Avatar, Cover, Modal, PageHeader, StateBadge } from "@/components/ui";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { courseTypes, courses as seed, departments, fmtDate, getDepartment, lessonCount, type Course } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* All courses. "New course" and "Edit" open the course editor as its own page. */
export default function AdminCourses() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [list, setList] = useState<Course[]>(seed);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("updated");
  const [toDelete, setToDelete] = useState<Course | null>(null);

  const rows = list
    .filter((c) => {
      const s = q.trim().toLowerCase();
      return (!s || `${c.title} ${c.instructor} ${c.category}`.toLowerCase().includes(s)) && (!dept || c.department === dept) && (!status || c.status === status) && (!type || c.type === type);
    })
    .sort((a, b) => (sort === "title" ? a.title.localeCompare(b.title) : sort === "learners" ? b.learners - a.learners : b.updated.localeCompare(a.updated)));
  const paging = usePaging(rows);
  const reset = <T,>(set: (v: T) => void) => (v: T) => (set(v), paging.reset());
  const count = (s: Course["status"]) => list.filter((c) => c.status === s).length;
  const editHref = (c: Course) => `/admin/courses/${c.slug}`;

  return (
    <>
      <PageHeader
        title="Courses and CMS"
        sub="Create courses, edit lessons and control what is published. Curriculum is authored by the academy's subject experts."
        actions={
          <Link href="/admin/courses/new" className={headerBtn}>
            <Plus size={16} strokeWidth={2.4} /> {t("New course")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "All courses", value: n(list.length), icon: LibraryBig },
          { label: "Published", value: n(count("published")), icon: BookCheck },
          { label: "In review", value: n(count("review")), icon: Hourglass, note: count("review") ? t("needs action") : "", tone: "amber" },
          { label: "Drafts", value: n(count("draft")), icon: FilePen },
        ]}
      />

      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(4,1fr)]">
        <SearchField label="Search courses" placeholder="Title, instructor or category" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any department" value={dept} onChange={reset(setDept)} options={departments.map((d) => [d.id, d.name] as const)} />
        <FilterSelect any="Any status" value={status} onChange={reset(setStatus)} options={[["published", "Published"], ["review", "In review"], ["draft", "Draft"]]} />
        <FilterSelect any="Any type" value={type} onChange={reset(setType)} options={courseTypes.map((x) => [x, x] as const)} />
        <FilterSelect any="" value={sort} onChange={setSort} options={[["updated", "Recently updated"], ["title", "Title A to Z"], ["learners", "Most learners"]]} />
      </FilterBar>

      <ListPanel>
        <MobileList isEmpty={rows.length === 0} empty="No courses match those filters.">
          {paging.rows.map((c) => (
            <li key={c.slug} className="p-4">
              <div className="flex items-start gap-3">
                <Cover code={c.code} hue={c.hue} category={c.category} className="h-11 w-11 shrink-0 rounded-lg [&>span]:hidden" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{c.title}</p>
                  <p className="mt-0.5 text-xs text-faint">
                    {getDepartment(c.department)?.name} · {t(c.type)} · {c.instructor}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <StateBadge state={c.status} />
                    <span className="tnum">
                      {n(lessonCount(c))} {t("lessons")} · {n(c.learners.toLocaleString("en-IN"))} {t("learners")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <CardAction icon={Pencil} label="Edit" href={editHref(c)} />
                <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(c)} srLabel={`${t("Delete")} ${c.title}`} />
              </div>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Course")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Department")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Instructor")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Lessons")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Learners")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Updated")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((c) => (
              <tr key={c.slug}>
                <td>
                  <span className="flex items-center gap-3">
                    <Cover code={c.code} hue={c.hue} category={c.category} className="h-9 w-9 shrink-0 rounded-lg [&>span]:hidden" />
                    <span className="min-w-0">
                      <span className="block font-medium">{c.title}</span>
                      <span className="block text-xs text-faint">
                        {t(c.type)} · {c.level} · {c.language}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{getDepartment(c.department)?.name}</td>
                <td className="!pl-6">
                  <span className="flex items-center gap-2 whitespace-nowrap text-muted">
                    <Avatar name={c.instructor} size={22} /> {c.instructor}
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{n(lessonCount(c))}</td>
                <td className="whitespace-nowrap !pl-6 text-muted">{n(c.learners.toLocaleString("en-IN"))}</td>
                <td className="whitespace-nowrap !pl-6">
                  <StateBadge state={c.status} />
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(c.updated)}</td>
                <td className="whitespace-nowrap text-right">
                  <span className="inline-flex gap-1">
                    <RowAction icon={Pencil} label="Edit" href={editHref(c)} srLabel={`${t("Edit")} ${c.title}`} />
                    <RowAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(c)} srLabel={`${t("Delete")} ${c.title}`} />
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={8} text="No courses match those filters." />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none="No courses" />
      </ListPanel>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this course?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {toDelete.learners > 0
                ? `${n(toDelete.learners.toLocaleString("en-IN"))} ${t("learners are enrolled. They keep their certificates, but lose access to the lessons. This can't be undone.")}`
                : t("Nobody is enrolled yet. This can't be undone.")}
            </p>
            <ConfirmButtons
              confirm="Delete course"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setList(list.filter((c) => c.slug !== toDelete.slug));
                toast(`${toDelete.title} ${t("deleted")}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
