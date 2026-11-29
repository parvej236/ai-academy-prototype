"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ImageUp, Keyboard, ScanLine } from "lucide-react";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Scan a book (or an order) QR code with the device camera. Phone camera
   apps open the printed codes directly; this page is for scanning inside
   the site, and for stall staff checking orders at the counter. */
export default function Scan() {
  const { t } = useT();
  const router = useRouter();
  const { books, bookOrders, toast } = useStore();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef(0);
  const [state, setState] = useState<"idle" | "starting" | "on" | "denied" | "unsupported">("idle");
  const [code, setCode] = useState("");
  const done = useRef(false);

  /* Turn whatever the code holds into a page on this site. */
  const resolve = useCallback(
    (raw: string): string | null => {
      const s = raw.trim();
      try {
        const u = new URL(s);
        if (u.pathname.startsWith("/books/")) return u.pathname + u.search;
      } catch {
        /* not a URL: try codes */
      }
      const up = s.toUpperCase();
      const book = books.find((b) => b.sku.toUpperCase() === up || b.isbn.replace(/-/g, "") === s.replace(/-/g, ""));
      if (book) return `/books/${book.id}?src=qr`;
      const order = bookOrders.find((o) => o.id.toUpperCase() === up);
      if (order) return `/books/order/${order.id}`;
      return null;
    },
    [books, bookOrders],
  );

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }, []);

  const found = useCallback(
    (raw: string) => {
      const to = resolve(raw);
      if (!to) {
        toast(t("That code isn't a book or order from this stall."), "warn");
        return false;
      }
      done.current = true;
      stop();
      router.push(to);
      return true;
    },
    [resolve, router, stop, toast, t],
  );

  const start = async () => {
    // frame loop: sample the video, look for a QR code, repeat until one resolves
    const tick = () => {
      const v = video.current;
      const c = canvas.current;
      if (!v || !c || done.current) return;
      if (v.readyState === v.HAVE_ENOUGH_DATA) {
        const w = 480;
        const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, w, h);
        const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
        if (hit?.data && resolve(hit.data)) return void found(hit.data);
      }
      raf.current = requestAnimationFrame(tick);
    };
    if (!navigator.mediaDevices?.getUserMedia) return setState("unsupported");
    setState("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setState("on");
      raf.current = requestAnimationFrame(tick);
    } catch {
      setState("denied");
    }
  };

  useEffect(() => stop, [stop]);

  const fromImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = canvas.current!;
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const hit = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      URL.revokeObjectURL(img.src);
      if (hit?.data) found(hit.data);
      else toast(t("No QR code found in that photo. Try a closer, sharper shot."), "warn");
    };
    img.src = URL.createObjectURL(f);
  };

  return (
    <div className="mx-auto max-w-xl px-4 pt-10 sm:pt-14">
      <nav className="text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/books" className="hover:text-text">
          {t("Book stall")}
        </Link>{" "}
        / {t("Scan")}
      </nav>
      <h1 className="font-display mt-3 text-[1.8rem] font-semibold tracking-tight">{t("Scan a QR code")}</h1>
      <p className="mt-2 text-muted">{t("Point your camera at the QR code on a book, or on an order receipt. Your phone's camera app works too: it opens the page directly.")}</p>

      <div className="glass mt-6 overflow-hidden">
        <div className="relative aspect-square bg-[#141210] sm:aspect-[4/3]">
          <video ref={video} playsInline muted className={state === "on" ? "h-full w-full object-cover" : "hidden"} />
          {state === "on" ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
              <div className="relative aspect-square w-[62%] max-w-[280px] rounded-[22px] border-2 border-white/80 shadow-[0_0_0_9999px_rgba(28, 25, 23,0.45)]">
                <span className="scan-line absolute inset-x-4 h-0.5 rounded-full bg-cyan" />
              </div>
            </div>
          ) : (
            <div className="on-dark flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-white">
              {state === "denied" || state === "unsupported" ? <CameraOff size={34} className="text-white/60" /> : <ScanLine size={34} className="text-white/60" />}
              <p className="max-w-xs text-sm text-white/75">
                {state === "denied"
                  ? t("Camera access was blocked. Allow it in your browser settings, or upload a photo of the code.")
                  : state === "unsupported"
                    ? t("This browser can't open the camera here. Upload a photo of the code instead.")
                    : t("The camera only runs on this page and nothing is recorded.")}
              </p>
              {state !== "unsupported" && (
                <button className="btn btn-primary" onClick={start} disabled={state === "starting"}>
                  <Camera size={17} /> {state === "starting" ? t("Opening camera") : t("Start camera")}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
          <label className="btn btn-ghost btn-sm cursor-pointer">
            <ImageUp size={15} /> {t("Upload a photo")}
            <input type="file" accept="image/*" className="sr-only" onChange={fromImage} />
          </label>
          {state === "on" && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                stop();
                setState("idle");
              }}
            >
              {t("Stop camera")}
            </button>
          )}
        </div>
      </div>
      <canvas ref={canvas} className="hidden" />

      <form
        className="glass mt-4 flex flex-col gap-2 p-4 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) found(code);
        }}
      >
        <label className="flex-1">
          <span className="label flex items-center gap-1.5">
            <Keyboard size={13} /> {t("Or type the code")}
          </span>
          <input className="field" value={code} onChange={(e) => setCode(e.target.value)} placeholder="AIA-BK-001, ISBN or BK-26-1048" />
        </label>
        <button className="btn btn-glass">{t("Find")}</button>
      </form>
    </div>
  );
}
