"use client";

import { useState } from "react";
import { Check, Flag, MessagesSquare, Pencil, Pin, PinOff, Plus, Trash2, UsersRound } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import {
  CardAction,
  ConfirmButtons,
  EmptyRow,
  FilterBar,
  FilterSelect,
  ListPanel,
  ListTabs,
  MobileList,
  Pager,
  RowAction,
  SearchField,
  StatStrip,
  TableBox,
  headerBtn,
  usePaging,
} from "@/components/admin-list";
import { fmtDate, forumGroups as seed, forumThreads, type ForumThread } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Group = (typeof seed)[number] & { open: boolean; approval: boolean };
type Draft = { id?: string; name: string; description: string; moderators: string };

export default function AdminCommunity() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"groups" | "threads" | "reported">("groups");
  const [groups, setGroups] = useState<Group[]>(seed.map((g) => ({ ...g, open: true, approval: g.id === "tax" })));
  const [threads, setThreads] = useState(forumThreads);

  const [q, setQ] = useState("");
  const [access, setAccess] = useState("");
  const [q2, setQ2] = useState("");
  const [groupF, setGroupF] = useState("");
  const [pinF, setPinF] = useState("");

  const [draft, setDraft] = useState<Draft | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [delGroup, setDelGroup] = useState<Group | null>(null);
  const [delThread, setDelThread] = useState<ForumThread | null>(null);

  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "—";
  const flagged = threads.filter((x) => x.flagged);
  const members = groups.reduce((s, g) => s + g.members, 0);

  const shownGroups = groups.filter((g) => {
    const s = q.trim().toLowerCase();
    return (
      (!s || `${g.name} ${g.description} ${g.moderators.join(" ")}`.toLowerCase().includes(s)) &&
      (!access || (access === "open" ? g.open : access === "closed" ? !g.open : g.approval))
    );
  });
  const groupPage = usePaging(shownGroups);

  const shownThreads = threads.filter((x) => {
    const s = q2.trim().toLowerCase();
    return (!s || `${x.title} ${x.author}`.toLowerCase().includes(s)) && (!groupF || x.group === groupF) && (!pinF || (pinF === "pinned" ? x.pinned : !x.pinned));
  });
  const threadPage = usePaging(shownThreads);
  const flaggedPage = usePaging(flagged);

  const setGroup = (id: string, patch: Partial<Group>) => setGroups(groups.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const togglePin = (x: ForumThread) => {
    setThreads(threads.map((y) => (y.id === x.id ? { ...y, pinned: !y.pinned } : y)));
    toast(x.pinned ? t("Thread unpinned") : t("Thread pinned"));
  };
  const keep = (x: ForumThread) => {
    setThreads(threads.map((y) => (y.id === x.id ? { ...y, flagged: false } : y)));
    toast(t("Report dismissed"));
  };

  const openDraft = (g?: Group) => {
    setErrs({});
    setDraft(g ? { id: g.id, name: g.name, description: g.description, moderators: g.moderators.join(", ") } : { name: "", description: "", moderators: "" });
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const er: Record<string, string> = {};
    if (draft.name.trim().length < 3) er.name = t("Enter a group name.");
    else if (groups.some((g) => g.id !== draft.id && g.name.toLowerCase() === draft.name.trim().toLowerCase())) er.name = t("A group with this name already exists.");
    setErrs(er);
    if (Object.keys(er).length) return;
    const mods = draft.moderators.split(",").map((s) => s.trim()).filter(Boolean);
    const fields = { name: draft.name.trim(), description: draft.description.trim(), moderators: mods.length ? mods : ["Unassigned"] };
    if (draft.id) {
      setGroup(draft.id, fields);
      toast(t("Saved"));
    } else {
      setGroups([...groups, { id: "g" + Date.now(), members: 0, hue: 200, open: true, approval: false, ...fields }]);
      toast(`${t("Group created")}: ${fields.name}`);
    }
    setDraft(null);
  };

  const threadMeta = (x: ForumThread) => `${x.author} · ${fmtDate(x.at)}`;

  return (
    <>
      <PageHeader
        title="Community"
        sub="Professional discussion groups and moderation: who can join, which posts need approval, pinned threads and reported posts."
        actions={
          <button className={headerBtn} onClick={() => openDraft()}>
            <Plus size={16} strokeWidth={2.4} /> {t("New group")}
          </button>
        }
      />

      <StatStrip
        items={[
          { label: "Groups", value: n(groups.length), icon: MessagesSquare },
          { label: "Members", value: n(members.toLocaleString("en-IN")), icon: UsersRound },
          { label: "Pinned threads", value: n(threads.filter((x) => x.pinned).length), icon: Pin },
          { label: "Reported posts", value: n(flagged.length), icon: Flag, note: flagged.length ? t("to review") : "", tone: "amber" },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "groups", label: "Groups", count: groups.length },
          { id: "threads", label: "Threads", count: threads.length },
          { id: "reported", label: "Reported posts", count: flagged.length },
        ]}
      />

      {tab === "groups" && (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_1fr]">
            <SearchField label="Search groups" placeholder="Group, description or moderator" value={q} onChange={(v) => (setQ(v), groupPage.reset())} />
            <FilterSelect any="Any access" value={access} onChange={(v) => (setAccess(v), groupPage.reset())} options={[["open", "Open to all"], ["closed", "Invite only"], ["approval", "Posts need approval"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={shownGroups.length === 0} empty="No groups match those filters.">
              {groupPage.rows.map((g) => (
                <li key={g.id} className="p-4">
                  <p className="font-semibold">{g.name}</p>
                  <p className="text-sm text-muted">{g.description}</p>
                  <p className="mt-1 text-xs text-faint">
                    {n(g.members.toLocaleString("en-IN"))} {t("members")} · {g.moderators.join(", ")}
                  </p>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      {t("Open to all")}
                      <Switch on={g.open} onChange={(v) => setGroup(g.id, { open: v })} label={`${g.name}: ${t("Open to all")}`} />
                    </div>
                    <div className="flex items-center justify-between">
                      {t("Approve posts")}
                      <Switch on={g.approval} onChange={(v) => setGroup(g.id, { approval: v })} label={`${g.name}: ${t("Approve posts")}`} />
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={Pencil} label="Edit" onClick={() => openDraft(g)} />
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setDelGroup(g)} srLabel={`${t("Delete")} ${g.name}`} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Group")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Members")}</th>
                  <th className="!pl-6">{t("Moderators")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Open to all")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Approve posts")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupPage.rows.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <span className="block font-medium">{g.name}</span>
                      <span className="block max-w-sm text-xs text-faint">{g.description}</span>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{n(g.members.toLocaleString("en-IN"))}</td>
                    <td className="!pl-6 text-muted">{g.moderators.join(", ")}</td>
                    <td className="!pl-6">
                      <Switch on={g.open} onChange={(v) => setGroup(g.id, { open: v })} label={`${g.name}: ${t("Open to all")}`} />
                    </td>
                    <td className="!pl-6">
                      <Switch on={g.approval} onChange={(v) => setGroup(g.id, { approval: v })} label={`${g.name}: ${t("Approve posts")}`} />
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={Pencil} label="Edit" srLabel={`${t("Edit")} ${g.name}`} onClick={() => openDraft(g)} />
                        <RowAction icon={Trash2} label="Delete" srLabel={`${t("Delete")} ${g.name}`} danger onClick={() => setDelGroup(g)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {shownGroups.length === 0 && <EmptyRow cols={6} text="No groups match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...groupPage.pager} none="No groups" />
          </ListPanel>
        </>
      )}

      {tab === "threads" && (
        <>
          <FilterBar cols="lg:grid-cols-[1.6fr_repeat(2,1fr)]">
            <SearchField label="Search threads" placeholder="Title or author" value={q2} onChange={(v) => (setQ2(v), threadPage.reset())} />
            <FilterSelect any="Any group" value={groupF} onChange={(v) => (setGroupF(v), threadPage.reset())} options={groups.map((g) => [g.id, g.name] as const)} />
            <FilterSelect any="Pinned or not" value={pinF} onChange={(v) => (setPinF(v), threadPage.reset())} options={[["pinned", "Pinned"], ["unpinned", "Not pinned"]]} />
          </FilterBar>
          <ListPanel>
            <MobileList isEmpty={shownThreads.length === 0} empty="No threads match those filters.">
              {threadPage.rows.map((x) => (
                <li key={x.id} className="p-4">
                  <p className="flex items-start gap-1.5 font-semibold leading-snug">
                    {x.pinned && <Pin size={14} className="mt-1 shrink-0 text-accent-ink" aria-label={t("Pinned")} />}
                    <span>{x.title}</span>
                  </p>
                  <p className="mt-1 text-xs text-faint">
                    {groupName(x.group)} · {threadMeta(x)} · {n(x.replies.length)} {t("replies")}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <CardAction icon={x.pinned ? PinOff : Pin} label={x.pinned ? "Unpin" : "Pin"} onClick={() => togglePin(x)} />
                    <CardAction icon={Trash2} label="Delete" danger onClick={() => setDelThread(x)} />
                  </div>
                </li>
              ))}
            </MobileList>
            <TableBox>
              <thead>
                <tr>
                  <th>{t("Thread")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Group")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Replies")}</th>
                  <th className="w-px whitespace-nowrap !pl-6">{t("Votes")}</th>
                  <th className="w-px whitespace-nowrap text-right">
                    <span className="sr-only">{t("Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {threadPage.rows.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <span className="flex items-start gap-1.5 font-medium">
                        {x.pinned && <Pin size={14} className="mt-0.5 shrink-0 text-accent-ink" aria-label={t("Pinned")} />}
                        <span className="line-clamp-1">{x.title}</span>
                      </span>
                      <span className="block text-xs text-faint">{threadMeta(x)}</span>
                    </td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{groupName(x.group)}</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{n(x.replies.length)}</td>
                    <td className="whitespace-nowrap !pl-6 text-muted">{n(x.votes)}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-1">
                        <RowAction icon={x.pinned ? PinOff : Pin} label={x.pinned ? "Unpin" : "Pin"} onClick={() => togglePin(x)} />
                        <RowAction icon={Trash2} label="Delete" danger onClick={() => setDelThread(x)} />
                      </span>
                    </td>
                  </tr>
                ))}
                {shownThreads.length === 0 && <EmptyRow cols={5} text="No threads match those filters." />}
              </tbody>
            </TableBox>
            <Pager {...threadPage.pager} none="No threads" />
          </ListPanel>
        </>
      )}

      {tab === "reported" && (
        <ListPanel>
          <MobileList isEmpty={flagged.length === 0} empty="Nothing to review.">
            {flaggedPage.rows.map((x) => (
              <li key={x.id} className="p-4">
                <p className="flex items-start gap-1.5 font-semibold leading-snug">
                  <Flag size={14} className="mt-1 shrink-0 text-amber" />
                  <span>{x.title}</span>
                </p>
                <p className="mt-1 text-xs text-faint">
                  {groupName(x.group)} · {threadMeta(x)}
                </p>
                <p className="mt-1 text-xs text-muted">{t("Reported for possible client details")}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <CardAction icon={Check} label="Keep post" onClick={() => keep(x)} />
                  <CardAction icon={Trash2} label="Remove" danger onClick={() => setDelThread(x)} />
                </div>
              </li>
            ))}
          </MobileList>
          <TableBox>
            <thead>
              <tr>
                <th>{t("Post")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Group")}</th>
                <th className="!pl-6">{t("Reason")}</th>
                <th className="w-px whitespace-nowrap text-right">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {flaggedPage.rows.map((x) => (
                <tr key={x.id}>
                  <td>
                    <span className="flex items-start gap-1.5 font-medium">
                      <Flag size={14} className="mt-0.5 shrink-0 text-amber" />
                      <span className="line-clamp-1">{x.title}</span>
                    </span>
                    <span className="block text-xs text-faint">{threadMeta(x)}</span>
                  </td>
                  <td className="whitespace-nowrap !pl-6 text-muted">{groupName(x.group)}</td>
                  <td className="!pl-6">
                    <Badge tone="amber">{t("Possible client details")}</Badge>
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-1">
                      <RowAction icon={Check} label="Keep post" onClick={() => keep(x)} />
                      <RowAction icon={Trash2} label="Remove" danger onClick={() => setDelThread(x)} />
                    </span>
                  </td>
                </tr>
              ))}
              {flagged.length === 0 && <EmptyRow cols={4} text="Nothing to review." />}
            </tbody>
          </TableBox>
          <Pager {...flaggedPage.pager} none="Nothing to review" />
        </ListPanel>
      )}

      {/* add or edit a group */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("Edit group") : t("New discussion group")}>
        {draft && (
          <form onSubmit={save} noValidate className="grid gap-4">
            <RequiredNote />
            <Field label="Name" error={errs.name} required>
              <input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t("e.g. Customs Bond Officers")} autoComplete="off" />
            </Field>
            <Field label="Description">
              <input className={inputCls} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Moderators" hint="Separate names with commas. Members join from the Community page.">
              <input className={inputCls} value={draft.moderators} onChange={(e) => setDraft({ ...draft, moderators: e.target.value })} autoComplete="off" />
            </Field>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setDraft(null)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{draft.id ? t("Save changes") : t("Create group")}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!delGroup} onClose={() => setDelGroup(null)} title={t("Delete this group?")}>
        {delGroup && (
          <div>
            <p className="font-semibold">{delGroup.name}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {n(threads.filter((x) => x.group === delGroup.id).length)} {t("threads in it are removed and its")} {n(delGroup.members.toLocaleString("en-IN"))}{" "}
              {t("members are notified. This can't be undone.")}
            </p>
            <ConfirmButtons
              confirm="Delete group"
              icon={Trash2}
              onCancel={() => setDelGroup(null)}
              onConfirm={() => {
                setThreads(threads.filter((x) => x.group !== delGroup.id));
                setGroups(groups.filter((g) => g.id !== delGroup.id));
                toast(`${delGroup.name} ${t("deleted")}`, "warn");
                setDelGroup(null);
              }}
            />
          </div>
        )}
      </Modal>

      <Modal open={!!delThread} onClose={() => setDelThread(null)} title={t("Remove this post?")}>
        {delThread && (
          <div>
            <p className="font-semibold leading-snug">{delThread.title}</p>
            <p className="mt-1 text-xs text-faint">{threadMeta(delThread)}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("The thread and its replies are removed and the author is notified.")}</p>
            <ConfirmButtons
              confirm="Remove post"
              icon={Trash2}
              onCancel={() => setDelThread(null)}
              onConfirm={() => {
                setThreads(threads.filter((x) => x.id !== delThread.id));
                toast(t("Post removed and author notified"), "warn");
                setDelThread(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
