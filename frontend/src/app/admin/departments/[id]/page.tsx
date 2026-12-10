"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { Modal, PageHeader } from "@/components/ui";
import { ConfirmButtons } from "@/components/admin-list";
import { CategoryManager, DepartmentForm } from "@/components/admin-department-form";
import { errorText } from "@/lib/api";
import { deleteDepartment, loadDepartment, type AdminDepartment } from "@/lib/admin-courses";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Edit a department: its details, its categories, or delete it once nothing uses it. */
export default function EditDepartment() {
  const { id } = useParams<{ id: string }>();
  const { t, n } = useT();
  const { toast } = useStore();
  const router = useRouter();
  const [d, setD] = useState<AdminDepartment | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delErr, setDelErr] = useState("");

  useEffect(() => {
    loadDepartment(id).then(setD, (e) => setErr(errorText(e, "Couldn't load the department.")));
  }, [id]);

  const crumbs = (
    <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
      <Link href="/admin/departments" className="hover:text-text">
        {t("Departments")}
      </Link>{" "}
      / {d?.name ?? "…"}
    </nav>
  );

  if (err || d === null)
    return (
      <>
        {crumbs}
        <p className="text-sm text-rose">{err || t("That department doesn't exist. It may have been deleted.")}</p>
      </>
    );
  if (!d) return crumbs;

  const used = d.courses + d.books;
  return (
    <>
      {crumbs}
      <PageHeader
        title={d.name}
        sub={`${n(d.categories.length)} ${t("categories")} · ${n(d.courses)} ${t("courses")} (${n(d.published)} ${t("published")}) · ${n(d.books)} ${t("books")}`}
        actions={
          <>
            <Link href={`/departments/${d.id}`} target="_blank" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
              <ExternalLink size={15} /> {t("View on website")}
            </Link>
            <button
              type="button"
              className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem] hover:!border-rose/40 hover:!text-rose"
              disabled={used > 0}
              title={used ? t("Move or delete its courses and books first.") : undefined}
              onClick={() => setDel(true)}
            >
              <Trash2 size={15} /> {t("Delete")}
            </button>
          </>
        }
      />
      <DepartmentForm key={d.id} dept={d} onSaved={setD} />
      <CategoryManager dept={d} onChange={setD} />

      <Modal open={del} onClose={() => setDel(false)} title={t("Delete department")}>
        <p className="text-sm text-muted">
          {t("Delete")} <strong className="text-text">{d.name}</strong>? {t("It disappears from the website and the course forms. This can't be undone.")}
        </p>
        {delErr && <p className="mt-2 text-sm text-rose">{delErr}</p>}
        <ConfirmButtons
          busy={busy}
          confirm="Delete department"
          icon={Trash2}
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await deleteDepartment(d.id);
              toast(`${d.name} ${t("was deleted")}`);
              router.push("/admin/departments");
            } catch (e) {
              setDelErr(errorText(e));
              setBusy(false);
            }
          }}
        />
      </Modal>
    </>
  );
}
