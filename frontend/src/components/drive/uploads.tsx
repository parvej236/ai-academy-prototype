"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, CircleAlert, Loader2, X } from "lucide-react";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { EXTS, typeOf } from "./lib";

export type Upload = { key: string; name: string; path: string; pct: number; error?: string; done?: boolean };
/* a file to upload and the folder path it sits in ("" = the folder that's open) */
export type Picked = { file: File; dir: string };

const extOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
export const allowed = (name: string) => name.includes(".") && EXTS.includes(extOf(name));

/* files from <input webkitdirectory>: keep each file's folder path */
export function fromFolderInput(list: FileList): Picked[] {
  return Array.from(list).map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    return { file, dir: rel.split("/").slice(0, -1).join("/") };
  });
}

/* files dropped on the page, folders included (walked with the entries API) */
type Entry = { isFile: boolean; isDirectory: boolean; name: string; file?: (cb: (f: File) => void, err: () => void) => void; createReader?: () => { readEntries: (cb: (e: Entry[]) => void, err: () => void) => void } };
export async function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  const entries = Array.from(dt.items)
    .map((i) => i.webkitGetAsEntry?.() as unknown as Entry | null | undefined)
    .filter((e): e is Entry => !!e);
  if (!entries.length) return Array.from(dt.files).map((file) => ({ file, dir: "" }));
  const out: Picked[] = [];
  const walk = async (e: Entry, dir: string): Promise<void> => {
    if (e.isFile && e.file) {
      const file = await new Promise<File | null>((res) => e.file!(res, () => res(null)));
      if (file) out.push({ file, dir });
    } else if (e.isDirectory && e.createReader) {
      const reader = e.createReader();
      const path = dir ? `${dir}/${e.name}` : e.name;
      // readEntries returns at most 100 at a time
      for (;;) {
        const batch = await new Promise<Entry[]>((res) => reader.readEntries(res, () => res([])));
        if (!batch.length) break;
        for (const child of batch) await walk(child, path);
      }
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}

/* the progress card in the corner, like a file manager's */
export function UploadPanel({ uploads, onClose }: { uploads: Upload[]; onClose: () => void }) {
  const { t, n } = useT();
  const [small, setSmall] = useState(false);
  const running = uploads.filter((u) => !u.done && !u.error).length;
  const failed = uploads.filter((u) => u.error).length;
  const done = uploads.filter((u) => u.done).length;
  const head = running ? `${t("Uploading")} ${n(running)} ${t(running === 1 ? "item" : "items")}` : failed ? `${n(done)} ${t("uploaded")}, ${n(failed)} ${t("failed")}` : `${n(done)} ${t(done === 1 ? "upload complete" : "uploads complete")}`;
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[22rem]">
      <div className="flex items-center gap-2 bg-slate-900 px-4 py-2.5 text-white">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{head}</p>
        <button className="rounded p-1 text-white/70 hover:text-white" onClick={() => setSmall(!small)} aria-label={t(small ? "Show uploads" : "Hide uploads")}>
          {small ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        <button className="rounded p-1 text-white/70 hover:text-white disabled:opacity-30" onClick={onClose} disabled={!!running} aria-label={t("Close")}>
          <X size={16} />
        </button>
      </div>
      {!small && (
        <ul className="thin-scroll max-h-64 divide-y divide-line overflow-y-auto">
          {uploads.map((u) => {
            const ty = typeOf(extOf(u.name));
            return (
              <li key={u.key} className="flex items-center gap-3 px-4 py-2.5">
                <ty.icon size={18} className={cx("shrink-0", ty.color)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.84rem]">{u.name}</span>
                  {u.error ? (
                    <span className="block truncate text-xs text-rose" title={u.error}>
                      {u.error}
                    </span>
                  ) : u.path ? (
                    <span className="block truncate text-xs text-faint">{u.path}</span>
                  ) : null}
                  {!u.done && !u.error && (
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-tint/10">
                      <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${u.pct}%` }} />
                    </span>
                  )}
                </span>
                {u.error ? (
                  <CircleAlert size={17} className="shrink-0 text-rose" aria-label={t("Failed")} />
                ) : u.done ? (
                  <CheckCircle2 size={17} className="shrink-0 text-mint" aria-label={t("Done")} />
                ) : (
                  <Loader2 size={16} className="shrink-0 animate-spin text-faint" aria-label={`${n(u.pct)}%`} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
