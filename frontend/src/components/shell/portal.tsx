"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  BotMessageSquare,
  Building2,
  CalendarRange,
  ClipboardCheck,
  CreditCard,
  FileStack,
  FlaskConical,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  LibraryBig,
  LogOut,
  Menu,
  MessagesSquare,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  UserRoundCog,
  Users,
  X,
  Lock,
  BellRing,
  ListChecks,
  Gavel,
  BookMarked,
  Globe,
  ChevronDown,
  ChevronRight,
  UsersRound,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Avatar, Logo, cx } from "@/components/ui";
import { useStore } from "@/lib/store";
import { LangToggle, useT } from "@/lib/i18n";
import type { Role } from "@/lib/data";
import { PlanGate } from "@/components/plan-picker";
import { Assistant } from "@/components/assistant";

type NavItem = { href: string; label: string; icon: typeof LayoutGrid; exact?: boolean };
type NavGroup = { title?: string; items: NavItem[] };

const nav: Record<Role, NavGroup[]> = {
  student: [
    {
      items: [
        { href: "/app", label: "Dashboard", icon: LayoutGrid, exact: true },
        { href: "/app/courses", label: "My courses", icon: BookOpen },
        { href: "/departments", label: "Departments", icon: Building2 },
        { href: "/books", label: "Book stall", icon: BookMarked },
        { href: "/app/lab", label: "Practical lab", icon: FlaskConical },
        { href: "/app/exams", label: "Exams", icon: ClipboardCheck },
        { href: "/app/live", label: "Live classes", icon: Radio },
      ],
    },
    {
      title: "People",
      items: [
        { href: "/app/community", label: "Community", icon: MessagesSquare },
        { href: "/app/mentor", label: "My mentor", icon: GraduationCap },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/app/certificates", label: "Certificates", icon: Award },
        { href: "/app/settings", label: "Plan and settings", icon: Settings },
      ],
    },
  ],
  mentor: [
    {
      items: [
        { href: "/mentor", label: "Overview", icon: LayoutGrid, exact: true },
        { href: "/mentor/students", label: "My students", icon: Users },
        { href: "/mentor/reports", label: "Reports", icon: FileStack },
        { href: "/mentor/sessions", label: "Sessions", icon: CalendarRange },
        { href: "/app/community", label: "Community", icon: MessagesSquare },
      ],
    },
  ],
  admin: [
    { items: [{ href: "/admin", label: "Overview", icon: LayoutGrid, exact: true }] },
    {
      title: "Course management",
      items: [
        { href: "/admin/courses", label: "Courses and CMS", icon: LibraryBig },
        { href: "/admin/schedule", label: "Master schedule", icon: CalendarRange },
        { href: "/admin/documents", label: "Documents", icon: FileStack },
        { href: "/admin/enrolments", label: "Enrolments", icon: Users },
        { href: "/admin/live", label: "Live and video", icon: Radio },
        { href: "/admin/books", label: "Book stall", icon: BookMarked },
      ],
    },
    {
      title: "Assessment",
      items: [
        { href: "/admin/lab", label: "Lab and simulator", icon: FlaskConical },
        { href: "/admin/questions", label: "Question bank", icon: ListChecks },
        { href: "/admin/exams", label: "Exams and grading", icon: Gavel },
        { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      ],
    },
    {
      title: "People",
      items: [
        { href: "/admin/users", label: "Users", icon: UsersRound },
        { href: "/admin/mentors", label: "Mentors and tutors", icon: UserRoundCog },
        { href: "/admin/community", label: "Community", icon: MessagesSquare },
        { href: "/admin/certificates", label: "Certificates", icon: Award },
      ],
    },
    {
      title: "Platform",
      items: [
        { href: "/admin/access", label: "Roles and tenants", icon: Building2 },
        { href: "/admin/billing", label: "Subscriptions and billing", icon: CreditCard },
        { href: "/admin/security", label: "Security", icon: ShieldCheck },
        { href: "/admin/notifications", label: "Notifications", icon: BellRing },
        { href: "/admin/integrations", label: "API keys and integrations", icon: KeyRound },
        { href: "/admin/ai", label: "AI agents", icon: BotMessageSquare },
      ],
    },
  ],
};

const roleName: Record<Role, string> = { student: "Student", mentor: "Mentor", admin: "Admin" };
const SIDEBAR_KEY = "aia-sidebar";

export function PortalShell({ role, children }: { role: Role; children: ReactNode }) {
  const { user, ready, logout, notifications, markAllRead } = useStore();
  const { t } = useT();
  const router = useRouter();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  // desktop sidebar folded down to icons only; remembered per browser
  const [mini, setMini] = useState(false);
  // animate width changes only after a click, never on page load
  const [animate, setAnimate] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Ctrl/Cmd + K focuses search
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved preference after hydration
      setMini(localStorage.getItem(SIDEBAR_KEY) === "mini");
    } catch {}
  }, []);

  const toggleMini = () => {
    setAnimate(true);
    setMini((m) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, m ? "full" : "mini");
      } catch {}
      return !m;
    });
  };

  useEffect(() => {
    if (ready && !user) router.replace(`/login?role=${role}&next=${encodeURIComponent(path)}`);
  }, [ready, user, router, path, role]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close overlays on route change
    setDrawer(false);
    setBell(false);
    setMenu(false);
  }, [path]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBell(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  if (!ready || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="h-8 w-8 rotate-45 animate-pulse rounded-lg border border-accent/40 bg-accent/10" />
      </div>
    );
  }

  // Role guard (the API enforces the same rules): students use /app, mentors
  // /mentor, admins /admin. Admins may also look into the mentor portal.
  // Mentors and admins also moderate the community, which lives under /app.
  const allowed = user.role === role || (role === "mentor" && user.role === "admin") || (role === "student" && path.startsWith("/app/community"));
  if (!allowed) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="glass-strong w-full max-w-md p-6 text-center sm:p-8">
          <h1 className="font-display text-xl font-semibold">{t(`This area is for ${roleName[role].toLowerCase()}s`)}</h1>
          <p className="mt-2 text-sm text-muted">
            {t("You're signed in as")} {user.name} ({t(roleName[user.role])}).
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href={user.role === "admin" ? "/admin" : user.role === "mentor" ? "/mentor" : "/app"} className="btn btn-primary">
              {t("Go to my portal")}
            </Link>
            <button
              className="btn btn-glass"
              onClick={async () => {
                await logout();
                router.replace(`/login?role=${role}&next=${encodeURIComponent(path)}`);
              }}
            >
              {t("Log in with another account")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const groups = nav[role];
  const unread = notifications.filter((n) => !n.read).length;
  const isActive = (i: NavItem) => (i.exact ? path === i.href : path.startsWith(i.href));

  const current = groups.flatMap((g) => g.items).find(isActive);
  const portalName = t(role === "admin" ? "Admin" : role === "mentor" ? "Mentor" : "Workspace");

  // `small` = icons only (desktop, folded). The mobile drawer is always full.
  const sidebar = (small: boolean) => (
    <div className="flex h-full flex-col">
      {/* brand */}
      <div className={cx("flex h-16 shrink-0 items-center gap-2 border-b border-line", small ? "justify-center px-2" : "justify-between px-5")}>
        <Logo compact={small} href={role === "admin" ? "/admin" : role === "mentor" ? "/mentor" : "/app"} />
        {!small && (
          <>
            <span className="rounded-md bg-ink px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.08em] text-white">{portalName}</span>
            <button className="btn btn-ghost btn-sm !px-2 lg:hidden" onClick={() => setDrawer(false)} aria-label="Close menu">
              <X size={16} />
            </button>
          </>
        )}
      </div>

      {/* navigation */}
      <nav className="thin-scroll flex-1 overflow-y-auto overflow-x-hidden px-3 py-4" aria-label="Main">
        {groups.map((g, gi) => (
          <div key={gi} className={gi ? (small ? "mt-3 border-t border-line pt-3" : "mt-6") : ""}>
            {g.title && !small && <p className="mb-2 truncate px-2.5 text-[0.66rem] font-semibold uppercase tracking-[0.09em] text-faint">{t(g.title)}</p>}
            <ul className="space-y-px">
              {g.items.map((i) => {
                const active = isActive(i);
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={active ? "page" : undefined}
                      title={small ? t(i.label) : undefined}
                      aria-label={small ? t(i.label) : undefined}
                      className={cx(
                        "group relative flex h-9 items-center rounded-lg text-[0.84rem] transition-colors",
                        small ? "justify-center" : "gap-2.5 px-2.5",
                        active ? "bg-accent/10 font-semibold text-text" : "font-medium text-muted hover:bg-tint/[0.045] hover:text-text",
                      )}
                    >
                      {active && <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-accent" aria-hidden />}
                      <i.icon size={small ? 18 : 16} strokeWidth={active ? 2.1 : 1.8} className={cx("shrink-0", active ? "text-accent-ink" : "text-faint group-hover:text-muted")} />
                      {!small && <span className="truncate">{t(i.label)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {role === "student" && user.plan === "none" &&
        (small ? (
          <div className="flex justify-center py-2">
            <Link href="/pricing" className="btn btn-glass !h-9 !w-9 !rounded-lg !px-0" title={t("See plans")} aria-label={t("See plans")}>
              <Lock size={16} />
            </Link>
          </div>
        ) : (
          <div className="m-3 rounded-xl border border-accent/30 bg-accent/10 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Lock size={14} /> {t("No active plan")}
            </p>
            <p className="mt-1 text-xs text-muted">{t("Lessons beyond previews, labs and live classes need a subscription.")}</p>
            <Link href="/pricing" className="btn btn-primary btn-sm mt-3 w-full">
              {t("See plans")}
            </Link>
          </div>
        ))}

      {/* footer */}
      <div className="border-t border-line p-3">
        <Link
          href="/"
          title={small ? t("Visit website") : undefined}
          aria-label={small ? t("Visit website") : undefined}
          className={cx("flex h-9 items-center rounded-lg text-[0.84rem] font-medium text-muted transition-colors hover:bg-tint/[0.045] hover:text-text", small ? "justify-center" : "gap-2.5 px-2.5")}
        >
          <Globe size={small ? 18 : 16} strokeWidth={1.8} className="shrink-0 text-faint" />
          {!small && t("Visit website")}
        </Link>
      </div>
    </div>
  );

  return (
    <div className={cx("min-h-dvh bg-[#f7f5f2]", animate && "transition-[padding] duration-200 ease-out", mini ? "lg:pl-[72px]" : "lg:pl-64")}>
      {/* sidebar */}
      <aside className={cx("fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-white lg:block", animate && "transition-[width] duration-200 ease-out", mini ? "w-[72px]" : "w-64")}>{sidebar(mini)}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-[#1c1917]/25 backdrop-blur-sm fade-in" onClick={() => setDrawer(false)} />
          <aside className="drawer-in absolute inset-y-0 left-0 w-72 border-r border-line bg-white shadow-xl">{sidebar(false)}</aside>
        </div>
      )}

      {/* top bar */}
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-md">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button className="btn btn-ghost btn-sm !px-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <button
            className="btn btn-ghost btn-sm -ml-2 hidden !h-9 !w-9 !rounded-lg !px-0 lg:inline-flex"
            onClick={toggleMini}
            aria-label={mini ? t("Expand sidebar") : t("Collapse sidebar")}
            aria-expanded={!mini}
            title={mini ? t("Expand sidebar") : t("Collapse sidebar")}
          >
            {mini ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          {/* where am I */}
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm md:flex">
            <span className="text-faint">{portalName}</span>
            {current && !current.exact && (
              <>
                <ChevronRight size={14} className="shrink-0 text-faint" />
                <span className="truncate font-semibold text-text">{t(current.label)}</span>
              </>
            )}
            {current?.exact && (
              <>
                <ChevronRight size={14} className="shrink-0 text-faint" />
                <span className="truncate font-semibold text-text">{t(current.label)}</span>
              </>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            <label className="relative hidden w-[min(28vw,320px)] sm:block">
              <span className="sr-only">{t("Search")}</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input ref={searchRef} className="field !h-9 !rounded-lg !bg-tint/[0.035] pl-9 pr-14 text-sm" placeholder={t("Search")} />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-white px-1.5 py-0.5 text-[0.64rem] font-semibold text-faint lg:block">Ctrl K</kbd>
            </label>
            <LangToggle className="ml-1" />
            <Link href="/" className="btn btn-ghost btn-sm !h-9 !w-9 !rounded-lg !px-0" title={t("Visit website")} aria-label={t("Visit website")}>
              <Globe size={17} />
            </Link>
            <div className="relative" ref={bellRef}>
              <button className="btn btn-ghost btn-sm relative !h-9 !w-9 !rounded-lg !px-0" onClick={() => setBell(!bell)} aria-label={`Notifications, ${unread} unread`}>
                <Bell size={17} />
                {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-white" />}
              </button>
              {bell && (
                <div className="glass-strong pop-menu absolute right-0 top-11 w-[min(88vw,360px)] p-2">
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-sm font-semibold">{t("Notifications")}</span>
                    <button className="text-xs text-accent-ink hover:underline" onClick={markAllRead}>
                      {t("Mark all read")}
                    </button>
                  </div>
                  {notifications.map((n) => (
                    <Link key={n.id} href={n.href} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-tint/5">
                      <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-tint/15" : "bg-accent")} />
                      <span className="min-w-0">
                        <span className="block text-sm leading-snug">{n.title}</span>
                        <span className="block text-xs text-muted">{n.body}</span>
                        <span className="mt-0.5 block text-[0.7rem] text-faint">{n.at}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <span className="mx-1.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
            <div className="relative">
              <button onClick={() => setMenu(!menu)} className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-tint/[0.045]" aria-expanded={menu} aria-haspopup="menu">
                <Avatar name={user.name} size={32} />
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block max-w-[160px] truncate text-[0.82rem] font-semibold">{user.name}</span>
                  <span className="block text-[0.7rem] text-faint">{t(roleName[user.role])}</span>
                </span>
                <ChevronDown size={14} className="hidden text-faint sm:block" />
              </button>
              {menu && (
                <div className="glass-strong pop-menu absolute right-0 top-12 w-60 p-1.5" role="menu">
                  <div className="border-b border-line px-3 pb-2.5 pt-1.5">
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-faint">{user.email}</p>
                  </div>
                  <div className="py-1">
                    <Link href="/" className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-tint/5 hover:text-text">
                      {t("Visit website")}
                    </Link>
                    {role === "student" && (
                      <Link href="/app/settings" className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-tint/5 hover:text-text">
                        {t("Plan and settings")}
                      </Link>
                    )}
                  </div>
                  <button
                    onClick={async () => {
                      await logout();
                      router.push("/");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg border-t border-line px-3 py-2 text-left text-sm text-rose hover:bg-rose/10"
                  >
                    <LogOut size={14} /> {t("Log out")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Same side padding as the header bar above. The admin portal uses the full
          width so tables line up with the header's edges; the learner and mentor
          portals keep a comfortable reading width. */}
      <main id="main" tabIndex={-1} className={cx("px-4 pb-28 pt-5 outline-none sm:px-6 sm:pb-24 lg:px-8", role !== "admin" && "mx-auto max-w-[1360px] lg:pt-8")}>
        {role === "student" && user.role === "student" && user.plan === "none" && !path.startsWith("/app/settings") ? <PlanGate /> : children}
      </main>
      <Assistant />
    </div>
  );
}

/* Gate for paid features — Module 13 requires a subscription. */
export function Paywall({ children, what }: { children: ReactNode; what: string }) {
  const { hasAccess } = useStore();
  const { t, lang } = useT();
  if (hasAccess) return <>{children}</>;
  return (
    <div className="glass edge-lit mx-auto max-w-xl p-8 text-center">
      <div className="mx-auto mb-5 flex h-12 w-12 rotate-45 items-center justify-center rounded-xl border border-accent/40 bg-accent/15">
        <Lock size={18} className="-rotate-45 text-accent-ink" />
      </div>
      <h2 className="font-display text-xl font-semibold">{lang === "bn" ? `${t(what)} ${t("needs a subscription")}` : `${what} needs a subscription`}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
        {t("AI Academy is a paid platform. Pick a plan to unlock full lessons, the practical lab, exams and expert-led live classes.")}
      </p>
      <Link href="/pricing" className="btn btn-primary mt-6">
        {t("Compare plans")}
      </Link>
    </div>
  );
}
