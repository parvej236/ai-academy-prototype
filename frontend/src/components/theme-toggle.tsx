"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { THEME_KEY } from "@/lib/theme";

/* Light / dark switch. The choice lives in localStorage; the script in the
   root layout applies it before the first paint, so there is no flash. */
const subscribe = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => o.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useT();
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const flip = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* private mode: the choice lasts until reload */
    }
  };
  const label = t(dark ? "Switch to light theme" : "Switch to dark theme");
  return (
    <button
      type="button"
      onClick={flip}
      className={cx("btn btn-ghost btn-sm !h-9 !w-9 !px-0", className)}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

