"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { RoleForm } from "@/components/admin-role-form";
import { useT } from "@/lib/i18n";

export default function NewRole() {
  const { t } = useT();
  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/access" className="hover:text-text">
          {t("Roles and permissions")}
        </Link>{" "}
        / {t("Add role")}
      </nav>
      <PageHeader
        title="Add role"
        sub="Pick the admin panel features this role opens. Give it to people from Users."
        actions={
          <Link href="/admin/access" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
            <ArrowLeft size={15} /> {t("All roles")}
          </Link>
        }
      />
      <RoleForm />
    </>
  );
}
