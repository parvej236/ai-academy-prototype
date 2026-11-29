"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  Award,
  BookMarked,
  BookOpen,
  Building2,
  ClipboardCheck,
  CreditCard,
  FlaskConical,
  GraduationCap,
  Info,
  Languages,
  LayoutGrid,
  MessagesSquare,
  Radio,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { courses } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* AI Academy assistant: ask in plain English or Bangla and get a short
   answer with one-tap links to the right page, course or book.

   Answers come from Google Gemini through /api/assistant (the key stays on
   the server; see that route). When Gemini isn't configured or doesn't
   answer, `answer()` below takes over: intents matched on keywords in both
   languages, plus course and book search by title. */

type Action = { label: string; href?: string; sub?: string; icon: typeof BookOpen; run?: "bangla" | "english" };
type Reply = { text: string; actions: Action[] };
/* `live` marks a reply written by Gemini: already in the visitor's language */
type Msg = { id: number; from: "me" | "ai"; text: string; actions?: Action[]; live?: boolean };

/* icon for a link, from where it points */
const iconFor = (href: string): typeof BookOpen =>
  href.startsWith("/books")
    ? BookMarked
    : href.startsWith("/courses") || href === "/app/courses"
      ? BookOpen
      : href.startsWith("/departments")
        ? Building2
        : href.includes("lab")
          ? FlaskConical
          : href.includes("exam")
            ? ClipboardCheck
            : href.includes("live")
              ? Radio
              : href.includes("certificate") || href === "/verify"
                ? Award
                : href.includes("mentor")
                  ? GraduationCap
                  : href.includes("community")
                    ? MessagesSquare
                    : href === "/pricing" || href.includes("settings")
                      ? CreditCard
                      : href === "/about"
                        ? Info
                        : href === "/signup" || href === "/login"
                          ? UserRound
                          : LayoutGrid;

type Ctx = ReturnType<typeof useStore>;

const intents: { k: string[]; reply: (s: Ctx) => Reply }[] = [
  {
    k: ["book", "books", "stall", "buy", "purchase", "qr", "scan", "বই", "স্টল", "কিনতে", "কিনব"],
    reply: () => ({
      text: "Books are sold at their own price at the book stall, with no plan needed. Every book has a QR code you can scan at the stall.",
      actions: [
        { label: "Open the book stall", sub: "17 faculty-written books", href: "/books", icon: BookMarked },
        { label: "Scan a book's QR code", href: "/books/scan", icon: ScanLine },
      ],
    }),
  },
  {
    k: ["order", "orders", "delivery", "courier", "track", "pickup", "অর্ডার", "ডেলিভারি"],
    reply: (s) => {
      const last = s.bookOrders[0];
      return {
        text: last ? `Your most recent book order is ${last.id}. Its page shows the status and the pickup QR code.` : "Book orders show their status and a pickup QR code on the order page.",
        actions: [last ? { label: `Order ${last.id}`, sub: "Status and pickup QR", href: `/books/order/${last.id}`, icon: BookMarked } : { label: "Your cart", href: "/books/cart", icon: BookMarked }],
      };
    },
  },
  {
    k: ["plan", "plans", "price", "pricing", "subscribe", "subscription", "pay", "payment", "bkash", "nagad", "cost", "fee", "প্ল্যান", "দাম", "খরচ", "সাবস্ক্রিপশন", "পেমেন্ট"],
    reply: (s) => ({
      text:
        s.user && s.user.plan === "none"
          ? "You don't have a plan yet. Monthly starts at ৳1,500. Professional adds live classes, a mentor and certificates. You can pay with bKash, Nagad or card."
          : "Monthly is ৳1,500 a month. Professional is ৳3,900 a quarter and adds live classes, a mentor and certificates. Firms pay per seat.",
      actions: [{ label: "Compare plans", sub: "Monthly, Professional, Firm", href: "/pricing", icon: CreditCard }],
    }),
  },
  {
    k: ["course", "courses", "learn", "study", "lesson", "department", "departments", "class", "কোর্স", "বিভাগ", "শিখতে", "পড়তে"],
    reply: () => ({
      text: "Courses are grouped into four departments: Customs, VAT, Tax and Judgement. Pick one, or tell me a topic and I'll find the course.",
      actions: [
        { label: "Browse departments", href: "/departments", icon: Building2 },
        { label: "Search all courses", href: "/courses", icon: BookOpen },
      ],
    }),
  },
  {
    k: ["lab", "practice", "practise", "simulator", "case", "simulation", "ল্যাব", "অনুশীলন"],
    reply: () => ({
      text: "In the practical lab you argue a real consignment with an AI officer, and the Evaluation Engine scores your reasoning.",
      actions: [{ label: "Open the practical lab", sub: "Laptop, fabric and ceramics cases", href: "/app/lab", icon: FlaskConical }],
    }),
  },
  {
    k: ["exam", "exams", "test", "mock", "quiz", "viva", "result", "score", "পরীক্ষা", "ফলাফল"],
    reply: () => ({
      text: "Exams include timed MCQs, case studies and a viva board. Each attempt gets a fresh question set.",
      actions: [{ label: "Go to exams", href: "/app/exams", icon: ClipboardCheck }],
    }),
  },
  {
    k: ["live", "webinar", "session", "zoom", "recording", "লাইভ", "রেকর্ডিং"],
    reply: () => ({
      text: "Experts run live classes when rules change. Recordings come with a transcript, notes and slides.",
      actions: [
        { label: "Live class schedule", href: "/live", icon: Radio },
        { label: "My live classes", href: "/app/live", icon: Radio },
      ],
    }),
  },
  {
    k: ["certificate", "certificates", "verify", "serial", "সার্টিফিকেট", "যাচাই"],
    reply: () => ({
      text: "Certificates carry a serial number. Anyone can check one on the verification page.",
      actions: [
        { label: "My certificates", href: "/app/certificates", icon: Award },
        { label: "Verify a certificate", href: "/verify", icon: ShieldCheck },
      ],
    }),
  },
  {
    k: ["mentor", "tutor", "report", "guide", "মেন্টর", "রিপোর্ট"],
    reply: () => ({ text: "On Professional, you get a mentor who sends a monthly report and holds sessions.", actions: [{ label: "My mentor", href: "/app/mentor", icon: GraduationCap }] }),
  },
  {
    k: ["forum", "community", "discuss", "group", "ask question", "কমিউনিটি", "ফোরাম"],
    reply: () => ({ text: "The community has groups for C&F agents, importers and tax practitioners.", actions: [{ label: "Open the community", href: "/app/community", icon: MessagesSquare }] }),
  },
  {
    k: ["login", "log in", "sign in", "signup", "sign up", "register", "account", "password", "google", "apple", "লগ", "অ্যাকাউন্ট", "পাসওয়ার্ড"],
    reply: (s) =>
      s.user
        ? { text: `You're signed in as ${s.user.name}.`, actions: [{ label: "Plan and settings", href: "/app/settings", icon: UserRound }] }
        : {
            text: "You can sign up in a few seconds with Google or Apple, or with your email and a 6-digit code.",
            actions: [
              { label: "Create an account", href: "/signup", icon: UserRound },
              { label: "Log in", href: "/login", icon: UserRound },
            ],
          },
  },
  {
    k: ["dashboard", "progress", "my courses", "workspace", "ড্যাশবোর্ড", "অগ্রগতি"],
    reply: (s) => ({
      text: "Your dashboard shows progress, skill gaps and what to study next.",
      actions: [{ label: s.user?.role === "admin" ? "Admin overview" : s.user?.role === "mentor" ? "Mentor overview" : "My dashboard", href: s.user?.role === "admin" ? "/admin" : s.user?.role === "mentor" ? "/mentor" : "/app", icon: LayoutGrid }],
    }),
  },
  {
    k: ["bangla", "bengali", "english", "language", "translate", "বাংলা", "ভাষা", "ইংরেজি"],
    reply: () => ({
      text: "The whole site works in English and Bangla. Switch any time.",
      actions: [
        { label: "Switch to Bangla", run: "bangla", icon: Languages },
        { label: "Switch to English", run: "english", icon: Languages },
      ],
    }),
  },
  {
    k: ["about", "contact", "address", "phone", "office", "who", "যোগাযোগ", "ঠিকানা", "সম্পর্কে"],
    reply: () => ({ text: "Our office and book stall are at Trade Centre, Agrabad, Chattogram, open Saturday to Thursday.", actions: [{ label: "About AI Academy", href: "/about", icon: Info }] }),
  },
  {
    k: ["admin", "manage", "add book", "stock", "publish", "অ্যাডমিন"],
    reply: (s) =>
      s.user?.role === "admin"
        ? {
            text: "From the admin portal you can manage courses, books, stock, orders and QR labels.",
            actions: [
              { label: "Book stall admin", sub: "Books, stock, orders, QR labels", href: "/admin/books", icon: BookMarked },
              { label: "Courses and CMS", href: "/admin/courses", icon: BookOpen },
            ],
          }
        : { text: "The admin portal is for academy staff. Sign in with an admin account to use it.", actions: [{ label: "Log in", href: "/login", icon: UserRound }] },
  },
];

const starters = ["Find a course on HS codes", "How do I buy a book?", "Which plan do I need?", "Practise a real case", "When is the next live class?", "Verify a certificate"];

const words = (q: string) => q.toLowerCase().replace(/[?.,!]/g, " ").split(/\s+/).filter(Boolean);

function answer(q: string, s: Ctx): Reply {
  const text = q.toLowerCase();
  const ws = words(q);
  const scored = intents
    .map((it) => ({ it, score: it.k.reduce((n, k) => n + (k.includes(" ") ? (text.includes(k) ? 2 : 0) : ws.some((w) => w === k || (k.length > 3 && w.startsWith(k))) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  // courses and books whose title matches what was asked
  const stop = new Set(["the", "and", "for", "how", "what", "on", "to", "of", "in", "a", "an", "my", "is", "do", "i", "me", "course", "courses", "book", "books", "find", "about", "need", "want", "can", "codes", "code", "show"]);
  const terms = ws.filter((w) => w.length > 1 && !stop.has(w));
  // rank by how many of the asked words a title contains; keep the best
  const score = (...fields: string[]) => terms.filter((w) => fields.some((f) => f.toLowerCase().includes(w))).length;
  const best = <T,>(items: T[], f: (x: T) => number, n: number) => {
    const sc = items.map((x) => ({ x, s: f(x) })).filter((y) => y.s > 0);
    const top = Math.max(0, ...sc.map((y) => y.s));
    return sc.filter((y) => y.s >= Math.max(1, top - 0)).sort((a, b) => b.s - a.s).slice(0, n).map((y) => y.x);
  };
  const cs = best(courses.filter((c) => c.status === "published"), (c) => score(c.title, c.category), 3);
  const bs = best(s.books.filter((b) => b.status === "published"), (b) => score(b.title, b.titleBn, b.category), 3);
  const courseActs: Action[] = cs.map((c) => ({ label: c.title, sub: `${c.type}, ${c.hours} h`, href: `/courses/${c.slug}`, icon: BookOpen }));
  const bookActs: Action[] = bs.map((b) => ({ label: b.title, sub: `Book, ৳${b.price.toLocaleString("en-IN")}`, href: `/books/${b.id}`, icon: BookMarked }));
  const top = scored[0]?.it;
  const wantsBooks = top === intents[0] || ["book", "বই"].some((k) => text.includes(k));
  const found = wantsBooks ? [...bookActs, ...courseActs.slice(0, 1)] : [...courseActs, ...bookActs.slice(0, 1)];

  if (scored.length) {
    const r = scored[0].it.reply(s);
    return { text: r.text, actions: [...found.slice(0, 3), ...r.actions].slice(0, 5) };
  }
  if (found.length) return { text: "Here's what I found for that.", actions: found };
  return {
    text: "I couldn't match that to a page. Try asking about courses, books, plans, the lab, exams or live classes.",
    actions: [
      { label: "Browse departments", href: "/departments", icon: Building2 },
      { label: "Open the book stall", href: "/books", icon: BookMarked },
      { label: "Compare plans", href: "/pricing", icon: CreditCard },
    ],
  };
}

/* The assistant's mascot: an orange speech-bubble head with a black visor,
   two eyes that blink now and then, and an antenna topped with the brand
   diamond. `tone` swaps the colours for dark backgrounds. */
export function AssistantMark({ size = 28, tone = "orange", className = "" }: { size?: number; tone?: "orange" | "dark"; className?: string }) {
  const body = tone === "orange" ? "#f26b1d" : "#ffffff";
  const visor = "#141210";
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} aria-hidden>
      {/* antenna */}
      <path d="M20 4.5 V9.5" stroke={tone === "orange" ? visor : "#ffffff"} strokeWidth="2" strokeLinecap="round" />
      <rect x="17.4" y="1" width="5.2" height="5.2" rx="1.2" transform="rotate(45 20 3.6)" fill={tone === "orange" ? visor : "#f26b1d"} />
      {/* head: a speech bubble with a tail at the lower left */}
      <path d="M9 9.5 H31 C34.6 9.5 37 11.9 37 15.5 V26 C37 29.6 34.6 32 31 32 H17 L10.5 37.5 C9.8 38.1 8.8 37.6 8.9 36.7 L9.6 32 C5.9 31.7 3 29.4 3 26 V15.5 C3 11.9 5.4 9.5 9 9.5 Z" fill={body} />
      {/* visor */}
      <rect x="8" y="14" width="24" height="12.5" rx="6.25" fill={visor} />
      {/* eyes */}
      <g className="mark-eyes" fill="#ffffff">
        <rect x="13.2" y="17.2" width="3.6" height="6" rx="1.8" />
        <rect x="23.2" y="17.2" width="3.6" height="6" rx="1.8" />
      </g>
      {/* a glint on the visor */}
      <path d="M11 16.6 C11.8 15.8 12.8 15.4 14 15.4" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const W_KEY = "ai-academy-assistant-width";
const DEFAULT_W = 420;
const clampW = (w: number) => Math.round(Math.max(340, Math.min(w, typeof window === "undefined" ? 760 : Math.min(760, window.innerWidth * 0.55))));

export function Assistant() {
  const store = useStore();
  const { t, lang } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [typing, setTyping] = useState(false);
  const id = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [width, setWidth] = useState(DEFAULT_W);
  const [dragging, setDragging] = useState(false);
  const firstSave = useRef(true);

  // remembered width
  useEffect(() => {
    try {
      const w = Number(localStorage.getItem(W_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the saved width once
      if (w) setWidth(clampW(w));
    } catch {
      /* storage unavailable */
    }
  }, []);

  // The page makes room for the panel only when enough width is left for
  // the layout (1180px); otherwise the panel floats over the page.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty("--assistant-w", `${width}px`);
      root.classList.toggle("assistant-docked", open && window.innerWidth - width >= 1180);
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.classList.remove("assistant-docked");
    };
  }, [open, width]);

  // drag the left edge to resize
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => setWidth(clampW(window.innerWidth - e.clientX));
    const up = () => setDragging(false);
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

  useEffect(() => {
    // skip the first run: it would overwrite the saved width with the default
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    if (dragging) return;
    try {
      localStorage.setItem(W_KEY, String(width));
    } catch {
      /* ignore */
    }
  }, [width, dragging]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const h = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);

  // other parts of the site can open the assistant
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener("open-assistant", h);
    return () => window.removeEventListener("open-assistant", h);
  }, []);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  const ask = async (text: string) => {
    const v = text.trim();
    if (!v || typing) return;
    const history = msgs.map((m) => ({ from: m.from, text: m.text }));
    setMsgs((m) => [...m, { id: ++id.current, from: "me", text: v }]);
    setQ("");
    setTyping(true);
    // a short beat runs alongside the request, so instant answers still read as a reply
    const beat = new Promise((r) => setTimeout(r, 600));
    let reply: Msg | null = null;
    // Gemini first (server route); the built-in matcher if it isn't configured or fails
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: v, lang, role: store.user?.role ?? "guest", plan: store.user?.plan ?? "none", history }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.ok) {
        const d = (await res.json()) as { text?: string; actions?: { label: string; href: string; sub?: string }[] };
        if (d.text) reply = { id: 0, from: "ai", live: true, text: d.text, actions: (d.actions ?? []).map((a) => ({ ...a, icon: iconFor(a.href) })) };
      }
    } catch {
      /* network or timeout: fall back */
    }
    if (!reply) {
      const r = answer(v, store);
      reply = { id: 0, from: "ai", text: r.text, actions: r.actions };
    }
    await beat;
    const done = reply;
    setTyping(false);
    setMsgs((m) => [...m, { ...done, id: ++id.current }]);
  };

  const run = (a: Action) => {
    if (a.run === "bangla") return store.setLang("bn");
    if (a.run === "english") return store.setLang("en");
    if (a.href) {
      router.push(a.href);
      if (window.innerWidth < 640) setOpen(false);
    }
  };

  const first = store.user?.name.split(" ")[0];

  return (
    <>
      {/* launcher */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="assistant-launch group fixed bottom-5 right-5 z-[55] flex h-14 items-center gap-2.5 rounded-full bg-[#141210] pl-2 pr-5 text-white shadow-[0_10px_30px_-10px_rgba(20,16,12,0.6)] transition-transform duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 max-sm:w-14 max-sm:justify-center max-sm:px-0"
          aria-label={t("Ask AI Academy")}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
            <AssistantMark size={30} />
          </span>
          <span className="text-sm font-semibold max-sm:hidden">{t("Ask AI Academy")}</span>
        </button>
      )}

      {/* panel */}
      {open && (
        <section
          role="complementary"
          aria-label={t("AI Academy assistant")}
          style={{ "--w": `${width}px` } as React.CSSProperties}
          className="assistant-panel fixed inset-0 z-[55] flex flex-col bg-[#fbfaf8] lg:left-auto lg:w-[var(--w)] lg:border-l lg:border-black/10 lg:shadow-[-24px_0_60px_-40px_rgba(20,16,12,0.45)]"
        >
          {/* resize handle on the left edge (wide screens) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t("Resize assistant")}
            aria-valuenow={width}
            aria-valuemin={340}
            aria-valuemax={760}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDoubleClick={() => setWidth(DEFAULT_W)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setWidth((w) => clampW(w + 24));
              if (e.key === "ArrowRight") setWidth((w) => clampW(w - 24));
            }}
            title={t("Drag to resize, double-click to reset")}
            className="group absolute inset-y-0 left-0 z-10 hidden w-3 -translate-x-1/2 cursor-col-resize items-center justify-center lg:flex"
          >
            <span className={`h-12 w-1 rounded-full transition-colors ${dragging ? "bg-accent" : "bg-black/15 group-hover:bg-accent group-focus-visible:bg-accent"}`} />
          </div>
          {/* header */}
          <header className="relative flex items-center gap-3 bg-[#141210] px-4 py-3.5 text-white">
            <span className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.08]">
              <AssistantMark size={32} />
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#141210] bg-[#3ddc84]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.95rem] font-semibold leading-tight">{t("AI Academy assistant")}</p>
              <p className="text-xs text-white/60">{t("Ask in English or Bangla")}</p>
            </div>
            {msgs.length > 0 && (
              <button onClick={() => setMsgs([])} className="rounded-full p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white" aria-label={t("New chat")} title={t("New chat")}>
                <RotateCcw size={16} />
              </button>
            )}
            <button onClick={() => setOpen(false)} className="rounded-full p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white" aria-label={t("Close")}>
              <X size={18} />
            </button>
          </header>

          {/* conversation */}
          <div ref={list} className="thin-scroll flex-1 space-y-4 overflow-y-auto px-4 py-5" aria-live="polite">
            {msgs.length === 0 && (
              <div className="fade-in">
                <AssistantMark size={52} className="mb-3" />
                <p className="font-display text-[1.35rem] font-semibold leading-tight tracking-tight">
                  {first ? `${t("Hi")} ${first},` : t("Hi there,")}
                  <br />
                  <span className="text-muted">{t("what would you like to do?")}</span>
                </p>
                <p className="mt-2 text-sm text-muted">{t("Ask for a course, a book, a plan or any feature. I'll take you straight there.")}</p>
                <div className="mt-5 grid gap-2">
                  {starters.map((s) => (
                    <button key={s} onClick={() => ask(t(s))} className="group flex items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-white px-4 py-3 text-left text-sm font-medium transition-colors hover:border-accent/50">
                      {t(s)}
                      <ArrowRight size={15} className="shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent-ink" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m) =>
              m.from === "me" ? (
                <div key={m.id} className="msg-in flex justify-end">
                  <p className="max-w-[82%] rounded-[20px] rounded-br-md bg-[#141210] px-4 py-2.5 text-sm text-white">{m.text}</p>
                </div>
              ) : (
                <div key={m.id} className="msg-in flex gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
                    <AssistantMark size={28} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line rounded-[20px] rounded-tl-md border border-black/[0.06] bg-white px-4 py-2.5 text-sm leading-relaxed">{m.live ? m.text : t(m.text)}</p>
                    {m.actions && m.actions.length > 0 && (
                      <div className="mt-2 grid gap-1.5">
                        {m.actions.map((a, i) => {
                          const inner = (
                            <>
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent-ink">
                                <a.icon size={15} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold">{m.live ? a.label : t(a.label)}</span>
                                {a.sub && <span className="block truncate text-xs text-muted">{m.live ? a.sub : t(a.sub)}</span>}
                              </span>
                              <ArrowRight size={15} className="shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent-ink" />
                            </>
                          );
                          const cls = "group flex w-full items-center gap-3 rounded-2xl border border-black/[0.07] bg-white px-3 py-2.5 text-left transition-colors hover:border-accent/50";
                          return a.href ? (
                            <Link key={i} href={a.href} onClick={() => window.innerWidth < 640 && setOpen(false)} className={cls}>
                              {inner}
                            </Link>
                          ) : (
                            <button key={i} onClick={() => run(a)} className={cls}>
                              {inner}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}
            {typing && (
              <div className="msg-in flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center">
                  <AssistantMark size={28} />
                </span>
                <span className="flex gap-1 rounded-[20px] rounded-tl-md border border-black/[0.06] bg-white px-4 py-3.5" aria-label={t("Typing")}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="typing-dot h-1.5 w-1.5 rounded-full bg-faint" style={{ animationDelay: `${i * 160}ms` }} />
                  ))}
                </span>
              </div>
            )}
          </div>

          {/* quick chips once a conversation is going */}
          {msgs.length > 0 && !typing && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
              {["Courses", "Books", "Plans", "Live classes", "Exams"].map((c) => (
                <button key={c} onClick={() => ask(t(c))} className="shrink-0 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-xs font-medium text-muted transition-colors hover:border-accent/50 hover:text-text">
                  {t(c)}
                </button>
              ))}
            </div>
          )}

          {/* composer */}
          <form
            className="border-t border-black/[0.06] bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            <div className="flex items-center gap-2 rounded-full border border-black/10 bg-[#fbfaf8] py-1 pl-4 pr-1 transition-colors focus-within:border-accent">
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Ask anything about the academy")}
                lang={lang}
                className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint focus-visible:outline-none"
                aria-label={t("Your question")}
              />
              <button disabled={!q.trim() || typing} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-ink transition-opacity disabled:opacity-35" aria-label={t("Send")}>
                <ArrowUp size={17} strokeWidth={2.4} />
              </button>
            </div>
            <p className="mt-2 text-center text-[0.68rem] text-faint">{t("Answers come from AI Academy's own pages.")}</p>
          </form>
        </section>
      )}
    </>
  );
}
