"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, ExternalLink, Minus, Pencil, Plus, Printer, QrCode, ScanLine, Search, Trash2 } from "lucide-react";
import { BookCover, QR, bookPath, downloadQR, orderPath, useOrigin } from "@/components/books";
import { Badge, Modal, PageHeader, Stat, Switch, Tabs, cx } from "@/components/ui";
import { courseLanguages, courses, departments, fmtDateTime, getDepartment, type CourseLanguage, type DeptId } from "@/lib/data";
import { LOW_STOCK, bookFormats, isDigital, orderStatuses, orderTone, type Book, type BookFormat, type OrderStatus } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Tab = "catalogue" | "orders" | "labels";

export default function AdminBooks() {
  const { books, bookOrders, saveBook, deleteBook, setOrderStatus, toast } = useStore();
  const { t, n } = useT();
  const origin = useOrigin();
  const [tab, setTab] = useState<Tab>("catalogue");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<DeptId | "all">("all");
  const [editing, setEditing] = useState<Book | "new" | null>(null);
  const [qrFor, setQrFor] = useState<Book | null>(null);
  const [orderFilter, setOrderFilter] = useState<OrderStatus | "open" | "all">("open");
  const [picked, setPicked] = useState<string[]>([]);
  const [copies, setCopies] = useState(1);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deep link from the order page
    if (p === "orders" || p === "labels") setTab(p);
  }, []);

  const tk = (v: number) => `৳${n(v.toLocaleString("en-IN"))}`;
  const rows = books.filter((b) => (dept === "all" || b.department === dept) && (b.title + b.author + b.sku + b.isbn).toLowerCase().includes(q.toLowerCase()));
  const physical = books.filter((b) => !isDigital(b));
  const low = physical.filter((b) => b.status === "published" && b.stock <= LOW_STOCK);
  const open = bookOrders.filter((o) => !["completed", "cancelled"].includes(o.status));
  const month = new Date().toISOString().slice(0, 7);
  const revenue = bookOrders.filter((o) => o.status !== "cancelled" && o.status !== "pending" && o.at.startsWith(month)).reduce((s, o) => s + o.total, 0);
  const orders = bookOrders.filter((o) => (orderFilter === "all" ? true : orderFilter === "open" ? !["completed", "cancelled"].includes(o.status) : o.status === orderFilter));
  const labelBooks = books.filter((b) => picked.includes(b.id));

  const stock = (b: Book, delta: number) => saveBook({ ...b, stock: Math.max(0, b.stock + delta) });

  return (
    <>
      <PageHeader
        title="Book stall"
        sub="Books sold at their own price, outside the subscription. Manage titles, stock, orders and the QR codes printed on every copy."
        actions={
          <>
            <Link href="/books/scan" className="btn btn-glass btn-sm">
              <ScanLine size={15} /> {t("Scan at the counter")}
            </Link>
            <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}>
              <Plus size={15} /> {t("Add book")}
            </button>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Titles on sale" value={n(books.filter((b) => b.status === "published").length)} foot={`${n(books.filter((b) => b.status === "draft").length)} ${t("drafts")}`} />
        <Stat label="Copies in stock" value={n(physical.reduce((s, b) => s + b.stock, 0).toLocaleString("en-IN"))} foot={`${n(low.length)} ${t("titles running low")}`} />
        <Stat label="Orders to fulfil" value={n(open.length)} foot={`${n(bookOrders.filter((o) => o.status === "ready").length)} ${t("ready to collect")}`} />
        <Stat label="Book sales this month" value={tk(revenue)} foot="Paid orders, excluding cancellations" />
      </div>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "catalogue", label: `${t("Catalogue and stock")} (${n(books.length)})` },
          { id: "orders", label: `${t("Orders")} (${n(open.length)})` },
          { id: "labels", label: t("QR labels") },
        ]}
      />

      {tab === "catalogue" && (
        <>
          {low.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber/25 bg-amber/[0.06] px-4 py-3 text-sm">
              <span className="font-semibold">{t("Running low")}:</span>
              {low.map((b) => (
                <button key={b.id} className="rounded-full border border-amber/30 bg-white px-2.5 py-0.5 text-xs hover:border-amber" onClick={() => setEditing(b)}>
                  {b.title} <span className="tnum text-amber">({n(b.stock)})</span>
                </button>
              ))}
            </div>
          )}
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={dept}
              onChange={setDept}
              tabs={[{ id: "all" as const, label: t("All") }, ...departments.map((d) => ({ id: d.id, label: `${d.name} (${books.filter((b) => b.department === d.id).length})` }))]}
            />
            <label className="relative sm:w-64">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input className="field !h-9 pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Title, author, SKU, ISBN")} aria-label={t("Search books")} />
            </label>
          </div>
          <div className="glass overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("Book")}</th>
                  <th>SKU</th>
                  <th>{t("Format")}</th>
                  <th className="text-right">{t("Price")}</th>
                  <th>{t("Stock")}</th>
                  <th className="text-right">{t("Sold")}</th>
                  <th>{t("On sale")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <BookCover b={b} size="sm" className="w-9 shrink-0" />
                        <span className="min-w-0">
                          <span className="block max-w-[260px] truncate font-medium">{b.title}</span>
                          <span className="block text-xs text-faint">
                            {b.author}, {getDepartment(b.department)!.name}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="tnum whitespace-nowrap text-muted">{b.sku}</td>
                    <td className="whitespace-nowrap text-muted">{t(b.format)}</td>
                    <td className="tnum whitespace-nowrap text-right">{tk(b.price)}</td>
                    <td>
                      {isDigital(b) ? (
                        <span className="text-xs text-faint">{t("Digital")}</span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <button className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-muted hover:text-text" onClick={() => stock(b, -1)} aria-label={`${t("Remove a copy")}: ${b.title}`}>
                            <Minus size={12} />
                          </button>
                          <span className={cx("tnum w-9 text-center font-semibold", b.stock === 0 ? "text-rose" : b.stock <= LOW_STOCK && "text-amber")}>{n(b.stock)}</span>
                          <button className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-muted hover:text-text" onClick={() => stock(b, 1)} aria-label={`${t("Add a copy")}: ${b.title}`}>
                            <Plus size={12} />
                          </button>
                        </span>
                      )}
                    </td>
                    <td className="tnum text-right text-muted">{n(b.sold.toLocaleString("en-IN"))}</td>
                    <td>
                      <Switch
                        on={b.status === "published"}
                        label={`${t("On sale")}: ${b.title}`}
                        onChange={(v) => {
                          saveBook({ ...b, status: v ? "published" : "draft" });
                          toast(v ? `${b.title} ${t("is on sale")}` : `${b.title} ${t("hidden from the stall")}`, v ? "ok" : "warn");
                        }}
                      />
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <button className="btn btn-ghost btn-sm !px-2" onClick={() => setQrFor(b)} aria-label={`QR: ${b.title}`} title={t("QR code")}>
                        <QrCode size={15} />
                      </button>
                      <button className="btn btn-ghost btn-sm !px-2" onClick={() => setEditing(b)} aria-label={`${t("Edit")}: ${b.title}`}>
                        <Pencil size={15} />
                      </button>
                      <button
                        className="btn btn-ghost btn-sm !px-2 hover:!text-rose"
                        onClick={() => {
                          if (!confirm(`${t("Delete")} "${b.title}"?`)) return;
                          deleteBook(b.id);
                          toast(`${t("Deleted")} ${b.title}`, "warn");
                        }}
                        aria-label={`${t("Delete")}: ${b.title}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "orders" && (
        <>
          <Tabs
            className="mb-3"
            value={orderFilter}
            onChange={setOrderFilter}
            tabs={[
              { id: "open" as const, label: t("To fulfil") },
              { id: "all" as const, label: t("All") },
              ...orderStatuses.map((s) => ({ id: s, label: t(s[0].toUpperCase() + s.slice(1)) })),
            ]}
          />
          <div className="glass overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("Order")}</th>
                  <th>{t("Customer")}</th>
                  <th>{t("Books")}</th>
                  <th className="text-right">{t("Total")}</th>
                  <th>{t("Delivery")}</th>
                  <th>{t("Payment")}</th>
                  <th>{t("Status")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-muted">
                      {t("No orders here.")}
                    </td>
                  </tr>
                )}
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <span className="tnum block font-medium">{o.id}</span>
                      <span className="block whitespace-nowrap text-xs text-faint">{fmtDateTime(o.at)}</span>
                    </td>
                    <td>
                      <span className="block whitespace-nowrap">{o.customer}</span>
                      <span className="tnum block text-xs text-faint">{o.phone}</span>
                    </td>
                    <td className="text-muted">
                      {o.items.map((i) => (
                        <span key={i.bookId} className="block max-w-[220px] truncate text-xs">
                          {n(i.qty)} × {books.find((b) => b.id === i.bookId)?.title ?? i.bookId}
                        </span>
                      ))}
                    </td>
                    <td className="tnum whitespace-nowrap text-right font-medium">{tk(o.total)}</td>
                    <td className="whitespace-nowrap text-muted">
                      {o.delivery === "pickup" ? t("Stall pickup") : t("Courier")}
                      {o.address && <span className="block max-w-[180px] truncate text-xs text-faint">{o.address}</span>}
                    </td>
                    <td className="whitespace-nowrap text-muted">{t(o.payment)}</td>
                    <td>
                      <span className="flex items-center gap-2">
                        <Badge tone={orderTone[o.status]} dot>
                          {t(o.status[0].toUpperCase() + o.status.slice(1))}
                        </Badge>
                        <select
                          className="field !h-8 !w-32 !text-xs"
                          value={o.status}
                          aria-label={`${t("Status")}: ${o.id}`}
                          onChange={(e) => {
                            setOrderStatus(o.id, e.target.value as OrderStatus);
                            toast(`${o.id} → ${t(e.target.value[0].toUpperCase() + e.target.value.slice(1))}`);
                          }}
                        >
                          {orderStatuses.map((s) => (
                            <option key={s} value={s}>
                              {t(s[0].toUpperCase() + s.slice(1))}
                            </option>
                          ))}
                        </select>
                      </span>
                    </td>
                    <td className="text-right">
                      <Link href={orderPath(o.id)} className="btn btn-ghost btn-sm !px-2" aria-label={`${t("Open")} ${o.id}`}>
                        <ExternalLink size={15} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "labels" && (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <aside className="glass no-print h-fit p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">{t("Books to label")}</p>
              <button className="text-xs font-semibold text-accent-ink hover:underline" onClick={() => setPicked(picked.length ? [] : books.filter((b) => !isDigital(b)).map((b) => b.id))}>
                {picked.length ? t("Clear") : t("Select all printed")}
              </button>
            </div>
            <ul className="thin-scroll mt-3 max-h-[420px] space-y-1 overflow-y-auto">
              {books.map((b) => (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-tint/[0.03]">
                    <input type="checkbox" className="accent-[var(--accent)]" checked={picked.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id))} />
                    <span className="min-w-0 flex-1 truncate">{b.title}</span>
                    <span className="tnum text-xs text-faint">{n(b.stock)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="mt-4 block">
              <span className="label">{t("Copies of each label")}</span>
              <input type="number" min={1} max={50} className="field" value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(50, +e.target.value || 1)))} />
            </label>
            <button className="btn btn-primary mt-4 w-full" disabled={!labelBooks.length} onClick={() => window.print()}>
              <Printer size={15} /> {t("Print labels")} ({n(labelBooks.length * copies)})
            </button>
            <p className="mt-2 text-xs text-faint">{t("Prints on A4. Stick one inside the cover of each copy and one on the shelf edge.")}</p>
          </aside>
          <div className="glass min-h-[300px] p-4 sm:p-6">
            {labelBooks.length === 0 ? (
              <p className="flex h-full min-h-[260px] items-center justify-center text-center text-sm text-muted">{t("Pick books on the left to preview their labels.")}</p>
            ) : (
              <div className="print-area grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 print:grid-cols-4">
                {labelBooks.flatMap((b) =>
                  Array.from({ length: copies }, (_, i) => (
                    <div key={`${b.id}-${i}`} className="break-inside-avoid rounded-xl border border-dashed border-line bg-white p-3 text-center">
                      <QR value={origin + bookPath(b)} label={b.title} className="mx-auto w-full max-w-[120px]" />
                      <p className="mt-2 line-clamp-2 text-[0.7rem] font-semibold leading-tight">{b.title}</p>
                      <p className="tnum mt-1 text-[0.66rem] text-muted">
                        {b.sku} · ৳{b.price.toLocaleString("en-IN")}
                      </p>
                      <p className="text-[0.6rem] text-faint">{b.shelf}</p>
                    </div>
                  )),
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* QR for one book */}
      <Modal open={!!qrFor} onClose={() => setQrFor(null)} title={t("QR code")}>
        {qrFor && (
          <div className="text-center">
            <QR value={origin + bookPath(qrFor)} label={qrFor.title} className="mx-auto w-56 rounded-xl border border-line p-2" />
            <p className="mt-4 font-semibold">{qrFor.title}</p>
            <p className="tnum mt-1 text-xs text-muted">
              {qrFor.sku} · {qrFor.shelf}
            </p>
            <p className="mt-3 break-all rounded-lg bg-tint/[0.04] px-3 py-2 text-left text-xs text-muted">{origin + bookPath(qrFor)}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                className="btn btn-glass btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(origin + bookPath(qrFor));
                  toast(t("Link copied"));
                }}
              >
                <Copy size={14} /> {t("Copy link")}
              </button>
              <button className="btn btn-glass btn-sm" onClick={() => downloadQR(origin + bookPath(qrFor), qrFor.id, "png")}>
                <Download size={14} /> PNG
              </button>
              <button className="btn btn-glass btn-sm" onClick={() => downloadQR(origin + bookPath(qrFor), qrFor.id, "svg")}>
                <Download size={14} /> SVG
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setPicked([qrFor.id]);
                  setQrFor(null);
                  setTab("labels");
                }}
              >
                <Printer size={14} /> {t("Print labels")}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {editing && (
        <BookForm
          book={editing === "new" ? null : editing}
          nextSku={`AIA-BK-${String(books.reduce((m, b) => Math.max(m, +b.sku.replace(/\D/g, "") || 0), 0) + 1).padStart(3, "0")}`}
          taken={books.map((b) => b.id)}
          onClose={() => setEditing(null)}
          onSave={(b, isNew) => {
            saveBook(b);
            setEditing(null);
            toast(isNew ? `${t("Added")} ${b.title}` : `${t("Saved")} ${b.title}`);
          }}
        />
      )}
    </>
  );
}

/* ---------- add / edit form ---------- */
function BookForm({ book, nextSku, taken, onClose, onSave }: { book: Book | null; nextSku: string; taken: string[]; onClose: () => void; onSave: (b: Book, isNew: boolean) => void }) {
  const { t } = useT();
  const { toast } = useStore();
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
  const set = <K extends keyof Book>(k: K, v: Book[K]) => setB((x) => ({ ...x, [k]: v }));
  const cats = getDepartment(b.department)!.categories;
  const deptCourses = useMemo(() => courses.filter((c) => c.department === b.department), [b.department]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (b.title.trim().length < 3) return toast(t("Give the book a title."), "warn");
    if (!b.author.trim()) return toast(t("Add the author."), "warn");
    if (b.price <= 0) return toast(t("Set a price."), "warn");
    let id = b.id;
    if (!book) {
      const base = b.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "book";
      id = base;
      for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
    }
    onSave(
      {
        ...b,
        id,
        titleBn: b.titleBn || b.title,
        mrp: Math.max(b.mrp, b.price),
        stock: isDigital(b) ? 0 : b.stock,
        shelf: isDigital(b) ? "Digital" : b.shelf,
        hue: book ? b.hue : (getDepartment(b.department)!.hue + Math.floor(Math.random() * 50) - 25 + 360) % 360,
        contents: contents.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      !book,
    );
  };

  const num = (k: "price" | "mrp" | "stock" | "pages" | "year") => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Math.max(0, +e.target.value || 0));

  return (
    <Modal open onClose={onClose} title={book ? t("Edit book") : t("Add book")} wide>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label">{t("Title (English)")}</span>
          <input className="field" value={b.title} onChange={(e) => set("title", e.target.value)} autoFocus />
        </label>
        <label className="sm:col-span-2">
          <span className="label">{t("Title (Bangla)")}</span>
          <input className="field" lang="bn" value={b.titleBn} onChange={(e) => set("titleBn", e.target.value)} />
        </label>
        <label>
          <span className="label">{t("Author")}</span>
          <input className="field" value={b.author} onChange={(e) => set("author", e.target.value)} />
        </label>
        <label>
          <span className="label">{t("Publisher")}</span>
          <input className="field" value={b.publisher} onChange={(e) => set("publisher", e.target.value)} />
        </label>
        <label>
          <span className="label">{t("Department")}</span>
          <select
            className="field"
            value={b.department}
            onChange={(e) => {
              const d = e.target.value as DeptId;
              setB((x) => ({ ...x, department: d, category: getDepartment(d)!.categories[0], course: undefined }));
            }}
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("Category")}</span>
          <select className="field" value={b.category} onChange={(e) => set("category", e.target.value)}>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("Format")}</span>
          <select className="field" value={b.format} onChange={(e) => set("format", e.target.value as BookFormat)}>
            {bookFormats.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("Language")}</span>
          <select className="field" value={b.language} onChange={(e) => set("language", e.target.value as CourseLanguage)}>
            {courseLanguages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-4 sm:col-span-2 sm:grid-cols-4">
          <label>
            <span className="label">{t("Price")} (৳)</span>
            <input type="number" min={0} className="field" value={b.price} onChange={num("price")} />
          </label>
          <label>
            <span className="label">{t("Cover price")} (৳)</span>
            <input type="number" min={0} className="field" value={b.mrp} onChange={num("mrp")} />
          </label>
          <label>
            <span className="label">{t("Stock")}</span>
            <input type="number" min={0} className="field" value={isDigital(b) ? 0 : b.stock} onChange={num("stock")} disabled={isDigital(b)} />
          </label>
          <label>
            <span className="label">{t("Pages")}</span>
            <input type="number" min={0} className="field" value={b.pages} onChange={num("pages")} />
          </label>
        </div>
        <label>
          <span className="label">ISBN</span>
          <input className="field tnum" value={b.isbn} onChange={(e) => set("isbn", e.target.value)} placeholder="978-984-..." />
        </label>
        <label>
          <span className="label">SKU</span>
          <input className="field tnum" value={b.sku} onChange={(e) => set("sku", e.target.value)} />
        </label>
        <label>
          <span className="label">{t("Edition")}</span>
          <input className="field" value={b.edition} onChange={(e) => set("edition", e.target.value)} />
        </label>
        <label>
          <span className="label">{t("Shelf at the stall")}</span>
          <input className="field" value={isDigital(b) ? "Digital" : b.shelf} onChange={(e) => set("shelf", e.target.value)} disabled={isDigital(b)} />
        </label>
        <label className="sm:col-span-2">
          <span className="label">{t("Goes with course (optional)")}</span>
          <select className="field" value={b.course ?? ""} onChange={(e) => set("course", e.target.value || undefined)}>
            <option value="">{t("None")}</option>
            {deptCourses.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className="label">{t("Summary")}</span>
          <textarea className="field min-h-20 py-2.5" value={b.summary} onChange={(e) => set("summary", e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="label">{t("Contents, one chapter per line")}</span>
          <textarea className="field min-h-28 py-2.5" value={contents} onChange={(e) => setContents(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
          <span className="flex items-center gap-3 text-sm">
            <Switch on={b.status === "published"} onChange={(v) => set("status", v ? "published" : "draft")} label={t("On sale")} /> {t("On sale")}
          </span>
          <span className="flex items-center gap-3 text-sm">
            <Switch on={!!b.featured} onChange={(v) => set("featured", v)} label={t("Faculty pick")} /> {t("Faculty pick")}
          </span>
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4 sm:col-span-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="btn btn-primary">{book ? t("Save changes") : t("Add book")}</button>
        </div>
      </form>
    </Modal>
  );
}
