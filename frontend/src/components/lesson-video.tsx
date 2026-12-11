"use client";

import { useRef, useState } from "react";
import {
  Link2,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { cx } from "@/components/ui";
import { inputCls } from "@/components/admin-user-form";
import type { LessonVideo } from "@/lib/admin-courses";
import { detectSource, embedUrl, fmtSize, sourceLabel } from "@/lib/video";
import { useT } from "@/lib/i18n";
import { uploadWithProgress } from "@/lib/upload";

const ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov";
const MAX_GB = 2;

/* Plays a lesson video: YouTube and Vimeo in their players, uploads and
   direct links in <video>. Reports the length of a file when it's known. */
export function VideoPlayer({
  video,
  onDuration,
  className,
}: {
  video: LessonVideo;
  onDuration?: (seconds: number) => void;
  className?: string;
}) {
  const embed = embedUrl(video.video_source, video.video_url);
  return (
    <div
      className={cx(
        "aspect-video w-full max-w-3xl overflow-hidden rounded-lg bg-black",
        className,
      )}
    >
      {embed ? (
        <iframe
          src={embed}
          title="Lesson video"
          className="h-full w-full"
          allow="accelerometer; encrypted-media; picture-in-picture; fullscreen"
        />
      ) : (
        <video
          key={video.video_url}
          src={video.video_url}
          controls
          preload="metadata"
          className="h-full w-full"
          onLoadedMetadata={(e) => onDuration?.(e.currentTarget.duration)}
        />
      )}
    </div>
  );
}

/* Add, preview, replace or remove a lesson's video: upload a file (drag
   and drop or browse) or paste a YouTube, Vimeo or direct video link. */
export function LessonVideoField({
  value,
  onChange,
  onDuration,
  disabled,
}: {
  value: LessonVideo;
  onChange: (v: LessonVideo) => void;
  onDuration?: (minutes: number) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"upload" | "link">(
    value.video_source && value.video_source !== "upload" ? "link" : "upload",
  );
  const [link, setLink] = useState("");
  const [linkErr, setLinkErr] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [upErr, setUpErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [size, setSize] = useState(0);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUpErr("");
    if (!/\.(mp4|webm|mov)$/i.test(file.name))
      return setUpErr(t("Choose an MP4, WebM or MOV video."));
    if (file.size > MAX_GB * 1024 ** 3)
      return setUpErr(`${t("Videos can be up to")} ${MAX_GB} GB.`);
    setProgress(0);
    try {
      const r = await uploadWithProgress<{ url: string; name: string; size: number }>("/admin/uploads/video", file, setProgress);
      setSize(r.size);
      onChange({
        video_source: "upload",
        video_url: r.url,
        video_name: r.name,
      });
    } catch (e) {
      setUpErr(
        e instanceof Error ? e.message : t("The upload failed. Try again."),
      );
    }
    setProgress(null);
  };

  const addLink = () => {
    const url = link.trim();
    const source = detectSource(url);
    if (!url.startsWith("https://") || !source)
      return setLinkErr(t("Paste a full link starting with https://"));
    if (source !== "link" && !embedUrl(source, url))
      return setLinkErr(t("That link doesn't point to a single video."));
    setLinkErr("");
    setLink("");
    onChange({ video_source: source, video_url: url, video_name: "" });
  };

  const clear = () =>
    onChange({ video_source: "", video_url: "", video_name: "" });

  // a video is attached: show it with Replace / Remove
  if (value.video_url)
    return (
      <div className="space-y-2.5">
        <VideoPlayer
          video={value}
          onDuration={(s) => onDuration?.(Math.max(1, Math.round(s / 60)))}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-muted">
            <span className="font-medium text-text">
              {t(sourceLabel[value.video_source])}
            </span>
            {" · "}
            {value.video_name || value.video_url}
            {size > 0 && ` · ${fmtSize(size)}`}
          </span>
          {!disabled && (
            <>
              <button
                type="button"
                className="btn btn-glass !h-8 !gap-1.5 !rounded-md !px-2.5 !text-xs"
                onClick={clear}
              >
                <RefreshCw size={13} /> {t("Replace")}
              </button>
              <button
                type="button"
                className="btn btn-ghost !h-8 !gap-1.5 !rounded-md !px-2.5 !text-xs hover:!text-rose"
                onClick={clear}
              >
                <Trash2 size={13} /> {t("Remove")}
              </button>
            </>
          )}
        </div>
      </div>
    );

  if (disabled)
    return (
      <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-faint">
        {t("No video")}
      </p>
    );

  return (
    <div>
      <div
        className="mb-2.5 inline-flex rounded-lg border border-line bg-surface p-0.5 text-sm"
        role="tablist"
      >
        {(
          [
            ["upload", UploadCloud, "Upload a file"],
            ["link", Link2, "Paste a link"],
          ] as const
        ).map(([m, Icon, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cx(
              "flex h-8 items-center gap-1.5 rounded-md px-3 font-medium",
              mode === m
                ? "bg-accent text-on-accent"
                : "text-muted hover:text-text",
            )}
          >
            <Icon size={14} /> {t(label)}
          </button>
        ))}
      </div>

      {mode === "upload" ? (
        progress !== null ? (
          <div className="rounded-lg border border-line bg-surface px-4 py-6">
            <p className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Loader2 size={15} className="animate-spin text-accent" />{" "}
              {t("Uploading…")}{" "}
              <span className="tnum ml-auto text-muted">{progress}%</span>
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-line">
              <div
                className="h-full bg-accent transition-[width]"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              upload(e.dataTransfer.files[0]);
            }}
            className={cx(
              "flex flex-col items-center rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors",
              drag ? "border-accent bg-accent/5" : "border-line bg-surface",
            )}
          >
            <UploadCloud size={26} className="text-faint" />
            <p className="mt-2 text-sm font-medium">{t("Drag a video here")}</p>
            <p className="text-xs text-faint">
              MP4, WebM {t("or")} MOV · {t("up to")} {MAX_GB} GB
            </p>
            <button
              type="button"
              className="btn btn-glass mt-3 !h-9 !rounded-lg !px-3.5 !text-[0.84rem]"
              onClick={() => input.current?.click()}
            >
              {t("Choose file")}
            </button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => (
                upload(e.target.files?.[0]),
                (e.target.value = "")
              )}
            />
          </div>
        )
      ) : (
        <div>
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={link}
              onChange={(e) => (setLink(e.target.value), setLinkErr(""))}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.preventDefault(), addLink())
              }
              placeholder="https://youtu.be/… · https://vimeo.com/… · https://…/video.mp4"
              aria-label={t("Video link")}
            />
            <button
              type="button"
              className="btn btn-primary !h-10 shrink-0 !rounded-lg !px-4"
              onClick={addLink}
            >
              {t("Add")}
            </button>
          </div>
          <p className="mt-1 text-xs text-faint">
            {t(
              "YouTube (unlisted works), Vimeo, or a direct link to an MP4 file.",
            )}
          </p>
        </div>
      )}
      {(upErr || linkErr) && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-rose">
          <X size={14} /> {upErr || linkErr}
        </p>
      )}
    </div>
  );
}
