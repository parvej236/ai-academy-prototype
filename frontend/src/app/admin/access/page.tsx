"use client";

import { useState } from "react";
import { Building2, Check, Pause, Pencil, Play, Plus, Save, ShieldCheck, Users, KeySquare } from "lucide-react";
import { Badge, Bar, Modal, PageHeader, cx } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import { CardAction, EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, Pager, RowAction, SearchField, StatStrip, TableBox, headerBtn, usePaging } from "@/components/admin-list";
import { permissions, rolePerms, roles, tenants as seed } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Tenant = (typeof seed)[number];
type Draft = { id?: string; name: string; admin: string; seats: string };
const tenantTone = { active: "mint", trial: "amber", suspended: "rose" } as const;
const statusName = { active: "Active", trial: "Trial", suspended: "Suspended" } as const;

export default function Access() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"roles" | "tenants">("roles");
  const [matrix, setMatrix] = useState<Record<string, string[]>>(rolePerms);
  const [dirty, setDirty] = useState(false);
  const [tenants, setTenants] = useState<Tenant[]>(seed);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});

  const rows = tenants.filter((x) => (!q.trim() || `${x.name} ${x.admin}`.toLowerCase().includes(q.trim().toLowerCase())) && (!status || x.status === status));
  const paging = usePaging(rows);

  const toggle = (role: string, p: string) => {
    if (role === "super") return toast(t("Super admin always has every permission."), "warn");
    const cur = matrix[role];
    setMatrix({ ...matrix, [role]: cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p] });
    setDirty(true);
  };
  const setTenantStatus = (x: Tenant, s: Tenant["status"]) => {
    setTenants(tenants.map((y) => (y.id === x.id ? { ...y, status: s } : y)));
    toast(s === "suspended" ? `${x.name} ${t("suspended. Staff lose access at once.")}` : `${x.name} ${t("reactivated")}`, s === "suspended" ? "warn" : "ok");
  };
  const openDraft = (x?: Tenant) => {
    setErrs({});
    setDraft(x ? { id: x.id, name: x.name, admin: x.admin, seats: String(x.seats) } : { name: "", admin: "", seats: "5" });
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const seats = Number(draft.seats);
    const used = draft.id ? (tenants.find((x) => x.id === draft.id)?.used ?? 0) : 0;
    const er: Record<string, string> = {};
    if (draft.name.trim().length < 3) er.name = t("Enter the firm's name.");
    if (!/^\S+@\S+\.\S+$/.test(draft.admin.trim())) er.admin = t("Enter a valid email address.");
    if (!Number.isInteger(seats) || seats < 5) er.seats = t("At least 5 seats.");
    else if (seats < used) er.seats = `${n(used)} ${t("seats are already in use.")}`;
    setErrs(er);
    if (Object.keys(er).length) return;
    if (draft.id) {
      setTenants(tenants.map((x) => (x.id === draft.id ? { ...x, name: draft.name.trim(), admin: draft.admin.trim(), seats } : x)));
      toast(t("Saved"));
    } else {
      setTenants([...tenants, { id: "tn" + tenants.length + draft.name.length, name: draft.name.trim(), admin: draft.admin.trim(), seats, used: 0, plan: "Firm", status: "trial", renews: "—" }]);
      toast(`${draft.name.trim()} ${t("created with a 14-day trial")}`);
    }
    setDraft(null);
  };

  const seatsCell = (x: Tenant) => (
    <span className="flex min-w-[140px] items-center gap-2">
      <Bar value={(x.used / x.seats) * 100} className="flex-1" tone={x.used >= x.seats ? "amber" : "mint"} />
      <span className="tnum text-xs text-muted">
        {n(x.used)}/{n(x.seats)}
      </span>
    </span>
  );
  const statusAction = (x: Tenant, card?: boolean) => {
    const A = card ? CardAction : RowAction;
    return x.status === "suspended" ? <A icon={Play} label="Reactivate" onClick={() => setTenantStatus(x, "active")} /> : <A icon={Pause} label="Suspend" danger onClick={() => setTenantStatus(x, "suspended")} />;
  };

  return (
    <>
      <PageHeader
        title="Roles and tenants"
        sub="Global role-based access control, and firm workspaces (tenants) with their own seats and admins."
        actions={
          tab === "tenants" ? (
            <button className={headerBtn} onClick={() => openDraft()}>
              <Plus size={16} strokeWidth={2.4} /> {t("New firm workspace")}
            </button>
          ) : (
            <button
              className={headerBtn}
              disabled={!dirty}
              onClick={() => {
                setDirty(false);
                toast(t("Permission changes saved and logged"));
              }}
            >
              <Save size={15} /> {t("Save permissions")}
            </button>
          )
        }
      />

      <StatStrip
        items={[
          { label: "Roles", value: n(roles.length), icon: ShieldCheck },
          { label: "Permissions", value: n(permissions.length), icon: KeySquare },
          { label: "Firm workspaces", value: n(tenants.length), icon: Building2 },
          { label: "Firm seats in use", value: n(tenants.reduce((s, x) => s + x.used, 0)), icon: Users },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "roles", label: "Roles and permissions", count: roles.length },
          { id: "tenants", label: "Firm workspaces", count: tenants.length },
        ]}
      />

      {tab === "roles" ? (
        <>
          {dirty && <p className="mb-3 border border-amber/30 bg-amber/[0.06] px-4 py-2.5 text-sm">{t("You have unsaved permission changes.")}</p>}
          <ListPanel>
            <div className="relative overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-[1] bg-white">{t("Permission")}</th>
                    {roles.map((r) => (
                      <th key={r.id} className="text-center">
                        {t(r.name)}
                        <span className="tnum block text-[0.68rem] font-normal">
                          {n(r.users.toLocaleString("en-IN"))} {t("users")}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {permissions.map((p) => (
                    <tr key={p}>
                      <td className="sticky left-0 z-[1] bg-white font-medium">{t(p)}</td>
                      {roles.map((r) => {
                        const on = matrix[r.id].includes(p);
                        return (
                          <td key={r.id} className="text-center">
                            <button
                              onClick={() => toggle(r.id, p)}
                              role="checkbox"
                              aria-checked={on}
                              aria-label={`${t(r.name)}: ${t(p)}`}
                              className={cx("mx-auto flex h-5 w-5 items-center justify-center rounded border transition-colors", on ? "border-accent bg-accent text-white" : "border-tint/25 bg-white hover:border-accent/60")}
                            >
                              {on && <Check size={12} strokeWidth={3} />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ListPanel>
        </>
      ) : (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr]">
            <SearchField label="Search workspaces" placeholder="Firm or admin" value={q} onChange={(v) => (setQ(v), paging.reset())} />
            <FilterSelect any="Any status" value={status} onChange={(v) => (setStatus(v), paging.reset())} options={Object.entries(statusName)} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={rows.length === 0} empty="No workspaces match those filters.">
              {paging.rows.map((x) => (
                <li key={x.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{x.name}</p>
                      <p className="truncate text-sm text-muted">{x.admin}</p>
                    </div>
                    <Badge tone={tenantTone[x.status as keyof typeof tenantTone]} dot>
                      {t(statusName[x.status as keyof typeof statusName])}
                    </Badge>
                  </div>
                  <div className="mt-3">{seatsCell(x)}</div>
                  <p className="tnum mt-1 text-xs text-faint">
                    {t("Renews")} {x.renews}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={Pencil} label="Edit" onClick={() => openDraft(x)} />
                    {statusAction(x, true)}
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Firm")}</th>
                  <th className="w-[200px] !pl-6">{t("Seats used")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Renews")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-tint/[0.06] text-muted">
                          <Building2 size={15} />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium">{x.name}</span>
                          <span className="block text-xs text-faint">{x.admin}</span>
                        </span>
                      </span>
                    </td>
                    <td className="!pl-6">{seatsCell(x)}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{x.renews}</td>
                    <td className="!pl-6">
                      <Badge tone={tenantTone[x.status as keyof typeof tenantTone]} dot>
                        {t(statusName[x.status as keyof typeof statusName])}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${x.name}`} onClick={() => openDraft(x)} />
                        {statusAction(x)}
                      </span>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow cols={5} text="No workspaces match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No workspaces" />
          </ListPanel>
        </>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit firm workspace") : t("New firm workspace")}>
        {draft && (
          <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <RequiredNote />
            <Field label="Firm name" error={errs.name} wide required>
              <input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Firm admin email" error={errs.admin} required>
              <input className={inputCls} type="email" value={draft.admin} onChange={(e) => setDraft({ ...draft, admin: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Seats" error={errs.seats} hint="At least 5." required>
              <input type="number" min={5} className={`${inputCls} tnum`} value={draft.seats} onChange={(e) => setDraft({ ...draft, seats: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{draft.id ? t("Save changes") : t("Create workspace")}</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
