/* AI Academy assistant, answered by Google Gemini.

   Runs on the server so the API key never reaches the browser. Set
   GEMINI_API_KEY (and optionally GEMINI_MODEL) in frontend/.env.local.
   Without a key this route answers { fallback: true } and the assistant
   uses its built-in matcher.

   Gemini is grounded on a compact map of the site and must reply with
   JSON: a short answer plus links. Every link is checked against the
   site's real routes before it is returned, so the model can't send
   people to pages that don't exist. Only the question, the language and
   the visitor's role and plan are sent; no names or emails. */

import { courses, departments, plans } from "@/lib/data";
import { booksSeed, stall } from "@/lib/books";

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const pages: [string, string][] = [
  ["/", "Home"],
  ["/departments", "The four departments: Customs, VAT, Tax, Judgement"],
  ...departments.map((d): [string, string] => [`/departments/${d.id}`, `${d.name} department: ${d.tagline}`]),
  ["/courses", "Search all courses"],
  ["/books", "Book stall: faculty books sold at their own price, no plan needed, QR code on every copy"],
  ["/books/scan", "Scan a book or order QR code"],
  ["/books/cart", "Book cart and checkout (pickup or courier; cash, bKash or card)"],
  ["/live", "Public live class schedule"],
  ["/pricing", "Plans and pricing"],
  ["/verify", "Verify a certificate by serial number"],
  ["/about", "About AI Academy, office address and contact"],
  ["/signup", "Create an account (Google, Apple or email)"],
  ["/login", "Log in"],
  ["/app", "Student dashboard: progress, skill gaps, learning path"],
  ["/app/courses", "My courses"],
  ["/app/lab", "Practical lab: argue real consignments with an AI officer"],
  ["/app/exams", "Exams: MCQs, case studies, viva board"],
  ["/app/live", "My live classes and recordings"],
  ["/app/community", "Community forum groups"],
  ["/app/mentor", "My mentor and monthly reports (Professional plan)"],
  ["/app/certificates", "My certificates"],
  ["/app/settings", "Plan and account settings"],
  ["/admin", "Admin overview (admins only)"],
  ["/admin/books", "Admin: books, stock, orders, QR labels"],
  ["/admin/courses", "Admin: courses and CMS"],
  ["/mentor", "Mentor portal (mentors only)"],
];

const published = courses.filter((c) => c.status === "published");
const books = booksSeed.filter((b) => b.status === "published");
const allowed = new Set<string>([...pages.map(([p]) => p), ...published.map((c) => `/courses/${c.slug}`), ...books.map((b) => `/books/${b.id}`)]);

const siteMap = [
  "PAGES:",
  ...pages.map(([p, d]) => `${p} | ${d}`),
  "",
  "PLANS (books are not included in any plan; they are bought separately):",
  ...plans.map((p) => `${p.name}: ৳${p.price} per ${p.period}. ${p.features.join("; ")}`),
  "",
  "COURSES (href | title | department | type | hours):",
  ...published.map((c) => `/courses/${c.slug} | ${c.title} | ${c.department} | ${c.type} | ${c.hours}h`),
  "",
  "BOOKS (href | title | price | format):",
  ...books.map((b) => `/books/${b.id} | ${b.title} | ৳${b.price} | ${b.format}`),
  "",
  `BOOK STALL: ${stall.address}. ${stall.hours}.`,
].join("\n");

const system = `You are the assistant on the AI Academy website (Tradevics AI), which trains Bangladesh's importers, C&F agents, freight forwarders and tax practitioners in customs, VAT, income tax and appeals.

Your job is to help visitors find and use the site's features quickly. Answer in 1 to 3 short sentences, plainly, then give up to 4 links that take them straight to what they need.

Rules:
- Use only the facts and links in the SITE MAP below. Never invent pages, prices, courses or books.
- Every link href must be copied exactly from the SITE MAP.
- Reply in Bangla when the visitor writes in Bangla or the language is "bn"; otherwise reply in English. Link labels follow the same language.
- Courses, the lab, exams, live classes, mentors and the community need a plan. Books never need a plan.
- If the visitor has no plan and asks about a paid feature, mention that it comes with a plan and link /pricing.
- For legal or tax advice beyond finding content, point to the relevant course or the Judgement department instead of advising.
- Return JSON only, matching the schema.

SITE MAP
${siteMap}`;

type Turn = { from: "me" | "ai"; text: string };

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  // not configured yet: tell the client to use its built-in matcher (no error noise)
  if (!key) return Response.json({ fallback: true, reason: "not_configured" });

  let body: { question?: string; lang?: string; role?: string; plan?: string; history?: Turn[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const question = String(body.question ?? "").slice(0, 500).trim();
  if (!question) return Response.json({ error: "empty" }, { status: 400 });
  const history = (Array.isArray(body.history) ? body.history : []).slice(-6).map((t) => ({
    role: t.from === "me" ? "user" : "model",
    parts: [{ text: String(t.text ?? "").slice(0, 600) }],
  }));
  const visitor = `[visitor: language=${body.lang === "bn" ? "bn" : "en"}, role=${body.role || "guest"}, plan=${body.plan || "none"}]`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [...history, { role: "user", parts: [{ text: `${visitor}\n${question}` }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 700,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            text: { type: "STRING" },
            actions: {
              type: "ARRAY",
              items: { type: "OBJECT", properties: { label: { type: "STRING" }, href: { type: "STRING" }, sub: { type: "STRING" } }, required: ["label", "href"] },
            },
          },
          required: ["text", "actions"],
        },
      },
    }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);

  if (!res || !res.ok) return Response.json({ error: "upstream", status: res?.status ?? 0 }, { status: 502 });

  try {
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
    const out = JSON.parse(raw) as { text?: string; actions?: { label?: string; href?: string; sub?: string }[] };
    const actions = (out.actions ?? [])
      .filter((a) => a.href && allowed.has(a.href) && a.label)
      .slice(0, 4)
      .map((a) => ({ label: String(a.label).slice(0, 80), href: a.href as string, sub: a.sub ? String(a.sub).slice(0, 80) : undefined }));
    const text = String(out.text ?? "").slice(0, 700).trim();
    if (!text) throw new Error("empty");
    return Response.json({ text, actions, model: MODEL });
  } catch {
    return Response.json({ error: "parse" }, { status: 502 });
  }
}
