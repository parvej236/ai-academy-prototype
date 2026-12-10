/* The live department list. data.ts holds the seeded four so pages render at
   once; the first useDepartments() call fetches /departments and replaces the
   contents of that array in place, so getDepartment() sees departments added
   in the admin panel too. Components that call the hook re-render when it
   arrives. */

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { departments, type Department } from "@/lib/data";

type ApiDept = {
  id: string;
  name: string;
  name_bn: string;
  tagline: string;
  description: string;
  cover_url: string;
  hue: number;
  learners: number;
  categories: string[];
  for_who: string[];
};

const toDept = (d: ApiDept): Department => ({
  id: d.id,
  name: d.name,
  nameBn: d.name_bn || d.name,
  tagline: d.tagline,
  description: d.description,
  cover: d.cover_url || undefined,
  hue: d.hue,
  learners: d.learners,
  categories: d.categories,
  forWho: d.for_who,
});

let list: Department[] = [...departments];
let loaded = false;
let pending: Promise<void> | null = null;
const subs = new Set<() => void>();

/* fetch (again) and tell every subscriber; call after an admin change */
export function refreshDepartments(): Promise<void> {
  pending = api<ApiDept[]>("/departments")
    .then((rows) => {
      list = rows.map(toDept);
      departments.splice(0, departments.length, ...list);
      loaded = true;
      subs.forEach((f) => f());
    })
    .catch(() => {
      pending = null; // keep the seeded list; try again on the next mount
      loaded = true; // settled: stop waiting for a department that isn't seeded
      list = [...list];
      subs.forEach((f) => f());
    });
  return pending;
}

const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/* every department, live; `loaded` is false until the first fetch settles */
export function useDepartments() {
  const depts = useSyncExternalStore(
    subscribe,
    () => list,
    () => list,
  );
  useEffect(() => {
    if (!pending) refreshDepartments();
  }, []);
  return { departments: depts, loaded };
}
