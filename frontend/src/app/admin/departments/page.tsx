"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookCheck, Building2, ExternalLink, LayoutGrid, LibraryBig, List, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { Modal, PageHeader, cx } from "@/components/ui";
import { CardAction, ConfirmButtons, EmptyRow, FilterBar, FilterSelect, ListPanel, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn, usePaging } from "@/components/admin-list";
import { errorText } from "@/lib/api";
import { deleteDepartment, loadDepartments, type AdminDepartment } from "@/lib/admin-courses";
import { DeptArtFor } from "@/components/illustrations";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type View = "cards" | "table";
const VIEW_KEY = "admin.departments.view";

/* The departments courses belong to. Cards (cover, figures, categories)
   or a compact table; search, filter, sort and pages. Add one, open one to
   edit its details, cover and categories, or delete one nothing uses. */
export default function AdminDepartments() {
  const { t, n, lang } = useT();
  const [rows, setRows] = useState<AdminDepartment[] | null>(null);
  const [err, setErr] = useState("");
  const { toast } = useStore();
  const [toDelete, setToDelete] = useState<AdminDepartment | null>(null);
  const [busy, setBusy] = useState(false);
  const [delErr, setDelErr] = useState("");
  const [q, setQ] = useState("");
  const [usage, setUsage] = useState("");
  const [sort, setSort] = useState("order");
  const [view, setView] = useState<View>(() => (typeof window !== "undefined" && localStorage.getItem(VIEW_KEY) === "table" ? "table" : "cards"));

  useEffect(() => {
    loadDepartments().then(setRows, (e) => setErr(errorText(e, "Couldn't load departments.")));
  }, []);

  const all = useMemo(() => rows ?? [], [rows]);
  const sum = (f: (d: AdminDepartment) => number) => n(all.reduce((s, d) => s + f(d), 0));
  const name = (d: AdminDepartment) => (lang === "bn" && d.name_bn ? d.name_bn : d.name);
  const other = (d: AdminDepartment) => (lang === "bn" ? d.name : d.name_bn);
  const inUse = (d: AdminDepartment) => d.courses + d.books > 0;

  /* search: name (both languages), tagline and category names */
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const r = all.filter(
      (d) =>
        (!needle || [d.name, d.name_bn, d.tagline, ...d.categories.map((c) => c.name)].some((x) => x.toLowerCase().includes(needle))) &&
        (usage === "" || (usage === "published" ? d.published > 0 : usage === "courses" ? d.courses > 0 : usage === "books" ? d.books > 0 : d.courses + d.books === 0)),
    );
    const by: Record<string, (a: AdminDepartment, b: AdminDepartment) => number> = {
      order: (a, b) => a.position - b.position || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
      courses: (a, b) => b.courses - a.courses || a.name.localeCompare(b.name),
      categories: (a, b) => b.categories.length - a.categories.length || a.name.localeCompare(b.name),
    };
    return [...r].sort(by[sort]);
  }, [all, q, usage, sort]);
  const paging = usePaging(list);
  const filter = (f: (v: string) => void) => (v: string) => (f(v), paging.reset());
  const none = q || usage ? "No departments match those filters." : "No departments yet.";
  const pickView = (v: View) => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };
  const askDelete = (d: AdminDepartment) => (setDelErr(""), setToDelete(d));

  /* published share of a department's courses, as a thin blue bar */
  const published = (d: AdminDepartment, label = true) => (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted">{label ? t("Published") : `${n(d.courses ? Math.round((d.published / d.courses) * 100) : 0)}%`}</span>
        <span className="tnum font-medium">
          {n(d.published)} / {n(d.courses)}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-accent/12" role="presentation">
        <div className="h-full rounded-full bg-accent" style={{ width: `${d.courses ? Math.round((d.published / d.courses) * 100) : 0}%` }} />
      </div>
    </div>
  );
  const chips = (d: AdminDepartment, max: number) => (
    <span className="flex flex-wrap gap-1.5">
      {d.categories.slice(0, max).map((c) => (
        <span key={c.name} className="rounded-md bg-accent/8 px-2 py-0.5 text-[0.72rem] font-medium text-accent-ink">
          {c.name}
        </span>
      ))}
      {d.categories.length > max && (
        <Link href={`/admin/categories?dept=${d.id}`} className="self-center rounded-md px-1 text-[0.72rem] font-semibold text-accent-ink hover:underline">
          +{n(d.categories.length - max)} {t("more")}
        </Link>
      )}
      {d.categories.length === 0 && <span className="text-xs text-faint">{t("No categories yet")}</span>}
    </span>
  );

  return (
    <>
      <PageHeader
        title="Departments"
        sub="The departments courses and books are filed under. Each has a cover photo and its own categories."
        actions={
          <Link href="/admin/departments/new" className={headerBtn}>
            <Plus size={15} /> {t("Add department")}
          </Link>
        }
      />

      <StatStrip
        items={[
          { label: "Departments", value: rows ? n(all.length) : "—", icon: Building2 },
          { label: "Categories", value: rows ? sum((d) => d.categories.length) : "—", icon: Tags },
          { label: "All courses", value: rows ? sum((d) => d.courses) : "—", icon: LibraryBig },
          { label: "Published", value: rows ? sum((d) => d.published) : "—", icon: BookCheck },
        ]}
      />

      <div className="mb-4 flex flex-col gap-2 sm:gap-3 lg:flex-row">
        <div className="min-w-0 flex-1 [&>div]:!mb-0">
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr_1fr]">
            <SearchField label="Search departments" placeholder="Name or category" value={q} onChange={filter(setQ)} />
            <FilterSelect
              any="Any usage"
              value={usage}
              onChange={filter(setUsage)}
              options={[
                ["published", "Has published courses"],
                ["courses", "Has courses"],
                ["books", "Has books"],
                ["unused", "Nothing uses it"],
              ]}
            />
            <FilterSelect
              any=""
              value={sort}
              onChange={filter(setSort)}
              options={[
                ["order", "Sort: website order"],
                ["name", "Sort: name A–Z"],
                ["courses", "Sort: most courses"],
                ["categories", "Sort: most categories"],
              ]}
            />
          </FilterBar>
        </div>
        <div className="hidden shrink-0 rounded-lg border border-line bg-surface p-1 md:flex" role="group" aria-label={t("View")}>
          {(
            [
              ["cards", LayoutGrid, "Cards"],
              ["table", List, "Table"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => pickView(v)}
              className={cx("flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors", view === v ? "bg-accent text-on-accent" : "text-muted hover:bg-tint/[0.05] hover:text-text")}
            >
              <Icon size={15} /> {t(label)}
            </button>
          ))}
        </div>
      </div>

      {err && <p className="mb-3 text-sm text-rose">{err}</p>}

      {view === "cards" ? (
        <>
          {!rows && !err && <p className="py-16 text-center text-sm text-faint">{t("Loading…")}</p>}
          {rows && list.length === 0 && <p className="glass py-16 text-center text-sm text-faint">{t(none)}</p>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {paging.rows.map((d) => (
              <article key={d.id} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-[border-color,box-shadow] duration-200 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/5">
                <Link href={`/admin/departments/${d.id}`} className="relative block overflow-hidden border-b border-line" aria-label={`${t("Edit")} ${d.name}`}>
                  <DeptArtFor id={d.id} hue={d.hue} cover={d.cover_url || undefined} className="w-full transition-transform duration-300 ease-out group-hover:scale-[1.02]" />
                  {!d.cover_url && <span className="absolute right-3 top-3 rounded-md bg-surface/95 px-2 py-0.5 text-[0.72rem] font-medium text-faint shadow-sm">{t("No cover photo")}</span>}
                </Link>
                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="truncate text-base font-semibold">
                      <Link href={`/admin/departments/${d.id}`} className="hover:text-accent-ink">
                        {name(d)}
                      </Link>
                    </h3>
                    {other(d) && <span className="shrink-0 text-xs text-faint">{other(d)}</span>}
                  </div>
                  <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{d.tagline || t("No tagline yet")}</p>

                  <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-surface-2 text-center">
                    {(
                      [
                        ["Courses", d.courses],
                        ["Books", d.books],
                        ["Categories", d.categories.length],
                      ] as const
                    ).map(([label, v]) => (
                      <div key={label} className="px-2 py-2.5">
                        <dd className="tnum text-lg font-bold leading-none">{n(v)}</dd>
                        <dt className="mt-1 text-[0.7rem] text-faint">{t(label)}</dt>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-4">{published(d)}</div>
                  <div className="mt-4">{chips(d, 3)}</div>

                  <div className="mt-auto flex items-center gap-2 border-t border-line pt-4">
                    <Link href={`/admin/departments/${d.id}`} className="btn btn-primary btn-sm !h-9 !rounded-lg">
                      <Pencil size={14} /> {t("Edit")}
                    </Link>
                    <Link href={`/departments/${d.id}`} target="_blank" className="btn btn-ghost btn-sm !h-9 !rounded-lg" title={t("View on website")}>
                      <ExternalLink size={14} /> <span className="hidden sm:inline">{t("Website")}</span>
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm ml-auto !h-9 !rounded-lg !px-2.5 hover:!bg-rose/10 hover:!text-rose"
                      disabled={inUse(d)}
                      title={inUse(d) ? t("Move or delete its courses and books first.") : t("Delete")}
                      aria-label={`${t("Delete")} ${d.name}`}
                      onClick={() => askDelete(d)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {list.length > 0 && (
            <div className="glass mt-4 overflow-hidden !rounded-xl [&>div]:border-t-0">
              <Pager {...paging.pager} none={none} />
            </div>
          )}
        </>
      ) : (
        <ListPanel>
          <MobileList isEmpty={!!rows && list.length === 0} empty={none}>
            {paging.rows.map((d) => (
              <li key={d.id} className="p-4">
                <DeptArtFor id={d.id} hue={d.hue} cover={d.cover_url || undefined} className="mb-3 w-full rounded-lg border border-line" />
                <p className="font-semibold">{name(d)}</p>
                <p className="mt-0.5 text-xs text-faint">{d.tagline}</p>
                <p className="mt-2 text-xs text-muted">
                  {n(d.categories.length)} {t("categories")} · {n(d.courses)} {t("courses")} ({n(d.published)} {t("published")})
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <CardAction icon={Pencil} label="Edit" href={`/admin/departments/${d.id}`} />
                  <CardAction icon={Trash2} label="Delete" danger disabled={inUse(d)} onClick={() => askDelete(d)} />
                </div>
              </li>
            ))}
          </MobileList>
          <TableBox>
            <thead>
              <tr>
                <th>{t("Department")}</th>
                <th>{t("Categories")}</th>
                <th className="w-px whitespace-nowrap !pl-4">{t("Courses")}</th>
                <th className="w-44 !pl-4">{t("Published")}</th>
                <th className="w-px whitespace-nowrap !pl-4">{t("Books")}</th>
                <th className="w-px whitespace-nowrap !pl-4 text-right">{t("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {paging.rows.map((d) => (
                <tr key={d.id}>
                  <td className="min-w-[16rem]">
                    <span className="flex items-center gap-3">
                      <DeptArtFor id={d.id} hue={d.hue} cover={d.cover_url || undefined} className="h-11 w-[4.4rem] shrink-0 rounded-md border border-line" />
                      <span className="min-w-0">
                        <Link href={`/admin/departments/${d.id}`} className="block font-medium hover:text-accent-ink hover:underline">
                          {name(d)}
                        </Link>
                        <span className="line-clamp-1 block text-xs text-faint">{d.tagline}</span>
                      </span>
                    </span>
                  </td>
                  <td>{chips(d, 4)}</td>
                  <td className="tnum whitespace-nowrap !pl-4 font-medium">{n(d.courses)}</td>
                  <td className="!pl-4">{published(d, false)}</td>
                  <td className="tnum whitespace-nowrap !pl-4 text-muted">{n(d.books)}</td>
                  <td className="whitespace-nowrap !pl-4">
                    <span className="flex justify-end gap-1">
                      <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${d.name}`} href={`/admin/departments/${d.id}`} />
                      <RowAction
                        icon={Trash2}
                        label="Delete"
                        srLabel={`${t("Delete")} ${d.name}`}
                        danger
                        disabled={inUse(d)}
                        title={inUse(d) ? t("Move or delete its courses and books first.") : undefined}
                        onClick={() => askDelete(d)}
                      />
                    </span>
                  </td>
                </tr>
              ))}
              {rows && list.length === 0 && <EmptyRow cols={6} text={none} />}
              {!rows && !err && <EmptyRow cols={6} text="Loading…" />}
            </tbody>
          </TableBox>
          <Pager {...paging.pager} none={none} />
        </ListPanel>
      )}

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete department")}>
        <p className="text-sm text-muted">
          {t("Delete")} <strong className="text-text">{toDelete?.name}</strong>? {t("It disappears from the website and the course forms. This can't be undone.")}
        </p>
        {delErr && <p className="mt-2 text-sm text-rose">{delErr}</p>}
        <ConfirmButtons
          busy={busy}
          confirm="Delete department"
          icon={Trash2}
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            if (!toDelete) return;
            setBusy(true);
            try {
              await deleteDepartment(toDelete.id);
              setRows((r) => (r ?? []).filter((x) => x.id !== toDelete.id));
              toast(`${toDelete.name} ${t("was deleted")}`);
              setToDelete(null);
            } catch (e) {
              setDelErr(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </Modal>
    </>
  );
}
