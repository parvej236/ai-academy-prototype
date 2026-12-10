"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { RoleForm, RolePeople } from "@/components/admin-role-form";
import { api, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can, useStore } from "@/lib/store";
import type { AccessRole } from "@/lib/admin-users";

export default function EditRole() {
  const { id } = useParams<{ id: string }>();
  const { t, n } = useT();
  const [role, setRole] = useState<AccessRole | null>(null);
  const [err, setErr] = useState("");
  const { user: me } = useStore();

  // there's no single-role endpoint; the list is short
  const load = useCallback(
    () =>
      api<AccessRole[]>("/admin/roles")
        .then((all) => {
          const r = all.find((x) => x.id === id);
          if (r) setRole(r);
          else setErr("missing");
        })
        .catch((e) => setErr(errorText(e))),
    [id],
  );
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const back = (
    <Link href="/admin/access" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("All roles")}
    </Link>
  );

  if (err === "missing")
    return (
      <div className="max-w-4xl rounded-lg border border-line bg-surface">
        <Empty title="Role not found" body="It may have been deleted." action={back} />
      </div>
    );
  if (err) return <p className="py-16 text-center text-sm text-rose">{err}</p>;
  if (!role) return <p className="py-16 text-center text-sm text-muted">{t("Loading…")}</p>;

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/access" className="hover:text-text">
          {t("Roles and permissions")}
        </Link>{" "}
        / {role.name}
      </nav>
      <PageHeader title={role.key === "super_admin" ? "Super admin" : "Edit role"} sub={`${role.name} · ${n(role.users)} ${t(role.users === 1 ? "person" : "people")}`} actions={back} />
      <RoleForm key={role.id} role={role} />
      {can(me, "users") && <RolePeople role={role} onChanged={load} />}
    </>
  );
}
