"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  Copy,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderUp,
  HardDrive,
  Info,
  LayoutGrid,
  Link2,
  List,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  StarOff,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import { PageHeader, cx } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { uploadWithProgress } from "@/lib/upload";
import { fmtDate } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { Menu, type MenuEntry } from "@/components/drive/menu";
import { Preview } from "@/components/drive/preview";
import { Confirm, MoveDialog, NameDialog } from "@/components/drive/dialogs";
import { DetailsPanel, Storage } from "@/components/drive/details";
import { UploadPanel, allowed, fromDrop, fromFolderInput, type Picked, type Upload as UploadRow } from "@/components/drive/uploads";
import {
  ACCEPT,
  TRASH_DAYS,
  daysLeft,
  downloadUrl,
  fileUrl,
  fmtSize,
  isImage,
  keyOf,
  sortItems,
  typeOf,
  when,
  type DFile,
  type DFolder,
  type Item,
  type Listing,
  type SortKey,
  type Usage,
  type View,
} from "@/components/drive/lib";

/* The Drive: shared files for the team, like Google Drive. Folders, uploads
   (files and whole folders, by button or drag and drop), an in-app viewer,
   recent and starred files, a 30-day trash, several items at once, moving by
   drag and drop, zip downloads and a details pane. */

const PREFS = "aia-drive-prefs";
const MOVE_TYPE = "application/x-drive-items";
type Prefs = { layout: "grid" | "list"; sort: SortKey; dir: 1 | -1; details: boolean };
const defaultPrefs: Prefs = { layout: "grid", sort: "name", dir: 1, details: false };

export default function DrivePage() {
  return (
    <Suspense fallback={<PageHeader title="Drive" />}>
      <Drive />
    </Suspense>
  );
}

function Drive() {
  const { toast } = useStore();
  const { t, n } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const folder = params.get("folder") ?? "";
  const asked = params.get("view") as View | null;
  const view: View = asked && ["recent", "starred", "trash"].includes(asked) ? asked : "drive";
  const fileParam = params.get("file");

  const [q, setQ] = useState("");
  const [query, setQuery] = useState(""); // debounced
  const [data, setData] = useState<Listing | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [tree, setTree] = useState<DFolder[]>([]);
  const [err, setErr] = useState("");
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const press = useRef<{ timer?: number; held: boolean }>({ held: false });
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [dragging, setDragging] = useState(false);
  const [dropOn, setDropOn] = useState<string | null>(null); // folder id (or "root") under an item drag
  const [naming, setNaming] = useState<{ mode: "new" } | { mode: "rename"; item: Item } | null>(null);
  const [moving, setMoving] = useState<Item[] | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; confirm: string; run: () => void } | null>(null);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; title?: ReactNode; entries: MenuEntry[] } | null>(null);
  const [preview, setPreview] = useState<{ files: DFile[]; index: number } | null>(null);
  const [drawer, setDrawer] = useState(false); // details on narrow screens
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const searching = !!query;

  /* ---------- navigation ---------- */
  const go = useCallback(
    (next: { folder?: string | null; view?: View }) => {
      const sp = new URLSearchParams();
      if (next.folder) sp.set("folder", next.folder);
      if (next.view && next.view !== "drive") sp.set("view", next.view);
      setQ("");
      setQuery("");
      setSel(new Set());
      router.push(sp.size ? `${pathname}?${sp}` : pathname);
    },
    [router, pathname],
  );

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS) || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved preferences after hydration
      if (saved) setPrefs({ ...defaultPrefs, ...saved });
    } catch {}
  }, []);
  const setPref = (p: Partial<Prefs>) =>
    setPrefs((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(PREFS, JSON.stringify(next));
      } catch {}
      return next;
    });

  const load = useCallback(async () => {
    try {
      setErr("");
      const qs = query ? { q: query } : view === "drive" ? (folder ? { folder } : {}) : { view };
      const [d, u, tr] = await Promise.all([api<Listing>("/admin/drive", { query: qs }), api<Usage>("/admin/drive/usage"), api<DFolder[]>("/admin/drive/tree")]);
      setData(d);
      setUsage(u);
      setTree(tr);
      // drop selected items that are no longer here
      const here = new Set([...d.folders.map((f) => `folder:${f.id}`), ...d.files.map((f) => `file:${f.id}`)]);
      setSel((s) => new Set([...s].filter((k) => here.has(k))));
    } catch (e) {
      setErr(errorText(e, "Couldn't open the Drive."));
    }
  }, [folder, view, query]);
  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  // a shared link to a file: open its folder and show it
  useEffect(() => {
    if (!fileParam) return;
    let live = true;
    api<{ file: DFile; path: { id: string }[] }>(`/admin/drive/files/${fileParam}`)
      .then((d) => {
        if (!live) return;
        setPreview({ files: [d.file], index: 0 });
        const sp = new URLSearchParams();
        if (d.file.folder_id && !d.file.trashed_at) sp.set("folder", d.file.folder_id);
        router.replace(sp.size ? `${pathname}?${sp}` : pathname);
      })
      .catch(() => live && toast(t("That file isn't in the Drive any more."), "warn"));
    return () => {
      live = false;
    };
  }, [fileParam, pathname, router, toast, t]);

  /* ---------- what's on screen ---------- */
  const sortable = view !== "recent" && view !== "trash";
  const folders = useMemo(() => (data ? (sortable ? sortItems(data.folders, prefs.sort === "size" ? "name" : prefs.sort, prefs.sort === "size" ? 1 : prefs.dir) : data.folders) : []), [data, sortable, prefs.sort, prefs.dir]);
  const files = useMemo(() => (data ? (sortable ? sortItems(data.files, prefs.sort, prefs.dir) : data.files) : []), [data, sortable, prefs.sort, prefs.dir]);
  const all: Item[] = useMemo(() => [...folders.map((it) => ({ kind: "folder" as const, it })), ...files.map((it) => ({ kind: "file" as const, it }))], [folders, files]);
  const picked = all.filter((i) => sel.has(keyOf(i)));
  const inTrash = view === "trash";
  const empty = !!data && !all.length;
  const target = view === "drive" && !searching ? folder : ""; // where new things go
  const canAdd = view === "drive" && !searching;
  const title = searching ? `${t("Results for")} “${query}”` : view === "recent" ? t("Recent") : view === "starred" ? t("Starred") : view === "trash" ? t("Trash") : (data?.folder?.name ?? t("My Drive"));

  /* ---------- selection ---------- */
  const coarse = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const select = (item: Item, e?: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }) => {
    const k = keyOf(item);
    if (e?.shiftKey && anchor.current) {
      const keys = all.map(keyOf);
      const [a, b] = [keys.indexOf(anchor.current), keys.indexOf(k)].sort((x, y) => x - y);
      if (a >= 0) return setSel(new Set([...sel, ...keys.slice(a, b + 1)]));
    }
    anchor.current = k;
    if (e?.metaKey || e?.ctrlKey) {
      const next = new Set(sel);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return setSel(next);
    }
    setSel(new Set([k]));
  };
  const toggle = (item: Item) => {
    const k = keyOf(item);
    anchor.current = k;
    const next = new Set(sel);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setSel(next);
  };

  const open = (item: Item) => {
    if (item.kind === "folder") {
      if (item.it.trashed_at) return toast(t("Restore this folder to open it."), "warn");
      return go({ folder: item.it.id });
    }
    const list = files;
    setPreview({ files: list, index: Math.max(0, list.findIndex((f) => f.id === item.it.id)) });
  };

  /* ---------- actions ---------- */
  const bulk = async (action: string, items: Item[], extra: Record<string, unknown> = {}) => {
    try {
      const r = await api<{ done: number; message: string }>("/admin/drive/bulk", {
        method: "POST",
        body: { action, folders: items.filter((i) => i.kind === "folder").map((i) => i.it.id), files: items.filter((i) => i.kind === "file").map((i) => i.it.id), ...extra },
      });
      setSel(new Set());
      load();
      return r;
    } catch (e) {
      toast(errorText(e, "Couldn't do that."), "warn");
      return null;
    }
  };
  const label = (items: Item[]) => (items.length === 1 ? `“${items[0].it.name}”` : `${n(items.length)} ${t("items")}`);
  const trash = async (items: Item[]) => {
    const r = await bulk("trash", items);
    if (r) toast(`${label(items)} ${t("moved to the trash")}`, "warn", { label: t("Undo"), run: () => bulk("restore", items).then((x) => x && toast(t("Restored"))) });
  };
  const restore = async (items: Item[]) => (await bulk("restore", items)) && toast(`${label(items)} ${t("restored")}`);
  const deleteForever = (items: Item[]) =>
    setConfirm({
      title: t(items.length === 1 ? "Delete forever?" : "Delete these forever?"),
      body: `${label(items)} ${t("will be deleted forever and you won't be able to restore it.")}`,
      confirm: t("Delete forever"),
      run: async () => (await bulk("delete", items)) && toast(`${label(items)} ${t("deleted forever")}`, "warn"),
    });
  const emptyTrash = () =>
    setConfirm({
      title: t("Empty the trash?"),
      body: t("Everything in the trash will be deleted forever and you won't be able to restore it."),
      confirm: t("Empty trash"),
      run: async () => {
        try {
          await api("/admin/drive/trash/empty", { method: "POST" });
          toast(t("The trash is empty"), "warn");
          load();
        } catch (e) {
          toast(errorText(e, "Couldn't empty the trash."), "warn");
        }
      },
    });
  const star = async (items: Item[]) => {
    const on = items.some((i) => !i.it.starred);
    if (await bulk(on ? "star" : "unstar", items)) toast(t(on ? "Added to starred" : "Removed from starred"));
  };
  const move = async (items: Item[], to: string | null) => {
    const movable = items.filter((i) => (i.kind === "folder" ? i.it.parent_id : i.it.folder_id) !== to && !(i.kind === "folder" && i.it.id === to));
    if (!movable.length) return true;
    const r = await bulk("move", movable, { target: to });
    if (r) toast(`${label(movable)} ${t("moved to")} ${to ? (tree.find((f) => f.id === to)?.name ?? t("the folder")) : t("My Drive")}`);
    return !!r;
  };
  const copy = async (item: Item) => {
    try {
      await api(`/admin/drive/files/${item.it.id}/copy`, { method: "POST" });
      toast(t("Copy made"));
      load();
    } catch (e) {
      toast(errorText(e, "Couldn't make a copy."), "warn");
    }
  };
  const copyLink = async (item: Item) => {
    const url = `${location.origin}/admin/drive?${item.kind === "folder" ? "folder" : "file"}=${item.it.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(t("Link copied. Anyone on the team with Drive access can open it."));
    } catch {
      toast(url);
    }
  };
  const rename = async (item: Item, name: string) => {
    try {
      await api(`/admin/drive/${item.kind === "folder" ? "folders" : "files"}/${item.it.id}`, { method: "PATCH", body: { name } });
      toast(t("Renamed"));
      load();
      return null;
    } catch (e) {
      return errorText(e, "Couldn't rename it.");
    }
  };

  /* the actions for a set of items, for menus and the selection bar */
  const entriesFor = (items: Item[]): MenuEntry[] => {
    const one = items.length === 1 ? items[0] : null;
    if (inTrash)
      return [
        ...(one?.kind === "file" ? [{ label: t("Preview"), icon: Eye, onClick: () => open(one) }, { divider: true } as const] : []),
        { label: t("Restore"), icon: RotateCcw, onClick: () => restore(items) },
        { label: t("Delete forever"), icon: Trash2, danger: true, onClick: () => deleteForever(items) },
      ];
    const out: MenuEntry[] = [];
    if (one) out.push(one.kind === "folder" ? { label: t("Open"), icon: FolderOpen, onClick: () => open(one) } : { label: t("Preview"), icon: Eye, onClick: () => open(one) });
    out.push({ label: t("Download"), icon: Download, href: downloadUrl(items) });
    if (one) out.push({ label: t("Rename"), icon: Pencil, hint: "F2", onClick: () => setNaming({ mode: "rename", item: one }) });
    if (one?.kind === "file") out.push({ label: t("Make a copy"), icon: Copy, onClick: () => copy(one) });
    if (one) out.push({ label: t("Copy link"), icon: Link2, onClick: () => copyLink(one) });
    out.push({ divider: true });
    out.push({ label: t("Move to"), icon: FolderInput, onClick: () => setMoving(items) });
    if (searching || view !== "drive") {
      const parent = one ? (one.kind === "folder" ? one.it.parent_id : one.it.folder_id) : undefined;
      if (one) out.push({ label: t("Show file location"), icon: Folder, onClick: () => go({ folder: parent }) });
    }
    const on = items.some((i) => !i.it.starred);
    out.push({ label: t(on ? "Add to starred" : "Remove from starred"), icon: on ? Star : StarOff, onClick: () => star(items) });
    out.push({ label: t("Details"), icon: Info, onClick: () => showDetails() });
    out.push({ divider: true });
    out.push({ label: t("Move to trash"), icon: Trash2, danger: true, hint: "Del", onClick: () => trash(items) });
    return out;
  };

  const showDetails = () => {
    if (window.matchMedia("(min-width: 1280px)").matches) setPref({ details: true });
    else setDrawer(true);
  };

  const openMenu = (item: Item, at: { x: number; y: number }) => {
    const k = keyOf(item);
    const items = sel.has(k) ? picked : [item];
    if (!sel.has(k)) {
      setSel(new Set([k]));
      anchor.current = k;
    }
    setMenu({ at, title: items.length === 1 ? item.it.name : `${n(items.length)} ${t("items")}`, entries: entriesFor(items) });
  };
  const menuAt = (e: RMouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: r.right - 240, y: r.bottom + 4 };
  };

  const newEntries: MenuEntry[] = [
    { label: t("New folder"), icon: FolderPlus, onClick: () => setNaming({ mode: "new" }) },
    { divider: true },
    { label: t("Upload files"), icon: Upload, onClick: () => fileInput.current?.click() },
    { label: t("Upload a folder"), icon: FolderUp, onClick: () => folderInput.current?.click() },
  ];

  /* ---------- uploads ---------- */
  const runUploads = async (list: Picked[]) => {
    if (!list.length) return;
    const ok = list.filter((p) => allowed(p.file.name));
    const skipped = list.length - ok.length;
    if (skipped) toast(`${n(skipped)} ${t(skipped === 1 ? "file was skipped: that type can't be uploaded" : "files were skipped: those types can't be uploaded")}`, "warn");
    if (!ok.length) return;
    const base = canAdd ? folder : "";
    const jobs = ok.map((p, i) => ({ key: `${Date.now()}-${i}-${p.file.name}`, ...p }));
    setUploads((u) => [...u.filter((x) => !x.done), ...jobs.map((j) => ({ key: j.key, name: j.file.name, path: j.dir, pct: 0 }))]);
    const set = (key: string, patch: Partial<UploadRow>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    // folders for a folder upload, made once each
    const dirs = new Map<string, Promise<string>>();
    const dirId = (dir: string) => {
      if (!dir) return Promise.resolve(base);
      if (!dirs.has(dir)) dirs.set(dir, api<DFolder>("/admin/drive/folders/path", { method: "POST", body: { parent_id: base || null, path: dir } }).then((f) => f.id));
      return dirs.get(dir)!;
    };
    let done = 0;
    const queue = [...jobs];
    const worker = async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        try {
          const into = await dirId(j.dir);
          await uploadWithProgress<DFile>("/admin/drive/files", j.file, (pct) => set(j.key, { pct }), true, into ? { folder_id: into } : {});
          set(j.key, { pct: 100, done: true });
          done++;
        } catch (e) {
          set(j.key, { error: e instanceof Error ? e.message : t("The upload failed. Try again.") });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (done) {
      toast(`${n(done)} ${t(done === 1 ? "file uploaded" : "files uploaded")}`);
      load();
    }
  };

  const isFileDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  const isItemDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(MOVE_TYPE);

  /* ---------- moving items by drag and drop ---------- */
  const dragStart = (item: Item, e: DragEvent) => {
    if (inTrash) return e.preventDefault();
    const k = keyOf(item);
    const items = sel.has(k) ? picked : [item];
    if (!sel.has(k)) setSel(new Set([k]));
    e.dataTransfer.setData(MOVE_TYPE, JSON.stringify(items.map(keyOf)));
    e.dataTransfer.effectAllowed = "move";
    // a small "N items" badge instead of the whole card
    const ghost = document.createElement("div");
    ghost.textContent = items.length === 1 ? item.it.name : `${items.length} ${t("items")}`;
    ghost.className = "drive-ghost";
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 12, 12);
    setTimeout(() => ghost.remove(), 0);
  };
  const dropTarget = (id: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!isItemDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropOn(id ?? "root");
    },
    onDragLeave: () => setDropOn((d) => (d === (id ?? "root") ? null : d)),
    onDrop: (e: DragEvent) => {
      if (!isItemDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropOn(null);
      const keys: string[] = JSON.parse(e.dataTransfer.getData(MOVE_TYPE) || "[]");
      const items = all.filter((i) => keys.includes(keyOf(i)));
      if (items.length) move(items, id);
    },
  });

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (menu || preview || naming || moving || confirm || el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (e.key === "/") {
        e.preventDefault();
        searchBox.current?.focus();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSel(new Set(all.map(keyOf)));
      } else if (e.key === "Escape") setSel(new Set());
      else if ((e.key === "Delete" || e.key === "Backspace") && picked.length) {
        e.preventDefault();
        if (inTrash) deleteForever(picked);
        else trash(picked);
      } else if (e.key === "F2" && picked.length === 1 && !inTrash) {
        e.preventDefault();
        setNaming({ mode: "rename", item: picked[0] });
      } else if (e.key === "Enter" && picked.length === 1) open(picked[0]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  /* ---------- pieces ---------- */
  const itemProps = (item: Item) => {
    const k = keyOf(item);
    const isFolder = item.kind === "folder";
    return {
      tabIndex: 0,
      "aria-selected": sel.has(k),
      draggable: !inTrash,
      onDragStart: (e: DragEvent) => dragStart(item, e),
      onDragEnd: () => setDropOn(null),
      // touch: press and hold selects; after that, taps add or remove
      onTouchStart: () => {
        clearTimeout(press.current.timer);
        press.current.held = false;
        press.current.timer = window.setTimeout(() => {
          press.current.held = true;
          toggle(item);
          navigator.vibrate?.(10);
        }, 450);
      },
      onTouchMove: () => clearTimeout(press.current.timer),
      onTouchEnd: () => clearTimeout(press.current.timer),
      onTouchCancel: () => clearTimeout(press.current.timer),
      onClick: (e: RMouseEvent) => {
        e.stopPropagation();
        if (press.current.held) {
          press.current.held = false;
          return;
        }
        if (coarse() && !sel.size && !e.shiftKey) return open(item);
        if (coarse() && sel.size) return toggle(item);
        select(item, e);
      },
      onDoubleClick: () => open(item),
      onContextMenu: (e: RMouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (coarse()) return; // a long press selects; the ⋮ button has the menu
        openMenu(item, { x: e.clientX, y: e.clientY });
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === " ") {
          e.preventDefault();
          toggle(item);
        }
      },
      ...(isFolder && !inTrash ? dropTarget(item.it.id) : {}),
    };
  };
  const dots = (item: Item, light = false) => (
    <button
      type="button"
      className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors", light ? "text-faint hover:bg-tint/[0.08] hover:text-text" : "text-faint hover:bg-tint/[0.08] hover:text-text")}
      onClick={(e) => (e.stopPropagation(), openMenu(item, menuAt(e)))}
      onDoubleClick={(e) => e.stopPropagation()}
      aria-haspopup="menu"
      aria-label={`${t("More actions for")} ${item.it.name}`}
    >
      <MoreVertical size={17} />
    </button>
  );
  const meta = (it: DFolder | DFile) => (inTrash && it.trashed_at ? `${t("Deleted")} ${when(it.trashed_at, t, fmtDate)} · ${n(daysLeft(it.trashed_at))} ${t("days left")}` : when(it.modified_at, t, fmtDate));

  const sortLabel: Record<SortKey, string> = { name: t("Name"), modified: t("Last modified"), size: t("File size") };
  const sortMenu = (e: RMouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      at: { x: r.left, y: r.bottom + 4 },
      title: t("Sort by"),
      entries: [
        ...(["name", "modified", "size"] as SortKey[]).map((k) => ({ label: sortLabel[k], icon: prefs.sort === k ? Check : Blank, onClick: () => setPref({ sort: k, dir: k === "name" ? 1 : -1 }) })),
        { divider: true },
        { label: t(prefs.sort === "name" ? "A to Z" : prefs.sort === "size" ? "Smallest first" : "Oldest first"), icon: prefs.dir === 1 ? Check : Blank, onClick: () => setPref({ dir: 1 }) },
        { label: t(prefs.sort === "name" ? "Z to A" : prefs.sort === "size" ? "Largest first" : "Newest first"), icon: prefs.dir === -1 ? Check : Blank, onClick: () => setPref({ dir: -1 }) },
      ],
    });
  };

  const places: { id: View; label: string; icon: LucideIcon }[] = [
    { id: "drive", label: t("My Drive"), icon: HardDrive },
    { id: "recent", label: t("Recent"), icon: Clock },
    { id: "starred", label: t("Starred"), icon: Star },
    { id: "trash", label: t("Trash"), icon: Trash2 },
  ];
  const placeActive = (id: View) => !searching && view === id;

  /* ---------- render ---------- */
  return (
    <div
      className="relative"
      onDragEnter={(e) => {
        if (!isFileDrag(e) || inTrash) return;
        dragDepth.current++;
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!isFileDrag(e)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDragOver={(e) => isFileDrag(e) && !inTrash && e.preventDefault()}
      onDrop={async (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (!inTrash) runUploads(await fromDrop(e.dataTransfer));
      }}
    >
      <input ref={fileInput} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (e.target.files && runUploads(Array.from(e.target.files).map((file) => ({ file, dir: "" }))), (e.target.value = ""))} />
      <input
        ref={(el) => {
          folderInput.current = el;
          el?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => (e.target.files && runUploads(fromFolderInput(e.target.files)), (e.target.value = ""))}
      />

      <div className="drive-layout">
        {/* left rail (wide screens) */}
        <aside className="drive-rail">
          <button className="btn btn-primary !h-12 !w-fit !gap-2 !rounded-2xl !px-5 !text-[0.92rem] shadow-md" onClick={(e) => setMenu({ at: { x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom + 6 }, entries: newEntries })}>
            <Plus size={19} strokeWidth={2.4} /> {t("New")}
          </button>
          <nav className="mt-5 space-y-0.5" aria-label={t("Drive")}>
            {places.map((p) => (
              <button
                key={p.id}
                onClick={() => go({ view: p.id })}
                aria-current={placeActive(p.id) ? "page" : undefined}
                {...(p.id === "drive" ? dropTarget(null) : {})}
                className={cx(
                  "flex h-10 w-full items-center gap-3 rounded-full px-4 text-left text-sm transition-colors",
                  placeActive(p.id) ? "bg-accent/15 font-semibold text-text" : "text-muted hover:bg-tint/5 hover:text-text",
                  p.id === "drive" && dropOn === "root" && "ring-2 ring-accent",
                )}
              >
                <p.icon size={17} className={placeActive(p.id) ? "text-accent-ink" : "text-faint"} />
                <span className="flex-1">{p.label}</span>
                {p.id === "trash" && !!usage?.trash_items && <span className="tnum text-xs text-faint">{n(usage.trash_items)}</span>}
              </button>
            ))}
          </nav>
          {usage && (
            <div className="mt-6 border-t border-line px-1 pt-4">
              <Storage usage={usage} compact />
              <p className="mt-1 text-xs text-faint">
                {n(usage.files)} {t(usage.files === 1 ? "file" : "files")} · {n(usage.folders)} {t(usage.folders === 1 ? "folder" : "folders")}
              </p>
            </div>
          )}
        </aside>

        {/* main column */}
        <section className="min-w-0" onClick={() => sel.size && setSel(new Set())}>
          {/* phones and tablets: places as tabs */}
          <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:hidden">
            {places.map((p) => (
              <button
                key={p.id}
                onClick={(e) => (e.stopPropagation(), go({ view: p.id }))}
                className={cx("flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors", placeActive(p.id) ? "border-accent/40 bg-accent/12 font-semibold" : "border-line bg-surface text-muted")}
              >
                <p.icon size={15} className={placeActive(p.id) ? "text-accent-ink" : "text-faint"} /> {p.label}
              </button>
            ))}
          </div>

          {/* search and view controls */}
          <div className="mb-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <label className="relative min-w-0 flex-1 lg:max-w-2xl">
              <span className="sr-only">{t("Search the Drive")}</span>
              <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
              <input ref={searchBox} className="field !h-11 w-full !rounded-full !border-transparent !bg-tint/[0.06] pl-11 pr-10 text-sm focus:!border-accent focus:!bg-surface" placeholder={t("Search in Drive")} value={q} onChange={(e) => setQ(e.target.value)} />
              {q && (
                <button className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-faint hover:bg-tint/5 hover:text-text" onClick={() => setQ("")} aria-label={t("Clear search")}>
                  <X size={15} />
                </button>
              )}
            </label>
            <div className="flex shrink-0 rounded-full border border-line bg-surface p-0.5" role="group" aria-label={t("Layout")}>
              <Toggle active={prefs.layout === "list"} onClick={() => setPref({ layout: "list" })} label={t("List")} icon={List} />
              <Toggle active={prefs.layout === "grid"} onClick={() => setPref({ layout: "grid" })} label={t("Grid")} icon={LayoutGrid} />
            </div>
            <button
              className={cx("hidden h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors sm:flex", prefs.details ? "bg-accent/12 text-accent-ink" : "text-muted hover:bg-tint/5 hover:text-text")}
              onClick={() => (window.matchMedia("(min-width: 1280px)").matches ? setPref({ details: !prefs.details }) : setDrawer(true))}
              aria-pressed={prefs.details}
              aria-label={t("Details")}
              title={t("Details")}
            >
              <Info size={19} />
            </button>
          </div>

          {/* where am I, or what's selected */}
          {picked.length ? (
            <div className="sticky top-16 z-10 mb-3 flex min-h-12 items-center gap-1 rounded-full border border-accent/30 bg-surface px-2 shadow-sm" onClick={(e) => e.stopPropagation()}>
              <IconBtn icon={X} label={t("Clear selection")} onClick={() => setSel(new Set())} />
              <span className="mr-auto whitespace-nowrap pl-1 text-sm font-semibold">
                {n(picked.length)} {t("selected")}
              </span>
              {inTrash ? (
                <>
                  <IconBtn icon={RotateCcw} label={t("Restore")} onClick={() => restore(picked)} />
                  <IconBtn icon={Trash2} label={t("Delete forever")} onClick={() => deleteForever(picked)} />
                </>
              ) : (
                <>
                  <IconBtn icon={Download} label={t("Download")} href={downloadUrl(picked)} />
                  <IconBtn icon={FolderInput} label={t("Move to")} onClick={() => setMoving(picked)} className="hidden sm:flex" />
                  <IconBtn icon={picked.some((i) => !i.it.starred) ? Star : StarOff} label={t(picked.some((i) => !i.it.starred) ? "Add to starred" : "Remove from starred")} onClick={() => star(picked)} className="hidden sm:flex" />
                  {picked.length === 1 && <IconBtn icon={Link2} label={t("Copy link")} onClick={() => copyLink(picked[0])} className="hidden md:flex" />}
                  <IconBtn icon={Trash2} label={t("Move to trash")} onClick={() => trash(picked)} />
                </>
              )}
              <IconBtn icon={MoreVertical} label={t("More actions")} onClick={(e) => setMenu({ at: menuAt(e), title: `${n(picked.length)} ${t("selected")}`, entries: entriesFor(picked) })} />
            </div>
          ) : (
            <div className="mb-3 flex min-h-12 items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <nav aria-label={t("Folder path")} className="flex min-w-0 flex-1 items-center gap-0.5 text-lg sm:text-xl">
                {!searching && view === "drive" && data?.folder ? (
                  <>
                    <Crumb {...dropTarget(null)} active={dropOn === "root"} onClick={() => go({})} className={data.path.length ? "hidden sm:inline-flex" : ""}>
                      {t("My Drive")}
                    </Crumb>
                    {data.path.length > 0 && (
                      <>
                        <ChevronRight size={18} className="hidden shrink-0 text-faint sm:block" />
                        {/* long paths fold into "…" on phones */}
                        <Crumb onClick={() => go({ folder: data.path.at(-1)!.id })} className="sm:hidden" {...dropTarget(data.path.at(-1)!.id)} active={dropOn === data.path.at(-1)!.id}>
                          …
                        </Crumb>
                        {data.path.map((c, i) => (
                          <span key={c.id} className="hidden min-w-0 items-center gap-0.5 sm:flex">
                            {i > 0 && <ChevronRight size={18} className="shrink-0 text-faint" />}
                            <Crumb onClick={() => go({ folder: c.id })} {...dropTarget(c.id)} active={dropOn === c.id}>
                              {c.name}
                            </Crumb>
                          </span>
                        ))}
                      </>
                    )}
                    <ChevronRight size={18} className="shrink-0 text-faint" />
                    <FolderTitle name={data.folder.name} onClick={(e) => setMenu({ at: { x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom + 4 }, title: data.folder!.name, entries: [...newEntries, { divider: true }, ...entriesFor([{ kind: "folder", it: data.folder! }]).filter((x) => !("label" in x) || ![t("Open")].includes(x.label))] })} />
                  </>
                ) : view === "drive" && !searching ? (
                  <FolderTitle name={t("My Drive")} onClick={(e) => setMenu({ at: { x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom + 4 }, entries: newEntries })} />
                ) : (
                  <h2 className="truncate px-2 font-semibold">{title}</h2>
                )}
              </nav>
              {sortable && !empty && (
                <button className="flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm text-muted transition-colors hover:bg-tint/5 hover:text-text" onClick={sortMenu} aria-label={`${t("Sort by")} ${sortLabel[prefs.sort]}`}>
                  <span className="hidden sm:inline">{sortLabel[prefs.sort]}</span>
                  {prefs.dir === 1 ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                </button>
              )}
              {inTrash && !empty && (
                <button className="btn btn-ghost btn-sm !rounded-full text-rose hover:!bg-rose/10" onClick={emptyTrash}>
                  {t("Empty trash")}
                </button>
              )}
            </div>
          )}

          {inTrash && (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-tint/[0.05] px-4 py-3 text-sm text-muted">
              <Trash2 size={16} className="mt-0.5 shrink-0 text-faint" />
              {t("Items in the trash are deleted forever after")} {n(TRASH_DAYS)} {t("days")}.
            </p>
          )}

          <div className={cx(prefs.details && "drive-with-details")}>
            <div className="min-w-0">
              {err && <p className="mb-3 rounded-lg bg-rose/10 px-4 py-3 text-sm text-rose">{err}</p>}
              {!data && !err && <Skeleton grid={prefs.layout === "grid"} />}

              {empty && (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
                  <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent-ink">
                    {searching ? <Search size={26} /> : view === "starred" ? <Star size={26} /> : view === "trash" ? <Trash2 size={26} /> : view === "recent" ? <Clock size={26} /> : <CloudUpload size={28} />}
                  </span>
                  <p className="font-semibold">
                    {searching ? t("Nothing matches that search") : view === "starred" ? t("Nothing starred yet") : view === "trash" ? t("The trash is empty") : view === "recent" ? t("No files yet") : t("Drop files here")}
                  </p>
                  <p className="mt-1 max-w-sm text-sm text-muted">
                    {searching
                      ? t("Try another word, or check the spelling.")
                      : view === "starred"
                        ? t("Star files and folders you use often to find them here.")
                        : view === "trash"
                          ? t("Deleted items stay here for 30 days, so you can restore them.")
                          : view === "recent"
                            ? t("Files you upload or rename show up here.")
                            : t("Or use the New button. PDF, Word, PowerPoint, Excel, text and images, whole folders too.")}
                  </p>
                  {canAdd && (
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button className="btn btn-primary btn-sm !rounded-full" onClick={() => fileInput.current?.click()}>
                        <Upload size={15} /> {t("Upload files")}
                      </button>
                      <button className="btn btn-glass btn-sm !rounded-full" onClick={() => setNaming({ mode: "new" })}>
                        <FolderPlus size={15} /> {t("New folder")}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* grid */}
              {!empty && data && prefs.layout === "grid" && (
                <>
                  {folders.length > 0 && (
                    <section className="mb-6">
                      <h3 className="mb-2.5 px-1 text-sm font-medium text-muted">{t("Folders")}</h3>
                      <ul className="drive-grid-folders">
                        {folders.map((f) => {
                          const item: Item = { kind: "folder", it: f };
                          const on = sel.has(keyOf(item));
                          return (
                            <li key={f.id}>
                              <div
                                {...itemProps(item)}
                                className={cx(
                                  "drive-item group flex h-14 cursor-default select-none items-center gap-3 rounded-xl border pl-3 pr-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent",
                                  on ? "border-accent/50 bg-accent/12" : "border-line bg-surface hover:bg-tint/[0.04]",
                                  dropOn === f.id && "!border-accent !bg-accent/15 ring-2 ring-accent/40",
                                )}
                              >
                                <Folder size={20} className="shrink-0 fill-accent/25 text-accent-ink" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium" title={f.name}>
                                    {f.name}
                                  </span>
                                  <span className="block truncate text-xs text-faint">{inTrash ? meta(f) : `${n(f.items)} ${t(f.items === 1 ? "item" : "items")}`}</span>
                                </span>
                                {f.starred && !inTrash && <Star size={13} className="shrink-0 fill-amber text-amber" aria-label={t("Starred")} />}
                                {dots(item)}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                  {files.length > 0 && (
                    <section>
                      {folders.length > 0 && <h3 className="mb-2.5 px-1 text-sm font-medium text-muted">{t("Files")}</h3>}
                      <ul className="drive-grid-files">
                        {files.map((f) => {
                          const item: Item = { kind: "file", it: f };
                          const ty = typeOf(f.ext);
                          const on = sel.has(keyOf(item));
                          return (
                            <li key={f.id}>
                              <div
                                {...itemProps(item)}
                                className={cx(
                                  "drive-item group flex cursor-default select-none flex-col overflow-hidden rounded-xl border p-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent",
                                  on ? "border-accent/50 bg-accent/12" : "border-line bg-surface hover:bg-tint/[0.04]",
                                )}
                              >
                                <div className="flex items-center gap-2 py-1 pl-1.5">
                                  <ty.icon size={16} className={cx("shrink-0", ty.color)} />
                                  <span className="min-w-0 flex-1 truncate text-[0.84rem] font-medium" title={f.name}>
                                    {f.name}
                                  </span>
                                  {dots(item)}
                                </div>
                                <div className={cx("relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg", ty.bg)}>
                                  {isImage(f.ext) ? (
                                    // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated file
                                    <img src={fileUrl(f)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                                  ) : (
                                    <ty.icon size={44} strokeWidth={1.25} className={ty.color} />
                                  )}
                                  {f.starred && !inTrash && <Star size={15} className="absolute right-2 top-2 fill-amber text-amber drop-shadow" aria-label={t("Starred")} />}
                                </div>
                                <p className="truncate px-1.5 pb-0.5 pt-1.5 text-xs text-faint">
                                  {meta(f)} · {fmtSize(f.size)}
                                </p>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                </>
              )}

              {/* list */}
              {!empty && data && prefs.layout === "list" && (
                <div className="drive-list overflow-hidden rounded-xl border border-line bg-surface" role="grid" aria-label={title}>
                  <div className="drive-row drive-row-head border-b border-line text-xs font-medium text-faint" role="row">
                    <button className="flex items-center gap-1 text-left hover:text-text disabled:hover:text-faint" disabled={!sortable} onClick={() => setPref({ sort: "name", dir: prefs.sort === "name" ? (-prefs.dir as 1 | -1) : 1 })}>
                      {t("Name")} {sortable && prefs.sort === "name" && (prefs.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                    </button>
                    <span className="drive-col-owner">{t("Owner")}</span>
                    <button className="drive-col-date flex items-center gap-1 text-left hover:text-text disabled:hover:text-faint" disabled={!sortable} onClick={() => setPref({ sort: "modified", dir: prefs.sort === "modified" ? (-prefs.dir as 1 | -1) : -1 })}>
                      {inTrash ? t("Deleted") : t("Last modified")} {sortable && prefs.sort === "modified" && (prefs.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                    </button>
                    <button className="drive-col-size flex items-center gap-1 text-left hover:text-text disabled:hover:text-faint" disabled={!sortable} onClick={() => setPref({ sort: "size", dir: prefs.sort === "size" ? (-prefs.dir as 1 | -1) : -1 })}>
                      {t("File size")} {sortable && prefs.sort === "size" && (prefs.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                    </button>
                    <span />
                  </div>
                  {all.map((item) => {
                    const on = sel.has(keyOf(item));
                    const f = item.it;
                    const ty = item.kind === "file" ? typeOf(item.it.ext) : null;
                    const Icon = ty ? ty.icon : Folder;
                    return (
                      <div
                        key={keyOf(item)}
                        role="row"
                        {...itemProps(item)}
                        className={cx(
                          "drive-item drive-row group cursor-default select-none border-b border-line outline-none transition-colors last:border-b-0 focus-visible:bg-accent/[0.06]",
                          on ? "bg-accent/12" : "hover:bg-tint/[0.04]",
                          item.kind === "folder" && dropOn === item.it.id && "!bg-accent/15 ring-2 ring-inset ring-accent/50",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <Icon size={19} className={cx("shrink-0", ty ? ty.color : "fill-accent/25 text-accent-ink")} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-medium" title={f.name}>
                                {f.name}
                              </span>
                              {f.starred && !inTrash && <Star size={12} className="shrink-0 fill-amber text-amber" aria-label={t("Starred")} />}
                            </span>
                            {/* phones: the columns fold under the name */}
                            <span className="drive-row-sub block truncate text-xs text-faint">
                              {meta(f)}
                              {item.kind === "file" ? ` · ${fmtSize(item.it.size)}` : ` · ${n(item.it.items)} ${t(item.it.items === 1 ? "item" : "items")}`}
                            </span>
                          </span>
                        </span>
                        <span className="drive-col-owner truncate text-sm text-muted">{(item.kind === "file" ? item.it.uploaded_by : item.it.created_by) ?? "—"}</span>
                        <span className="drive-col-date truncate text-sm text-muted">{meta(f)}</span>
                        <span className="drive-col-size tnum text-sm text-muted">{item.kind === "file" ? fmtSize(item.it.size) : "—"}</span>
                        {dots(item)}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* details pane, beside the files on wide screens */}
            {prefs.details && (
              <div className="drive-details-inline" onClick={(e) => e.stopPropagation()}>
                <DetailsPanel items={picked.length ? picked : data?.folder ? [{ kind: "folder", it: data.folder }] : []} tree={tree} usage={usage} onClose={() => setPref({ details: false })} onOpenFolder={(id) => go({ folder: id })} />
              </div>
            )}
          </div>
        </section>
      </div>

      {/* details as a drawer on narrower screens */}
      {drawer && (
        <div className="fixed inset-0 z-[60] xl:hidden" role="dialog" aria-modal="true" aria-label={t("Details")}>
          <div className="fade-in absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="drive-drawer absolute inset-y-0 right-0 w-full max-w-sm border-l border-line bg-surface shadow-2xl">
            <DetailsPanel items={picked.length ? picked : data?.folder ? [{ kind: "folder", it: data.folder }] : []} tree={tree} usage={usage} onClose={() => setDrawer(false)} onOpenFolder={(id) => (setDrawer(false), go({ folder: id }))} />
          </div>
        </div>
      )}

      {/* phones and tablets: the New button floats */}
      {!picked.length && (
        <button
          className="fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2 rounded-2xl bg-accent px-5 font-semibold text-on-accent shadow-xl lg:hidden"
          style={uploads.length ? { bottom: "6.5rem" } : undefined}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ at: { x: r.right - 240, y: r.top - 8 }, title: t("New"), entries: canAdd ? newEntries : [{ label: t("Go to My Drive to add files"), icon: HardDrive, onClick: () => go({}) }] });
          }}
          aria-label={t("New")}
        >
          <Plus size={22} strokeWidth={2.4} /> <span className="hidden sm:inline">{t("New")}</span>
        </button>
      )}

      {/* drop overlay */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[62] flex items-end justify-center bg-accent/10 p-8 backdrop-blur-[1px]">
          <div className="rounded-2xl bg-accent px-8 py-5 text-center text-on-accent shadow-2xl">
            <CloudUpload size={30} className="mx-auto" />
            <p className="mt-2 font-semibold">{t("Drop files or folders to upload them to")}</p>
            <p className="text-sm opacity-90">{canAdd && data?.folder ? data.folder.name : t("My Drive")}</p>
          </div>
        </div>
      )}

      {uploads.length > 0 && <UploadPanel uploads={uploads} onClose={() => setUploads([])} />}
      {menu && <Menu at={menu.at} title={menu.title} entries={menu.entries} onClose={() => setMenu(null)} />}
      {preview && (
        <Preview
          files={preview.files}
          index={preview.index}
          onIndex={(i) => setPreview((p) => p && { ...p, index: i })}
          onClose={() => setPreview(null)}
          onDetails={(f) => {
            setPreview(null);
            setSel(new Set([`file:${f.id}`]));
            showDetails();
          }}
        />
      )}
      <NameDialog
        key={naming ? (naming.mode === "new" ? "new" : naming.item.it.id) : "closed"}
        state={naming}
        onClose={() => setNaming(null)}
        onSave={async (name) => {
          if (!naming) return null;
          if (naming.mode === "rename") return rename(naming.item, name);
          try {
            await api("/admin/drive/folders", { method: "POST", body: { name, parent_id: target || null } });
            toast(t("Folder created"));
            load();
            return null;
          } catch (e) {
            return errorText(e, "Couldn't create the folder.");
          }
        }}
      />
      {moving && <MoveDialog items={moving} onClose={() => setMoving(null)} onMove={(to) => move(moving, to)} />}
      {confirm && <Confirm title={confirm.title} body={confirm.body} confirm={confirm.confirm} danger onClose={() => setConfirm(null)} onConfirm={confirm.run} />}
    </div>
  );
}

/* ---------- small pieces ---------- */
function Blank() {
  return <span className="inline-block w-4" />;
}

function Toggle({ active, onClick, label, icon: Icon }: { active: boolean; onClick: () => void; label: string; icon: LucideIcon }) {
  return (
    <button onClick={onClick} aria-pressed={active} aria-label={label} title={label} className={cx("flex h-9 w-10 items-center justify-center rounded-full transition-colors", active ? "bg-accent/15 text-accent-ink" : "text-faint hover:text-text")}>
      {active ? <Check size={14} strokeWidth={3} className="mr-0.5" /> : null}
      <Icon size={16} />
    </button>
  );
}

function IconBtn({ icon: Icon, label, onClick, href, className }: { icon: LucideIcon; label: string; onClick?: (e: RMouseEvent) => void; href?: string; className?: string }) {
  const cls = cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-tint/[0.07] hover:text-text", className);
  return href ? (
    <a href={href} className={cls} aria-label={label} title={label}>
      <Icon size={18} />
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls} aria-label={label} title={label}>
      <Icon size={18} />
    </button>
  );
}

function Crumb({ onClick, children, className, active, ...drop }: { onClick: () => void; children: ReactNode; className?: string; active?: boolean } & Record<string, unknown>) {
  return (
    <button onClick={onClick} {...drop} className={cx("min-w-0 max-w-[14rem] shrink truncate rounded-full px-2.5 py-1 text-muted transition-colors hover:bg-tint/[0.06] hover:text-text", active && "bg-accent/15 ring-2 ring-accent", className)}>
      {children}
    </button>
  );
}

function FolderTitle({ name, onClick }: { name: string; onClick: (e: RMouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button onClick={onClick} className="flex min-w-0 items-center gap-1 rounded-full px-2.5 py-1 font-semibold transition-colors hover:bg-tint/[0.06]" aria-haspopup="menu">
      <span className="truncate">{name}</span>
      <ChevronDown size={18} className="shrink-0 text-faint" />
    </button>
  );
}

function Skeleton({ grid }: { grid: boolean }) {
  return grid ? (
    <ul className="drive-grid-files" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="animate-pulse rounded-xl border border-line bg-surface p-1.5">
          <div className="mx-1.5 my-2 h-3 w-2/3 rounded bg-tint/10" />
          <div className="aspect-[4/3] rounded-lg bg-tint/[0.06]" />
          <div className="mx-1.5 my-2 h-2.5 w-1/2 rounded bg-tint/10" />
        </li>
      ))}
    </ul>
  ) : (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-tint/[0.06]" />
      ))}
    </div>
  );
}
