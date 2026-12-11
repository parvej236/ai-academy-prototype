"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/components/ui";

export type MenuEntry =
  | { divider: true }
  | {
      label: string;
      icon: ComponentType<{ size?: number; className?: string }>;
      onClick?: () => void;
      href?: string;
      newTab?: boolean;
      danger?: boolean;
      hint?: string; // a keyboard shortcut, shown on wide screens
    };

/* A menu at a point on the screen (a right-click or under a button), kept
   inside the window. On phones it opens as a sheet from the bottom. */
export function Menu({ at, title, entries, onClose }: { at: { x: number; y: number }; title?: ReactNode; entries: MenuEntry[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [sheet] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);

  // place it once its size is known
  useLayoutEffect(() => {
    const el = box.current;
    if (sheet || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(at.x, window.innerWidth - width - 8);
    const top = at.y + height > window.innerHeight - 8 ? Math.max(8, at.y - height) : at.y;
    setPos({ left: Math.max(8, left), top });
  }, [at, sheet]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const away = () => onClose();
    window.addEventListener("keydown", key);
    window.addEventListener("resize", away);
    window.addEventListener("scroll", away, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", away);
      window.removeEventListener("scroll", away, true);
    };
  }, [onClose]);

  // focus the first entry for keyboard users
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [pos, sheet]);

  const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-muted outline-none transition-colors hover:bg-tint/5 hover:text-text focus-visible:bg-tint/5 focus-visible:text-text sm:py-2";
  const list = entries.map((e, i) => {
    if ("divider" in e) return <span key={i} className="my-1 block border-t border-line" />;
    const Icon = e.icon;
    const inner = (
      <>
        <Icon size={16} className={e.danger ? "text-rose" : "text-faint"} />
        <span className="flex-1">{e.label}</span>
        {e.hint && <span className="hidden text-xs text-faint sm:inline">{e.hint}</span>}
      </>
    );
    const cls = cx(row, e.danger && "!text-rose hover:!bg-rose/10");
    return e.href ? (
      <a key={i} role="menuitem" href={e.href} target={e.newTab ? "_blank" : undefined} rel="noopener" className={cls} onClick={onClose}>
        {inner}
      </a>
    ) : (
      <button
        key={i}
        type="button"
        role="menuitem"
        className={cls}
        onClick={() => {
          onClose();
          e.onClick?.();
        }}
      >
        {inner}
      </button>
    );
  });

  const keys = (ev: React.KeyboardEvent) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    ev.preventDefault();
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return createPortal(
    <div className="fixed inset-0 z-[70]" onContextMenu={(e) => (e.preventDefault(), onClose())}>
      <div className={cx("absolute inset-0", sheet && "fade-in bg-black/40")} onMouseDown={onClose} />
      {sheet ? (
        <div ref={box} role="menu" onKeyDown={keys} className="drive-sheet absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-2 pb-6 shadow-2xl">
          <span className="mx-auto mb-2 mt-1 block h-1 w-10 rounded-full bg-line" />
          {title && <div className="truncate border-b border-line px-3 pb-2.5 pt-1 text-sm font-semibold">{title}</div>}
          {list}
        </div>
      ) : (
        <div
          ref={box}
          role="menu"
          onKeyDown={keys}
          style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: "hidden" }}
          className="pop-menu absolute w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl"
        >
          {list}
        </div>
      )}
    </div>,
    document.body,
  );
}
