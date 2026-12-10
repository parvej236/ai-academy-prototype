"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookCheck, CircleDashed, LibraryBig, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { Badge, Modal, PageHeader } from "@/components/ui";
import { CardAction, EmptyRow, FilterBar, FilterSelect, ListPanel, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn, usePaging } from "@/components/admin-list";
import { Field, inputCls } from "@/components/admin-user-form";
import { ApiError, errorText } from "@/lib/api";
import { addCategory, deleteCategory, loadDepartments, renameCategory, type AdminDepartment, type CategoryCount } from "@/lib/admin-courses";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Row = CategoryCount & { dept: AdminDepartment };
/* the open dialog: add (pick a department), rename, or delete */
type Dialog = { kind: "add"; dept: string; name: string } | { kind: "edit"; row: Row; dept: string; name: string } | { kind: "delete"; row: Row };

/* Course categories, by department, with how many courses and books use
   each. Add one to any department, rename one (its courses and books move
   with it), or delete one nothing uses. */
export default function CategoriesPage() {
  // useSearchParams needs a Suspense boundary above it
  return (
    <Suspense>
      <AdminCategories />
    </Suspense>
  );
}

function AdminCategories() {
  const params = useSearchParams();
  const { t, n, lang } = useT();
  const [depts, setDepts] = useState<AdminDepartment[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  // ?dept=… (from the Departments page) opens it filtered to that department
  const [dept, setDept] = useState(() => params.get("dept") ?? "");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("dept");
  const { toast } = useStore();
  const [dlg, setDlg] = useState<Dialog | null>(null);
  const [dlgErr, setDlgErr] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (d: Dialog) => (setDlgErr(""), setDlg(d));
  const used = (c: Row) => c.courses + c.books > 0;

  /* run a change, then put the department it returns back in the list */
  const apply = async (p: Promise<AdminDepartment>, ok: string) => {
    setBusy(true);
    setDlgErr("");
    try {
      const d = await p;
      setDepts((all) => (all ?? []).map((x) => (x.id === d.id ? d : x)));
      // a move changes two departments: reload so the old one drops it too
      if (dlg?.kind === "edit" && dlg.dept !== dlg.row.dept.id) loadDepartments().then(setDepts, () => {});
      toast(ok);
      setDlg(null);
    } catch (e) {
      setDlgErr(e instanceof ApiError ? e.message : errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dlg) return;
    if (dlg.kind === "delete") return apply(deleteCategory(dlg.row.dept.id, dlg.row.name), t("Category deleted"));
    const v = dlg.name.trim();
    if (v.length < 2) return setDlgErr(t("Use at least 2 characters."));
    if (dlg.kind === "add") {
      if (!dlg.dept) return setDlgErr(t("Pick a department."));
      return apply(addCategory(dlg.dept, v), t("Category added"));
    }
    const moving = dlg.dept !== dlg.row.dept.id;
    if (v === dlg.row.name && !moving) return setDlg(null);
    return apply(renameCategory(dlg.row.dept.id, dlg.row.name, v, moving ? dlg.dept : undefined), t(moving ? "Category moved" : "Category renamed"));
  };

  useEffect(() => {
    loadDepartments().then(setDepts, (e) => setErr(errorText(e, "Couldn't load categories.")));
  }, []);

  const deptName = (d: AdminDepartment) => (lang === "bn" && d.name_bn ? d.name_bn : d.name);
  const all = useMemo<Row[]>(() => (depts ?? []).flatMap((d) => d.categories.map((c) => ({ ...c, dept: d }))), [depts]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const r = all.filter(
      (c) =>
        (!dept || c.dept.id === dept) &&
        (!needle || c.name.toLowerCase().includes(needle)) &&
        (status === "" || (status === "used" ? c.courses + c.books > 0 : status === "published" ? c.published > 0 : status === "unlisted" ? !c.listed : c.courses + c.books === 0)),
    );
    const by: Record<string, (a: Row, b: Row) => number> = {
      // department order, then the department's own category order (already the list order)
      dept: (a, b) => a.dept.position - b.dept.position || a.dept.name.localeCompare(b.dept.name),
      name: (a, b) => a.name.localeCompare(b.name),
      courses: (a, b) => b.courses - a.courses || a.name.localeCompare(b.name),
      books: (a, b) => b.books - a.books || a.name.localeCompare(b.name),
    };
    return [...r].sort(by[sort]);
  }, [all, dept, q, status, sort]);
  const paging = usePaging(rows);
  const filter = (f: (v: string) => void) => (v: string) => (f(v), paging.reset());
  const none = q || dept || status ? "No categories match those filters." : "No categories yet.";
  /* the department as a small chip in its own colour */
  const deptChip = (d: AdminDepartment) => (
    <Link href={`/admin/departments/${d.id}`} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted hover:text-text">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `hsl(${d.hue} 55% 45%)` }} aria-hidden />
      {deptName(d)}
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Categories"
        sub="The topics courses are filed under inside each department. Pick a category when you create or edit a course."
        actions={
          <button type="button" className={headerBtn} disabled={!depts?.length} onClick={() => open({ kind: "add", dept: dept || depts?.[0]?.id || "", name: "" })}>
            <Plus size={15} /> {t("Add category")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Categories", value: depts ? n(all.length) : "—", icon: Tags },
          { label: "In use", value: depts ? n(all.filter(used).length) : "—", icon: LibraryBig },
          { label: "With published courses", value: depts ? n(all.filter((c) => c.published > 0).length) : "—", icon: BookCheck },
          { label: "Empty", value: depts ? n(all.filter((c) => !used(c)).length) : "—", icon: CircleDashed, tone: "amber" },
        ]}
      />

      <FilterBar>
        <SearchField label="Search categories" placeholder="Category name" value={q} onChange={filter(setQ)} />
        <FilterSelect any="Any department" value={dept} onChange={filter(setDept)} options={(depts ?? []).map((d) => [d.id, `${deptName(d)} (${n(d.categories.length)})`] as const)} />
        <FilterSelect
          any="Any status"
          value={status}
          onChange={filter(setStatus)}
          options={[
            ["used", "In use"],
            ["published", "Has published courses"],
            ["empty", "Empty"],
            ["unlisted", "Not listed"],
          ]}
        />
        <FilterSelect
          any=""
          value={sort}
          onChange={filter(setSort)}
          options={[
            ["dept", "Sort: by department"],
            ["name", "Sort: name A–Z"],
            ["courses", "Sort: most courses"],
            ["books", "Sort: most books"],
          ]}
        />
      </FilterBar>

      {err && <p className="mb-3 text-sm text-rose">{err}</p>}

      <ListPanel>
        <MobileList isEmpty={!!depts && rows.length === 0} empty={none}>
          {paging.rows.map((c) => (
            <li key={`${c.dept.id}-${c.name}`} className="flex items-center justify-between gap-3 p-4">
              <span className="min-w-0">
                <span className="block font-semibold">{c.name}</span>
                <span className="mt-1 block">
                  {deptChip(c.dept)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="tnum mr-1 text-xs text-muted">
                  {n(c.courses)} {t("courses")}
                </span>
                <CardAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${c.name}`} onClick={() => open({ kind: "edit", row: c, dept: c.dept.id, name: c.name })} />
                {c.listed && <CardAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${c.name}`} danger disabled={used(c)} onClick={() => open({ kind: "delete", row: c })} />}
              </span>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Category")}</th>
              <th>{t("Department")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Courses")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Published")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Books")}</th>
              <th className="w-px whitespace-nowrap !pl-4">{t("Status")}</th>
              <th className="w-px whitespace-nowrap !pl-4 text-right">{t("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((c) => (
              <tr key={`${c.dept.id}-${c.name}`}>
                <td className="font-medium">{c.name}</td>
                <td>
                  {deptChip(c.dept)}
                </td>
                <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(c.courses)}</td>
                <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(c.published)}</td>
                <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(c.books)}</td>
                <td className="whitespace-nowrap !pl-4">
                  {!c.listed ? (
                    <Badge tone="amber" dot>
                      {t("Not listed")}
                    </Badge>
                  ) : used(c) ? (
                    <Badge tone="mint" dot>
                      {t("In use")}
                    </Badge>
                  ) : (
                    <Badge dot>{t("Empty")}</Badge>
                  )}
                </td>
                <td className="whitespace-nowrap !pl-4">
                  <span className="flex justify-end gap-1">
                    <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${c.name}`} onClick={() => open({ kind: "edit", row: c, dept: c.dept.id, name: c.name })} />
                    {c.listed && (
                      <RowAction
                        icon={Trash2}
                        label="Delete"
                        srLabel={`${t("Delete")} ${c.name}`}
                        danger
                        disabled={used(c)}
                        title={used(c) ? t("In use. Move its courses and books first, or rename it.") : undefined}
                        onClick={() => open({ kind: "delete", row: c })}
                      />
                    )}
                  </span>
                </td>
              </tr>
            ))}
            {depts && rows.length === 0 && <EmptyRow cols={7} text={none} />}
            {!depts && !err && <EmptyRow cols={7} text="Loading…" />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none={none} />
      </ListPanel>

      <Modal open={!!dlg} onClose={() => setDlg(null)} title={t(dlg?.kind === "add" ? "Add category" : dlg?.kind === "edit" ? "Edit category" : "Delete category")}>
        <form onSubmit={submit} noValidate>
          {dlg?.kind === "delete" ? (
            <p className="text-sm text-muted">
              {t("Delete")} <strong className="text-text">{dlg.row.name}</strong> {t("from")} {deptName(dlg.row.dept)}? {t("No course or book uses it.")}
            </p>
          ) : dlg ? (
            <div className="grid gap-4">
              <Field label="Department" required hint={dlg.kind === "edit" && used(dlg.row) && dlg.dept !== dlg.row.dept.id ? "Moving it takes its courses and books along." : undefined}>
                  <select className={inputCls} value={dlg.dept} onChange={(e) => setDlg({ ...dlg, dept: e.target.value })}>
                    {(depts ?? []).map((d) => (
                      <option key={d.id} value={d.id}>
                        {deptName(d)}
                      </option>
                    ))}
                  </select>
                </Field>
              {dlg.kind === "edit" && (
                <p className="-mt-1 text-xs text-faint">
                  {t("Used by")} {n(dlg.row.courses)} {t(dlg.row.courses === 1 ? "course" : "courses")} {t("and")} {n(dlg.row.books)} {t(dlg.row.books === 1 ? "book" : "books")}. {used(dlg.row) ? t("They follow any change.") : ""}
                </p>
              )}
              <Field label="Category name" required>
                <input className={inputCls} value={dlg.name} autoFocus maxLength={80} onChange={(e) => setDlg({ ...dlg, name: e.target.value })} placeholder={t("e.g. Port charges")} />
              </Field>
            </div>
          ) : null}
          {dlgErr && <p className="mt-3 text-sm text-rose">{dlgErr}</p>}
          <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button type="button" className="btn btn-glass !rounded-lg sm:btn-ghost" disabled={busy} onClick={() => setDlg(null)}>
              {t("Cancel")}
            </button>
            {dlg?.kind === "delete" ? (
              <button className="btn btn-danger !rounded-lg" disabled={busy}>
                <Trash2 size={15} /> {t("Delete")}
              </button>
            ) : (
              <button className="btn btn-primary !rounded-lg" disabled={busy}>
                {dlg?.kind === "add" ? <Plus size={15} /> : <Pencil size={15} />} {t(busy ? "Saving…" : dlg?.kind === "add" ? "Add category" : "Save changes")}
              </button>
            )}
          </div>
        </form>
      </Modal>
    </>
  );
}
