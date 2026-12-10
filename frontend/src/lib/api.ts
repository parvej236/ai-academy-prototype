/* Client for the FastAPI backend, reached through the /api/v1 proxy in
   next.config.ts. Sessions live in httpOnly cookies, so there is no token
   handling here: when the access token has expired, the client refreshes
   once (shared by concurrent requests) and retries. */

export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.data = data;
  }
}

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  org: string;
  work_group: string | null;
  occupation: string | null;
  lang: "en" | "bn";
  status: "pending" | "active" | "suspended";
  email_verified: boolean;
  plan: "none" | "monthly" | "professional" | "firm";
  created_at: string;
  roles: RoleBrief[];
  permissions: string[]; // a super admin gets every key
  is_super_admin: boolean;
  panels: ("student" | "mentor" | "admin")[];
};

export type RoleBrief = { id: string; key: string; name: string };

let refreshing: Promise<boolean> | null = null;

/* One refresh at a time; a "refresh_race" (another tab won) still counts as success. */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin" })
    .then((r) => r.ok || r.status === 409)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

type Opts = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; query?: Record<string, string | number | boolean | undefined | null> };

export async function api<T>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const qs = opts.query
    ? "?" +
      new URLSearchParams(
        Object.entries(opts.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : "";
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}${qs}`, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }

  // expired or missing access cookie: refresh once, then retry (never for the auth endpoints themselves)
  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    if (await refreshSession()) return api<T>(path, opts, false);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const d = data?.detail;
    if (d && typeof d === "object") {
      const { code, message, fields, ...rest } = d as { code?: string; message?: string; fields?: Record<string, string> };
      throw new ApiError(res.status, code ?? "error", message ?? "Something went wrong.", fields ?? {}, rest);
    }
    throw new ApiError(res.status, res.status >= 500 ? "server" : "error", res.status >= 500 ? "The server had a problem. Try again in a moment." : "Something went wrong.");
  }
  return data as T;
}

export const errorText = (e: unknown, fallback = "Something went wrong.") => (e instanceof ApiError ? e.message : fallback);
