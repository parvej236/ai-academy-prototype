"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ImageUp, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Badge, Modal, cx } from "@/components/ui";
import { ConfirmButtons, Section } from "@/components/admin-list";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { ApiError, errorText } from "@/lib/api";
import { addCategory, createDepartment, deleteCategory, removeDepartmentCover, renameCategory, updateDepartment, uploadDepartmentCover, type AdminDepartment, type CategoryCount } from "@/lib/admin-courses";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Add or edit a department: the details and cover photo the website shows
   on its page. New departments can start with a list of categories, one per
   line. */

type Draft = { name: string; name_bn: string; tagline: string; description: string; for_who: string; categories: string; position: string };

const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const COVER_MB = 5;
/* an error message for a picture we'd refuse, or "" */
const coverProblem = (file: File) => (!COVER_TYPES.includes(file.type) ? "Use a JPG, PNG or WebP picture." : file.size > COVER_MB * 1024 * 1024 ? `The picture can be up to ${COVER_MB} MB.` : "");

const toDraft = (d: AdminDepartment | null): Draft => ({
  name: d?.name ?? "",
  name_bn: d?.name_bn ?? "",
  tagline: d?.tagline ?? "",
  description: d?.description ?? "",
  for_who: (d?.for_who ?? []).join(", "),
  categories: "",
  position: d ? String(d.position) : "",
});

const splitList = (s: string, sep: RegExp) =>
  s
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean);

export function DepartmentForm({ dept, onSaved }: { dept: AdminDepartment | null; onSaved?: (d: AdminDepartment) => void }) {
  const { t } = useT();
  const { toast } = useStore();
  const router = useRouter();
  const [f, setF] = useState(() => toDraft(dept));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [cover, setCover] = useState<File | null>(null); // a new department's cover, uploaded after it's created
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = t("Give the department a name.");
    const cats = splitList(f.categories, /\n/);
    if (f.position.trim() && !/^\d{1,3}$/.test(f.position.trim())) er.position = t("Use a whole number from 0 to 999.");
    if (cats.some((c) => c.length < 2)) er.categories = t("Each category needs at least 2 characters.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const body = {
      name: f.name.trim(),
      name_bn: f.name_bn.trim(),
      tagline: f.tagline.trim(),
      description: f.description.trim(),
      for_who: splitList(f.for_who, /,/),
      ...(f.position.trim() ? { position: Number(f.position) } : {}),
    };
    try {
      if (dept) {
        const d = await updateDepartment(dept.id, body);
        toast(t("Department saved"));
        setF(toDraft(d));
        onSaved?.(d);
      } else {
        // the hue only tints generated course covers now; give each new department its own
        const d = await createDepartment({ ...body, categories: cats, hue: Math.floor(Math.random() * 360) });
        if (cover) await uploadDepartmentCover(d.id, cover).catch(() => toast(t("The department was added, but the cover photo didn't upload. Try again on its page."), "warn"));
        toast(`${d.name} ${t("was added")}`);
        router.push(`/admin/departments/${d.id}`);
      }
    } catch (e) {
      if (e instanceof ApiError) setErrs(Object.keys(e.fields).length ? e.fields : { form: e.message });
      else setErrs({ form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet
      onSubmit={submit}
      className="w-full"
      cols="sm:grid-cols-2 xl:grid-cols-3"
      footer={
        <>
          {errs.form && <p className="mr-auto text-sm text-rose">{errs.form}</p>}
          <Link href="/admin/departments" className="btn btn-ghost !rounded-lg">
            {t("Cancel")}
          </Link>
          <button className="btn btn-primary !rounded-lg" disabled={busy}>
            {dept ? <Save size={15} /> : <Plus size={15} />} {t(busy ? "Saving…" : dept ? "Save changes" : "Add department")}
          </button>
        </>
      }
    >
      <RequiredNote />
      <Field label="Name" required error={errs.name}>
        <input className={inputCls} value={f.name} onChange={set("name")} maxLength={60} placeholder="e.g. Port and logistics" autoFocus={!dept} />
      </Field>
      <Field label="Name in Bangla" error={errs.name_bn} hint="Shown when the site is in Bangla.">
        <input className={inputCls} value={f.name_bn} onChange={set("name_bn")} maxLength={60} lang="bn" />
      </Field>
      <Field label="Tagline" error={errs.tagline} hint="One line under the name on cards.">
        <input className={inputCls} value={f.tagline} onChange={set("tagline")} maxLength={200} />
      </Field>
      <Field label="Who it's for" error={errs.for_who} hint="Separate with commas, e.g. Importers, C&F Agents.">
        <input className={inputCls} value={f.for_who} onChange={set("for_who")} />
      </Field>
      <CoverField dept={dept} file={cover} onFile={setCover} onSaved={onSaved} />
      <Field label="Order on the website" error={errs.position} hint={dept ? "Lower numbers come first." : "Leave empty to put it last."}>
        <input className={inputCls} value={f.position} onChange={set("position")} inputMode="numeric" maxLength={3} placeholder={dept ? "" : "Last"} />
      </Field>
      <label className="block sm:col-span-2 xl:col-span-2">
        <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Description")}</span>
        <textarea className="field min-h-[7.5rem] !rounded-lg !bg-surface !py-2.5" value={f.description} onChange={set("description")} maxLength={4000} />
        {errs.description && <span className="mt-1 block text-xs text-rose">{errs.description}</span>}
      </label>
      {!dept && (
        <label className="col-span-full block">
          <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Categories")}</span>
          <textarea className="field min-h-[6.5rem] !rounded-lg !bg-surface !py-2.5" value={f.categories} onChange={set("categories")} placeholder={t("One per line, e.g.\nBerthing and port charges\nDemurrage")} />
          {errs.categories ? <span className="mt-1 block text-xs text-rose">{errs.categories}</span> : <span className="mt-1 block text-xs text-faint">{t("Optional. You can add, rename and reorder them later.")}</span>}
        </label>
      )}
    </FormSheet>
  );
}

/* The cover photo. For a department that exists it uploads (or removes) at
   once; for a new one it holds the picture until the department is created. */
function CoverField({ dept, file, onFile, onSaved }: { dept: AdminDepartment | null; file: File | null; onFile: (f: File | null) => void; onSaved?: (d: AdminDepartment) => void }) {
  const { t } = useT();
  const { toast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState("");
  // a local preview for a picture not uploaded yet, released when it changes
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const shown = file ? preview : dept?.cover_url || "";
  const pick = async (f: File | undefined) => {
    if (!f) return;
    const bad = coverProblem(f);
    setErr(bad ? t(bad) : "");
    if (bad) return;
    if (!dept) return onFile(f);
    setPct(0);
    try {
      onSaved?.(await uploadDepartmentCover(dept.id, f, setPct));
      toast(t("Cover photo saved"));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setPct(null);
    }
  };
  const remove = async () => {
    setErr("");
    if (!dept) return onFile(null);
    setPct(0);
    try {
      onSaved?.(await removeDepartmentCover(dept.id));
      toast(t("Cover photo removed"));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setPct(null);
    }
  };

  return (
    <div className="sm:row-span-2 xl:col-start-3 xl:row-span-3 xl:row-start-2">
      <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Cover photo")}</span>
      <div
        className={cx("relative overflow-hidden rounded-lg border border-dashed border-line bg-surface-2", !shown && "hover:border-accent")}
        style={{ aspectRatio: "8 / 5" }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files[0]);
        }}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview or an uploaded file
          <img src={shown} alt={t("Cover photo")} className="h-full w-full object-cover" />
        ) : (
          <button type="button" className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted" onClick={() => input.current?.click()}>
            <ImageUp size={26} className="text-faint" />
            <span className="font-medium text-text">{t("Upload a cover photo")}</span>
            <span className="text-xs text-faint">{t("or drop it here")}</span>
          </button>
        )}
        {pct !== null && (
          <span className="absolute inset-0 flex items-center justify-center gap-2 bg-surface/80 text-sm font-medium">
            <Loader2 size={16} className="animate-spin" /> {pct > 0 && pct < 100 ? `${pct}%` : t("Saving…")}
          </span>
        )}
      </div>
      <input ref={input} type="file" accept={COVER_TYPES.join(",")} className="hidden" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
      {shown && (
        <div className="mt-2 flex gap-2">
          <button type="button" className="btn btn-glass btn-sm !rounded-lg" disabled={pct !== null} onClick={() => input.current?.click()}>
            <ImageUp size={14} /> {t("Replace")}
          </button>
          <button type="button" className="btn btn-ghost btn-sm !rounded-lg hover:!text-rose" disabled={pct !== null} onClick={remove}>
            <Trash2 size={14} /> {t("Remove")}
          </button>
        </div>
      )}
      {err ? (
        <span className="mt-1 block text-xs text-rose">{err}</span>
      ) : (
        <span className="mt-1 block text-xs text-faint">{t("JPG, PNG or WebP, up to 5 MB. A wide picture works best (about 1600 × 1000). Without one, the website shows a drawn picture.")}</span>
      )}
    </div>
  );
}

/* The categories of one department: add, rename, reorder, delete. A
   category still used by a course or book can be renamed (they follow) but
   not deleted. */
export function CategoryManager({ dept, onChange }: { dept: AdminDepartment; onChange: (d: AdminDepartment) => void }) {
  const { t, n } = useT();
  const { toast } = useStore();
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ old: string; value: string } | null>(null);
  const [toDelete, setToDelete] = useState<CategoryCount | null>(null);

  const run = async (p: Promise<AdminDepartment>, ok: string) => {
    setBusy(true);
    setErr("");
    try {
      onChange(await p);
      toast(ok);
      return true;
    } catch (e) {
      setErr(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = name.trim();
    if (v.length < 2) return setErr(t("Use at least 2 characters."));
    if (await run(addCategory(dept.id, v), t("Category added"))) setName("");
  };
  const listed = dept.categories.filter((c) => c.listed).map((c) => c.name);
  const move = (i: number, by: -1 | 1) => {
    const next = [...listed];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    run(updateDepartment(dept.id, { categories: next }), t("Order saved"));
  };
  const rename = async () => {
    if (!editing) return;
    const v = editing.value.trim();
    if (v === editing.old) return setEditing(null);
    if (v.length < 2) return setErr(t("Use at least 2 characters."));
    if (await run(renameCategory(dept.id, editing.old, v), t("Category renamed"))) setEditing(null);
  };

  return (
    <Section title="Categories" meta="Courses and books are filed under these. Renaming one moves its courses and books with it." className="mt-6 !rounded-lg">
      <form onSubmit={add} className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:px-5">
        <input className={cx(inputCls, "flex-1")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("New category name")} aria-label={t("New category name")} />
        <button className="btn btn-primary !h-10 !rounded-lg" disabled={busy || !name.trim()}>
          <Plus size={15} /> {t("Add category")}
        </button>
      </form>
      {err && <p className="border-b border-line px-4 py-2 text-sm text-rose sm:px-5">{err}</p>}
      <ul className="divide-y divide-line">
        {dept.categories.length === 0 && <li className="px-5 py-6 text-center text-sm text-faint">{t("No categories yet. Add the first one above.")}</li>}
        {dept.categories.map((c) => {
          const i = listed.indexOf(c.name);
          const used = c.courses + c.books;
          return (
            <li key={c.name} className="flex flex-wrap items-center gap-3 px-4 py-2.5 sm:px-5">
              {editing?.old === c.name ? (
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <input
                    className={cx(inputCls, "!h-9 flex-1")}
                    value={editing.value}
                    autoFocus
                    maxLength={80}
                    aria-label={t("Category name")}
                    onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        rename();
                      }
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                  <button type="button" className="btn btn-primary btn-sm !h-9 !rounded-lg" disabled={busy} onClick={rename}>
                    <Check size={15} /> {t("Save")}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm !h-9 !px-2" onClick={() => setEditing(null)} aria-label={t("Cancel")}>
                    <X size={15} />
                  </button>
                </span>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{c.name}</span>
                    {!c.listed && (
                      <Badge tone="amber" className="ml-2">
                        {t("Not listed")}
                      </Badge>
                    )}
                    <span className="block text-xs text-faint">
                      {n(c.courses)} {t(c.courses === 1 ? "course" : "courses")} ({n(c.published)} {t("published")}) · {n(c.books)} {t(c.books === 1 ? "book" : "books")}
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    {c.listed && (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm !h-8 !px-2" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`${t("Move up")}: ${c.name}`} title={t("Move up")}>
                          <ArrowUp size={15} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm !h-8 !px-2" disabled={busy || i === listed.length - 1} onClick={() => move(i, 1)} aria-label={`${t("Move down")}: ${c.name}`} title={t("Move down")}>
                          <ArrowDown size={15} />
                        </button>
                      </>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm !h-8 !px-2" disabled={busy} onClick={() => (setErr(""), setEditing({ old: c.name, value: c.name }))} aria-label={`${t("Rename")}: ${c.name}`} title={t("Rename")}>
                      <Pencil size={15} />
                    </button>
                    {c.listed && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm !h-8 !px-2 hover:!bg-rose/10 hover:!text-rose"
                        disabled={busy || used > 0}
                        onClick={() => setToDelete(c)}
                        aria-label={`${t("Delete")}: ${c.name}`}
                        title={used ? t("In use. Move its courses and books first, or rename it.") : t("Delete")}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete category")}>
        <p className="text-sm text-muted">
          {t("Delete")} <strong className="text-text">{toDelete?.name}</strong> {t("from")} {dept.name}? {t("No course or book uses it.")}
        </p>
        <ConfirmButtons
          busy={busy}
          confirm="Delete"
          icon={Trash2}
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            if (toDelete && (await run(deleteCategory(dept.id, toDelete.name), t("Category deleted")))) setToDelete(null);
          }}
        />
      </Modal>
    </Section>
  );
}
