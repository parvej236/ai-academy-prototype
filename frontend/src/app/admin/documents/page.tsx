"use client";

import { useRef, useState } from "react";
import { FileText, FolderOpen, History, Lock, Trash2, Upload, Files } from "lucide-react";
import { Modal, PageHeader } from "@/components/ui";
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
import { documents as seed, fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Doc = (typeof seed)[number];
const access = ["All students", "HS course", "Examiners only", "Mentors only"];

export default function Documents() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [docs, setDocs] = useState<Doc[]>(seed);
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("");
  const [who, setWho] = useState("");
  const [sort, setSort] = useState("updated");
  const [toDelete, setToDelete] = useState<Doc | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const folders = [...new Set(docs.map((d) => d.folder))].sort();
  const rows = docs
    .filter((d) => (!q.trim() || d.name.toLowerCase().includes(q.trim().toLowerCase())) && (!folder || d.folder === folder) && (!who || d.access === who))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.updated.localeCompare(a.updated)));
  const paging = usePaging(rows);
  const reset = (set: (v: string) => void) => (v: string) => (set(v), paging.reset());

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setDocs([{ id: "d" + Date.now(), name: f.name, folder: folder || "Course material", size: `${(f.size / 1048576).toFixed(1)} MB`, updated: new Date().toISOString(), access: "All students", version: 1 }, ...docs]);
    toast(`${t("Uploaded")} ${f.name}`);
    e.target.value = "";
  };
  const setAccess = (d: Doc, v: string) => {
    setDocs(docs.map((x) => (x.id === d.id ? { ...x, access: v } : x)));
    toast(`${t("Access changed to")} ${t(v)}`);
  };
  const history = (d: Doc) => toast(`${n(d.version)} ${t("versions on file. Latest by Content editor.")}`);
  const accessSelect = (d: Doc, wide?: boolean) => (
    <select className={wide ? "field !h-10 w-full !rounded-lg !text-sm" : "field !h-8 !w-40 !rounded-lg !text-xs"} value={d.access} onChange={(e) => setAccess(d, e.target.value)} aria-label={`${t("Who can see")} ${d.name}`}>
      {access.map((a) => (
        <option key={a} value={a}>
          {t(a)}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        title="Documents"
        sub="Legislation, tariff files, handouts and answer keys, with version history and access control."
        actions={
          <>
            <input ref={file} type="file" className="hidden" onChange={onUpload} />
            <button className={headerBtn} onClick={() => file.current?.click()}>
              <Upload size={16} strokeWidth={2.2} /> {t("Upload document")}
            </button>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Documents", value: n(docs.length), icon: Files },
          { label: "Folders", value: n(folders.length), icon: FolderOpen },
          { label: "Restricted", value: n(docs.filter((d) => d.access !== "All students").length), icon: Lock },
        ]}
      />

      <FilterBar cols="lg:grid-cols-[1.6fr_repeat(3,1fr)]">
        <SearchField label="Search documents" placeholder="File name" value={q} onChange={reset(setQ)} />
        <FilterSelect any="Any folder" value={folder} onChange={reset(setFolder)} options={folders.map((f) => [f, f] as const)} />
        <FilterSelect any="Anyone can see" value={who} onChange={reset(setWho)} options={access.map((a) => [a, a] as const)} />
        <FilterSelect any="" value={sort} onChange={setSort} options={[["updated", "Recently updated"], ["name", "Name A to Z"]]} />
      </FilterBar>

      <ListPanel>
        <MobileList isEmpty={rows.length === 0} empty="No documents match those filters.">
          {paging.rows.map((d) => (
            <li key={d.id} className="p-4">
              <p className="flex items-start gap-2.5 font-semibold">
                <FileText size={16} className="mt-0.5 shrink-0 text-accent-ink" />
                <span className="min-w-0 break-words">{d.name}</span>
              </p>
              <p className="tnum mt-1 text-xs text-faint">
                {d.folder} · {d.size} · v{n(d.version)} · {fmtDate(d.updated)}
              </p>
              <div className="mt-3">{accessSelect(d, true)}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <CardAction icon={History} label="History" onClick={() => history(d)} />
                <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(d)} />
              </div>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Name")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Folder")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Size")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Version")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Updated")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Who can see it")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {paging.rows.map((d) => (
              <tr key={d.id}>
                <td>
                  <span className="flex items-center gap-2.5 font-medium">
                    <FileText size={16} className="shrink-0 text-accent-ink" /> {d.name}
                  </span>
                </td>
                <td className="whitespace-nowrap !pl-6 text-muted">{d.folder}</td>
                <td className="tnum whitespace-nowrap !pl-6 text-muted">{d.size}</td>
                <td className="tnum whitespace-nowrap !pl-6 text-muted">v{n(d.version)}</td>
                <td className="whitespace-nowrap !pl-6 text-muted">{fmtDate(d.updated)}</td>
                <td className="!pl-6">{accessSelect(d)}</td>
                <td className="whitespace-nowrap text-right">
                  <span className="inline-flex gap-1">
                    <RowAction icon={History} label="History" srLabel={`${t("Version history")}: ${d.name}`} onClick={() => history(d)} />
                    <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${d.name}`} danger onClick={() => setToDelete(d)} />
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={7} text="No documents match those filters." />}
          </tbody>
        </TableBox>
        <Pager {...paging.pager} none="No documents" />
      </ListPanel>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Move to trash?")}>
        {toDelete && (
          <div>
            <p className="break-words font-semibold">{toDelete.name}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("Learners lose access straight away. All versions go to the trash and can be restored for 30 days.")}</p>
            <ConfirmButtons
              confirm="Move to trash"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                setDocs(docs.filter((x) => x.id !== toDelete.id));
                toast(`${t("Moved to trash")}: ${toDelete.name}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
