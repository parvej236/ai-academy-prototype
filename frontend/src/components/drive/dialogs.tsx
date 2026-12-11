"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Folder, HardDrive, Search, type LucideIcon } from "lucide-react";
import { Modal, cx } from "@/components/ui";
import { inputCls } from "@/components/admin-user-form";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { DFolder, Item } from "./lib";

/* "New folder" and "Rename". onSave returns an error to show, or null when done. */
export function NameDialog({ state, onClose, onSave }: { state: { mode: "new" } | { mode: "rename"; item: Item } | null; onClose: () => void; onSave: (name: string) => Promise<string | null> }) {
  const { t } = useT();
  const initial = state?.mode === "rename" ? state.item.it.name : "";
  const [name, setName] = useState(initial || (state?.mode === "new" ? t("Untitled folder") : ""));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    // select the name without its extension, like a file manager
    const dot = state?.mode === "rename" && state.item.kind === "file" ? el.value.lastIndexOf(".") : -1;
    el.setSelectionRange(0, dot > 0 ? dot : el.value.length);
  }, [state]);

  const submit = async () => {
    const v = name.trim();
    if (!v) return setErr(t("Enter a name."));
    if (v.includes("/")) return setErr(t("Use a name without slashes."));
    if (v === initial) return onClose();
    setBusy(true);
    const e = await onSave(v);
    setBusy(false);
    if (e === null) onClose();
    else if (e) setErr(e);
  };

  return (
    <Modal open={!!state} onClose={onClose} title={state?.mode === "rename" ? t("Rename") : t("New folder")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Name")}</span>
          <input ref={input} className={inputCls + " w-full"} value={name} maxLength={state?.mode === "rename" && state.item.kind === "file" ? 200 : 120} onChange={(e) => (setName(e.target.value), setErr(""))} />
        </label>
        {err && <p className="mt-2 text-sm text-rose">{err}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-glass btn-sm" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            {state?.mode === "rename" ? t("Save") : t("Create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* "Move to": every folder as an indented tree, plus My Drive */
export function MoveDialog({ items, onClose, onMove }: { items: Item[]; onClose: () => void; onMove: (target: string | null) => Promise<boolean> }) {
  const { t, n } = useT();
  const [all, setAll] = useState<DFolder[] | null>(null);
  const parents = new Set(items.map((i) => (i.kind === "folder" ? i.it.parent_id : i.it.folder_id)));
  const current = parents.size === 1 ? [...parents][0] : undefined;
  const [pick, setPick] = useState<string | null | undefined>(current);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    api<DFolder[]>("/admin/drive/tree").then(setAll, () => setAll([]));
  }, []);

  // folders can't move into themselves or their own subfolders
  const blocked = useMemo(() => {
    const out = new Set<string>();
    if (!all) return out;
    const walk = (id: string) => {
      out.add(id);
      all.filter((f) => f.parent_id === id).forEach((f) => walk(f.id));
    };
    items.forEach((i) => i.kind === "folder" && walk(i.it.id));
    return out;
  }, [all, items]);

  const rows: { f: DFolder; depth: number }[] = [];
  const needle = q.trim().toLowerCase();
  if (needle) (all ?? []).filter((f) => !blocked.has(f.id) && f.name.toLowerCase().includes(needle)).forEach((f) => rows.push({ f, depth: 1 }));
  else {
    const add = (parent: string | null, depth: number) =>
      (all ?? [])
        .filter((f) => f.parent_id === parent && !blocked.has(f.id))
        .forEach((f) => {
          rows.push({ f, depth });
          add(f.id, depth + 1);
        });
    add(null, 1);
  }

  const opt = (id: string | null, label: string, depth: number, icon: LucideIcon) => {
    const Icon = icon;
    return (
      <button
        key={id ?? "root"}
        type="button"
        onClick={() => setPick(id)}
        onDoubleClick={() => id !== current && go(id)}
        aria-pressed={pick === id}
        className={cx("flex w-full items-center gap-2.5 rounded-lg py-2.5 pr-3 text-left text-sm transition-colors sm:py-2", pick === id ? "bg-accent/12 font-semibold text-text" : "text-muted hover:bg-tint/5 hover:text-text")}
        style={{ paddingLeft: `${0.75 + Math.min(depth, 6) * 1.1}rem` }}
      >
        <Icon size={15} className={cx("shrink-0", pick === id ? "text-accent-ink" : "text-faint")} />
        <span className="truncate">{label}</span>
        {id === current && <span className="ml-auto shrink-0 text-xs font-normal text-faint">{t("Current")}</span>}
      </button>
    );
  };
  const go = async (target: string | null) => {
    setBusy(true);
    const ok = await onMove(target);
    setBusy(false);
    if (ok) onClose();
  };
  const title = items.length === 1 ? `${t("Move")} “${items[0].it.name}”` : `${t("Move")} ${n(items.length)} ${t("items")}`;

  return (
    <Modal open onClose={onClose} title={title}>
      <label className="relative mb-2 block">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input className="field !h-9 w-full !rounded-lg pl-9 text-sm" placeholder={t("Find a folder")} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="thin-scroll max-h-[50vh] overflow-y-auto rounded-xl border border-line p-1.5">
        {!needle && opt(null, t("My Drive"), 0, HardDrive)}
        {!all && <p className="px-3 py-2 text-sm text-faint">{t("Loading…")}</p>}
        {all && needle && !rows.length && <p className="px-3 py-2 text-sm text-faint">{t("No folder matches that name.")}</p>}
        {rows.map(({ f, depth }) => opt(f.id, f.name, depth, Folder))}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-glass btn-sm" onClick={onClose}>
          {t("Cancel")}
        </button>
        <button className="btn btn-primary btn-sm" disabled={busy || pick === undefined || pick === current} onClick={() => pick !== undefined && go(pick)}>
          {t("Move here")}
        </button>
      </div>
    </Modal>
  );
}

/* a yes/no question before something that can't be undone */
export function Confirm({ title, body, confirm, danger, onClose, onConfirm }: { title: string; body: string; confirm: string; danger?: boolean; onClose: () => void; onConfirm: () => void }) {
  const { t } = useT();
  return (
    <Modal open onClose={onClose} title={title}>
      <p className="text-sm leading-relaxed text-muted">{body}</p>
      <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <button className="btn btn-glass btn-sm" onClick={onClose}>
          {t("Cancel")}
        </button>
        <button
          className={cx("btn btn-sm", danger ? "border-rose bg-rose text-white hover:bg-rose/90" : "btn-primary")}
          onClick={() => {
            onClose();
            onConfirm();
          }}
        >
          {confirm}
        </button>
      </div>
    </Modal>
  );
}
