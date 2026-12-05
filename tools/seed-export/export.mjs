// Exports the frontend's dummy data as the backend's seed file, so both
// start from the same courses, books, plans and community content.
// Usage (Node 22.6+, which runs TypeScript directly):
//   node --no-warnings tools/seed-export/export.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const d = await import(path.join(root, "frontend/src/lib/data.ts"));
const b = await import(path.join(root, "frontend/src/lib/books.ts"));

const out = {
  departments: d.departments,
  plans: d.plans,
  courses: d.courses,
  books: b.booksSeed,
  orders: b.ordersSeed,
  liveClasses: d.liveClasses,
  forumGroups: d.forumGroups,
  forumThreads: d.forumThreads,
  certificates: d.certificates,
};
const file = path.join(root, "backend/app/seed/data.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log("wrote", path.relative(root, file), Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
