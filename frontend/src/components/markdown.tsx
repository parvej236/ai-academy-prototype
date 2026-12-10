"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
} from "lucide-react";
import { cx } from "@/components/ui";
import { useT } from "@/lib/i18n";

/* ---------- a small, safe Markdown renderer (React elements, no HTML) ---------- */

function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  // order matters: code, links, bold, italic, [Verify: ...] notes
  const re =
    /(`[^`]+`)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[Verify:[^\]]*\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1])
      out.push(
        <code
          key={k}
          className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[0.85em]"
        >
          {m[1].slice(1, -1)}
        </code>,
      );
    else if (m[2])
      out.push(
        <a
          key={k}
          href={m[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent-ink underline"
        >
          {m[2]}
        </a>,
      );
    else if (m[4])
      out.push(<strong key={k}>{inline(m[4].slice(2, -2), i)}</strong>);
    else if (m[5]) out.push(<em key={k}>{inline(m[5].slice(1, -1), i)}</em>);
    else if (m[6])
      out.push(
        <mark
          key={k}
          className="rounded bg-amber/20 px-1 text-[0.9em] text-text"
        >
          {m[6]}
        </mark>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function MarkdownView({
  text,
  className,
  hideNotes,
}: {
  text: string;
  className?: string;
  /* drop the authors' [Verify: ...] reminders (for learners) */
  hideNotes?: boolean;
}) {
  const src = hideNotes ? text.replace(/\s*\[Verify:[^\]]*\]/g, "") : text;
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = blocks.length;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++)
        body.push(lines[i]);
      i++;
      blocks.push(
        <pre
          key={k}
          className="overflow-x-auto rounded-lg bg-surface-3 p-3 font-mono text-[0.82rem]"
        >
          {body.join("\n")}
        </pre>,
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const cls = [
        "text-xl font-semibold",
        "text-lg font-semibold",
        "text-base font-semibold",
        "text-sm font-semibold uppercase tracking-wide text-muted",
      ][h[1].length - 1];
      blocks.push(
        <p
          key={k}
          className={cx("mt-5 first:mt-0", cls)}
          role="heading"
          aria-level={h[1].length + 1}
        >
          {inline(h[2], k)}
        </p>,
      );
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push(<hr key={k} className="my-4 border-line" />);
      i++;
      continue;
    }
    if (line.startsWith(">")) {
      const body: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++)
        body.push(lines[i].replace(/^>\s?/, ""));
      blocks.push(
        <blockquote
          key={k}
          className="border-l-2 border-accent/50 pl-3 text-muted"
        >
          {inline(body.join(" "), k)}
        </blockquote>,
      );
      continue;
    }
    const ordered = /^\s*\d+[.)]\s+/;
    const bullet = /^\s*[-*+]\s+/;
    if (ordered.test(line) || bullet.test(line)) {
      const isOl = ordered.test(line);
      const re = isOl ? ordered : bullet;
      const items: string[] = [];
      for (; i < lines.length && re.test(lines[i]); i++)
        items.push(lines[i].replace(re, ""));
      const Tag = isOl ? "ol" : "ul";
      blocks.push(
        <Tag
          key={k}
          className={cx("space-y-1 pl-5", isOl ? "list-decimal" : "list-disc")}
        >
          {items.map((it, j) => (
            <li key={j}>{inline(it, k * 100 + j)}</li>
          ))}
        </Tag>,
      );
      continue;
    }
    const para: string[] = [];
    for (
      ;
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|>|```|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i]);
      i++
    )
      para.push(lines[i]);
    if (!para.length) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={k}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p, k * 100 + j)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return (
    <div className={cx("space-y-3 text-[0.93rem] leading-relaxed", className)}>
      {blocks}
    </div>
  );
}

/* ---------- editor: toolbar + write / preview ---------- */

export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  disabled,
  minRows = 12,
  label,
  toolbarEnd,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minRows?: number;
  label?: string;
  toolbarEnd?: ReactNode;
}) {
  const { t } = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");

  // wrap the selection, or prefix the selected lines
  const apply = (
    kind: "bold" | "italic" | "h2" | "h3" | "ul" | "ol" | "quote" | "link",
  ) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    let next = value;
    let cursor = b;
    if (kind === "bold" || kind === "italic" || kind === "link") {
      const [pre, post] =
        kind === "bold"
          ? ["**", "**"]
          : kind === "italic"
            ? ["*", "*"]
            : ["[", "](https://)"];
      const body = sel || (kind === "link" ? t("link text") : t("text"));
      next = value.slice(0, a) + pre + body + post + value.slice(b);
      cursor = a + pre.length + body.length + post.length;
    } else {
      const start = value.lastIndexOf("\n", a - 1) + 1;
      const block = value.slice(start, b) || "";
      const prefix = {
        h2: "## ",
        h3: "### ",
        ul: "- ",
        ol: "1. ",
        quote: "> ",
      }[kind];
      const done = block
        .split("\n")
        .map(
          (l, i) =>
            (kind === "ol" ? `${i + 1}. ` : prefix) +
            l.replace(/^(#{1,4}\s|[-*+]\s|\d+[.)]\s|>\s?)/, ""),
        )
        .join("\n");
      next = value.slice(0, start) + done + value.slice(b);
      cursor = start + done.length;
    }
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  };

  const tools = [
    ["h2", Heading2, "Heading"],
    ["h3", Heading3, "Subheading"],
    ["bold", Bold, "Bold"],
    ["italic", Italic, "Italic"],
    ["ul", List, "Bulleted list"],
    ["ol", ListOrdered, "Numbered list"],
    ["quote", Quote, "Quote"],
    ["link", Link2, "Link"],
  ] as const;

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface focus-within:border-accent">
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-surface-2 px-2 py-1.5">
        {label && (
          <span className="mr-2 pl-1 text-[0.8rem] font-medium">
            {t(label)}
          </span>
        )}
        <span className="flex rounded-md border border-line bg-surface p-0.5 text-xs">
          {(["write", "preview"] as const).map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => setTab(x)}
              className={cx(
                "h-6 rounded px-2 font-medium",
                tab === x ? "bg-ink text-white" : "text-muted hover:text-text",
              )}
            >
              {t(x === "write" ? "Write" : "Preview")}
            </button>
          ))}
        </span>
        {tab === "write" && !disabled && (
          <span className="flex flex-wrap">
            {tools.map(([k, Icon, name]) => (
              <button
                key={k}
                type="button"
                onClick={() => apply(k)}
                className="flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-surface hover:text-text"
                title={t(name)}
                aria-label={t(name)}
              >
                <Icon size={15} />
              </button>
            ))}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">{toolbarEnd}</span>
      </div>
      {tab === "write" ? (
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          rows={minRows}
          className="block w-full resize-y bg-surface px-3.5 py-3 font-mono text-[0.82rem] leading-relaxed outline-none"
          aria-label={label ? t(label) : undefined}
        />
      ) : (
        <div className="min-h-40 px-4 py-3">
          {value.trim() ? (
            <MarkdownView text={value} />
          ) : (
            <p className="text-sm text-faint">{t("Nothing to preview yet.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
