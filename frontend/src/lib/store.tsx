"use client";

/* App state. Accounts, sessions and plans come from the FastAPI backend
   (lib/api.ts): the signed-in user is fetched on load and never stored in
   the browser. Other modules still run on local demo data persisted to
   localStorage until their screens are switched to the API. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { forumThreads, type ForumThread, type PlanId, type Role } from "./data";
import { booksSeed, isDigital, orderTotal, ordersSeed, type Book, type BookOrder, type OrderStatus } from "./books";
import { api, ApiError, type ApiUser, type RoleBrief } from "./api";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  plan: PlanId;
  org: string;
  workGroup: string | null;
  occupation: string | null;
  lang: "en" | "bn";
  roles: RoleBrief[];
  permissions: string[];
  isSuperAdmin: boolean;
  panels: Role[]; // always "student", plus "mentor" / "admin" from roles
}

const toUser = (u: ApiUser): User => ({
  id: u.id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  plan: u.plan,
  org: u.org,
  workGroup: u.work_group,
  occupation: u.occupation,
  lang: u.lang,
  roles: u.roles,
  permissions: u.permissions,
  isSuperAdmin: u.is_super_admin,
  panels: u.panels,
});

/* access checks for the UI (the API enforces the same rules) */
export const can = (u: User | null | undefined, ...perms: string[]) => !!u && perms.some((p) => u.permissions.includes(p));
export const hasPanel = (u: User | null | undefined, panel: Role) => !!u && u.panels.includes(panel);
export const isStaff = (u: User | null | undefined) => hasPanel(u, "mentor") || hasPanel(u, "admin");

export type SignupData = { name: string; email: string; phone: string; password: string; occupation?: string; lang: "en" | "bn" };

export type ToastAction = { label: string; run: () => void };
interface Toast {
  id: number;
  text: string;
  tone: "ok" | "warn" | "err";
  action?: ToastAction; // e.g. Undo
}

export type Lang = "en" | "bn";

interface State {
  lang: Lang;
  user: User | null;
  enrolled: string[];
  completed: Record<string, string[]>;
  threads: ForumThread[];
  joinedGroups: string[];
  examResults: Record<string, { score: number; at: string }>;
  labResults: Record<string, { score: number; at: string }>;
  registeredLive: string[];
  books: Book[];
  cart: { bookId: string; qty: number }[];
  bookOrders: BookOrder[];
}

const initial: State = {
  lang: "en",
  user: null,
  enrolled: ["asycuda-world", "hs-classification", "customs-valuation"],
  completed: {
    "asycuda-world": ["aw-1", "aw-2", "aw-3", "aw-4", "aw-5", "aw-6"],
    "hs-classification": ["hs-1", "hs-2", "hs-3", "hs-4", "hs-5", "hs-6", "hs-7"],
    "customs-valuation": ["cv-1"],
  },
  threads: forumThreads,
  joinedGroups: ["cf-agents", "importers"],
  examResults: { "gir-check": { score: 80, at: "2026-11-21" } },
  labResults: { "laptops-ctg": { score: 72, at: "2026-11-19" } },
  registeredLive: ["budget-2026"],
  books: booksSeed,
  cart: [],
  bookOrders: ordersSeed,
};

interface Ctx extends State {
  ready: boolean;
  setLang: (l: Lang) => void;
  /* accounts (backend) */
  // remember: "Remember me" (stay signed in after the browser closes)
  login: (identifier: string, password: string, code?: string, remember?: boolean) => Promise<User>;
  signup: (d: SignupData) => Promise<{ email: string; devCode: string | null }>;
  verifyEmail: (email: string, code: string) => Promise<User>;
  resendCode: (email: string, purpose?: "verify" | "reset") => Promise<string | null>;
  oauthLogin: (provider: "google" | "apple", idToken: string, name?: string) => Promise<User>;
  logout: () => Promise<void>;
  reloadUser: () => Promise<User | null>;
  setUser: (u: ApiUser) => User;
  subscribe: (plan: Exclude<PlanId, "none">, method: string, seats?: number) => Promise<User>;
  cancelPlan: () => Promise<string>;
  enroll: (slug: string) => void;
  toggleLesson: (slug: string, lessonId: string) => void;
  addThread: (t: Pick<ForumThread, "group" | "title" | "body" | "tags">) => string;
  addReply: (threadId: string, body: string) => void;
  voteThread: (threadId: string) => void;
  toggleGroup: (id: string) => void;
  saveExam: (id: string, score: number) => void;
  saveLab: (id: string, score: number) => void;
  toggleLive: (id: string) => void;
  saveBook: (b: Book) => void;
  deleteBook: (id: string) => void;
  addToCart: (bookId: string, qty?: number) => void;
  setCartQty: (bookId: string, qty: number) => void;
  placeOrder: (o: Pick<BookOrder, "customer" | "phone" | "delivery" | "address" | "payment">) => string;
  setOrderStatus: (id: string, status: OrderStatus) => void;
  toast: (text: string, tone?: Toast["tone"], action?: ToastAction) => void;
  dismiss: (id: number) => void;
  toasts: Toast[];
  hasAccess: boolean;
}

const StoreCtx = createContext<Ctx | null>(null);
const KEY = "ai-academy-demo-v1";

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(initial);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tid = useRef(0);

  useEffect(() => {
    let stored: Partial<State> = {};
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) stored = JSON.parse(raw);
    } catch {
      /* storage unavailable: run with defaults */
    }
    // the session is the server's to say; a user left in old storage is ignored
    delete (stored as Record<string, unknown>).user;
    delete (stored as Record<string, unknown>).accounts;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from storage once on mount
    setState((s) => ({ ...s, ...stored }));
    // visitors who never signed in have no hint cookie: skip the check (and its 401s)
    if (!document.cookie.split("; ").some((c) => c.startsWith("aia_hint="))) {
      setReady(true);
      return;
    }
    api<ApiUser>("/users/me")
      .then((u) => setState((s) => ({ ...s, user: toUser(u) })))
      .catch(() => setState((s) => ({ ...s, user: null })))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  useEffect(() => {
    if (!ready) return;
    try {
      // everything except the account, which only the server holds
      const { user: _user, ...rest } = state;
      void _user;
      localStorage.setItem(KEY, JSON.stringify(rest));
    } catch {
      /* ignore */
    }
  }, [state, ready]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((text: string, tone: Toast["tone"] = "ok", action?: ToastAction) => {
    const id = ++tid.current;
    setToasts((t) => [...t, { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 6000 : 3200);
  }, []);

  const set = (fn: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...fn(s) }));

  const value: Ctx = useMemo(
    () => ({
      ...state,
      ready,
      toasts,
      toast,
      dismiss,
      hasAccess: !!state.user && (state.user.plan !== "none" || isStaff(state.user)),
      setLang: (lang) => set(() => ({ lang })),
      setUser: (u) => {
        const user = toUser(u);
        set(() => ({ user }));
        return user;
      },
      login: async (identifier, password, code, remember = false) => {
        const u = toUser(await api<ApiUser>("/auth/login", { method: "POST", body: { identifier, password, remember, ...(code ? { code } : {}) } }));
        set(() => ({ user: u }));
        return u;
      },
      signup: async (d) => {
        const r = await api<{ email: string; dev_code: string | null }>("/auth/signup", {
          method: "POST",
          body: { name: d.name, email: d.email, phone: d.phone, password: d.password, occupation: d.occupation || null, lang: d.lang },
        });
        return { email: r.email, devCode: r.dev_code };
      },
      verifyEmail: async (email, code) => {
        const u = toUser(await api<ApiUser>("/auth/verify-email", { method: "POST", body: { email, code } }));
        set(() => ({ user: u }));
        return u;
      },
      resendCode: async (email, purpose = "verify") => (await api<{ dev_code: string | null }>("/auth/resend-code", { method: "POST", body: { email, purpose } })).dev_code,
      /* The provider's signed ID token is verified by the backend. */
      oauthLogin: async (provider, idToken, name) => {
        const u = toUser(await api<ApiUser>(`/auth/oauth/${provider}`, { method: "POST", body: { id_token: idToken, name } }));
        set(() => ({ user: u }));
        return u;
      },
      logout: async () => {
        try {
          await api("/auth/logout", { method: "POST" });
        } catch {
          /* signed out locally either way */
        }
        set(() => ({ user: null }));
      },
      reloadUser: async () => {
        try {
          const u = toUser(await api<ApiUser>("/users/me"));
          set(() => ({ user: u }));
          return u;
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) set(() => ({ user: null }));
          return null;
        }
      },
      subscribe: async (plan, method, seats = 1) => {
        const u = toUser(await api<ApiUser>("/me/subscription", { method: "POST", body: { plan_id: plan, method, seats } }));
        set(() => ({ user: u }));
        return u;
      },
      cancelPlan: async () => {
        const r = await api<{ message: string }>("/me/subscription/cancel", { method: "POST" });
        return r.message;
      },
      enroll: (slug) => set((s) => ({ enrolled: s.enrolled.includes(slug) ? s.enrolled : [...s.enrolled, slug] })),
      toggleLesson: (slug, lessonId) =>
        set((s) => {
          const cur = s.completed[slug] ?? [];
          const next = cur.includes(lessonId) ? cur.filter((x) => x !== lessonId) : [...cur, lessonId];
          return { completed: { ...s.completed, [slug]: next } };
        }),
      addThread: (t) => {
        const id = "t" + Date.now();
        set((s) => ({
          threads: [
            {
              ...t,
              id,
              author: s.user?.name ?? "You",
              role: can(s.user, "community") ? "Moderator" : hasPanel(s.user, "mentor") ? "Mentor" : "Member",
              at: new Date().toISOString(),
              votes: 0,
              views: 1,
              replies: [],
            },
            ...s.threads,
          ],
        }));
        return id;
      },
      addReply: (threadId, body) =>
        set((s) => ({
          threads: s.threads.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  replies: [
                    ...t.replies,
                    { id: "r" + Date.now(), author: s.user?.name ?? "You", role: "Member", body, at: new Date().toISOString(), votes: 0 },
                  ],
                }
              : t,
          ),
        })),
      voteThread: (threadId) => set((s) => ({ threads: s.threads.map((t) => (t.id === threadId ? { ...t, votes: t.votes + 1 } : t)) })),
      toggleGroup: (id) =>
        set((s) => ({ joinedGroups: s.joinedGroups.includes(id) ? s.joinedGroups.filter((g) => g !== id) : [...s.joinedGroups, id] })),
      saveExam: (id, score) => set((s) => ({ examResults: { ...s.examResults, [id]: { score, at: new Date().toISOString() } } })),
      saveLab: (id, score) => set((s) => ({ labResults: { ...s.labResults, [id]: { score, at: new Date().toISOString() } } })),
      toggleLive: (id) =>
        set((s) => ({
          registeredLive: s.registeredLive.includes(id) ? s.registeredLive.filter((x) => x !== id) : [...s.registeredLive, id],
        })),
      saveBook: (b) => set((s) => ({ books: s.books.some((x) => x.id === b.id) ? s.books.map((x) => (x.id === b.id ? b : x)) : [b, ...s.books] })),
      deleteBook: (id) => set((s) => ({ books: s.books.filter((b) => b.id !== id), cart: s.cart.filter((c) => c.bookId !== id) })),
      addToCart: (bookId, qty = 1) =>
        set((s) => {
          const cur = s.cart.find((c) => c.bookId === bookId);
          return { cart: cur ? s.cart.map((c) => (c.bookId === bookId ? { ...c, qty: c.qty + qty } : c)) : [...s.cart, { bookId, qty }] };
        }),
      setCartQty: (bookId, qty) => set((s) => ({ cart: qty <= 0 ? s.cart.filter((c) => c.bookId !== bookId) : s.cart.map((c) => (c.bookId === bookId ? { ...c, qty } : c)) })),
      placeOrder: (o) => {
        const id = "BK-26-" + String(Date.now()).slice(-4);
        set((s) => {
          const items = s.cart.flatMap((c) => {
            const b = s.books.find((x) => x.id === c.bookId);
            return b ? [{ bookId: b.id, qty: c.qty, price: b.price }] : [];
          });
          const order: BookOrder = { ...o, id, items, total: orderTotal(items, o.delivery), status: o.payment === "Cash at the stall" ? "pending" : "paid", at: new Date().toISOString() };
          const books = s.books.map((b) => {
            const it = items.find((i) => i.bookId === b.id);
            return it ? { ...b, stock: isDigital(b) ? b.stock : Math.max(0, b.stock - it.qty), sold: b.sold + it.qty } : b;
          });
          return { bookOrders: [order, ...s.bookOrders], books, cart: [] };
        });
        return id;
      },
      setOrderStatus: (id, status) => set((s) => ({ bookOrders: s.bookOrders.map((o) => (o.id === id ? { ...o, status } : o)) })),
    }),
    [state, ready, toasts, toast, dismiss],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
}
