"use client";

import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { DepartmentForm } from "@/components/admin-department-form";
import { useT } from "@/lib/i18n";

/* Add a department. It shows on the website and in the course forms straight away. */
export default function NewDepartment() {
  const { t } = useT();
  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/departments" className="hover:text-text">
          {t("Departments")}
        </Link>{" "}
        / {t("Add department")}
      </nav>
      <PageHeader title="Add department" sub="It appears on the website and in the course and book forms as soon as you save." />
      <DepartmentForm dept={null} />
    </>
  );
}
