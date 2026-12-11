"use client";

import type { ReactNode } from "react";
import { Folder, HardDrive, Star, Trash2, X } from "lucide-react";
import { cx } from "@/components/ui";
import { fmtDate } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { KINDS, daysLeft, fileUrl, fmtSize, isImage, typeOf, type DFolder, type Item, type Usage } from "./lib";

/* The details pane: what the selected item is, where it lives, who added
   it and when. With nothing selected it shows how the storage is used. */
export function DetailsPanel({ items, tree, usage, onClose, onOpenFolder }: { items: Item[]; tree: DFolder[]; usage: Usage | null; onClose: () => void; onOpenFolder: (id: string | null) => void }) {
  const { t, n } = useT();
  const one = items.length === 1 ? items[0] : null;
  const byId = new Map(tree.map((f) => [f.id, f]));
  const pathOf = (parent: string | null) => {
    const out: DFolder[] = [];
    let p = parent ? byId.get(parent) : undefined;
    while (p) {
      out.unshift(p);
      p = p.parent_id ? byId.get(p.parent_id) : undefined;
    }
    return out;
  };

  let body: ReactNode;
  if (one) {
    const it = one.it;
    const file = one.kind === "file" ? one.it : null;
    const ty = file ? typeOf(file.ext) : null;
    const parent = one.kind === "folder" ? one.it.parent_id : one.it.folder_id;
    const where = pathOf(parent);
    body = (
      <>
        <div className={cx("flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-line", ty ? ty.bg : "bg-accent/[0.06]")}>
          {file && isImage(file.ext) ? (
            // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated file
            <img src={fileUrl(file)} alt="" className="h-full w-full object-cover" />
          ) : ty ? (
            <ty.icon size={52} strokeWidth={1.3} className={ty.color} />
          ) : (
            <Folder size={56} strokeWidth={1.3} className="fill-accent/20 text-accent-ink" />
          )}
        </div>
        <p className="mt-4 break-words font-semibold leading-snug">{it.name}</p>
        {it.trashed_at && (
          <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-rose/10 px-2.5 py-1.5 text-xs text-rose">
            <Trash2 size={13} /> {t("In the trash")} · {n(daysLeft(it.trashed_at))} {t("days left")}
          </p>
        )}
        <dl className="mt-4 space-y-3 text-sm">
          <Row label={t("Type")}>{ty ? `${ty.label} (.${file!.ext})` : t("Folder")}</Row>
          {file ? <Row label={t("Size")}>{fmtSize(file.size)}</Row> : <Row label={t("Items")}>{n(one.kind === "folder" ? one.it.items : 0)}</Row>}
          <Row label={t("Location")}>
            <span className="flex flex-wrap items-center gap-1">
              <button className="inline-flex items-center gap-1 rounded-md bg-tint/5 px-1.5 py-0.5 hover:text-accent-ink" onClick={() => onOpenFolder(where.at(-1)?.id ?? null)}>
                {where.length ? <Folder size={13} /> : <HardDrive size={13} />}
                {where.length ? where.at(-1)!.name : t("My Drive")}
              </button>
              {where.length > 1 && <span className="text-xs text-faint">{where.slice(0, -1).map((w) => w.name).join(" / ")}</span>}
            </span>
          </Row>
          <Row label={t(file ? "Uploaded by" : "Created by")}>{(file ? file.uploaded_by : one.kind === "folder" ? one.it.created_by : null) ?? "—"}</Row>
          <Row label={t("Modified")}>{fmtDate(it.modified_at.slice(0, 10))}</Row>
          <Row label={t("Created")}>{fmtDate(it.created_at.slice(0, 10))}</Row>
          {it.starred && (
            <Row label={t("Starred")}>
              <Star size={14} className="fill-amber text-amber" />
            </Row>
          )}
        </dl>
      </>
    );
  } else if (items.length > 1) {
    const files = items.filter((i) => i.kind === "file");
    const size = files.reduce((s, i) => s + (i.kind === "file" ? i.it.size : 0), 0);
    body = (
      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">
          {n(items.length)} {t("items selected")}
        </p>
        <p className="mt-1 text-sm text-muted">
          {n(items.length - files.length)} {t(items.length - files.length === 1 ? "folder" : "folders")} · {n(files.length)} {t(files.length === 1 ? "file" : "files")} · {fmtSize(size)}
        </p>
      </div>
    );
  } else {
    body = (
      <>
        <p className="text-sm text-muted">{t("Select a file or folder to see its details.")}</p>
        {usage && <Storage usage={usage} />}
      </>
    );
  }

  return (
    <aside className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <p className="font-semibold">{t("Details")}</p>
        <button className="rounded-lg p-1.5 text-faint hover:bg-tint/5 hover:text-text" onClick={onClose} aria-label={t("Close details")}>
          <X size={16} />
        </button>
      </div>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-4">{body}</div>
    </aside>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

/* used / quota, and which kinds of file take the space */
export function Storage({ usage, compact }: { usage: Usage; compact?: boolean }) {
  const { t } = useT();
  const pct = Math.min(100, (usage.bytes / usage.quota_bytes) * 100);
  const kinds = KINDS.filter((k) => usage.by_type[k.id]);
  return (
    <div className={compact ? "" : "mt-5 rounded-xl border border-line p-4"}>
      <p className={cx("font-semibold", compact ? "text-xs" : "text-sm")}>{t("Storage")}</p>
      <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-tint/10" role="img" aria-label={`${pct.toFixed(0)}% ${t("used")}`}>
        {kinds.map((k) => (
          <span key={k.id} className={k.color} style={{ width: `${(usage.by_type[k.id] / usage.quota_bytes) * 100}%`, minWidth: usage.by_type[k.id] ? 2 : 0 }} />
        ))}
      </div>
      <p className="tnum mt-1.5 text-xs text-muted">
        {fmtSize(usage.bytes)} {t("of")} {fmtSize(usage.quota_bytes)} {t("used")}
      </p>
      {!compact && (
        <ul className="mt-3 space-y-1.5 text-xs">
          {kinds.map((k) => (
            <li key={k.id} className="flex items-center gap-2">
              <span className={cx("h-2 w-2 rounded-full", k.color)} />
              <span className="flex-1 text-muted">{t(k.label)}</span>
              <span className="tnum">{fmtSize(usage.by_type[k.id])}</span>
            </li>
          ))}
          {usage.trash_bytes > 0 && (
            <li className="flex items-center gap-2">
              <Trash2 size={11} className="text-faint" />
              <span className="flex-1 text-muted">{t("In the trash")}</span>
              <span className="tnum">{fmtSize(usage.trash_bytes)}</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
