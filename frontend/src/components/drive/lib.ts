import { File as FileIcon, FileImage, FileSpreadsheet, FileText, Presentation, type LucideIcon } from "lucide-react";

/* ---------- API shapes (/admin/drive) ---------- */
export type DFolder = {
  id: string;
  parent_id: string | null;
  name: string;
  starred: boolean;
  items: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  modified_at: string;
  trashed_at: string | null;
};
export type DFile = {
  id: string;
  folder_id: string | null;
  name: string;
  ext: string;
  size: number;
  starred: boolean;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
  modified_at: string;
  trashed_at: string | null;
};
export type Crumb = { id: string; name: string };
export type Listing = { folder: DFolder | null; path: Crumb[]; folders: DFolder[]; files: DFile[] };
export type Usage = { files: number; folders: number; bytes: number; limit_mb: number; quota_bytes: number; trash_bytes: number; trash_items: number; by_type: Record<string, number> };
export type Item = { kind: "folder"; it: DFolder } | { kind: "file"; it: DFile };
export type View = "drive" | "recent" | "starred" | "trash";
export type SortKey = "name" | "modified" | "size";

export const ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg";
export const EXTS = ACCEPT.split(",").map((e) => e.slice(1));
export const TRASH_DAYS = 30;

export const keyOf = (i: Item) => `${i.kind}:${i.it.id}`;
export const fileUrl = (f: { id: string }, download = false) => `/api/v1/admin/drive/files/${f.id}/content${download ? "?download=true" : ""}`;
export const zipUrl = (items: Item[]) => {
  const sp = new URLSearchParams();
  for (const i of items) sp.append(i.kind, i.it.id);
  return `/api/v1/admin/drive/zip?${sp}`;
};
/* a single file downloads as itself; anything else as a zip */
export const downloadUrl = (items: Item[]) => (items.length === 1 && items[0].kind === "file" ? fileUrl(items[0].it, true) : zipUrl(items));

export const isImage = (ext: string) => ext === "png" || ext === "jpg" || ext === "jpeg";
export const canPreview = (ext: string) => isImage(ext) || ext === "pdf" || ext === "txt" || ext === "csv";

export function fmtSize(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10 * 1024 ? 1 : 0)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(b < 10 * 1024 ** 3 ? 2 : 1)} GB`;
}

/* icon and colour per file type */
export function typeOf(ext: string): { icon: LucideIcon; color: string; bg: string; label: string } {
  if (ext === "pdf") return { icon: FileText, color: "text-rose", bg: "bg-rose/10", label: "PDF" };
  if (ext === "doc" || ext === "docx") return { icon: FileText, color: "text-accent-ink", bg: "bg-accent/10", label: "Word" };
  if (ext === "xls" || ext === "xlsx" || ext === "csv") return { icon: FileSpreadsheet, color: "text-mint", bg: "bg-mint/10", label: ext === "csv" ? "CSV" : "Excel" };
  if (ext === "ppt" || ext === "pptx") return { icon: Presentation, color: "text-amber", bg: "bg-amber/10", label: "PowerPoint" };
  if (isImage(ext)) return { icon: FileImage, color: "text-orchid", bg: "bg-orchid/10", label: "Image" };
  if (ext === "txt") return { icon: FileText, color: "text-muted", bg: "bg-tint/5", label: "Text" };
  return { icon: FileIcon, color: "text-muted", bg: "bg-tint/5", label: ext.toUpperCase() };
}

/* the storage breakdown's kinds, in the order the bar shows them */
export const KINDS: { id: string; label: string; color: string }[] = [
  { id: "pdf", label: "PDFs", color: "bg-rose" },
  { id: "doc", label: "Documents", color: "bg-accent" },
  { id: "sheet", label: "Spreadsheets", color: "bg-mint" },
  { id: "slides", label: "Presentations", color: "bg-amber" },
  { id: "image", label: "Images", color: "bg-orchid" },
  { id: "text", label: "Text", color: "bg-faint" },
  { id: "other", label: "Other", color: "bg-line" },
];

export function sortItems<T extends DFolder | DFile>(rows: T[], key: SortKey, dir: 1 | -1): T[] {
  const val = (r: T): string | number => (key === "name" ? r.name.toLowerCase() : key === "size" ? ("size" in r ? r.size : r.items) : r.modified_at);
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === y) return a.name.localeCompare(b.name);
    return (x < y ? -1 : 1) * dir;
  });
}

/* days an item has left in the trash */
export const daysLeft = (trashedAt: string) => Math.max(0, TRASH_DAYS - Math.floor((Date.now() - new Date(trashedAt).getTime()) / 86400000));

/* "Today", "Yesterday", or a date */
export function when(iso: string, t: (s: string) => string, fmt: (d: string) => string) {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.floor((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return `${t("Today")} ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  if (days === 1) return t("Yesterday");
  return fmt(iso.slice(0, 10));
}
