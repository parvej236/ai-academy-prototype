"use client";

import { useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileType2,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Presentation,
  Trash2,
  Plus,
  UploadCloud,
  X,
} from "lucide-react";
import { cx } from "@/components/ui";
import { fmtSize } from "@/lib/video";
import { uploadWithProgress } from "@/lib/upload";
import { useT } from "@/lib/i18n";

/* A lesson resource: an uploaded file, or a link to a page elsewhere. */
export type Attachment = { kind?: "file" | "link"; url: string; name: string; size: number };
export const isLink = (a: Attachment) => a.kind === "link";

const ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg";
const MAX_MB = 50;

export const fileHref = (a: Attachment) =>
  isLink(a) ? a.url : `${a.url}?download=${encodeURIComponent(a.name)}`;

export function FileIcon({ name, size = 18 }: { name: string; size?: number }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const Icon =
    ext === "pdf"
      ? FileType2
      : ["ppt", "pptx"].includes(ext)
        ? Presentation
        : ["xls", "xlsx", "csv"].includes(ext)
          ? FileSpreadsheet
          : ["png", "jpg", "jpeg"].includes(ext)
            ? ImageIcon
            : FileText;
  const tone =
    ext === "pdf"
      ? "text-rose"
      : ["doc", "docx"].includes(ext)
        ? "text-cyan"
        : ["xls", "xlsx", "csv"].includes(ext)
          ? "text-mint"
          : ["ppt", "pptx"].includes(ext)
            ? "text-accent"
            : "text-faint";
  return <Icon size={size} className={cx("shrink-0", tone)} />;
}

/* An icon for a resource: the file's type, or a link. */
export function ResourceIcon({ a, size = 18 }: { a: Attachment; size?: number }) {
  return isLink(a) ? <Link2 size={size} className="shrink-0 text-cyan" /> : <FileIcon name={a.name} size={size} />;
}

const linkProblem = (url: string) => {
  try {
    const u = new URL(url.trim());
    return ["https:", "http:"].includes(u.protocol) ? "" : "Links must start with https://";
  } catch {
    return "Paste the full address, starting with https://";
  }
};

/* Resources learners open or download with the lesson: files (slides,
   PDFs, forms) and links (an SRO on the NBR site, a video elsewhere). */
export function AttachmentsField({
  value,
  onChange,
  disabled,
  hint,
}: {
  value: Attachment[];
  onChange: (v: Attachment[]) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<{ name: string; pct: number }[]>(
    [],
  );
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const addLink = () => {
    if (!link) return;
    const bad = linkProblem(link.url);
    if (bad) return setErr(t(bad));
    const url = link.url.trim();
    const name = link.name.trim() || new URL(url).hostname;
    onChange([...value, { kind: "link", url, name, size: 0 }]);
    setLink(null);
    setErr("");
  };

  const add = async (files: FileList | File[]) => {
    setErr("");
    const list = Array.from(files).slice(0, 20 - value.length);
    let next = [...value];
    for (const f of list) {
      if (f.size > MAX_MB * 1024 * 1024) {
        setErr(`${f.name}: ${t("files can be up to")} ${MAX_MB} MB.`);
        continue;
      }
      setUploading((u) => [...u, { name: f.name, pct: 0 }]);
      try {
        const r = await uploadWithProgress<Attachment>(
          "/admin/uploads/file",
          f,
          (pct) =>
            setUploading((u) =>
              u.map((x) => (x.name === f.name ? { ...x, pct } : x)),
            ),
        );
        next = [...next, r];
        onChange(next);
      } catch (e) {
        setErr(
          `${f.name}: ${e instanceof Error ? e.message : t("upload failed")}`,
        );
      }
      setUploading((u) => u.filter((x) => x.name !== f.name));
    }
  };

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 divide-y divide-line rounded-lg border border-line bg-surface">
          {value.map((a, i) => (
            <li
              key={a.url + i}
              className="flex items-center gap-3 px-3 py-2.5 text-sm"
            >
              <ResourceIcon a={a} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{a.name}</span>
                {isLink(a) ? (
                  <span className="block truncate text-xs text-faint">{a.url}</span>
                ) : (
                  a.size > 0 && (
                    <span className="block text-xs text-faint">
                      {fmtSize(a.size)}
                    </span>
                  )
                )}
              </span>
              <a
                href={fileHref(a)}
                target="_blank"
                rel="noopener"
                className="btn btn-ghost btn-sm !h-8 !rounded-md !px-2"
                aria-label={`${t("Open")} ${a.name}`}
                title={t("Open")}
              >
                {isLink(a) ? <ExternalLink size={14} /> : <Download size={14} />}
              </a>
              {!disabled && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm !h-8 !rounded-md !px-2 hover:!text-rose"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                  aria-label={`${t("Remove")} ${a.name}`}
                  title={t("Remove")}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {uploading.map((u) => (
        <div
          key={u.name}
          className="mb-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm"
        >
          <p className="mb-1.5 flex items-center gap-2">
            <Loader2 size={14} className="animate-spin text-accent" />{" "}
            <span className="min-w-0 flex-1 truncate">{u.name}</span>{" "}
            <span className="tnum text-muted">{u.pct}%</span>
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className="h-full bg-accent transition-[width]"
              style={{ width: `${u.pct}%` }}
            />
          </div>
        </div>
      ))}
      {!disabled && value.length < 20 && (
        <div
          onDragOver={(e) => (e.preventDefault(), setDrag(true))}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            add(e.dataTransfer.files);
          }}
          className={cx(
            "flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed px-4 py-3.5",
            drag ? "border-accent bg-accent/5" : "border-line bg-surface",
          )}
        >
          <UploadCloud size={20} className="text-faint" />
          <span className="min-w-0 flex-1 text-sm">
            <span className="font-medium">{t("Drag files here")}</span>
            <span className="block text-xs text-faint">
              {t(
                hint ??
                  `PDF, Word, PowerPoint, Excel, text or images · up to ${MAX_MB} MB each`,
              )}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
            onClick={() => input.current?.click()}
          >
            <Paperclip size={14} /> {t("Add files")}
          </button>
          <button
            type="button"
            className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]"
            onClick={() => setLink({ name: "", url: "" })}
          >
            <Link2 size={14} /> {t("Add a link")}
          </button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => (
              e.target.files && add(e.target.files),
              (e.target.value = "")
            )}
          />
        </div>
      )}
      {link && (
        <div className="mt-2 grid gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[1fr_1.4fr_auto]">
          <input
            className="field !rounded-lg"
            placeholder={t("Title, e.g. SRO 123 on the NBR site")}
            value={link.name}
            maxLength={200}
            onChange={(e) => setLink({ ...link, name: e.target.value })}
          />
          <input
            className="field !rounded-lg"
            placeholder="https://"
            value={link.url}
            autoFocus
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLink())}
          />
          <span className="flex gap-2">
            <button type="button" className="btn btn-primary !h-10 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]" onClick={addLink}>
              <Plus size={14} /> {t("Add")}
            </button>
            <button type="button" className="btn btn-ghost !h-10 !rounded-lg !px-2.5" onClick={() => (setLink(null), setErr(""))} aria-label={t("Cancel")}>
              <X size={15} />
            </button>
          </span>
        </div>
      )}
      {err && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-rose">
          <X size={14} /> {err}
        </p>
      )}
    </div>
  );
}
