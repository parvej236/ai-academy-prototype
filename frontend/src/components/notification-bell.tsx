"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";

/* The bell in the workspace header: the signed-in person's notifications
   from the API, refreshed every minute and whenever it's opened. */

type Item = { id: string; kind: string; title: string; body: string; href: string | null; read: boolean; created_at: string };

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function NotificationBell() {
  const { t } = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [unread, setUnread] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: Item[]; unread: number }>("/me/notifications", { query: { limit: 15 } });
      setItems(d.items);
      setUnread(d.unread);
    } catch {
      /* signed out or offline: keep what we have */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first fetch on mount; state is set after the request resolves
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close on route change
    setOpen(false);
  }, [path]);

  useEffect(() => {
    const h = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const readAll = async () => {
    setItems((x) => x?.map((n) => ({ ...n, read: true })) ?? x);
    setUnread(0);
    await api("/me/notifications/read-all", { method: "POST" }).catch(() => load());
  };
  const readOne = (n: Item) => {
    if (n.read) return;
    setItems((x) => x?.map((y) => (y.id === n.id ? { ...y, read: true } : y)) ?? x);
    setUnread((u) => Math.max(0, u - 1));
    api(`/me/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
  };

  return (
    <div className="relative" ref={box}>
      <button
        className="btn btn-ghost btn-sm relative !h-9 !w-9 !rounded-lg !px-0"
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
        aria-label={`${t("Notifications")}, ${unread} ${t("unread")}`}
        aria-expanded={open}
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="tnum absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[0.6rem] font-bold text-on-accent ring-2 ring-surface">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="glass-strong pop-menu absolute right-0 top-11 z-30 w-[min(92vw,380px)] !bg-surface p-1.5">
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-sm font-semibold">{t("Notifications")}</span>
            {unread > 0 && (
              <button className="text-xs text-accent-ink hover:underline" onClick={readAll}>
                {t("Mark all read")}
              </button>
            )}
          </div>
          <div className="thin-scroll max-h-[min(70vh,440px)] overflow-y-auto">
            {items === null && <p className="px-3 py-6 text-center text-sm text-muted">{t("Loading…")}</p>}
            {items?.length === 0 && (
              <p className="flex flex-col items-center gap-2 px-3 py-8 text-center text-sm text-muted">
                <BellOff size={18} className="text-faint" />
                {t("Nothing yet. Updates about your plan, orders and the academy show up here.")}
              </p>
            )}
            {items?.map((n) => {
              const inner = (
                <>
                  <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-tint/15" : "bg-accent")} />
                  <span className="min-w-0">
                    <span className={cx("block text-sm leading-snug", !n.read && "font-semibold")}>{n.title}</span>
                    {n.body && <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>}
                    <span className="mt-0.5 block text-[0.7rem] text-faint">{t(ago(n.created_at))}</span>
                  </span>
                </>
              );
              return n.href ? (
                <Link key={n.id} href={n.href} onClick={() => readOne(n)} className="flex gap-3 rounded-lg px-3 py-2.5 hover:bg-tint/5">
                  {inner}
                </Link>
              ) : (
                <button key={n.id} onClick={() => readOne(n)} className="flex w-full gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-tint/5">
                  {inner}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
