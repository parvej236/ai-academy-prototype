"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ChevronRight,
  CloudUpload,
  Download,
  ExternalLink,
  File as FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  Presentation,
  Search,
  Star,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import { Modal, PageHeader, cx } from "@/components/ui";
import { ConfirmButtons, headerBtn } from "@/components/admin-list";
import { inputCls } from "@/components/admin-user-form";
import { api, errorText } from "@/lib/api";
import { uploadWithProgress } from "@/lib/upload";
import { fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* ---------- API shapes (/admin/drive) ---------- */
type DFolder = { id: string; parent_id: string | null; name: string; starred: boolean; items: number; updated_at: string };
type DFile = { id: string; folder_id: string | null; name: string; ext: string; size: number; starred: boolean; uploaded_by: string | null; updated_at: string };
type Listing = { folder: DFolder | null; path: { id: string; name: string }[]; folders: DFolder[]; files: DFile[] };
type Usage = { files: number; folders: number; bytes: number; limit_mb: number };
type Item = { kind: "folder"; it: DFolder } | { kind: "file"; it: DFile };
type Upload = { key: string; name: string; pct: number; error?: string; done?: boolean };

const ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg";
const VIEW_KEY = "aia-drive-view";

const fileUrl = (f: DFile, download = false) => `/api/v1/admin/drive/files/${f.id}/content${download ? "?download=true" : ""}`;

function fmtSize(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10 * 1024 ? 1 : 0)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

/* icon and colour per file type */
function typeOf(ext: string): { icon: LucideIcon; color: string; label: string } {
  if (ext === "pdf") return { icon: FileText, color: "text-rose", label: "PDF" };
  if (ext === "doc" || ext === "docx") return { icon: FileText, color: "text-cyan", label: "Word" };
  if (ext === "xls" || ext === "xlsx" || ext === "csv") return { icon: FileSpreadsheet, color: "text-mint", label: ext === "csv" ? "CSV" : "Excel" };
  if (ext === "ppt" || ext === "pptx") return { icon: Presentation, color: "text-amber", label: "PowerPoint" };
  if (ext === "png" || ext === "jpg" || ext === "jpeg") return { icon: FileImage, color: "text-orchid", label: "Image" };
  if (ext === "txt") return { icon: FileText, color: "text-muted", label: "Text" };
  return { icon: FileIcon, color: "text-muted", label: ext.toUpperCase() };
}

export default function DrivePage() {
  return (
    <Suspense fallback={<PageHeader title="Drive" />}>
      <Drive />
    </Suspense>
  );
}

function Drive() {
  const { toast } = useStore();
  const { t, n } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const folder = params.get("folder") ?? "";
  const view: "all" | "starred" = params.get("view") === "starred" ? "starred" : "all";

  const [q, setQ] = useState("");
  const [query, setQuery] = useState(""); // debounced
  const [data, setData] = useState<Listing | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [err, setErr] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [naming, setNaming] = useState<{ mode: "new" } | { mode: "rename"; item: Item } | null>(null);
  const [moving, setMoving] = useState<Item | null>(null);
  const [toDelete, setToDelete] = useState<Item | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const go = useCallback(
    (next: { folder?: string; view?: string }) => {
      const sp = new URLSearchParams();
      if (next.folder) sp.set("folder", next.folder);
      if (next.view) sp.set("view", next.view);
      setQ("");
      setQuery("");
      router.push(sp.size ? `${pathname}?${sp}` : pathname);
    },
    [router, pathname],
  );

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after hydration
      if (localStorage.getItem(VIEW_KEY) === "list") setLayout("list");
    } catch {}
  }, []);
  const pickLayout = (l: "grid" | "list") => {
    setLayout(l);
    try {
      localStorage.setItem(VIEW_KEY, l);
    } catch {}
  };

  const load = useCallback(async () => {
    try {
      setErr("");
      const [d, u] = await Promise.all([
        api<Listing>("/admin/drive", { query: query ? { q: query } : view === "starred" ? { starred: true } : { folder } }),
        api<Usage>("/admin/drive/usage"),
      ]);
      setData(d);
      setUsage(u);
    } catch (e) {
      setErr(errorText(e, "Couldn't open the Drive."));
    }
  }, [folder, view, query]);
  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  /* ---------- uploads ---------- */
  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const target = view === "all" && !query ? folder : "";
    const jobs = list.map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, file: f }));
    setUploads((u) => [...u, ...jobs.map((j) => ({ key: j.key, name: j.file.name, pct: 0 }))]);
    const set = (key: string, patch: Partial<Upload>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    let ok = 0;
    for (const j of jobs) {
      try {
        await uploadWithProgress<DFile>("/admin/drive/files", j.file, (pct) => set(j.key, { pct }), true, target ? { folder_id: target } : {});
        set(j.key, { pct: 100, done: true });
        ok++;
      } catch (e) {
        set(j.key, { error: e instanceof Error ? e.message : t("The upload failed. Try again.") });
      }
    }
    if (ok) {
      toast(`${n(ok)} ${t(ok === 1 ? "file uploaded" : "files uploaded")}`);
      load();
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
  };
  const isFileDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  /* ---------- item actions ---------- */
  const patch = async (item: Item, body: Record<string, unknown>, done?: string) => {
    try {
      await api(`/admin/drive/${item.kind === "folder" ? "folders" : "files"}/${item.it.id}`, { method: "PATCH", body });
      if (done) toast(done);
      load();
      return true;
    } catch (e) {
      toast(errorText(e, "Couldn't save that change."), "warn");
      return false;
    }
  };
  const star = (item: Item) => patch(item, { starred: !item.it.starred }, item.it.starred ? t("Removed from starred") : t("Added to starred"));

  const folders = data?.folders ?? [];
  const files = data?.files ?? [];
  const empty = !!data && !folders.length && !files.length;
  const searching = !!query;
  const title = searching ? `${t("Results for")} “${query}”` : view === "starred" ? t("Starred") : (data?.folder?.name ?? t("My Drive"));

  return (
    <div
      className="relative"
      onDragEnter={(e) => {
        if (!isFileDrag(e)) return;
        dragDepth.current++;
        setDragging(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDragOver={(e) => isFileDrag(e) && e.preventDefault()}
      onDrop={onDrop}
    >
      <PageHeader
        title="Drive"
        sub="Shared files for the whole team: course papers, case documents, forms and templates. Drop files anywhere on this page to upload."
        actions={
          <>
            <button className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={() => setNaming({ mode: "new" })} disabled={view === "starred" || searching}>
              <FolderPlus size={15} /> {t("New folder")}
            </button>
            <button className={headerBtn} onClick={() => fileInput.current?.click()}>
              <Upload size={15} strokeWidth={2.2} /> {t("Upload files")}
            </button>
            <input ref={fileInput} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (e.target.files && uploadFiles(e.target.files), (e.target.value = ""))} />
          </>
        }
      />

      {/* toolbar: places, search, layout */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line bg-surface p-0.5">
          <PlaceTab active={view === "all" && !searching} onClick={() => go({})} icon={HardDrive}>
            {t("My Drive")}
          </PlaceTab>
          <PlaceTab active={view === "starred" && !searching} onClick={() => go({ view: "starred" })} icon={Star}>
            {t("Starred")}
          </PlaceTab>
        </div>
        <label className="relative min-w-[14rem] flex-1 sm:max-w-sm">
          <span className="sr-only">{t("Search the Drive")}</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input className="field !h-9 !rounded-lg !bg-surface pl-9 pr-8 text-sm" placeholder={t("Search files and folders")} value={q} onChange={(e) => setQ(e.target.value)} />
          {q && (
            <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-faint hover:text-text" onClick={() => setQ("")} aria-label={t("Clear search")}>
              <X size={13} />
            </button>
          )}
        </label>
        <span className="ml-auto hidden text-xs text-faint md:inline">{usage && `${n(usage.files)} ${t(usage.files === 1 ? "file" : "files")} · ${n(usage.folders)} ${t(usage.folders === 1 ? "folder" : "folders")} · ${fmtSize(usage.bytes)} ${t("used")}`}</span>
        <div className="flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t("Layout")}>
          <IconToggle active={layout === "grid"} onClick={() => pickLayout("grid")} label={t("Grid")} icon={LayoutGrid} />
          <IconToggle active={layout === "list"} onClick={() => pickLayout("list")} label={t("List")} icon={List} />
        </div>
      </div>

      {/* where am I */}
      <nav aria-label={t("Folder path")} className="mb-4 flex min-h-8 flex-wrap items-center gap-1 text-[0.95rem]">
        {!searching && view === "all" && data?.folder ? (
          <>
            <Crumb onClick={() => go({})}>{t("My Drive")}</Crumb>
            {data.path.map((c) => (
              <span key={c.id} className="flex items-center gap-1">
                <ChevronRight size={15} className="text-faint" />
                <Crumb onClick={() => go({ folder: c.id })}>{c.name}</Crumb>
              </span>
            ))}
            <ChevronRight size={15} className="text-faint" />
            <span className="px-1.5 font-semibold">{data.folder.name}</span>
          </>
        ) : (
          <span className="px-1.5 font-semibold">{title}</span>
        )}
      </nav>

      {err && <p className="mb-3 text-sm text-rose">{err}</p>}
      {!data && !err && <p className="py-16 text-center text-sm text-muted">{t("Loading…")}</p>}

      {empty && (
        <div className="glass flex flex-col items-center justify-center !rounded-2xl border-dashed px-6 py-16 text-center">
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent-ink">
            {searching ? <Search size={24} /> : view === "starred" ? <Star size={24} /> : <CloudUpload size={26} />}
          </span>
          <p className="font-semibold">{searching ? t("Nothing matches that search") : view === "starred" ? t("Nothing starred yet") : t("This folder is empty")}</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {searching ? t("Try another word, or check the spelling.") : view === "starred" ? t("Star files and folders you use often to find them here.") : t("Drop files here, or use Upload files. PDF, Word, PowerPoint, Excel, text and images.")}
          </p>
          {!searching && view === "all" && (
            <button className={cx(headerBtn, "mt-5")} onClick={() => fileInput.current?.click()}>
              <Upload size={15} /> {t("Upload files")}
            </button>
          )}
        </div>
      )}

      {/* folders */}
      {folders.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-faint">{t("Folders")}</h2>
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {folders.map((f) => {
              const item: Item = { kind: "folder", it: f };
              return (
                <li key={f.id}>
                  <div className="group flex h-14 items-center gap-3 rounded-xl border border-line bg-surface pl-3.5 pr-1.5 transition-colors hover:border-accent/40 hover:bg-accent/[0.04]">
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => go({ folder: f.id })} title={f.name}>
                      <Folder size={20} className="shrink-0 fill-accent/20 text-accent-ink" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{f.name}</span>
                        <span className="block text-xs text-faint">
                          {n(f.items)} {t(f.items === 1 ? "item" : "items")}
                        </span>
                      </span>
                      {f.starred && <Star size={13} className="shrink-0 fill-amber text-amber" aria-label={t("Starred")} />}
                    </button>
                    <ItemMenu item={item} onOpen={() => go({ folder: f.id })} onStar={() => star(item)} onRename={() => setNaming({ mode: "rename", item })} onMove={() => setMoving(item)} onDelete={() => setToDelete(item)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* files */}
      {files.length > 0 && (
        <section>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-faint">{t("Files")}</h2>
          {layout === "grid" ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {files.map((f) => {
                const item: Item = { kind: "file", it: f };
                const ty = typeOf(f.ext);
                return (
                  <li key={f.id} className="group overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-accent/40">
                    <a href={fileUrl(f)} target="_blank" rel="noopener" className="relative flex aspect-[4/3] items-center justify-center border-b border-line bg-tint/[0.03]" title={f.name}>
                      {["png", "jpg", "jpeg"].includes(f.ext) ? (
                        // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated file
                        <img src={fileUrl(f)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <ty.icon size={40} strokeWidth={1.4} className={ty.color} />
                      )}
                      <span className="absolute left-2 top-2 rounded bg-surface/90 px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-wide text-muted">{f.ext}</span>
                      {f.starred && <Star size={14} className="absolute right-2 top-2 fill-amber text-amber" aria-label={t("Starred")} />}
                    </a>
                    <div className="flex items-center gap-1 py-1.5 pl-3 pr-1">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.84rem] font-medium" title={f.name}>
                          {f.name}
                        </span>
                        <span className="block text-[0.72rem] text-faint">
                          {fmtSize(f.size)} · {fmtDate(f.updated_at.slice(0, 10))}
                        </span>
                      </span>
                      <ItemMenu item={item} onStar={() => star(item)} onRename={() => setNaming({ mode: "rename", item })} onMove={() => setMoving(item)} onDelete={() => setToDelete(item)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="glass overflow-x-auto !rounded-xl">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("Name")}</th>
                    <th className="hidden w-px whitespace-nowrap !pl-4 md:table-cell">{t("Uploaded by")}</th>
                    <th className="w-px whitespace-nowrap !pl-4">{t("Modified")}</th>
                    <th className="w-px whitespace-nowrap !pl-4">{t("Size")}</th>
                    <th className="w-px">
                      <span className="sr-only">{t("Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => {
                    const item: Item = { kind: "file", it: f };
                    const ty = typeOf(f.ext);
                    return (
                      <tr key={f.id}>
                        <td className="min-w-[16rem]">
                          <a href={fileUrl(f)} target="_blank" rel="noopener" className="flex items-center gap-3 hover:text-accent-ink">
                            <ty.icon size={18} className={cx("shrink-0", ty.color)} />
                            <span className="truncate font-medium">{f.name}</span>
                            {f.starred && <Star size={13} className="shrink-0 fill-amber text-amber" aria-label={t("Starred")} />}
                          </a>
                        </td>
                        <td className="hidden whitespace-nowrap !pl-4 text-muted md:table-cell">{f.uploaded_by ?? "—"}</td>
                        <td className="whitespace-nowrap !pl-4 text-muted">{fmtDate(f.updated_at.slice(0, 10))}</td>
                        <td className="tnum whitespace-nowrap !pl-4 text-muted">{fmtSize(f.size)}</td>
                        <td className="text-right">
                          <ItemMenu item={item} onStar={() => star(item)} onRename={() => setNaming({ mode: "rename", item })} onMove={() => setMoving(item)} onDelete={() => setToDelete(item)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* drop overlay */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-accent/10 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-surface px-10 py-8 text-center shadow-xl">
            <CloudUpload size={34} className="mx-auto text-accent-ink" />
            <p className="mt-3 font-semibold">{t("Drop to upload")}</p>
            <p className="mt-1 text-sm text-muted">{data?.folder && view === "all" && !searching ? `${t("Into")} ${data.folder.name}` : t("Into My Drive")}</p>
          </div>
        </div>
      )}

      {/* upload progress */}
      {uploads.length > 0 && <UploadPanel uploads={uploads} onClose={() => setUploads((u) => u.filter((x) => !x.done && !x.error))} />}

      {/* new folder / rename */}
      <NameDialog
        key={naming ? (naming.mode === "new" ? "new" : naming.item.it.id) : "closed"}
        state={naming}
        onClose={() => setNaming(null)}
        onSave={async (name) => {
          if (!naming) return null;
          if (naming.mode === "rename") return (await patch(naming.item, { name }, t("Renamed"))) ? null : "";
          try {
            await api("/admin/drive/folders", { method: "POST", body: { name, parent_id: folder || null } });
            toast(t("Folder created"));
            load();
            return null;
          } catch (e) {
            return errorText(e, "Couldn't create the folder.");
          }
        }}
      />

      {/* move */}
      {moving && (
        <MoveDialog
          item={moving}
          onClose={() => setMoving(null)}
          onMove={async (target) => {
            const ok = await patch(moving, moving.kind === "folder" ? { parent_id: target } : { folder_id: target }, t("Moved"));
            if (ok) setMoving(null);
          }}
        />
      )}

      {/* delete */}
      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={toDelete?.kind === "folder" ? t("Delete this folder?") : t("Delete this file?")}>
        {toDelete && (
          <div>
            <p className="font-semibold">{toDelete.it.name}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {toDelete.kind === "folder" ? t("Everything inside it, including other folders, is deleted too. This can't be undone.") : t("The file is deleted for everyone. This can't be undone.")}
            </p>
            <ConfirmButtons
              confirm="Delete"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={async () => {
                const d = toDelete;
                setToDelete(null);
                try {
                  await api(`/admin/drive/${d.kind === "folder" ? "folders" : "files"}/${d.it.id}`, { method: "DELETE" });
                  toast(`${d.it.name} ${t("deleted")}`, "warn");
                  load();
                } catch (e) {
                  toast(errorText(e, "Couldn't delete it."), "warn");
                }
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------- small pieces ---------- */
function PlaceTab({ active, onClick, icon: Icon, children }: { active: boolean; onClick: () => void; icon: LucideIcon; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active} className={cx("flex h-8 items-center gap-1.5 rounded-md px-3 text-[0.82rem] font-medium transition-colors", active ? "bg-accent/12 text-text" : "text-muted hover:text-text")}>
      <Icon size={14} className={active ? "text-accent-ink" : "text-faint"} /> {children}
    </button>
  );
}

function IconToggle({ active, onClick, label, icon: Icon }: { active: boolean; onClick: () => void; label: string; icon: LucideIcon }) {
  return (
    <button onClick={onClick} aria-pressed={active} aria-label={label} title={label} className={cx("flex h-8 w-8 items-center justify-center rounded-md transition-colors", active ? "bg-accent/12 text-accent-ink" : "text-faint hover:text-text")}>
      <Icon size={15} />
    </button>
  );
}

function Crumb({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="rounded-md px-1.5 py-0.5 text-muted transition-colors hover:bg-tint/[0.05] hover:text-text">
      {children}
    </button>
  );
}

/* the "⋮" menu on every folder and file */
function ItemMenu({ item, onOpen, onStar, onRename, onMove, onDelete }: { item: Item; onOpen?: () => void; onStar: () => void; onRename: () => void; onMove: () => void; onDelete: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const run = (f: () => void) => () => (setOpen(false), f());
  const row = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[0.84rem] text-muted hover:bg-tint/5 hover:text-text";
  return (
    <span className="relative shrink-0">
      <button className="flex h-8 w-8 items-center justify-center rounded-lg text-faint transition-colors hover:bg-tint/[0.06] hover:text-text" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`${t("Actions for")} ${item.it.name}`}>
        <MoreVertical size={16} />
      </button>
      {open && (
        <>
          <span className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden />
          <span className="glass-strong pop-menu absolute right-0 top-9 z-40 block w-48 !bg-surface p-1.5 text-left" role="menu">
            {item.kind === "folder" ? (
              <button role="menuitem" className={row} onClick={run(onOpen!)}>
                <Folder size={15} /> {t("Open")}
              </button>
            ) : (
              <>
                <a role="menuitem" className={row} href={fileUrl(item.it)} target="_blank" rel="noopener" onClick={() => setOpen(false)}>
                  <ExternalLink size={15} /> {t("Open")}
                </a>
                <a role="menuitem" className={row} href={fileUrl(item.it, true)} onClick={() => setOpen(false)}>
                  <Download size={15} /> {t("Download")}
                </a>
              </>
            )}
            <button role="menuitem" className={row} onClick={run(onRename)}>
              <Pencil size={15} /> {t("Rename")}
            </button>
            <button role="menuitem" className={row} onClick={run(onMove)}>
              <FolderInput size={15} /> {t("Move to")}
            </button>
            <button role="menuitem" className={row} onClick={run(onStar)}>
              <Star size={15} /> {item.it.starred ? t("Remove from starred") : t("Add to starred")}
            </button>
            <span className="my-1 block border-t border-line" />
            <button role="menuitem" className={cx(row, "!text-rose hover:!bg-rose/10")} onClick={run(onDelete)}>
              <Trash2 size={15} /> {t("Delete")}
            </button>
          </span>
        </>
      )}
    </span>
  );
}

/* "New folder" and "Rename". onSave returns an error to show, or null when done. */
function NameDialog({ state, onClose, onSave }: { state: { mode: "new" } | { mode: "rename"; item: Item } | null; onClose: () => void; onSave: (name: string) => Promise<string | null> }) {
  const { t } = useT();
  const initial = state?.mode === "rename" ? state.item.it.name : "";
  const [name, setName] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    // select the name without its extension, like a file manager
    const dot = state?.mode === "rename" && state.item.kind === "file" ? initial.lastIndexOf(".") : -1;
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [state, initial]);

  const submit = async () => {
    const v = name.trim();
    if (!v) return setErr(t("Enter a name."));
    if (v.includes("/")) return setErr(t("Use a name without slashes."));
    if (v === initial) return onClose();
    setBusy(true);
    const e = await onSave(v);
    setBusy(false);
    if (e === null) onClose();
    else if (e) setErr(e);
  };

  return (
    <Modal open={!!state} onClose={onClose} title={state?.mode === "rename" ? t("Rename") : t("New folder")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Name")}</span>
          <input ref={input} className={inputCls + " w-full"} value={name} maxLength={state?.mode === "rename" && state.item.kind === "file" ? 200 : 120} onChange={(e) => (setName(e.target.value), setErr(""))} />
        </label>
        {err && <p className="mt-2 text-sm text-rose">{err}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-glass btn-sm" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {state?.mode === "rename" ? t("Save") : t("Create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* "Move to": every folder as an indented tree, plus My Drive */
function MoveDialog({ item, onClose, onMove }: { item: Item; onClose: () => void; onMove: (target: string | null) => Promise<void> }) {
  const { t } = useT();
  const [all, setAll] = useState<DFolder[] | null>(null);
  const [pick, setPick] = useState<string | null>(item.kind === "folder" ? item.it.parent_id : item.it.folder_id);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<DFolder[]>("/admin/drive/tree").then(setAll, () => setAll([]));
  }, []);

  // a folder can't move into itself or its own subfolders
  const blocked = new Set<string>();
  if (item.kind === "folder" && all) {
    const walk = (id: string) => {
      blocked.add(id);
      all.filter((f) => f.parent_id === id).forEach((f) => walk(f.id));
    };
    walk(item.it.id);
  }
  const rows: { f: DFolder; depth: number }[] = [];
  const add = (parent: string | null, depth: number) =>
    (all ?? [])
      .filter((f) => f.parent_id === parent && !blocked.has(f.id))
      .forEach((f) => {
        rows.push({ f, depth });
        add(f.id, depth + 1);
      });
  add(null, 1);
  const current = item.kind === "folder" ? item.it.parent_id : item.it.folder_id;

  const opt = (id: string | null, label: string, depth: number, icon: LucideIcon) => {
    const Icon = icon;
    return (
      <button
        key={id ?? "root"}
        type="button"
        onClick={() => setPick(id)}
        aria-pressed={pick === id}
        className={cx("flex w-full items-center gap-2.5 rounded-lg py-2 pr-3 text-left text-sm transition-colors", pick === id ? "bg-accent/12 font-semibold text-text" : "text-muted hover:bg-tint/5 hover:text-text")}
        style={{ paddingLeft: `${0.75 + depth * 1.1}rem` }}
      >
        <Icon size={15} className={pick === id ? "text-accent-ink" : "text-faint"} />
        <span className="truncate">{label}</span>
        {id === current && <span className="ml-auto shrink-0 text-xs font-normal text-faint">{t("Current")}</span>}
      </button>
    );
  };

  return (
    <Modal open onClose={onClose} title={`${t("Move")} “${item.it.name}”`}>
      <div className="thin-scroll max-h-[50vh] overflow-y-auto rounded-xl border border-line p-1.5">
        {opt(null, t("My Drive"), 0, HardDrive)}
        {!all && <p className="px-3 py-2 text-sm text-faint">{t("Loading…")}</p>}
        {rows.map(({ f, depth }) => opt(f.id, f.name, depth, Folder))}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-glass btn-sm" onClick={onClose}>
          {t("Cancel")}
        </button>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || pick === current}
          onClick={async () => {
            setBusy(true);
            await onMove(pick);
            setBusy(false);
          }}
        >
          {t("Move here")}
        </button>
      </div>
    </Modal>
  );
}

function UploadPanel({ uploads, onClose }: { uploads: Upload[]; onClose: () => void }) {
  const { t, n } = useT();
  const running = uploads.filter((u) => !u.done && !u.error).length;
  return (
    <div className="glass-strong fixed bottom-5 right-5 z-40 w-[min(22rem,calc(100vw-2.5rem))] overflow-hidden !rounded-xl !bg-surface shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <p className="text-sm font-semibold">{running ? `${t("Uploading")} ${n(running)}…` : t("Uploads finished")}</p>
        <button className="rounded p-1 text-faint hover:text-text disabled:opacity-40" onClick={onClose} disabled={!!running} aria-label={t("Close")}>
          <X size={15} />
        </button>
      </div>
      <ul className="thin-scroll max-h-64 divide-y divide-line overflow-y-auto">
        {uploads.map((u) => (
          <li key={u.key} className="px-4 py-2.5">
            <p className="flex items-center justify-between gap-3 text-[0.82rem]">
              <span className="truncate">{u.name}</span>
              <span className={cx("tnum shrink-0 text-xs", u.error ? "text-rose" : u.done ? "text-mint" : "text-faint")}>{u.error ? t("Failed") : u.done ? t("Done") : `${n(u.pct)}%`}</span>
            </p>
            {u.error ? (
              <p className="mt-0.5 text-xs text-rose">{u.error}</p>
            ) : (
              !u.done && (
                <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-tint/8">
                  <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${u.pct}%` }} />
                </span>
              )
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
