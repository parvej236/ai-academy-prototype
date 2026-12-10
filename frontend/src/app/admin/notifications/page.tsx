"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BellRing, Lock, Mail, Megaphone, Save, Send, Trash2 } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { CardAction, ConfirmButtons, EmptyRow, ListPanel, ListTabs, MobileList, Pager, RowAction, StatStrip, TableBox, headerBtn } from "@/components/admin-list";
import { fmtDate } from "@/lib/data";
import { api, errorText } from "@/lib/api";
import type { Page } from "@/lib/admin-users";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/* Admin → Notifications. Automatic messages (what the academy sends on its
   own, in the app and by email) and announcements an admin writes. */

type Rule = { event: string; label: string; audience: string; about: string; in_app: boolean; email: boolean; email_locked: boolean; sent_30d: number };
type Announcement = { id: string; title: string; body: string; href: string | null; audience: string; audience_label: string; channels: string[]; recipients: number; emails_queued: number; read: number; sent_by: string | null; created_at: string };

export default function Notifications() {
  const { t, n } = useT();
  const [tab, setTab] = useState<"rules" | "announce">("rules");
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read ?tab= once on mount
    if (new URLSearchParams(window.location.search).get("tab") === "announce") setTab("announce");
    api<Rule[]>("/admin/notifications/rules").then(setRules).catch(() => setRules([]));
    api<Page<Announcement>>("/admin/announcements", { query: { size: 1 } })
      .then((p) => setTotal(p.total))
      .catch(() => {});
  }, []);

  const sent30 = rules?.reduce((a, r) => a + r.sent_30d, 0) ?? 0;
  const emailOn = rules?.filter((r) => r.email).length ?? 0;

  return (
    <>
      <PageHeader
        title="Notifications"
        sub="What the academy tells people on its own, and announcements you send. In-app messages appear under the bell; email needs Email and sign-in set up."
        actions={
          <Link href="/admin/notifications/new" className={headerBtn}>
            <Megaphone size={15} /> {t("New announcement")}
          </Link>
        }
      />
      <StatStrip
        items={[
          { label: "Automatic messages", value: rules ? n(rules.length) : "—", icon: BellRing },
          { label: "Sent by email", value: rules ? `${n(emailOn)}/${n(rules.length)}` : "—", icon: Mail },
          { label: "Sent, last 30 days", value: rules ? n(sent30) : "—", icon: Send },
          { label: "Announcements", value: total === null ? "—" : n(total), icon: Megaphone },
        ]}
      />
      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "rules", label: "Automatic messages" },
          { id: "announce", label: "Announcements", count: total ?? undefined },
        ]}
      />
      {tab === "rules" ? <Rules rules={rules} setRules={setRules} /> : <Announcements onCount={setTotal} />}
    </>
  );
}

function Rules({ rules, setRules }: { rules: Rule[] | null; setRules: (r: Rule[]) => void }) {
  const { toast } = useStore();
  const { t, n } = useT();
  const [draft, setDraft] = useState<Rule[] | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = draft ?? rules;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(rules);

  const flip = (event: string, k: "in_app" | "email", v: boolean) => setDraft((rows ?? []).map((r) => (r.event === event ? { ...r, [k]: v } : r)));
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const out = await api<Rule[]>("/admin/notifications/rules", { method: "PUT", body: Object.fromEntries(draft.map((r) => [r.event, { in_app: r.in_app, email: r.email }])) });
      setRules(out);
      setDraft(null);
      toast(t("Notification rules saved"));
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  };

  if (!rows) return <p className="py-10 text-center text-sm text-muted">{t("Loading…")}</p>;
  return (
    <>
      {dirty && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber/30 bg-amber/[0.06] px-4 py-2.5 text-sm">
          {t("You have unsaved changes.")}
          <span className="flex gap-2">
            <button className="btn btn-ghost btn-sm !rounded-lg" onClick={() => setDraft(null)} disabled={busy}>
              {t("Undo")}
            </button>
            <button className="btn btn-primary btn-sm !rounded-lg" onClick={save} disabled={busy}>
              <Save size={14} /> {busy ? t("Saving…") : t("Save changes")}
            </button>
          </span>
        </div>
      )}
      <ListPanel>
        <MobileList isEmpty={rows.length === 0} empty="No automatic messages.">
          {rows.map((r) => (
            <li key={r.event} className="p-4">
              <p className="font-semibold">{t(r.label)}</p>
              <p className="text-xs text-faint">
                {t(r.audience)} · {t(r.about)}
              </p>
              <div className="mt-3 flex flex-wrap gap-5 text-sm">
                <span className="flex items-center gap-2">
                  <Switch on={r.in_app} onChange={(v) => flip(r.event, "in_app", v)} label={t("In the app")} /> {t("In the app")}
                </span>
                <span className="flex items-center gap-2">
                  {r.email_locked ? <Lock size={14} className="text-faint" /> : <Switch on={r.email} onChange={(v) => flip(r.event, "email", v)} label={t("Email")} />} {t("Email")}
                </span>
              </div>
            </li>
          ))}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Message")}</th>
              <th className="!pl-6">{t("Goes to")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-center">{t("In the app")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-center">{t("Email")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Last 30 days")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.event}>
                <td>
                  <span className="block font-medium">{t(r.label)}</span>
                  <span className="block text-xs text-faint">{t(r.about)}</span>
                </td>
                <td className="!pl-6 text-muted">{t(r.audience)}</td>
                <td className="!pl-6 text-center">
                  <span className="inline-flex">
                    <Switch on={r.in_app} onChange={(v) => flip(r.event, "in_app", v)} label={`${t(r.label)}: ${t("In the app")}`} />
                  </span>
                </td>
                <td className="!pl-6 text-center">
                  {r.email_locked ? (
                    <span className="inline-flex items-center gap-1 text-xs text-faint" title={t("Security messages always go by email.")}>
                      <Lock size={13} /> {t("Always")}
                    </span>
                  ) : (
                    <span className="inline-flex">
                      <Switch on={r.email} onChange={(v) => flip(r.event, "email", v)} label={`${t(r.label)}: ${t("Email")}`} />
                    </span>
                  )}
                </td>
                <td className="tnum !pl-6 text-right">{n(r.sent_30d)}</td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={5} text="No automatic messages." />}
          </tbody>
        </TableBox>
      </ListPanel>
      <p className="mt-3 text-xs text-faint">{t("Turning both off stops that message. Password and security messages always go by email.")}</p>
    </>
  );
}

function Announcements({ onCount }: { onCount: (n: number) => void }) {
  const { toast } = useStore();
  const { t, n } = useT();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<Page<Announcement> | null>(null);
  const [err, setErr] = useState("");
  const [del, setDel] = useState<Announcement | null>(null);
  const [view, setView] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr("");
      const p = await api<Page<Announcement>>("/admin/announcements", { query: { page, size } });
      setData(p);
      onCount(p.total);
    } catch (e) {
      setErr(errorText(e, "Couldn't load announcements."));
    }
  }, [page, size, onCount]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when paging changes
    load();
  }, [load]);

  const ch = (a: Announcement) => a.channels.map((c) => t(c === "email" ? "Email" : "In the app")).join(" + ");
  const pct = (a: Announcement) => (a.recipients ? Math.round((a.read / a.recipients) * 100) : 0);

  return (
    <>
      {err && <p className="mb-3 text-sm text-rose">{err}</p>}
      <ListPanel>
        <MobileList isEmpty={!!data && data.items.length === 0} empty="No announcements yet. Send one with New announcement.">
          {data?.items.map((a) => (
            <li key={a.id} className="p-4">
              <button className="text-left font-semibold hover:text-accent-ink" onClick={() => setView(a)}>
                {a.title}
              </button>
              <p className="text-xs text-faint">
                {fmtDate(a.created_at)} · {t(a.audience_label)} · {ch(a)}
              </p>
              <p className="tnum mt-1 text-sm text-muted">
                {n(a.recipients)} {t("people")} · {n(pct(a))}% {t("read")}
              </p>
              <div className="mt-3 grid">
                <CardAction icon={Trash2} label="Delete" danger onClick={() => setDel(a)} />
              </div>
            </li>
          ))}
          {!data && !err && <li className="px-4 py-10 text-center text-sm text-muted">{t("Loading…")}</li>}
        </MobileList>
        <TableBox>
          <thead>
            <tr>
              <th>{t("Announcement")}</th>
              <th className="!pl-6">{t("Sent to")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("People")}</th>
              <th className="w-px whitespace-nowrap !pl-6 text-right">{t("Read")}</th>
              <th className="w-px whitespace-nowrap !pl-6">{t("Sent")}</th>
              <th className="w-px whitespace-nowrap text-right">
                <span className="sr-only">{t("Actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((a) => (
              <tr key={a.id}>
                <td>
                  <button className="block text-left font-medium hover:text-accent-ink hover:underline" onClick={() => setView(a)}>
                    {a.title}
                  </button>
                  <span className="block max-w-[420px] truncate text-xs text-faint">{a.body}</span>
                </td>
                <td className="!pl-6">
                  <span className="block">{t(a.audience_label)}</span>
                  <span className="block text-xs text-faint">{ch(a)}</span>
                </td>
                <td className="tnum !pl-6 text-right">{n(a.recipients)}</td>
                <td className="tnum whitespace-nowrap !pl-6 text-right">{n(pct(a))}%</td>
                <td className="whitespace-nowrap !pl-6">
                  <span className="block">{fmtDate(a.created_at)}</span>
                  <span className="block text-xs text-faint">{a.sent_by ?? t("System")}</span>
                </td>
                <td className="whitespace-nowrap text-right">
                  <RowAction icon={Trash2} label="Delete" danger onClick={() => setDel(a)} />
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && <EmptyRow cols={6} text="No announcements yet. Send one with New announcement." />}
            {!data && !err && <EmptyRow cols={6} text="Loading…" />}
          </tbody>
        </TableBox>
        {data && <Pager total={data.total} page={page} size={size} none="No announcements" onPage={setPage} onSize={(v) => (setSize(v), setPage(1))} />}
      </ListPanel>

      <Modal open={!!view} onClose={() => setView(null)} title={view?.title ?? ""}>
        {view && (
          <div>
            <p className="text-xs text-faint">
              {fmtDate(view.created_at)} · {t(view.audience_label)} · {ch(view)}
            </p>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{view.body}</p>
            {view.href && (
              <p className="mt-3 text-sm">
                {t("Link")}: <code className="text-accent-ink">{view.href}</code>
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge>
                {n(view.recipients)} {t("people")}
              </Badge>
              <Badge tone="mint">
                {n(view.read)} {t("read")}
              </Badge>
              {view.channels.includes("email") && (
                <Badge tone="cyan">
                  {n(view.emails_queued)} {t("emails sent")}
                </Badge>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!del} onClose={() => !busy && setDel(null)} title={t("Delete this announcement?")}>
        {del && (
          <div>
            <p className="font-semibold">{del.title}</p>
            <p className="mt-2 text-sm text-muted">{t("It's removed from everyone's notifications. Emails already sent can't be taken back.")}</p>
            <ConfirmButtons
              confirm="Delete"
              icon={Trash2}
              busy={busy}
              onCancel={() => setDel(null)}
              onConfirm={async () => {
                setBusy(true);
                try {
                  await api(`/admin/announcements/${del.id}`, { method: "DELETE" });
                  toast(t("Announcement deleted"), "warn");
                  setDel(null);
                  load();
                } catch (e) {
                  toast(errorText(e), "err");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
