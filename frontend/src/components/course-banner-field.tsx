"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImageUp, Loader2, Trash2 } from "lucide-react";
import { cx } from "@/components/ui";
import { errorText } from "@/lib/api";
import { removeCourseBanner, uploadCourseBanner, type AdminCourseDetail } from "@/lib/admin-courses";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 5;
export const bannerProblem = (f: File) => (!TYPES.includes(f.type) ? "Use a JPG, PNG or WebP picture." : f.size > MAX_MB * 1024 * 1024 ? `The picture can be up to ${MAX_MB} MB.` : "");

/* The course banner: the wide picture on the course card and page.
   With a saved course (`course`) a pick uploads at once; on a course not
   created yet the file is held (`file`/`onFile`) and sent after creation. */
export function BannerField({ course, onSaved, file = null, onFile }: { course?: AdminCourseDetail | null; onSaved?: (c: AdminCourseDetail) => void; file?: File | null; onFile?: (f: File | null) => void }) {
  const { t } = useT();
  const { toast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const shown = file ? preview : course?.banner_url || "";

  const run = async (job: () => Promise<AdminCourseDetail>, ok: string) => {
    setPct(0);
    try {
      onSaved?.(await job());
      toast(t(ok));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setPct(null);
    }
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    const bad = bannerProblem(f);
    setErr(bad ? t(bad) : "");
    if (bad) return;
    if (!course) return onFile?.(f);
    run(() => uploadCourseBanner(course.slug, f, setPct), "Banner saved");
  };
  const remove = () => {
    setErr("");
    if (!course) return onFile?.(null);
    run(() => removeCourseBanner(course.slug), "Banner removed");
  };

  return (
    <div className="sm:col-span-2">
      <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Course banner")}</span>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div
          className={cx("relative w-full shrink-0 overflow-hidden rounded-lg border border-dashed border-line bg-surface-2 sm:w-72", !shown && "hover:border-accent")}
          style={{ aspectRatio: "16 / 9" }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview or an uploaded file
            <img src={shown} alt={t("Course banner")} className="h-full w-full object-cover" />
          ) : (
            <button type="button" className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted" onClick={() => input.current?.click()}>
              <ImageUp size={24} className="text-faint" />
              <span className="font-medium text-text">{t("Upload a banner")}</span>
              <span className="text-xs text-faint">{t("or drop it here")}</span>
            </button>
          )}
          {pct !== null && (
            <span className="absolute inset-0 flex items-center justify-center gap-2 bg-surface/80 text-sm font-medium">
              <Loader2 size={16} className="animate-spin" /> {pct > 0 && pct < 100 ? `${pct}%` : t("Saving…")}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className={cx("text-xs", err ? "text-rose" : "text-faint")}>{err || t("JPG, PNG or WebP, up to 5 MB. A wide 16:9 picture works best (about 1600 × 900). Without one, the website shows a drawn cover.")}</p>
          {shown && (
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-glass btn-sm !rounded-lg" disabled={pct !== null} onClick={() => input.current?.click()}>
                <ImageUp size={14} /> {t("Replace")}
              </button>
              <button type="button" className="btn btn-ghost btn-sm !rounded-lg hover:!text-rose" disabled={pct !== null} onClick={remove}>
                <Trash2 size={14} /> {t("Remove")}
              </button>
            </div>
          )}
          {!course && file && <p className="mt-2 text-xs text-muted">{t("It is uploaded when the draft is saved.")}</p>}
        </div>
      </div>
      <input ref={input} type="file" accept={TYPES.join(",")} className="hidden" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
    </div>
  );
}
