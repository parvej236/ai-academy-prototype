"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookCopy, BookOpen, Copy, Download, ExternalLink, Minus, PackageCheck, Pencil, Plus, Printer, QrCode, ScanLine, Trash2, Wallet } from "lucide-react";
import { BookCover, QR, bookPath, downloadQR, orderPath, useOrigin } from "@/components/books";
import { Badge, Modal, PageHeader, Switch, cx } from "@/components/ui";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { fmtDateTime, getDepartment } from "@/lib/data";
import { LOW_STOCK, bookFormats, isDigital, orderStatuses, orderTone, type Book, type BookOrder, type OrderStatus } from "@/lib/books";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { useDepartments } from "@/lib/departments";

export type BooksTab = "catalogue" | "orders" | "labels";
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const heads: Record<BooksTab, [string, string]> = {
  catalogue: ["Books and stock", "Books sold at their own price, outside the subscription. Add titles, put them on sale and keep stock up to date."],
  orders: ["Book orders", "Orders from the stall, oldest open first. Move each one along as you pack, hand over or deliver it."],
  labels: ["QR labels", "Print the QR code stuck on every copy. Scanning it opens the book's page, so it can be bought at the counter."],
};

/* The book stall admin. Each tab is its own page in the sidebar's Book stall menu. */
export function AdminBooks({ tab }: { tab: BooksTab }) {
  const { departments } = useDepartments();
  const { books, bookOrders, saveBook, deleteBook, setOrderStatus, toast } = useStore();
  const { t, n } = useT();
  const origin = useOrigin();
  const router = useRouter();
  // catalogue filters
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [format, setFormat] = useState("");
  const [stockF, setStockF] = useState("");
  // order filters
  const [oq, setOq] = useState("");
  const [orderF, setOrderF] = useState("open");
  const [deliveryF, setDeliveryF] = useState("");
  // labels
  const [picked, setPicked] = useState<string[]>([]);
  const [copies, setCopies] = useState(1);
  const [qrFor, setQrFor] = useState<Book | null>(null);
  const [toDelete, setToDelete] = useState<Book | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("book");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- "Print labels" from a book's QR code
    if (tab === "labels" && id) setPicked([id]);
  }, [tab]);

  const tk = (v: number) => `৳${n(v.toLocaleString("en-IN"))}`;
  const physical = books.filter((b) => !isDigital(b));
  const low = physical.filter((b) => b.status === "published" && b.stock <= LOW_STOCK);
  const open = bookOrders.filter((o) => !["completed", "cancelled"].includes(o.status));
  const month = new Date().toISOString().slice(0, 7);
  const revenue = bookOrders.filter((o) => o.status !== "cancelled" && o.status !== "pending" && o.at.startsWith(month)).reduce((s, o) => s + o.total, 0);

  const rows = books.filter((b) => {
    const s = q.trim().toLowerCase();
    const stockOk = !stockF || (stockF === "low" ? !isDigital(b) && b.stock > 0 && b.stock <= LOW_STOCK : stockF === "out" ? !isDigital(b) && b.stock === 0 : stockF === "hidden" ? b.status !== "published" : b.status === "published");
    return (!s || `${b.title} ${b.author} ${b.sku} ${b.isbn}`.toLowerCase().includes(s)) && (!dept || b.department === dept) && (!format || b.format === format) && stockOk;
  });
  const catPage = usePaging(rows);

  const orders = bookOrders.filter((o) => {
    const s = oq.trim().toLowerCase();
    return (
      (!s || `${o.id} ${o.customer} ${o.phone}`.toLowerCase().includes(s)) &&
      (orderF === "all" || (orderF === "open" ? !["completed", "cancelled"].includes(o.status) : o.status === orderF)) &&
      (!deliveryF || o.delivery === deliveryF)
    );
  });
  const orderPage = usePaging(orders);
  const labelBooks = books.filter((b) => picked.includes(b.id));

  const stock = (b: Book, delta: number) => saveBook({ ...b, stock: Math.max(0, b.stock + delta) });
  const onSale = (b: Book, v: boolean) => {
    saveBook({ ...b, status: v ? "published" : "draft" });
    toast(v ? `${b.title} ${t("is on sale")}` : `${b.title} ${t("hidden from the stall")}`, v ? "ok" : "warn");
  };
  const changeStatus = (o: BookOrder, s: string) => {
    setOrderStatus(o.id, s as OrderStatus);
    toast(`${o.id} → ${t(cap(s))}`);
  };
  const bookTitle = (id: string) => books.find((b) => b.id === id)?.title ?? id;

  const stepper = (b: Book) =>
    isDigital(b) ? (
      <span className="text-xs text-faint">{t("Digital")}</span>
    ) : (
      <span className="inline-flex items-center rounded-lg border border-line bg-surface">
        <button className="flex h-8 w-8 items-center justify-center text-muted hover:text-text" onClick={() => stock(b, -1)} aria-label={`${t("Remove a copy")}: ${b.title}`}>
          <Minus size={13} />
        </button>
        <span className={cx("tnum w-9 border-x border-line text-center text-sm font-semibold leading-8", b.stock === 0 ? "text-rose" : b.stock <= LOW_STOCK && "text-amber")}>{n(b.stock)}</span>
        <button className="flex h-8 w-8 items-center justify-center text-muted hover:text-text" onClick={() => stock(b, 1)} aria-label={`${t("Add a copy")}: ${b.title}`}>
          <Plus size={13} />
        </button>
      </span>
    );
  const statusSelect = (o: BookOrder, wide?: boolean) => (
    <select className={wide ? "field !h-10 w-full !rounded-lg !text-sm" : "field !h-8 !w-32 !rounded-lg !text-xs"} value={o.status} aria-label={`${t("Status")}: ${o.id}`} onChange={(e) => changeStatus(o, e.target.value)}>
      {orderStatuses.map((s) => (
        <option key={s} value={s}>
          {t(cap(s))}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        title={heads[tab][0]}
        sub={heads[tab][1]}
        actions={
          <>
            <Link href="/books/scan" className="btn btn-glass !h-9 !gap-1.5 !rounded-lg !px-3 !text-[0.84rem]">
              <ScanLine size={15} /> {t("Scan at the counter")}
            </Link>
            <Link href="/admin/books/new" className={headerBtn}>
              <Plus size={16} strokeWidth={2.4} /> {t("Add book")}
            </Link>
          </>
        }
      />

      <StatStrip
        items={[
          { label: "Titles on sale", value: n(books.filter((b) => b.status === "published").length), icon: BookOpen, note: `${n(books.filter((b) => b.status === "draft").length)} ${t("drafts")}`, tone: "amber" },
          { label: "Copies in stock", value: n(physical.reduce((s, b) => s + b.stock, 0).toLocaleString("en-IN")), icon: BookCopy, note: low.length ? `${n(low.length)} ${t("low")}` : "", tone: "amber" },
          { label: "Orders to fulfil", value: n(open.length), icon: PackageCheck, note: `${n(bookOrders.filter((o) => o.status === "ready").length)} ${t("ready")}` },
          { label: "Sales this month", value: tk(revenue), icon: Wallet },
        ]}
      />


      {tab === "catalogue" && (
        <>
          {low.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 border border-amber/25 bg-amber/[0.06] px-4 py-2.5 text-sm">
              <span className="font-semibold">{t("Running low")}:</span>
              {low.map((b) => (
                <Link key={b.id} href={`/admin/books/${b.id}`} className="rounded-md border border-amber/30 bg-surface px-2 py-0.5 text-xs hover:border-amber">
                  {b.title} <span className="tnum text-amber">({n(b.stock)})</span>
                </Link>
              ))}
            </div>
          )}
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(3,1fr)]">
            <SearchField label="Search books" placeholder="Title, author, SKU, ISBN" value={q} onChange={(v) => (setQ(v), catPage.reset())} />
            <FilterSelect any="Any department" value={dept} onChange={(v) => (setDept(v), catPage.reset())} options={departments.map((d) => [d.id, d.name] as const)} />
            <FilterSelect any="Any format" value={format} onChange={(v) => (setFormat(v), catPage.reset())} options={bookFormats.map((f) => [f, f] as const)} />
            <FilterSelect
              any="Any stock"
              value={stockF}
              onChange={(v) => (setStockF(v), catPage.reset())}
              options={[["sale", "On sale"], ["hidden", "Hidden"], ["low", "Running low"], ["out", "Out of stock"]]}
            />
          </FilterBar>

          <ListPanel>
            <MobileList isEmpty={rows.length === 0} empty="No books match those filters.">
              {catPage.rows.map((b) => (
                <li key={b.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <BookCover b={b} size="sm" className="w-11 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">{b.title}</p>
                      <p className="mt-0.5 text-xs text-faint">
                        {b.author} · {t(b.format)} · {b.sku}
                      </p>
                      <p className="tnum mt-1 text-sm">
                        <span className="font-semibold">{tk(b.price)}</span>
                        <span className="text-muted">
                          {" "}
                          · {n(b.sold.toLocaleString("en-IN"))} {t("sold")}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    {stepper(b)}
                    <span className="flex items-center gap-2 text-sm text-muted">
                      {t("On sale")}
                      <Switch on={b.status === "published"} label={`${t("On sale")}: ${b.title}`} onChange={(v) => onSale(b, v)} />
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <CardAction icon={QrCode} label="QR" onClick={() => setQrFor(b)} srLabel={`QR: ${b.title}`} />
                    <CardAction icon={Pencil} label="Edit" href={`/admin/books/${b.id}`} />
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setToDelete(b)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Book")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">SKU</th>
                  <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Price")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Stock")}</th>
                  <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Sold")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("On sale")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {catPage.rows.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <span className="flex items-center gap-3">
                        <BookCover b={b} size="sm" className="w-9 shrink-0" />
                        <span className="min-w-0">
                          <span className="block max-w-[240px] truncate font-medium">{b.title}</span>
                          <span className="block text-xs text-faint">
                            {b.author} · {t(b.format)} · {getDepartment(b.department)?.name}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="tnum whitespace-nowrap !pl-6 text-muted">{b.sku}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-right">{tk(b.price)}</td>
                    <td className="whitespace-nowrap !pl-6">{stepper(b)}</td>
                    <td className="tnum whitespace-nowrap !pl-6 text-right text-muted">{n(b.sold.toLocaleString("en-IN"))}</td>
                    <td className="!pl-6">
                      <Switch on={b.status === "published"} label={`${t("On sale")}: ${b.title}`} onChange={(v) => onSale(b, v)} />
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={QrCode} label="QR code" srLabel={`QR: ${b.title}`} onClick={() => setQrFor(b)} iconOnly />
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")}: ${b.title}`} href={`/admin/books/${b.id}`} />
                        <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")}: ${b.title}`} danger onClick={() => setToDelete(b)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow cols={7} text="No books match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...catPage.pager} none="No books" />
          </ListPanel>
        </>
      )}

      {tab === "orders" && (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search orders" placeholder="Order number, customer or phone" value={oq} onChange={(v) => (setOq(v), orderPage.reset())} />
            <FilterSelect any="" value={orderF} onChange={(v) => (setOrderF(v), orderPage.reset())} options={[["open", "To fulfil"], ["all", "All orders"], ...orderStatuses.map((s) => [s, cap(s)] as const)]} />
            <FilterSelect any="Any delivery" value={deliveryF} onChange={(v) => (setDeliveryF(v), orderPage.reset())} options={[["pickup", "Stall pickup"], ["courier", "Courier"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={orders.length === 0} empty="No orders here.">
              {orderPage.rows.map((o) => (
                <li key={o.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="tnum font-semibold">{o.id}</p>
                      <p className="text-sm text-muted">
                        {o.customer} · <span className="tnum">{o.phone}</span>
                      </p>
                    </div>
                    <span className="tnum font-semibold">{tk(o.total)}</span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-xs text-muted">
                    {o.items.map((i) => (
                      <li key={i.bookId} className="truncate">
                        {n(i.qty)} × {bookTitle(i.bookId)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-faint">
                    {o.delivery === "pickup" ? t("Stall pickup") : t("Courier")} · {t(o.payment)} · {fmtDateTime(o.at)}
                  </p>
                  <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                    {statusSelect(o, true)}
                    <Link href={orderPath(o.id)} className="btn btn-glass !h-10 !rounded-lg !px-3" aria-label={`${t("Open")} ${o.id}`}>
                      <ExternalLink size={15} />
                    </Link>
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th className="w-px whitespace-nowrap">{t("Order")}</th>
                  <th className="!pl-6">{t("Customer")}</th>
                  <th className="!pl-6">{t("Books")}</th>
                  <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Total")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Delivery")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Status")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {orderPage.rows.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap">
                      <span className="tnum block font-medium">{o.id}</span>
                      <span className="block text-xs text-faint">{fmtDateTime(o.at)}</span>
                    </td>
                    <td className="!pl-6">
                      <span className="block whitespace-nowrap">{o.customer}</span>
                      <span className="tnum block text-xs text-faint">{o.phone}</span>
                    </td>
                    <td className="!pl-6 text-muted">
                      {o.items.map((i) => (
                        <span key={i.bookId} className="block max-w-[220px] truncate text-xs">
                          {n(i.qty)} × {bookTitle(i.bookId)}
                        </span>
                      ))}
                    </td>
                    <td className="tnum whitespace-nowrap !pl-6 text-right font-medium">{tk(o.total)}</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">
                      {o.delivery === "pickup" ? t("Stall pickup") : t("Courier")}
                      <span className="block text-xs text-faint">{t(o.payment)}</span>
                    </td>
                    <td className="whitespace-nowrap !pl-6">
                      <span className="flex items-center gap-2">
                        <Badge tone={orderTone[o.status]} dot>
                          {t(cap(o.status))}
                        </Badge>
                        {statusSelect(o)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <RowAction icon={ExternalLink} label="Open" srLabel={`${t("Open")} ${o.id}`} href={orderPath(o.id)} />
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && <EmptyRow cols={7} text="No orders here." />}
              </tbody>
            </TableBox>
            <Pager {...orderPage.pager} none="No orders" />
          </ListPanel>
        </>
      )}

      {tab === "labels" && (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <aside className="no-print h-fit border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-semibold">{t("Books to label")}</p>
              <button className="text-xs font-semibold text-accent-ink hover:underline" onClick={() => setPicked(picked.length ? [] : physical.map((b) => b.id))}>
                {picked.length ? t("Clear") : t("Select all printed")}
              </button>
            </div>
            <ul className="thin-scroll max-h-[420px] divide-y divide-line overflow-y-auto">
              {books.map((b) => (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-4 py-2 text-sm hover:bg-tint/[0.03]">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={picked.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id))} />
                    <span className="min-w-0 flex-1 truncate">{b.title}</span>
                    <span className="tnum text-xs text-faint">{n(b.stock)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="border-t border-line p-4">
              <label className="block">
                <span className="mb-1.5 block text-[0.8rem] font-medium">{t("Copies of each label")}</span>
                <input type="number" min={1} max={50} className="field !h-10 !rounded-lg !bg-surface" value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(50, +e.target.value || 1)))} />
              </label>
              <button className="btn btn-primary mt-3 w-full !rounded-lg" disabled={!labelBooks.length} onClick={() => window.print()}>
                <Printer size={15} /> {t("Print labels")} ({n(labelBooks.length * copies)})
              </button>
              <p className="mt-2 text-xs text-faint">{t("Prints on A4. Stick one inside the cover of each copy and one on the shelf edge.")}</p>
            </div>
          </aside>
          <div className="min-h-[300px] border border-line bg-surface p-4 sm:p-6">
            {labelBooks.length === 0 ? (
              <p className="flex h-full min-h-[260px] items-center justify-center text-center text-sm text-muted">{t("Pick books on the left to preview their labels.")}</p>
            ) : (
              <div className="print-area grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 print:grid-cols-4">
                {labelBooks.flatMap((b) =>
                  Array.from({ length: copies }, (_, i) => (
                    <div key={`${b.id}-${i}`} className="break-inside-avoid rounded-md border border-dashed border-line bg-surface p-3 text-center">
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
            <QR value={origin + bookPath(qrFor)} label={qrFor.title} className="mx-auto w-56 rounded-lg border border-line p-2" />
            <p className="mt-4 font-semibold">{qrFor.title}</p>
            <p className="tnum mt-1 text-xs text-muted">
              {qrFor.sku} · {qrFor.shelf}
            </p>
            <p className="mt-3 break-all rounded-lg border border-line bg-surface-2 px-3 py-2 text-left text-xs text-muted">{origin + bookPath(qrFor)}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                className="btn btn-glass btn-sm !rounded-lg"
                onClick={() => {
                  navigator.clipboard?.writeText(origin + bookPath(qrFor));
                  toast(t("Link copied"));
                }}
              >
                <Copy size={14} /> {t("Copy link")}
              </button>
              <button className="btn btn-glass btn-sm !rounded-lg" onClick={() => downloadQR(origin + bookPath(qrFor), qrFor.id, "png")}>
                <Download size={14} /> PNG
              </button>
              <button className="btn btn-glass btn-sm !rounded-lg" onClick={() => downloadQR(origin + bookPath(qrFor), qrFor.id, "svg")}>
                <Download size={14} /> SVG
              </button>
              <button
                className="btn btn-primary btn-sm !rounded-lg"
                onClick={() => {
                  setQrFor(null);
                  router.push(`/admin/books/labels?book=${encodeURIComponent(qrFor.id)}`);
                }}
              >
                <Printer size={14} /> {t("Print labels")}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={t("Delete this book?")}>
        {toDelete && (
          <div>
            <div className="flex items-center gap-3">
              <BookCover b={toDelete} size="sm" className="w-10 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">{toDelete.title}</p>
                <p className="tnum text-sm text-muted">
                  {toDelete.sku} · {toDelete.author}
                </p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">{t("It's removed from the stall and from any carts. Past orders keep their record. This can't be undone.")}</p>
            <ConfirmButtons
              confirm="Delete book"
              icon={Trash2}
              onCancel={() => setToDelete(null)}
              onConfirm={() => {
                deleteBook(toDelete.id);
                toast(`${t("Deleted")} ${toDelete.title}`, "warn");
                setToDelete(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
