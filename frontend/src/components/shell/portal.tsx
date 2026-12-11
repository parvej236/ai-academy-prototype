"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Award,
  BarChart3,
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
  Users,
  X,
  Tags,
  Layers,
  HardDrive,
  BookPlus,
  PackageCheck,
  QrCode,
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
import { can, hasPanel, useStore, type User } from "@/lib/store";
import { LangToggle, useT } from "@/lib/i18n";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Role } from "@/lib/data";
import { PlanGate } from "@/components/plan-picker";
import { NotificationBell } from "@/components/notification-bell";

// `perm`: the admin permission that opens the item (admin panel only)
type NavItem = { href: string; label: string; icon: typeof LayoutGrid; exact?: boolean; perm?: string };
// `collapsible` groups fold under their title; they start closed unless they
// hold the page you're on. `pinned` groups sit in the sidebar's footer, next to
// "Visit website", instead of the scrolling list.
type NavGroup = { title?: string; icon?: typeof LayoutGrid; collapsible?: boolean; pinned?: boolean; items: NavItem[] };

const nav: Record<Role, NavGroup[]> = {
  student: [
    {
      items: [
        { href: "/app", label: "Dashboard", icon: LayoutGrid, exact: true },
        { href: "/app/courses", label: "My courses", icon: BookOpen },
      ],
    },
    {
      title: "Practice",
      items: [
        { href: "/app/live", label: "Live classes", icon: Radio },
        { href: "/app/lab", label: "Practical lab", icon: FlaskConical },
        { href: "/app/exams", label: "Exams", icon: ClipboardCheck },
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
    {
      items: [
        { href: "/admin", label: "Overview", icon: LayoutGrid, exact: true },
        { href: "/admin/drive", label: "Drive", icon: HardDrive, perm: "documents" },
      ],
    },
    {
      title: "Course management",
      icon: LibraryBig,
      collapsible: true,
      items: [
        { href: "/admin/courses", label: "Courses", icon: LibraryBig, perm: "courses" },
        { href: "/admin/categories", label: "Categories", icon: Tags, perm: "courses" },
        { href: "/admin/departments", label: "Departments", icon: Building2, perm: "courses" },
        { href: "/admin/live", label: "Live and video", icon: Radio, perm: "live" },
        { href: "/admin/billing", label: "Subscriptions and billing", icon: CreditCard, perm: "billing" },
      ],
    },
    {
      title: "Assessment",
      icon: ClipboardCheck,
      collapsible: true,
      items: [
        { href: "/admin/lab", label: "Lab and simulator", icon: FlaskConical, perm: "lab" },
        { href: "/admin/questions", label: "Question bank", icon: ListChecks, perm: "questions" },
        { href: "/admin/exams", label: "Exams and grading", icon: Gavel, perm: "exams" },
        { href: "/admin/analytics", label: "Analytics", icon: BarChart3, perm: "analytics" },
      ],
    },
    {
      title: "Users",
      icon: UsersRound,
      collapsible: true,
      items: [
        { href: "/admin/users", label: "Users", icon: UsersRound, perm: "users" },
        { href: "/admin/access", label: "Roles and permissions", icon: ShieldCheck, perm: "roles" },
      ],
    },
    {
      title: "Book stall",
      icon: BookMarked,
      collapsible: true,
      items: [
        { href: "/admin/books", label: "Books and stock", icon: BookMarked, perm: "books" },
        { href: "/admin/books/new", label: "Add a book", icon: BookPlus, perm: "books" },
        { href: "/admin/books/orders", label: "Orders", icon: PackageCheck, perm: "books" },
        { href: "/admin/books/labels", label: "QR labels", icon: QrCode, perm: "books" },
      ],
    },
    {
      title: "Learning and community",
      icon: Layers,
      collapsible: true,
      items: [
        { href: "/admin/community", label: "Community", icon: MessagesSquare, perm: "community" },
        { href: "/admin/certificates", label: "Certificates", icon: Award, perm: "certificates" },
      ],
    },
    {
      title: "Settings",
      icon: Settings,
      collapsible: true,
      pinned: true,
      items: [
        { href: "/admin/ai", label: "AI agents", icon: BotMessageSquare, perm: "ai" },
        { href: "/admin/security", label: "Security", icon: Lock, perm: "security" },
        { href: "/admin/notifications", label: "Notifications", icon: BellRing, perm: "notifications" },
        { href: "/admin/integrations", label: "Email and sign-in", icon: KeyRound, perm: "integrations" },
      ],
    },
  ],
};

const panelInfo: Record<Role, { label: string; href: string; icon: typeof LayoutGrid }> = {
  student: { label: "Student dashboard", href: "/app", icon: LayoutGrid },
  mentor: { label: "Mentor panel", href: "/mentor", icon: GraduationCap },
  admin: { label: "Admin panel", href: "/admin", icon: ShieldCheck },
};

// what to show under the name: role names, or "Student" when there are none
const roleLabel = (u: User) => (u.roles.length ? u.roles.map((r) => r.name).join(", ") : "Student");

// the nav item for this page: the longest href the path is under, so a page
// at /admin/books/orders belongs to "Orders", not to "Books and stock"
function bestMatch(items: NavItem[], path: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const i of items) {
    const hit = i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/");
    if (hit && (!best || i.href.length > best.href.length)) best = i;
  }
  return best;
}

// admin nav filtered to what this user may open
function adminGroups(u: User): NavGroup[] {
  return nav.admin
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.perm || can(u, i.perm)),
    }))
    .filter((g) => g.items.length);
}
const SIDEBAR_KEY = "aia-sidebar";

// pages that fold the desktop sidebar to icons when opened
const FOLD_ON = ["/admin/drive"];

export function PortalShell({ role, children }: { role: Role; children: ReactNode }) {
  const { user, ready, logout } = useStore();
  const { t } = useT();
  const router = useRouter();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  // desktop sidebar folded down to icons only; remembered per browser
  const [mini, setMini] = useState(false);
  // opened by hand on a page that folds it (FOLD_ON); not saved
  const [wideOpen, setWideOpen] = useState(false);
  // animate width changes only after a click, never on page load
  const [animate, setAnimate] = useState(false);
  // collapsible nav groups the user opened or closed, by title
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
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

  // Pages that need the width (the Drive) fold the sidebar to icons every
  // time you go to them, and every time their menu link is clicked. Opening
  // it there lasts until then; the saved choice for other pages is untouched.
  const autoFold = FOLD_ON.some((p) => path === p || path.startsWith(`${p}/`));
  const folded = autoFold ? !wideOpen : mini;
  // animate the fold when moving between pages (not on first load)
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setAnimate(true);
    setWideOpen(false);
  }

  const toggleMini = () => {
    setAnimate(true);
    if (autoFold) {
      setWideOpen((o) => !o);
      return;
    }
    setMini((m) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, m ? "full" : "mini");
      } catch {}
      return !m;
    });
  };

  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [ready, user, router, path]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close overlays on route change
    setDrawer(false);
    setMenu(false);
    setSwitcher(false);
  }, [path]);

  if (!ready || !user) {
    return (
      <div data-portal className="flex min-h-dvh items-center justify-center">
        <div className="h-8 w-8 rotate-45 animate-pulse rounded-lg border border-accent/40 bg-accent/10" />
      </div>
    );
  }

  // Panel guard (the API enforces the same rules). Everyone has the student
  // dashboard; the mentor and admin panels need the matching access, and each
  // admin page needs its own permission.
  const routeItem = role === "admin" ? bestMatch(nav.admin.flatMap((g) => g.items), path) : undefined;
  const panelOk = role === "student" || hasPanel(user, role);
  const pageOk = !routeItem?.perm || can(user, routeItem.perm);
  if (!panelOk || !pageOk) {
    return (
      <div data-portal className="flex min-h-dvh items-center justify-center p-6">
        <div className="glass-strong w-full max-w-md p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface-2">
            <Lock size={18} className="text-faint" />
          </div>
          <h1 className="font-display text-xl font-semibold">{panelOk ? t("You don't have access to this page") : t(`You don't have access to the ${panelInfo[role].label.toLowerCase()}`)}</h1>
          <p className="mt-2 text-sm text-muted">
            {t("You're signed in as")} {user.name} ({t(roleLabel(user))}). {t("Ask a super admin if you need access.")}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href={panelOk ? panelInfo[role].href : "/app"} className="btn btn-primary">
              {panelOk ? t(`Back to ${panelInfo[role].label.toLowerCase()}`) : t("Go to my dashboard")}
            </Link>
            <button
              className="btn btn-glass"
              onClick={async () => {
                await logout();
                router.replace(`/login?next=${encodeURIComponent(path)}`);
              }}
            >
              {t("Log in with another account")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const groups = role === "admin" ? adminGroups(user) : nav[role];
  const panels = (Object.keys(panelInfo) as Role[]).filter((p) => p === "student" || hasPanel(user, p));
  const current = bestMatch(groups.flatMap((g) => g.items), path);
  const isActive = (i: NavItem) => i === current;
  const portalName = t(role === "admin" ? "Admin" : role === "mentor" ? "Mentor" : "Workspace");

  // Full width: groups fold under a header; their pages are plain text on a
  // guide line. Folded to icons (`small`): every page as an icon.
  const navGroup = (g: NavGroup, gi: number, small: boolean, spacing: string) => {
    const fold = !!g.collapsible && !!g.title && !small;
    const holdsActive = g.items.some(isActive);
    const open = !fold || (openGroups[g.title!] ?? holdsActive);
    const listId = `nav-group-${gi}`;
    const row = "group relative flex h-9 w-full items-center rounded-lg text-[0.875rem] transition-colors";
    return (
      <div key={gi} className={spacing}>
        {fold ? (
          <button
            type="button"
            onClick={() => setOpenGroups((o) => ({ ...o, [g.title!]: !open }))}
            aria-expanded={open}
            aria-controls={listId}
            className={cx(row, "gap-3 px-3 text-left font-medium text-text hover:bg-tint/[0.05]")}
          >
            {g.icon && <g.icon size={17} strokeWidth={1.9} className={cx("shrink-0", holdsActive ? "text-accent-ink" : "text-muted group-hover:text-text")} />}
            <span className="flex-1 truncate">{t(g.title!)}</span>
            <ChevronDown size={15} strokeWidth={2} className={cx("shrink-0 text-faint transition-transform duration-200", open ? "rotate-0" : "-rotate-90")} aria-hidden />
          </button>
        ) : (
          g.title && !small && <p className="mb-1.5 truncate px-3 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-faint">{t(g.title)}</p>
        )}
        {open && (
          <ul id={listId} className={cx(fold ? "relative mb-1 ml-5 mt-0.5 space-y-0.5 border-l border-line" : "space-y-0.5")}>
            {g.items.map((i) => {
              const active = isActive(i);
              return (
                <li key={i.href} className="relative">
                  <Link
                    href={i.href}
                    onClick={() => {
                      if (FOLD_ON.includes(i.href)) {
                        setAnimate(true);
                        setWideOpen(false);
                      }
                    }}
                    aria-current={active ? "page" : undefined}
                    title={small ? t(i.label) : undefined}
                    aria-label={small ? t(i.label) : undefined}
                    className={cx(
                      row,
                      small ? "justify-center" : fold ? "ml-2 w-auto pl-3 pr-2.5" : "gap-3 px-3",
                      active ? "bg-accent/10 font-semibold text-text" : fold ? "font-normal text-muted hover:bg-tint/[0.05] hover:text-text" : "font-medium text-text hover:bg-tint/[0.05]",
                    )}
                  >
                    {/* sub-pages: the guide line takes the accent colour beside the open page */}
                    {active && fold && <span className="absolute -left-[9px] top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent" aria-hidden />}
                    {active && !fold && !small && <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-accent" aria-hidden />}
                    {!fold && <i.icon size={small ? 18 : 17} strokeWidth={active ? 2.1 : 1.9} className={cx("shrink-0", active ? "text-accent-ink" : "text-muted group-hover:text-text")} />}
                    {!small && <span className="truncate">{t(i.label)}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const mainGroups = groups.filter((g) => !g.pinned);
  const pinnedGroups = groups.filter((g) => g.pinned);

  // `small` = icons only (desktop, folded). The mobile drawer is always full.
  const sidebar = (small: boolean) => (
    <div className="flex h-full flex-col">
      {/* brand */}
      <div className={cx("flex h-16 shrink-0 items-center gap-2 border-b border-line", small ? "justify-center px-2" : "justify-between px-5")}>
        <Logo compact={small} href={panelInfo[role].href} />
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
        {mainGroups.map((g, gi) => navGroup(g, gi, small, gi ? (small ? "mt-3 border-t border-line pt-3" : g.collapsible ? (mainGroups[gi - 1].collapsible ? "mt-0.5" : "mt-3 border-t border-line pt-3") : "mt-6") : ""))}
      </nav>

      {role === "student" &&
        user.plan === "none" &&
        panels.length === 1 &&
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
        {pinnedGroups.map((g, gi) => navGroup(g, 100 + gi, small, small ? "mb-3 border-b border-line pb-3" : "mb-0.5"))}
        <Link
          href="/"
          title={small ? t("Visit website") : undefined}
          aria-label={small ? t("Visit website") : undefined}
          className={cx("group flex h-9 items-center rounded-lg text-[0.875rem] font-medium text-text transition-colors hover:bg-tint/[0.05]", small ? "justify-center" : "gap-3 px-3")}
        >
          <Globe size={small ? 18 : 17} strokeWidth={1.9} className="shrink-0 text-muted group-hover:text-text" />
          {!small && t("Visit website")}
        </Link>
      </div>
    </div>
  );

  return (
    <div data-portal className={cx("min-h-dvh bg-paper", animate && "transition-[padding] duration-200 ease-out", folded ? "lg:pl-[72px]" : "lg:pl-[17rem]")}>
      {/* sidebar */}
      <aside className={cx("fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface lg:block", animate && "transition-[width] duration-200 ease-out", folded ? "w-[72px]" : "w-[17rem]")}>{sidebar(folded)}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/25 backdrop-blur-sm fade-in" onClick={() => setDrawer(false)} />
          <aside className="drawer-in absolute inset-y-0 left-0 w-72 border-r border-line bg-surface shadow-xl">{sidebar(false)}</aside>
        </div>
      )}

      {/* top bar */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button className="btn btn-ghost btn-sm !px-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <button
            className="btn btn-ghost btn-sm -ml-2 hidden !h-9 !w-9 !rounded-lg !px-0 lg:inline-flex"
            onClick={toggleMini}
            aria-label={folded ? t("Expand sidebar") : t("Collapse sidebar")}
            aria-expanded={!folded}
            title={folded ? t("Expand sidebar") : t("Collapse sidebar")}
          >
            {folded ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          {/* where am I */}
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm md:flex">
            {panels.length > 1 ? (
              <span className="relative shrink-0">
                <button
                  className="flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 font-medium text-muted transition-colors hover:bg-tint/[0.045] hover:text-text"
                  onClick={() => setSwitcher(!switcher)}
                  aria-expanded={switcher}
                  aria-haspopup="menu"
                  title={t("Switch panel")}
                >
                  {t(panelInfo[role].label)}
                  <ChevronDown size={13} className="text-faint" />
                </button>
                {switcher && (
                  <>
                    <span className="fixed inset-0 z-10" onClick={() => setSwitcher(false)} aria-hidden />
                    <span className="glass-strong pop-menu absolute left-0 top-10 z-20 block w-56 !bg-surface p-1.5" role="menu">
                      {panels.map((p) => {
                        const P = panelInfo[p];
                        return (
                          <Link
                            key={p}
                            href={P.href}
                            role="menuitem"
                            aria-current={p === role ? "page" : undefined}
                            className={cx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm", p === role ? "bg-accent/10 font-semibold text-text" : "text-muted hover:bg-tint/5 hover:text-text")}
                          >
                            <P.icon size={15} className={p === role ? "text-accent-ink" : "text-faint"} />
                            {t(P.label)}
                          </Link>
                        );
                      })}
                    </span>
                  </>
                )}
              </span>
            ) : (
              <span className="text-faint">{portalName}</span>
            )}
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
            <label className="topbar-search relative hidden w-[min(28vw,320px)] sm:block">
              <span className="sr-only">{t("Search")}</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input ref={searchRef} className="field !h-9 !rounded-lg !bg-tint/[0.035] pl-9 pr-14 text-sm" placeholder={t("Search")} />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[0.64rem] font-semibold text-faint lg:block">Ctrl K</kbd>
            </label>
            <LangToggle className="ml-1" />
            <ThemeToggle className="!rounded-lg" />
            <Link href="/" className="btn btn-ghost btn-sm !h-9 !w-9 !rounded-lg !px-0" title={t("Visit website")} aria-label={t("Visit website")}>
              <Globe size={17} />
            </Link>
            <NotificationBell />
            <span className="mx-1.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
            <div className="relative">
              <button onClick={() => setMenu(!menu)} className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-tint/[0.045]" aria-expanded={menu} aria-haspopup="menu">
                <Avatar name={user.name} size={32} />
                <span className="topbar-who hidden text-left leading-tight sm:block">
                  <span className="block max-w-[160px] truncate text-[0.82rem] font-semibold">{user.name}</span>
                  <span className="block max-w-[160px] truncate text-[0.7rem] text-faint">{t(roleLabel(user))}</span>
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
                    {panels.length > 1 &&
                      panels
                        .filter((p) => p !== role)
                        .map((p) => (
                          <Link key={p} href={panelInfo[p].href} className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-tint/5 hover:text-text">
                            {t(panelInfo[p].label)}
                          </Link>
                        ))}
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
        {role === "student" && !hasPanel(user, "mentor") && !hasPanel(user, "admin") && user.plan === "none" && !path.startsWith("/app/settings") ? <PlanGate /> : children}
      </main>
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
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{t("AI Academy is a paid platform. Pick a plan to unlock full lessons, the practical lab, exams and expert-led live classes.")}</p>
      <Link href="/pricing" className="btn btn-primary mt-6">
        {t("Compare plans")}
      </Link>
    </div>
  );
}
