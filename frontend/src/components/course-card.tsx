"use client";

import Link from "next/link";
import { Clock, Languages, Star } from "lucide-react";
import { Badge, Cover } from "@/components/ui";
import { courseDept, lessonCount, type Course } from "@/lib/data";
import { useT } from "@/lib/i18n";

/* One course card used by the department pages, the catalogue and the home page. */
export function CourseCard({ c, href, showDept = false }: { c: Course; href?: string; showDept?: boolean }) {
  const { t, n, lang } = useT();
  const d = courseDept(c);
  return (
    <Link href={href ?? `/courses/${c.slug}`} className="glass lift group flex flex-col overflow-hidden">
      <Cover code={c.code} hue={c.hue} category={c.category} className="h-32" />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap gap-1.5">
          {showDept && <Badge tone="accent">{lang === "bn" ? d.nameBn : d.name}</Badge>}
          <Badge>{t(c.category)}</Badge>
          <Badge tone={c.type === "Live cohort" ? "rose" : c.type === "Certificate programme" ? "orchid" : c.type === "Case clinic" ? "amber" : "neutral"}>{t(c.type)}</Badge>
          {c.status === "review" && <Badge tone="amber">{t("Coming soon")}</Badge>}
        </div>
        <h3 className="mt-3 font-semibold leading-snug">{c.title}</h3>
        <p className="mt-1.5 line-clamp-2 text-sm text-muted">{c.summary}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-xs text-faint">
          <span>{t(c.level)}</span>
          <span className="flex items-center gap-1">
            <Clock size={12} /> {n(c.hours)} {t("h")}, {n(lessonCount(c))} {t("lessons")}
          </span>
          <span className="flex items-center gap-1">
            <Languages size={12} /> {t(c.language)}
          </span>
          {c.learners > 0 && (
            <span className="tnum ml-auto flex items-center gap-1 text-muted">
              <Star size={12} className="fill-amber text-amber" /> {n(c.rating)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
