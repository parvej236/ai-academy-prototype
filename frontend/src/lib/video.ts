/* Lesson video links: work out where a link points and how to embed it. */

import type { VideoSource } from "@/lib/admin-courses";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
};

export function detectSource(url: string): VideoSource {
  const h = hostOf(url);
  if (!h) return "";
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(h)) return "youtube";
  if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(h)) return "vimeo";
  return "link";
}

export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = u.pathname.match(/\/(embed|shorts|live)\/([\w-]{6,})/);
    return m ? m[2] : null;
  } catch {
    return null;
  }
}

export function vimeoId(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

/* the URL to put in an iframe, or null when the video plays in <video> */
export function embedUrl(source: VideoSource, url: string): string | null {
  if (source === "youtube") {
    const id = youtubeId(url);
    return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
  }
  if (source === "vimeo") {
    const id = vimeoId(url);
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  return null;
}

export const sourceLabel: Record<VideoSource, string> = { "": "No video", upload: "Uploaded video", youtube: "YouTube", vimeo: "Vimeo", link: "Video link" };

export const fmtSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
