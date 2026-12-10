"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { BookFormPage } from "@/components/admin-book-form";
import { Empty } from "@/components/ui";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export default function EditBook() {
  const { id } = useParams<{ id: string }>();
  const { books, ready } = useStore();
  const { t } = useT();
  if (!ready) return <p className="py-16 text-center text-sm text-muted">{t("Loading…")}</p>;
  const book = books.find((b) => b.id === id);
  if (!book) {
    return (
      <div className="max-w-3xl rounded-lg border border-line bg-surface">
        <Empty title="Book not found" body="It may have been deleted, or the link is wrong." action={<Link href="/admin/books" className="btn btn-glass !rounded-lg">{t("All books")}</Link>} />
      </div>
    );
  }
  // key: start a fresh form if the book changes
  return <BookFormPage key={book.id} book={book} />;
}
