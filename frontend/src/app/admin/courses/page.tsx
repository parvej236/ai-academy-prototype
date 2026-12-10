"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookCheck, FilePen, Hourglass, LibraryBig, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Avatar, Badge, Cover, Modal, PageHeader, StateBadge } from "@/components/ui";
import { CardAction, ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn } from "@/components/admin-list";
import { api, errorText } from "@/lib/api";
import type { Page } from "@/lib/admin-users";
import type { AdminCourse, CourseStats, InstructorOption } from "@/lib/admin-courses";
import { fmtDate, getDepartment } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

/* All courses, from the API. "New course" and "Edit" open their own pages. */
export default function AdminCourses() {
  const { departments } = useDepartments();
  const { toast } = useStore();
  const { t, n } = useT();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [status, setStatus] = useState("");
  const [teacher, setTeacher] = useState("");
  const [sort, setSort] = useState("updated");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<Page<AdminCourse> | null>(null);
  const [stats, setStats] = useState<CourseStats | null>(null);
  const [teachers, setTeachers] = useState<InstructorOption[]>([]);
  const [err, setErr] = useState("");
  const [toDelete, setToDelete] = useState<AdminCourse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr("");
      const [d, s] = await Promise.all([
        api<Page<AdminCourse>>("/admin/courses", { query: { q, department: dept, status: status === "ai" ? undefined : status, instructor: teacher, ai: status === "ai" ? true : undefined, sort, page, size } }),
        api<CourseStats>("/admin/courses/stats"),
      ]);
      setData(d);
      setStats(s);
    } catch (e) {
      setErr(errorText(e, "Couldn't load courses."));
    }
  }, [q, dept, status, teacher, sort, page, size]);

  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);
  useEffect(() => {
    api<InstructorOption[]>("/admin/instructors")
      .then((x) => setTeachers(x.filter((i) => i.courses > 0)))
      .catch(() => {});
  }, []);

  const reset = (set: (v: string) => void) => (v: string) => (set(v), setPage(1));
  const rows = data?.items ?? [];
  const by = (s: string) => n(stats?.by_status[s] ?? 0);
  const editHref = (c: AdminCourse) => `/admin/courses/${c.slug}`;
  const who = (c: AdminCourse) => (c.instructors.length ? c.instructors[0].name + (c.instructors.length > 1 ? ` +${n(c.instructors.length - 1)}` : "") : t("No instructor"));
  const aiBadge = (c: AdminCourse) =>
    c.ai_generated && (
      <Badge tone="cyan" className="!px-1.5">
        <Sparkles size={11} /> AI
      </Badge>
    );

  return (
    <>
      <PageHeader
        title="Courses"
        sub="Create courses, pick who teaches them, edit lessons and control what is published."
        actions={
          <Link href="/admin/courses/new" className={headerBtn}>
            <Plus size={16} strokeWidth={2.4} /> {t("New course")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "All courses", value: stats ? n(stats.total) : "—", icon: LibraryBig, note: stats?.without_instructor ? `${n(stats.without_instructor)} ${t("without instructor")}` : "" },
          { label: "Published", value: stats ? by("published") : "—", icon: BookCheck },
          { label: "In review", value: stats ? by("review") : "—", icon: Hourglass, note: stats?.by_status.review ? t("needs action") : "", tone: "amber" },
          { label: "Drafts", value: stats ? by("draft") : "—", icon: FilePen, note: stats?.ai_generated ? `${n(stats.ai_generated)} ${t("by AI")}` : "" },
        ]}
      />

      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(4,1fr)]">
        <SearchField label="Search courses" placeholder="Title, instructor or category" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any department" value={dept} onChange={reset(setDept)} options={departments.map((d) => [d.id, d.name] as const)} />
        <FilterSelect
          any="Any status"
          value={status}
          onChange={reset(setStatus)}
          options={[["published", "Published"], ["review", "In review"], ["scheduled", "Scheduled"], ["draft", "Draft"], ["archived", "Archived"], ["ai", "Written by AI"]]}
        />
        <FilterSelect any="Any instructor" value={teacher} onChange={reset(setTeacher)} options={teachers.map((i) => [i.id, i.name] as const)} />
        <FilterSelect any="" value={sort} onChange={setSort} options={[["updated", "Recently updated"], ["newest", "Newest"], ["title", "Title A to Z"], ["learners", "Most learners"]]} />
      </FilterBar>

      {err && <p className="mb-3 text-sm text-rose">{err}</p>}

      <ListPanel>
        <MobileList isEmpty={!!data && rows.length === 0} empty="No courses match those filters.">
          {rows.map((c) => (
            <li key={c.slug} className="p-4">
              <div className="flex items-start gap-3">
                <Cover code={c.code} hue={c.hue} banner={c.banner_url || undefined} category={c.category} className="h-11 w-11 shrink-0 rounded-lg [&>span]:hidden" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">
                    {c.title} {aiBadge(c)}
                  </p>
                  <p className="mt-0.5 text-xs text-faint">
                    {getDepartment(c.department_id)?.name} · {who(c)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <StateBadge state={c.status} />
                    <span className="tnum">
                      {n(c.lesson_count)} {t("lessons")} · {n(c.learners.toLocaleString("en-IN"))} {t("learners")}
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
              <th className="w-px whitespace-nowrap !pl-4">{t("Instructors")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Lessons")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Learners")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Status")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Updated")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.slug}>
                <td className="min-w-[17rem]">
                  <span className="flex items-center gap-3">
                    <Cover code={c.code} hue={c.hue} banner={c.banner_url || undefined} category={c.category} className="h-9 w-9 shrink-0 rounded-lg [&>span]:hidden" />
                    <span className="min-w-0">
                      <Link href={editHref(c)} className="font-medium hover:text-accent-ink">
                        {c.title}
                      </Link>{" "}
                      {aiBadge(c)}
                      <span className="block text-xs text-faint">
                        {getDepartment(c.department_id)?.name} · {t(c.level)} · {t(c.language)}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="!pl-4">
                  <span className={`flex items-center gap-2 whitespace-nowrap ${c.instructors.length ? "text-muted" : "text-faint"}`} title={c.instructors.map((i) => i.name).join(", ")}>
                    {c.instructors.length > 0 && <Avatar name={c.instructors[0].name} size={22} />} {who(c)}
                  </span>
                </td>
                <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(c.lesson_count)}</td>
                <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(c.learners.toLocaleString("en-IN"))}</td>
                <td className="whitespace-nowrap !pl-4">
                  <StateBadge state={c.status} />
                </td>
                <td className="whitespace-nowrap !pl-4 text-muted">{fmtDate(c.updated_at.slice(0, 10))}</td>
                <td className="whitespace-nowrap text-right">
                  <span className="inline-flex gap-1">
                    <RowAction icon={Pencil} label="Edit" href={editHref(c)} srLabel={`${t("Edit")} ${c.title}`} />
                    <RowAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(c)} srLabel={`${t("Delete")} ${c.title}`} />
                  </span>
                </td>
              </tr>
            ))}
            {data && rows.length === 0 && <EmptyRow cols={7} text="No courses match those filters." />}
            {!data && !err && <EmptyRow cols={7} text="Loading…" />}
          </tbody>
        </TableBox>
        <Pager total={data?.total ?? 0} page={page} size={size} onPage={setPage} onSize={(s) => (setSize(s), setPage(1))} none="No courses" />
      </ListPanel>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this course?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.title}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {t("Its modules and lessons are deleted too. This can't be undone. Courses with enrolled learners can't be deleted; archive them from the Publishing tab instead.")}
            </p>
            <ConfirmButtons
              confirm="Delete course"
              icon={Trash2}
              busy={deleting}
              onCancel={() => setToDelete(null)}
              onConfirm={async () => {
                setDeleting(true);
                try {
                  await api(`/admin/courses/${toDelete.slug}`, { method: "DELETE" });
                  toast(`${toDelete.title} ${t("deleted")}`, "warn");
                  setToDelete(null);
                  if (rows.length === 1 && page > 1) setPage(page - 1);
                  else load();
                } catch (e) {
                  toast(errorText(e, "Couldn't delete the course."), "warn");
                }
                setDeleting(false);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
