"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { PageHeader, Switch } from "@/components/ui";
import { Field, FormSheet, RequiredNote, inputCls } from "@/components/admin-user-form";
import { courseLanguages, courses, getDepartment, type CourseLanguage, type DeptId } from "@/lib/data";
import { bookFormats, isDigital, type Book, type BookFormat } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

/* Add or edit a book, as its own page (like Add user / Edit user). */
export function BookFormPage({ book }: { book: Book | null }) {
  const { departments } = useDepartments();
  const { t } = useT();
  const router = useRouter();
  const { books, saveBook, toast } = useStore();
  const nextSku = `AIA-BK-${String(books.reduce((m, b) => Math.max(m, +b.sku.replace(/\D/g, "") || 0), 0) + 1).padStart(3, "0")}`;
  const blank: Book = {
    id: "",
    sku: nextSku,
    title: "",
    titleBn: "",
    author: "",
    department: "customs",
    category: departments[0].categories[0],
    format: "Paperback",
    language: "Bilingual",
    edition: "1st edition",
    year: new Date().getFullYear(),
    pages: 200,
    isbn: "",
    publisher: "AI Academy Press",
    price: 500,
    mrp: 500,
    stock: 20,
    shelf: "Rack A, shelf 1",
    hue: 190,
    rating: 0,
    sold: 0,
    status: "draft",
    summary: "",
    contents: [],
  };
  const [b, setB] = useState<Book>(book ?? blank);
  const [contents, setContents] = useState((book?.contents ?? []).join("\n"));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = <K extends keyof Book>(k: K, v: Book[K]) => setB((x) => ({ ...x, [k]: v }));
  const cats = getDepartment(b.department)!.categories;
  const deptCourses = useMemo(() => courses.filter((c) => c.department === b.department), [b.department]);
  const digital = isDigital(b);
  const num = (k: "price" | "mrp" | "stock" | "pages") => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Math.max(0, +e.target.value || 0));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (b.title.trim().length < 3) er.title = t("Give the book a title.");
    if (!b.author.trim()) er.author = t("Add the author.");
    if (b.price <= 0) er.price = t("Set a price.");
    if (!b.sku.trim()) er.sku = t("Enter a SKU.");
    else if (books.some((x) => x.id !== b.id && x.sku.toLowerCase() === b.sku.trim().toLowerCase())) er.sku = t("Another book uses this SKU.");
    setErrs(er);
    if (Object.keys(er).length) return;
    let id = b.id;
    if (!book) {
      const base = b.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "book";
      id = base;
      for (let i = 2; books.some((x) => x.id === id); i++) id = `${base}-${i}`;
    }
    saveBook({
      ...b,
      id,
      sku: b.sku.trim(),
      title: b.title.trim(),
      titleBn: b.titleBn || b.title,
      mrp: Math.max(b.mrp, b.price),
      stock: digital ? 0 : b.stock,
      shelf: digital ? "Digital" : b.shelf,
      hue: book ? b.hue : (getDepartment(b.department)!.hue + Math.floor(Math.random() * 50) - 25 + 360) % 360,
      contents: contents.split("\n").map((s) => s.trim()).filter(Boolean),
    });
    toast(book ? `${t("Saved")} ${b.title}` : `${t("Added")} ${b.title}`);
    router.push("/admin/books");
  };

  const back = (
    <Link href="/admin/books" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
      <ArrowLeft size={15} /> {t("All books")}
    </Link>
  );

  return (
    <>
      <nav className="mb-2 text-sm text-faint" aria-label="Breadcrumb">
        <Link href="/admin/books" className="hover:text-text">
          {t("Book stall")}
        </Link>{" "}
        / {book ? t("Edit book") : t("Add book")}
      </nav>
      <PageHeader title={book ? "Edit book" : "Add book"} sub={book ? `${book.title} · ${book.sku}` : undefined} actions={back} />

      <FormSheet
        onSubmit={submit}
        footer={
          <>
            <span className="mr-auto flex flex-wrap items-center gap-5 text-sm">
              <span className="flex items-center gap-2.5">
                <Switch on={b.status === "published"} onChange={(v) => set("status", v ? "published" : "draft")} label={t("On sale")} /> {t("On sale")}
              </span>
              <span className="flex items-center gap-2.5">
                <Switch on={!!b.featured} onChange={(v) => set("featured", v)} label={t("Faculty pick")} /> {t("Faculty pick")}
              </span>
            </span>
            <Link href="/admin/books" className="btn btn-ghost !rounded-lg">
              {t("Cancel")}
            </Link>
            <button className="btn btn-primary !rounded-lg">{book ? t("Save changes") : t("Add book")}</button>
          </>
        }
      >
        <RequiredNote />
        <Field label="Title (English)" error={errs.title} wide required>
          <input className={inputCls} value={b.title} onChange={(e) => set("title", e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Title (Bangla)" hint="Leave empty to use the English title." wide>
          <input className={inputCls} lang="bn" value={b.titleBn} onChange={(e) => set("titleBn", e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Author" error={errs.author} required>
          <input className={inputCls} value={b.author} onChange={(e) => set("author", e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Publisher">
          <input className={inputCls} value={b.publisher} onChange={(e) => set("publisher", e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Department" required>
          <select
            className={inputCls}
            value={b.department}
            onChange={(e) => {
              const d = e.target.value as DeptId;
              setB((x) => ({ ...x, department: d, category: getDepartment(d)?.categories[0] ?? "", course: undefined }));
            }}
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" required>
          <select className={inputCls} value={b.category} onChange={(e) => set("category", e.target.value)}>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Format" required>
          <select className={inputCls} value={b.format} onChange={(e) => set("format", e.target.value as BookFormat)}>
            {bookFormats.map((f) => (
              <option key={f} value={f}>
                {t(f)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Language" required>
          <select className={inputCls} value={b.language} onChange={(e) => set("language", e.target.value as CourseLanguage)}>
            {courseLanguages.map((l) => (
              <option key={l} value={l}>
                {t(l)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price (৳)" error={errs.price} required>
          <input type="number" min={0} className={`${inputCls} tnum`} value={b.price} onChange={num("price")} />
        </Field>
        <Field label="Cover price (৳)" hint="Shown struck through when higher than the price.">
          <input type="number" min={0} className={`${inputCls} tnum`} value={b.mrp} onChange={num("mrp")} />
        </Field>
        <Field label="Stock" hint={digital ? "Digital books have no stock." : undefined}>
          <input type="number" min={0} className={`${inputCls} tnum`} value={digital ? 0 : b.stock} onChange={num("stock")} disabled={digital} />
        </Field>
        <Field label="Shelf at the stall">
          <input className={inputCls} value={digital ? "Digital" : b.shelf} onChange={(e) => set("shelf", e.target.value)} disabled={digital} />
        </Field>
        <Field label="SKU" error={errs.sku} required>
          <input className={`${inputCls} tnum`} value={b.sku} onChange={(e) => set("sku", e.target.value)} />
        </Field>
        <Field label="ISBN">
          <input className={`${inputCls} tnum`} value={b.isbn} onChange={(e) => set("isbn", e.target.value)} placeholder="978-984-..." />
        </Field>
        <Field label="Edition">
          <input className={inputCls} value={b.edition} onChange={(e) => set("edition", e.target.value)} />
        </Field>
        <Field label="Pages">
          <input type="number" min={0} className={`${inputCls} tnum`} value={b.pages} onChange={num("pages")} />
        </Field>
        <Field label="Goes with course" wide>
          <select className={inputCls} value={b.course ?? ""} onChange={(e) => set("course", e.target.value || undefined)}>
            <option value="">{t("None")}</option>
            {deptCourses.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Summary" wide>
          <textarea className="field min-h-20 !rounded-lg !bg-surface py-2.5" value={b.summary} onChange={(e) => set("summary", e.target.value)} />
        </Field>
        <Field label="Contents" hint="One chapter per line." wide>
          <textarea className="field min-h-28 !rounded-lg !bg-surface py-2.5" value={contents} onChange={(e) => setContents(e.target.value)} />
        </Field>
      </FormSheet>
    </>
  );
}
