"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Info, Loader2, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { canPreview, fileUrl, fmtSize, isImage, typeOf, type DFile } from "./lib";

/* The file viewer: images, PDFs, text and CSV open right here; other files
   offer a download. ← and → step through the files of the folder. */
export function Preview({ files, index, onIndex, onClose, onDetails }: { files: DFile[]; index: number; onIndex: (i: number) => void; onClose: () => void; onDetails?: (f: DFile) => void }) {
  const { t } = useT();
  const f = files[index];
  const prev = index > 0 ? index - 1 : null;
  const next = index < files.length - 1 ? index + 1 : null;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prev !== null) onIndex(prev);
      if (e.key === "ArrowRight" && next !== null) onIndex(next);
    };
    window.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
    };
  }, [prev, next, onIndex, onClose]);

  if (!f) return null;
  const ty = typeOf(f.ext);
  const btn = "flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white";
  const arrow = "absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70 sm:flex";

  return createPortal(
    <div className="fixed inset-0 z-[65] flex flex-col bg-slate-950/95 text-white backdrop-blur-md" role="dialog" aria-modal="true" aria-label={f.name}>
      <header className="flex h-14 shrink-0 items-center gap-3 px-3 sm:px-5">
        <button className={btn} onClick={onClose} aria-label={t("Close")} title={t("Close")}>
          <X size={19} />
        </button>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10`}>
          <ty.icon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{f.name}</span>
          <span className="block text-xs text-white/55">
            {ty.label} · {fmtSize(f.size)}
            {files.length > 1 && ` · ${index + 1} / ${files.length}`}
          </span>
        </span>
        {onDetails && (
          <button className={btn} onClick={() => onDetails(f)} aria-label={t("Details")} title={t("Details")}>
            <Info size={18} />
          </button>
        )}
        <a className={btn} href={fileUrl(f)} target="_blank" rel="noopener" aria-label={t("Open in a new tab")} title={t("Open in a new tab")}>
          <ExternalLink size={17} />
        </a>
        <a className={btn} href={fileUrl(f, true)} aria-label={t("Download")} title={t("Download")}>
          <Download size={18} />
        </a>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-2 sm:px-16 sm:pb-6">
        {prev !== null && (
          <button className={`${arrow} left-3`} onClick={() => onIndex(prev)} aria-label={t("Previous file")}>
            <ChevronLeft size={24} />
          </button>
        )}
        <Body key={f.id} f={f} />
        {next !== null && (
          <button className={`${arrow} right-3`} onClick={() => onIndex(next)} aria-label={t("Next file")}>
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {/* phones: step through with buttons under the file */}
      {files.length > 1 && (
        <div className="flex shrink-0 items-center justify-center gap-6 pb-4 sm:hidden">
          <button className={btn} disabled={prev === null} onClick={() => prev !== null && onIndex(prev)} aria-label={t("Previous file")}>
            <ChevronLeft size={22} />
          </button>
          <span className="tnum text-xs text-white/60">
            {index + 1} / {files.length}
          </span>
          <button className={btn} disabled={next === null} onClick={() => next !== null && onIndex(next)} aria-label={t("Next file")}>
            <ChevronRight size={22} />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}

function Body({ f }: { f: DFile }) {
  const { t } = useT();
  if (isImage(f.ext))
    // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated file
    return <img src={fileUrl(f)} alt={f.name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />;
  if (f.ext === "pdf") return <iframe src={fileUrl(f)} title={f.name} className="h-full w-full max-w-5xl rounded-lg bg-white shadow-2xl" />;
  if (f.ext === "txt" || f.ext === "csv") return <TextBody f={f} />;
  const ty = typeOf(f.ext);
  return (
    <div className="max-w-sm rounded-2xl bg-white/[0.06] p-8 text-center">
      <ty.icon size={48} strokeWidth={1.3} className="mx-auto text-white/80" />
      <p className="mt-4 font-semibold">{t("No preview for this file")}</p>
      <p className="mt-1 text-sm text-white/60">{t("Download it to open it in Word, Excel or PowerPoint.")}</p>
      <a href={fileUrl(f, true)} className="btn btn-primary mt-5 !rounded-lg">
        <Download size={16} /> {t("Download")}
      </a>
    </div>
  );
}

const MAX_TEXT = 400_000;

/* a CSV line split into cells, quotes respected */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function TextBody({ f }: { f: DFile }) {
  const { t } = useT();
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(fileUrl(f), { credentials: "same-origin" })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((s) => live && setText(s.slice(0, MAX_TEXT)))
      .catch(() => live && setErr(true));
    return () => {
      live = false;
    };
  }, [f]);
  if (err) return <p className="text-sm text-white/70">{t("Couldn't open this file.")}</p>;
  if (text === null) return <Loader2 size={26} className="animate-spin text-white/60" />;
  const cut = f.size > MAX_TEXT && <p className="sticky bottom-0 bg-white/95 px-4 py-2 text-xs text-slate-500">{t("Only the start of this file is shown. Download it to see everything.")}</p>;
  if (f.ext === "csv") {
    const rows = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 500).map(cells);
    return (
      <div className="thin-scroll h-full w-full max-w-6xl overflow-auto rounded-lg bg-white text-slate-900 shadow-2xl">
        <table className="min-w-full border-collapse text-[0.8rem]">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={i === 0 ? "sticky top-0 bg-slate-100 font-semibold" : "odd:bg-white even:bg-slate-50"}>
                <td className="tnum border border-slate-200 px-2 py-1 text-right text-slate-400">{i + 1}</td>
                {r.map((c, j) => (
                  <td key={j} className="whitespace-nowrap border border-slate-200 px-2.5 py-1">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {cut}
      </div>
    );
  }
  return (
    <div className="thin-scroll h-full w-full max-w-4xl overflow-auto rounded-lg bg-white text-slate-900 shadow-2xl">
      <pre className="whitespace-pre-wrap break-words p-6 font-mono text-[0.82rem] leading-relaxed">{text}</pre>
      {cut}
    </div>
  );
}

export { canPreview };
