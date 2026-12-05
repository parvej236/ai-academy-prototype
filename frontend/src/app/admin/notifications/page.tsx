"use client";

import { useState } from "react";
import { BellRing, Mail, Megaphone, MessageSquareText, Send } from "lucide-react";
import { Badge, PageHeader, Switch, cx } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import { EmptyRow, FilterBar, FilterSelect, ListPanel, ListTabs, MobileList, SearchField, Section, StatStrip, TableBox } from "@/components/admin-list";
import { notificationRules } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

const channels = ["Email", "In-app", "SMS"];
const audiences = ["All AI Academy users", "Paid subscribers", "Importers", "C&F Agents", "Tax Practitioners", "Firm admins"];
type Sent = { id: number; title: string; audience: string; channels: string[]; at: string };

export default function Notifications() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"rules" | "announce">("rules");
  const [rules, setRules] = useState(notificationRules);
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [b, setB] = useState({ audience: audiences[0], title: "", body: "", channels: ["Email", "In-app"] });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<Sent[]>([]);

  const rows = rules.filter((r) => (!q.trim() || `${r.event} ${r.audience}`.toLowerCase().includes(q.trim().toLowerCase())) && (!state || (state === "on" ? r.on : !r.on)));
  const toggleCh = (id: string, ch: string) => setRules(rules.map((r) => (r.id !== id ? r : { ...r, channels: r.channels.includes(ch) ? r.channels.filter((c) => c !== ch) : [...r.channels, ch] })));
  const setOn = (id: string, v: boolean) => setRules(rules.map((x) => (x.id === id ? { ...x, on: v } : x)));

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (b.title.trim().length < 3) er.title = t("Add a title.");
    if (b.body.trim().length < 10) er.body = t("Write the message.");
    if (!b.channels.length) er.channels = t("Pick at least one channel.");
    setErrs(er);
    if (Object.keys(er).length) return;
    setSent([{ id: sent.length + 1, title: b.title.trim(), audience: b.audience, channels: b.channels, at: new Date().toISOString() }, ...sent]);
    toast(`${t("Announcement sent to")} ${t(b.audience)}`);
    setB({ ...b, title: "", body: "" });
  };

  return (
    <>
      <PageHeader title="Notifications" sub="Automatic notifications for academy events, and one-off announcements." />

      <StatStrip
        items={[
          { label: "Automatic notifications on", value: `${n(rules.filter((r) => r.on).length)}/${n(rules.length)}`, icon: BellRing },
          { label: "Sent by email", value: n(rules.filter((r) => r.on && r.channels.includes("Email")).length), icon: Mail },
          { label: "Sent by SMS", value: n(rules.filter((r) => r.on && r.channels.includes("SMS")).length), icon: MessageSquareText },
          { label: "Announcements this session", value: n(sent.length), icon: Megaphone },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "rules", label: "Automatic notifications", count: rules.length },
          { id: "announce", label: "Announcements" },
        ]}
      />

      {tab === "rules" ? (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr]">
            <SearchField label="Search notifications" placeholder="Event or audience" value={q} onChange={setQ} />
            <FilterSelect any="On and off" value={state} onChange={setState} options={[["on", "Switched on"], ["off", "Switched off"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={rows.length === 0} empty="No notifications match those filters.">
              {rows.map((r) => (
                <li key={r.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className={cx("min-w-0", !r.on && "opacity-50")}>
                      <p className="font-semibold">{t(r.event)}</p>
                      <p className="text-sm text-muted">{t(r.audience)}</p>
                    </div>
                    <Switch on={r.on} onChange={(v) => setOn(r.id, v)} label={t(r.event)} />
                  </div>
                  <div className={cx("mt-3 flex flex-wrap gap-2", !r.on && "opacity-50")}>
                    {channels.map((c) => (
                      <label key={c} className="flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={r.channels.includes(c)} onChange={() => toggleCh(r.id, c)} />
                        {t(c)}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Event")}</th>
                  <th className="!pl-6">{t("Sent to")}</th>
                  {channels.map((c) => (
                    <th key={c} className="w-px whitespace-nowrap !pl-6 text-center">
                      {t(c)}
                    </th>
                  ))}
                  <th className="w-px whitespace-nowrap !pl-6">{t("On")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className={cx("font-medium", !r.on && "opacity-50")}>{t(r.event)}</td>
                    <td className={cx("!pl-6 text-muted", !r.on && "opacity-50")}>{t(r.audience)}</td>
                    {channels.map((c) => (
                      <td key={c} className="!pl-6 text-center">
                        <input type="checkbox" checked={r.channels.includes(c)} onChange={() => toggleCh(r.id, c)} className="h-4 w-4 accent-[var(--accent)]" aria-label={`${t(r.event)}: ${t(c)}`} />
                      </td>
                    ))}
                    <td className="!pl-6">
                      <Switch on={r.on} onChange={(v) => setOn(r.id, v)} label={t(r.event)} />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow cols={6} text="No notifications match those filters." />}
              </tbody>
            </TableBox>
          </ListPanel>
        </>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <form onSubmit={send} noValidate className="glass relative h-fit overflow-hidden !rounded-none">
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <RequiredNote />
              <Field label="Audience" wide required>
                <select className={inputCls} value={b.audience} onChange={(e) => setB({ ...b, audience: e.target.value })}>
                  {audiences.map((a) => (
                    <option key={a} value={a}>
                      {t(a)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Title" error={errs.title} wide required>
                <input className={inputCls} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder={t("e.g. New SRO on regulatory duty")} />
              </Field>
              <Field label="Message" error={errs.body} wide required>
                <textarea rows={5} className="field !rounded-lg !bg-white" value={b.body} onChange={(e) => setB({ ...b, body: e.target.value })} />
              </Field>
              <fieldset className="sm:col-span-2">
                <legend className="mb-1.5 text-[0.8rem] font-medium">
                  {t("Channels")}
                  <span className="ml-0.5 text-rose" aria-hidden>
                    *
                  </span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {channels.map((c) => (
                    <label key={c} className="flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--accent)]"
                        checked={b.channels.includes(c)}
                        onChange={() => setB({ ...b, channels: b.channels.includes(c) ? b.channels.filter((x) => x !== c) : [...b.channels, c] })}
                      />
                      {t(c)}
                    </label>
                  ))}
                </div>
                {errs.channels && <span className="mt-1 block text-xs text-rose">{errs.channels}</span>}
              </fieldset>
            </div>
            <div className="flex justify-end gap-2 border-t border-line bg-[#faf9f7] px-4 py-3 sm:px-5">
              <button className="btn btn-primary !rounded-lg">
                <Send size={15} /> {t("Send announcement")}
              </button>
            </div>
          </form>
          <Section title="Sent" meta="Announcements sent from this page" className="h-fit">
            {sent.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted sm:px-5">{t("Nothing sent yet.")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {sent.map((s) => (
                  <li key={s.id} className="px-4 py-3 sm:px-5">
                    <p className="font-medium">{s.title}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-faint">
                      {t(s.audience)} ·{" "}
                      {s.channels.map((c) => (
                        <Badge key={c}>{t(c)}</Badge>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </>
  );
}
