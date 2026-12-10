/* Live classes in the admin panel: types and Bangladesh-time helpers.

   Every date and time the admin sees or types is Bangladesh time
   (Asia/Dhaka, UTC+6, no daylight saving), whatever the browser's zone.
   Dates are "YYYY-MM-DD" strings and times "HH:MM" (24-hour). */

export type LiveStatus = "scheduled" | "live" | "recorded";

export type LiveRow = {
  id: string;
  title: string;
  description: string;
  course_slug: string | null;
  course_title: string | null;
  starts_at: string;
  ends_at: string;
  minutes: number;
  instructor_id: string | null;
  expert: string;
  expert_title: string;
  meeting_url: string;
  record: boolean;
  status: LiveStatus;
  registered: number;
  clash: boolean; // the expert is double-booked
};

export type LiveStats = { live: number; upcoming: number; this_week: number; recorded: number; registrations: number; clashes: number };

export type Clash = { kind: "expert" | "tight" | "overlap"; id: string; title: string; expert: string; starts_at: string; minutes: number };
export type Slot = { date: string; time: string; label: string };
export type CheckResult = { clashes: Clash[]; slots: Slot[]; past: boolean };

export type ExpertOption = { id: string; name: string; email: string; role: string; org: string; courses: number };
export type LiveOptions = { experts: ExpertOption[]; courses: { slug: string; title: string }[] };

export const statusName: Record<LiveStatus, string> = { live: "Live now", scheduled: "Scheduled", recorded: "Ended" };
export const statusTone = { live: "rose", scheduled: "accent", recorded: "neutral" } as const;

const OFFSET = 6 * 60 * 60 * 1000;

/** The Bangladesh date and time of an ISO instant. */
export function bdParts(iso: string): { date: string; time: string } {
  const s = new Date(Date.parse(iso) + OFFSET).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

/** A Bangladesh date and time as ISO with its offset. */
export const fromBd = (date: string, time: string) => `${date}T${time}:00+06:00`;

export const todayBd = () => bdParts(new Date().toISOString()).date;
export const nowBd = () => bdParts(new Date().toISOString());

/** Add days to a "YYYY-MM-DD" date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** "7:00 PM" */
export function fmtTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "7p", "7:30p": short, for calendar chips */
export function shortTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

const fmt = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** "Thu 10 Dec 2026" */
export const fmtDay = (date: string, year = true) => fmt(date, { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
/** "December 2026" */
export const fmtMonth = (date: string) => fmt(date, { month: "long", year: "numeric" });

/** "Thu 10 Dec, 7:00 PM" for an ISO instant, in Bangladesh time. */
export function fmtWhen(iso: string): string {
  const p = bdParts(iso);
  return `${fmtDay(p.date, false)}, ${fmtTime(p.time)}`;
}

export function fmtLength(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
