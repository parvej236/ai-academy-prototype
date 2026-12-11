"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Check, Mic, MicOff, PanelRightClose, RotateCcw, Undo2, Wand2 } from "lucide-react";
import { AiMark } from "@/components/ai-mark";
import { api, ApiError } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* A chat with an AI that fills in the form beside it, in the style of a chat
   app: it sits on the right, the page makes room for it, and its left edge
   can be dragged to resize it (double-click resets). Used by New course and
   by Live classes → Schedule class.

   Write in English, Bangla or Banglish (Bangla in English letters) and the
   AI answers the same way. Each change it makes to the form is listed under
   its message and can be undone. A checklist shows what's still missing; tap
   an item and the AI asks about it. A microphone button takes speech in
   Bangla or English where the browser supports it. */

export type Style = "en" | "bn" | "banglish";
export type ChatReply<F> = { reply: string; updates: Partial<F>; suggestions: string[]; ready: boolean; action: string; reply_lang: Style };
type Msg<R> = {
  id: number;
  from: "me" | "ai";
  text: string;
  changed?: string[];
  before?: Record<string, unknown>; // what the AI replaced, for Undo
  undone?: boolean;
  data?: R;
  error?: string;
};

export type ChecklistItem = { id: string; label: string; ask: Record<Style, string>; done: boolean; onTap?: () => void };
export type ChatTools<F> = { send: (text: string) => void; apply: (u: Partial<F>) => void; busy: boolean };

export type AiChatProps<F extends object, R extends ChatReply<F>> = {
  endpoint: string;
  form?: F;
  getForm?: () => F; // read the form when a message is sent (when it lives in other components)
  body?: Record<string, unknown>; // sent with every turn, e.g. the id being edited
  labels: Partial<Record<keyof F, string>>; // "" hides a key from the list of changes
  onApply: (u: Partial<F>) => void;
  onReply?: (r: R) => void; // e.g. act on r.action
  checklist: ChecklistItem[];
  checklistTitle: string;
  title: string;
  ariaLabel: string;
  launchLabel: string;
  question: string; // the greeting's second line
  intro: string;
  starters: { text: string; tag: string }[];
  hint: Record<Style, string>;
  footNote: string;
  /* shown under an AI message: extra cards (clashes, a ready card…) */
  extra?: (r: R, isLast: boolean, tools: ChatTools<F>) => ReactNode;
  /* a suggestion chip that should act instead of being sent */
  quickAction?: (chip: string, r: R) => (() => void) | null;
  openOnWide?: boolean;
  initialOpen?: boolean; // open even on small screens (e.g. arrived via "Ask AI")
};

// the browser's speech recognition, where it exists (Chrome and Edge, incl. Bangla)
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
const recognition = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const W_KEY = "ai-academy-coursechat-width";
const DEFAULT_W = 420;
const clampW = (w: number) => Math.round(Math.max(340, Math.min(w, typeof window === "undefined" ? 760 : Math.min(760, window.innerWidth * 0.55))));

export function AiChatPanel<F extends object, R extends ChatReply<F>>(p: AiChatProps<F, R>) {
  const { t, lang } = useT();
  const { user } = useStore();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg<R>[]>([]);
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(false);
  const [style, setStyle] = useState<Style>(lang === "bn" ? "bn" : "en");
  const [width, setWidth] = useState(DEFAULT_W);
  const [dragging, setDragging] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<"bn-BD" | "en-US">(lang === "bn" ? "bn-BD" : "en-US");
  const [canVoice, setCanVoice] = useState(false);
  const id = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const dragged = useRef(false);
  const rec = useRef<Recognition | null>(null);
  const done = p.checklist.filter((c) => c.done).length;
  const openOnWide = p.openOnWide ?? true;
  const initialOpen = !!p.initialOpen;

  // open on wide screens, remember the width, check for speech input
  useEffect(() => {
    try {
      const w = Number(localStorage.getItem(W_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore once on mount
      if (w) setWidth(clampW(w));
    } catch {
      /* storage unavailable */
    }
    if (initialOpen || (openOnWide && window.innerWidth >= 1024)) setOpen(true);
    setCanVoice(!!recognition());
  }, [openOnWide, initialOpen]);

  // make room for the panel when there's space
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty("--coursechat-w", `${width}px`);
      root.classList.toggle("coursechat-docked", open && window.innerWidth - width >= 900);
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.classList.remove("coursechat-docked");
    };
  }, [open, width]);

  // drag the left edge to resize
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => setWidth(clampW(window.innerWidth - e.clientX));
    const up = () => {
      setDragging(false);
      dragged.current = true;
    };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging]);

  // remember the width once a drag ends
  useEffect(() => {
    if (dragging || !dragged.current) return;
    dragged.current = false;
    try {
      localStorage.setItem(W_KEY, String(width));
    } catch {
      /* ignore */
    }
  }, [dragging, width]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  useEffect(() => () => rec.current?.stop(), []);

  const resize = (w: number) => {
    const v = clampW(w);
    setWidth(v);
    try {
      localStorage.setItem(W_KEY, String(v));
    } catch {
      /* ignore */
    }
  };

  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const send = async (text: string, base: Msg<R>[] = msgs) => {
    const v = text.trim();
    if (!v || typing) return;
    rec.current?.stop();
    setOpen(true);
    const history = [...base.filter((m) => !m.error).map((m) => ({ role: m.from === "me" ? "user" : "assistant", text: m.text })), { role: "user", text: v }];
    setMsgs([...base, { id: ++id.current, from: "me", text: v }]);
    setQ("");
    if (input.current) input.current.style.height = "";
    setTyping(true);
    try {
      const form = (p.getForm ? p.getForm() : p.form) as F;
      const r = await api<R>(p.endpoint, { method: "POST", body: { ...p.body, messages: history.slice(-20), form, lang } });
      const keys = Object.keys(r.updates) as (keyof F)[];
      const before = Object.fromEntries(keys.map((k) => [k, form[k]]));
      if (keys.length) p.onApply(r.updates);
      setStyle(r.reply_lang);
      const changed = keys.map((k) => p.labels[k] ?? String(k)).filter(Boolean);
      setMsgs((m) => [...m, { id: ++id.current, from: "ai", text: r.reply, changed, before: keys.length ? before : undefined, data: r }]);
      p.onReply?.(r);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      const text = e instanceof ApiError ? e.message : t("Couldn't reach the AI. Check your connection and try again.");
      setMsgs((m) => [...m, { id: ++id.current, from: "ai", text, error: code || "error" }]);
    } finally {
      setTyping(false);
      input.current?.focus();
    }
  };

  // a failed turn: drop it and send the same words again
  const retry = (m: Msg<R>) => {
    const i = msgs.findIndex((x) => x.id === m.id);
    const mine = msgs[i - 1];
    if (!mine || mine.from !== "me") return;
    send(mine.text, msgs.slice(0, i - 1));
  };

  const undo = (m: Msg<R>) => {
    if (!m.before) return;
    p.onApply(m.before as Partial<F>);
    setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, undone: true } : x)));
  };

  const listen = () => {
    if (listening) return rec.current?.stop();
    const Rec = recognition();
    if (!Rec) return;
    const r = new Rec();
    r.lang = voiceLang;
    r.interimResults = true;
    r.continuous = false;
    const start = q ? `${q.trimEnd()} ` : "";
    r.onresult = (e) => {
      const said = Array.from(e.results)
        .map((x) => x[0].transcript)
        .join("");
      setQ(start + said);
      requestAnimationFrame(() => grow(input.current));
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const last = msgs[msgs.length - 1];
  const first = user?.name.split(" ")[0];
  const tools: ChatTools<F> = { send: (s) => send(s), apply: p.onApply, busy: typing };

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="coursechat-launch fixed bottom-5 right-5 z-[55] flex h-12 items-center gap-2 rounded-full bg-ink pl-2 pr-4 text-sm font-semibold text-white shadow-[0_10px_30px_-10px_rgba(20,16,12,0.6)] transition-transform hover:-translate-y-0.5"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10">
          <AiMark size={26} />
        </span>
        {t(p.launchLabel)}
      </button>
    );

  return (
    <section
      role="complementary"
      aria-label={t(p.ariaLabel)}
      style={{ "--w": `${width}px` } as React.CSSProperties}
      className="coursechat-panel fixed inset-0 z-[55] flex flex-col bg-surface-2 lg:left-auto lg:w-[var(--w)] lg:border-l lg:border-line lg:shadow-[-24px_0_60px_-40px_rgba(20,16,12,0.45)]"
    >
      {/* resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("Resize the chat")}
        aria-valuenow={width}
        aria-valuemin={340}
        aria-valuemax={760}
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDoubleClick={() => resize(DEFAULT_W)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resize(width + 24);
          if (e.key === "ArrowRight") resize(width - 24);
        }}
        title={t("Drag to resize, double-click to reset")}
        className="group absolute inset-y-0 left-0 z-10 hidden w-3 -translate-x-1/2 cursor-col-resize items-center justify-center lg:flex"
      >
        <span className={`h-12 w-1 rounded-full transition-colors ${dragging ? "bg-accent" : "bg-black/15 group-hover:bg-accent group-focus-visible:bg-accent"}`} />
      </div>

      <header className="flex items-center gap-3 bg-ink px-4 py-3 text-white">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08]">
          <AiMark size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.95rem] font-semibold leading-tight">{t(p.title)}</p>
          <p className="truncate text-xs text-white/60">{t("Write in Bangla, English or Banglish")}</p>
        </div>
        {msgs.length > 0 && (
          <button onClick={() => setMsgs([])} className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label={t("New chat")} title={t("New chat")}>
            <RotateCcw size={16} />
          </button>
        )}
        <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label={t("Hide the chat")} title={t("Hide the chat")}>
          <PanelRightClose size={18} />
        </button>
      </header>

      {/* what's done and what's missing; tap a missing one and the AI asks about it */}
      <div className="border-b border-line bg-surface px-4 py-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold">{t(p.checklistTitle)}</span>
          <span className="tnum text-faint">
            {done}/{p.checklist.length} {t("ready")}
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(done / p.checklist.length) * 100}%` }} />
        </div>
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
          {p.checklist.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={typing}
              onClick={() => !c.done && (c.onTap ? c.onTap() : send(c.ask[style]))}
              title={c.done ? t("Done. Ask the AI to change it any time.") : t("Tap and the AI will ask about this")}
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.72rem] font-medium transition-colors ${c.done ? "cursor-default border-mint/40 bg-mint/10 text-mint" : "border-dashed border-line text-muted hover:border-accent/60 hover:text-text"}`}
            >
              {c.done && <Check size={11} strokeWidth={3} />}
              {t(c.label)}
            </button>
          ))}
        </div>
      </div>

      <div ref={list} className="thin-scroll flex-1 space-y-4 overflow-y-auto px-4 py-5" aria-live="polite">
        {msgs.length === 0 && (
          <div className="fade-in">
            <p className="font-display text-[1.3rem] font-semibold leading-tight tracking-tight">
              {first ? `${t("Hi")} ${first},` : t("Hi,")}
              <br />
              <span className="text-muted">{t(p.question)}</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(p.intro)}</p>
            <div className="mt-5 grid gap-2">
              {p.starters.map((s) => (
                <button key={s.text} onClick={() => send(s.text)} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:border-accent/60">
                  <span>{s.text}</span>
                  <span className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[0.65rem] font-semibold text-faint">{s.tag}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* eslint-disable-next-line react-hooks/refs -- `tools.send` (which reads refs) is only called from click handlers inside `extra` */}
        {msgs.map((m) =>
          m.from === "me" ? (
            <div key={m.id} className="msg-in flex justify-end">
              <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-sm text-white">{m.text}</p>
            </div>
          ) : (
            <div key={m.id} className="msg-in flex gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center">
                <AiMark size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={`whitespace-pre-line rounded-2xl rounded-tl-sm border px-4 py-2.5 text-sm leading-relaxed ${m.error ? "border-rose/30 bg-rose/[0.06] text-rose" : "border-line bg-surface"}`}>{m.text}</p>
                {m.error &&
                  (m.error === "ai_unavailable" || m.error === "agent_off" ? (
                    <Link href="/admin/ai" className="mt-1.5 inline-block text-xs font-semibold text-accent-ink hover:underline">
                      {t("Open AI agents")}
                    </Link>
                  ) : (
                    m === last && (
                      <button onClick={() => retry(m)} disabled={typing} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-accent-ink hover:underline">
                        <RotateCcw size={12} /> {t("Try again")}
                      </button>
                    )
                  ))}
                {m.changed && m.changed.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                    <Wand2 size={12} className="text-accent-ink" /> {t(m.undone ? "Undone" : "Filled in")}:
                    {m.changed.map((c) => (
                      <span key={c} className={`rounded border border-line bg-surface px-1.5 py-0.5 ${m.undone ? "line-through opacity-60" : ""}`}>
                        {t(c)}
                      </span>
                    ))}
                    {!m.undone && (
                      <button onClick={() => undo(m)} className="ml-1 inline-flex items-center gap-0.5 font-semibold text-accent-ink hover:underline" title={t("Put the form back as it was")}>
                        <Undo2 size={12} /> {t("Undo")}
                      </button>
                    )}
                  </div>
                )}
                {m.data && p.extra?.(m.data, m === last, tools)}
              </div>
            </div>
          ),
        )}

        {typing && (
          <div className="msg-in flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center">
              <AiMark size={26} />
            </span>
            <span className="flex gap-1 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-3.5" aria-label={t("Typing")}>
              {[0, 1, 2].map((i) => (
                <span key={i} className="typing-dot h-1.5 w-1.5 rounded-full bg-faint" style={{ animationDelay: `${i * 160}ms` }} />
              ))}
            </span>
          </div>
        )}
      </div>

      {/* quick replies the AI suggested */}
      {!typing && last?.from === "ai" && !!last.data?.suggestions.length && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
          {last.data.suggestions.map((s) => {
            const act = p.quickAction?.(s, last.data!);
            return (
              <button
                key={s}
                onClick={() => (act ? act() : send(s))}
                className="shrink-0 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted transition-colors hover:border-accent/60 hover:text-text"
              >
                {s}
              </button>
            );
          })}
        </div>
      )}

      <form
        className="border-t border-line bg-surface p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(q);
        }}
      >
        <div className={`flex items-end gap-1.5 rounded-xl border bg-surface-2 py-1.5 pl-3.5 pr-1.5 transition-colors focus-within:border-accent ${listening ? "border-accent" : "border-line"}`}>
          <textarea
            ref={input}
            value={q}
            rows={1}
            onChange={(e) => {
              setQ(e.target.value);
              grow(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(q);
              }
            }}
            placeholder={listening ? t("Listening… speak now") : p.hint[style]}
            className="max-h-40 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-faint focus-visible:outline-none"
            aria-label={t("Your message")}
          />
          {canVoice && (
            <span className="flex items-center">
              <button
                type="button"
                onClick={() => setVoiceLang(voiceLang === "bn-BD" ? "en-US" : "bn-BD")}
                disabled={listening}
                className="h-8 rounded-md px-1.5 text-[0.68rem] font-bold text-faint hover:text-text"
                title={t("Speech language")}
                aria-label={`${t("Speech language")}: ${voiceLang === "bn-BD" ? "বাংলা" : "English"}`}
              >
                {voiceLang === "bn-BD" ? "বাং" : "EN"}
              </button>
              <button
                type="button"
                onClick={listen}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${listening ? "animate-pulse bg-rose/15 text-rose" : "text-muted hover:bg-tint/5 hover:text-text"}`}
                aria-label={listening ? t("Stop listening") : t("Speak instead of typing")}
                title={listening ? t("Stop listening") : t("Speak instead of typing")}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            </span>
          )}
          <button disabled={!q.trim() || typing} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-on-accent transition-opacity disabled:opacity-35" aria-label={t("Send")}>
            <ArrowUp size={16} strokeWidth={2.4} />
          </button>
        </div>
        <p className="mt-2 text-center text-[0.68rem] text-faint">{t(p.footNote)}</p>
      </form>
    </section>
  );
}
