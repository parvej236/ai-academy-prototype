"use client";

import { useState } from "react";
import { Award, BadgeCheck, Ban, Clock, FileBadge, Pencil, RotateCcw } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { Field } from "@/components/admin-user-form";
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
  usePaging,
} from "@/components/admin-list";
import { certTemplates, certificates as seed, fmtDate, getCourse, type Certificate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const statusTone = { valid: "mint", revoked: "rose", pending: "amber" } as const;
const statusName = { valid: "Valid", revoked: "Revoked", pending: "Pending" } as const;

export default function AdminCertificates() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"issued" | "templates" | "rules">("issued");
  const [certs, setCerts] = useState(seed);
  const [revoke, setRevoke] = useState<Certificate | null>(null);
  const [reason, setReason] = useState("");
  const [rules, setRules] = useState({ auto: true, merit: true, review: false, expiry: false });

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [course, setCourse] = useState("");
  const [sort, setSort] = useState("newest");

  const courseTitle = (id: string) => getCourse(id)?.title ?? id;
  const courses = [...new Set(certs.map((c) => c.course))];
  const shown = certs
    .filter((c) => {
      const s = q.trim().toLowerCase();
      return (!s || `${c.serial} ${c.student}`.toLowerCase().includes(s)) && (!status || c.status === status) && (!course || c.course === course);
    })
    .sort((a, b) => (sort === "oldest" ? a.issued.localeCompare(b.issued) : sort === "score" ? b.score - a.score : b.issued.localeCompare(a.issued)));
  const paging = usePaging(shown);
  const count = (s: Certificate["status"]) => certs.filter((c) => c.status === s).length;

  const setState = (c: Certificate, s: Certificate["status"], msg: string) => {
    setCerts(certs.map((x) => (x.id === c.id ? { ...x, status: s } : x)));
    toast(msg);
  };

  // the one action that fits the certificate's state
  const action = (c: Certificate, Comp: typeof RowAction | typeof CardAction) =>
    c.status === "pending" ? (
      <Comp icon={BadgeCheck} label="Issue" srLabel={`${t("Issue")} ${c.serial}`} onClick={() => setState(c, "valid", `${t("Issued")} ${c.serial} ${t("to")} ${c.student}`)} />
    ) : c.status === "valid" ? (
      <Comp
        icon={Ban}
        label="Revoke"
        srLabel={`${t("Revoke")} ${c.serial}`}
        danger
        onClick={() => {
          setRevoke(c);
          setReason("");
        }}
      />
    ) : (
      <Comp icon={RotateCcw} label="Reinstate" srLabel={`${t("Reinstate")} ${c.serial}`} onClick={() => setState(c, "valid", `${c.serial} ${t("reinstated")}`)} />
    );

  return (
    <>
      <PageHeader title="Certificates" sub="Templates, issuance and revocation. Revoked certificates show as revoked on the public verification page immediately." />

      <StatStrip
        items={[
          { label: "Valid", value: n(count("valid")), icon: Award },
          { label: "Waiting to issue", value: n(count("pending")), icon: Clock, note: count("pending") ? t("needs action") : "", tone: "amber" },
          { label: "Revoked", value: n(count("revoked")), icon: Ban },
          { label: "Templates", value: n(certTemplates.length), icon: FileBadge },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "issued", label: "Issued", count: certs.length },
          { id: "templates", label: "Templates", count: certTemplates.length },
          { id: "rules", label: "Issuance rules" },
        ]}
      />

      {tab === "issued" && (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(3,1fr)]">
            <SearchField label="Search certificates" placeholder="Serial or learner" value={q} onChange={(v) => (setQ(v), paging.reset())} />
            <FilterSelect any="Any status" value={status} onChange={(v) => (setStatus(v), paging.reset())} options={[["valid", "Valid"], ["pending", "Pending"], ["revoked", "Revoked"]]} />
            <FilterSelect any="Any course" value={course} onChange={(v) => (setCourse(v), paging.reset())} options={courses.map((c) => [c, courseTitle(c)] as const)} />
            <FilterSelect any="" value={sort} onChange={setSort} options={[["newest", "Newest first"], ["oldest", "Oldest first"], ["score", "Highest score"]]} />
          </FilterBar>

          <ListPanel>
            <MobileList isEmpty={shown.length === 0} empty="No certificates match those filters.">
              {paging.rows.map((c) => (
                <li key={c.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{c.student}</p>
                      <p className="tnum text-sm text-muted">{c.serial}</p>
                    </div>
                    <Badge tone={statusTone[c.status]} dot>
                      {t(statusName[c.status])}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-muted">{courseTitle(c.course)}</p>
                  <p className="tnum mt-0.5 text-xs text-faint">
                    {t("Score")} {n(c.score)}% · {t(c.template)} · {fmtDate(c.issued)}
                  </p>
                  <div className="mt-3 grid">{action(c, CardAction)}</div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th className="w-px whitespace-nowrap">{t("Serial")}</th>
                  <th className="!pl-6">{t("Learner and course")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Score")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Template")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Issued")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.rows.map((c) => (
                  <tr key={c.id}>
                    <td className="tnum whitespace-nowrap font-medium">{c.serial}</td>
                    <td className="!pl-6">
                      <span className="block font-medium">{c.student}</span>
                      <span className="block text-xs text-faint">{courseTitle(c.course)}</span>
                    </td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{n(c.score)}%</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{t(c.template)}</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(c.issued)}</td>
                    <td className="whitespace-nowrap !pl-6">
                      <Badge tone={statusTone[c.status]} dot>
                        {t(statusName[c.status])}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-right">{action(c, RowAction)}</td>
                  </tr>
                ))}
                {shown.length === 0 && <EmptyRow cols={7} text="No certificates match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...paging.pager} none="No certificates" />
          </ListPanel>
        </>
      )}

      {tab === "templates" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {certTemplates.map((tp) => (
            <div key={tp.id} className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="on-dark relative aspect-[1.6] p-5" style={{ background: "#0b1220" }}>
                <div className="absolute inset-2.5 rounded-md border border-white/15" />
                <div className="relative flex h-full flex-col">
                  <p className="text-[0.6rem] text-muted">AI Academy, Tradevics AI</p>
                  <p className="mt-auto text-lg font-semibold">{t("Learner name")}</p>
                  <p className="text-[0.65rem] text-muted">{t("Course title, final score")}</p>
                  <div className="mt-auto flex justify-between text-[0.55rem] text-faint">
                    <span>{tp.signatories.join(" / ")}</span>
                    <span>AIA-2026-00000</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{t(tp.name)}</p>
                  <p className="tnum text-xs text-faint">
                    {t("Used")} {n(tp.used.toLocaleString("en-IN"))} {t("times")}
                  </p>
                </div>
                <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${tp.name}`} onClick={() => toast(t("Template editor opens once file storage is connected"), "warn")} />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "rules" && (
        <div className="max-w-3xl rounded-lg border border-line bg-surface">
          <p className="border-b border-line px-4 py-3 text-sm font-semibold sm:px-5">{t("When certificates are issued")}</p>
          <ul className="divide-y divide-line">
            {(
              [
                ["auto", "Issue automatically when the final assessment is passed"],
                ["merit", "Use the Merit template for scores of 90% or above"],
                ["review", "Hold for examiner approval before issuing"],
                ["expiry", "Certificates expire after 3 years"],
              ] as const
            ).map(([k, label]) => (
              <li key={k} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm sm:px-5">
                {t(label)}
                <Switch on={rules[k]} onChange={(v) => setRules({ ...rules, [k]: v })} label={t(label)} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal open={!!revoke} onClose={() => setRevoke(null)} title={t("Revoke certificate?")}>
        {revoke && (
          <div>
            <p className="text-sm leading-relaxed text-muted">
              <span className="tnum font-semibold text-text">{revoke.serial}</span> {t("issued to")} {revoke.student}{" "}
              {t("will show as revoked on the verification page. The learner is notified by email.")}
            </p>
            <div className="mt-4">
              <Field label="Reason" hint="Kept in the audit log. At least 5 characters." required>
                <textarea rows={3} className="field !rounded-lg !bg-surface" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Exam integrity breach confirmed by examiner panel")} />
              </Field>
            </div>
            <ConfirmButtons
              confirm="Revoke certificate"
              icon={Ban}
              disabled={reason.trim().length < 5}
              onCancel={() => setRevoke(null)}
              onConfirm={() => {
                setCerts(certs.map((x) => (x.id === revoke.id ? { ...x, status: "revoked" } : x)));
                toast(`${revoke.serial} ${t("revoked")}`, "warn");
                setRevoke(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
