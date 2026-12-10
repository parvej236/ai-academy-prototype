"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar, Logo, cx } from "@/components/ui";
import { useStore } from "@/lib/store";
import { LangToggle, useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";
import { ThemeToggle } from "@/components/theme-toggle";
import { CartLink } from "@/components/books";

const links = [
  { href: "/departments", label: "Departments" },
  { href: "/books", label: "Book stall" },
  { href: "/live", label: "Live classes" },
  { href: "/pricing", label: "Pricing" },
  { href: "/verify", label: "Verify certificate" },
  { href: "/about", label: "About" },
];

/* The public site's top bar, also shown on the log-in and sign-up pages.
   A full-width bar: clear over the home page's painted backdrop until you
   scroll, then a solid surface with a hairline border. */
export function SiteHeader() {
  const path = usePathname();
  const { user, ready } = useStore();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const clear = path === "/" && !scrolled && !open;
  const onLogin = path.startsWith("/login");
  const onSignup = path.startsWith("/signup");

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 8);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close the phone menu on navigation
    setOpen(false);
  }, [path]);

  const isOn = (href: string) => path === href || path.startsWith(href + "/");

  // nothing until the session is known, so signed-in people never see a
  // flash of "Log in" and "Create account"
  const account = !ready ? (
    <span className="hidden h-9 w-40 sm:block" aria-hidden />
  ) : user ? (
    <Link href="/app" className="group flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3.5 transition-colors hover:bg-tint/[0.05]" title={t("Open my workspace")}>
      <Avatar name={user.name} size={30} />
      <span className="hidden text-[0.85rem] font-semibold sm:inline">{t("Open my workspace")}</span>
      <ArrowRight size={15} className="hidden text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-text sm:block" />
    </Link>
  ) : (
    <>
      {!onLogin && (
        <Link href="/login" className="hidden h-9 items-center rounded-lg px-3.5 text-[0.86rem] font-semibold text-text transition-colors hover:bg-tint/[0.05] sm:inline-flex">
          {t("Log in")}
        </Link>
      )}
      {!onSignup && (
        <Link href="/signup" className="btn btn-dark !h-9 !rounded-lg !px-4 !text-[0.86rem]">
          {t("Create account")}
        </Link>
      )}
    </>
  );

  return (
    <header className={cx("sticky top-0 z-40 border-b transition-[background-color,border-color] duration-200", clear ? "border-transparent bg-transparent" : "border-line bg-surface/90 backdrop-blur-md")}>
      <nav className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8" aria-label="Main">
        <Logo />

        <ul className="hidden h-full items-center gap-1 lg:flex">
          {links.map((l) => {
            const on = isOn(l.href);
            return (
              <li key={l.href} className="relative flex h-full items-center">
                <Link
                  href={l.href}
                  aria-current={on ? "page" : undefined}
                  className={cx("rounded-md px-3 py-2 text-[0.875rem] font-medium transition-colors", on ? "text-text" : "text-muted hover:text-text")}
                >
                  {t(l.label)}
                </Link>
                {on && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-accent" aria-hidden />}
              </li>
            );
          })}
        </ul>

        <div className="ml-auto flex items-center gap-1">
          <CartLink />
          <ThemeToggle className="hidden sm:inline-flex" />
          <LangToggle className="hidden sm:flex" />
          <span className="mx-2 hidden h-6 w-px bg-line sm:block" aria-hidden />
          {account}
          <button className="btn btn-ghost btn-sm ml-1 !h-9 !w-9 !rounded-lg !px-0 lg:hidden" onClick={() => setOpen(!open)} aria-label={t("Menu")} aria-expanded={open}>
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </nav>

      {/* phones and tablets */}
      {open && (
        <div className="border-t border-line bg-surface lg:hidden">
          <ul className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={cx("flex h-11 items-center rounded-lg px-3 text-[0.95rem] font-medium", isOn(l.href) ? "bg-accent/10 text-text" : "text-muted hover:bg-tint/5 hover:text-text")}>
                  {t(l.label)}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 border-t border-line px-4 py-3 sm:hidden">
            <span className="flex items-center gap-1.5 sm:hidden">
              <ThemeToggle />
              <LangToggle className="w-fit" />
            </span>
            {/* "Create account" is already in the bar above */}
            {ready && !user && !onLogin && (
              <Link href="/login" className="btn btn-glass ml-auto !h-10 !rounded-lg sm:hidden">
                {t("Log in")}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  const { t, lang } = useT();
  const { departments } = useDepartments();
  const cols = [
    // the live list, so departments added in the admin panel appear here too
    { h: "Departments", l: departments.map((d) => [lang === "bn" ? d.nameBn : d.name, `/departments/${d.id}`] as [string, string]) },
    { h: "Learn", l: [["All courses", "/courses"], ["Book stall", "/books"], ["Live classes", "/live"], ["Practical lab", "/#lab"], ["Pricing", "/pricing"]] },
    { h: "Company", l: [["About AI Academy", "/about"], ["Tradevics AI", "/"], ["Verify a certificate", "/verify"], ["Terms", "/"], ["Privacy", "/"]] },
  ];
  return (
    <footer className="on-dark mt-28 bg-[#141210] px-4 pb-10 pt-14 sm:px-6">
      <div className="mx-auto grid max-w-7xl gap-10 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            {t("Trade and customs training for people who clear goods, file returns and answer to assessing officers. A Tradevics AI company.")}
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.h}>
            <h3 className="text-sm font-semibold">{t(c.h)}</h3>
            <ul className="mt-3 space-y-2">
              {c.l.map(([label, h]) => (
                <li key={label}>
                  <Link href={h} className="text-sm text-muted transition-colors hover:text-accent">
                    {t(label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mx-auto mt-12 max-w-7xl border-t border-line pt-6 text-xs text-faint">© 2026 Tradevics AI. {t("AI Academy is Module 13 of the Tradevics AI platform.")}</p>
    </footer>
  );
}
