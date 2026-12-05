"use client";

import { useState } from "react";
import { Copy, KeyRound, Plug, PlugZap, Plus, RotateCw, ShieldOff } from "lucide-react";
import { Badge, Modal, PageHeader, Switch } from "@/components/ui";
import { Field, RequiredNote, inputCls } from "@/components/admin-user-form";
import { CardAction, ConfirmButtons, EmptyRow, ListPanel, ListTabs, MobileList, RowAction, Section, StatStrip, TableBox, headerBtn } from "@/components/admin-list";
import { apiKeys as seedKeys, integrations as seedInt } from "@/lib/data";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

type Key = (typeof seedKeys)[number];
const scopes = ["users:read", "users:write", "subscriptions:write", "live:write", "reports:read", "certificates:read"];

export default function Integrations() {
  const { toast } = useStore();
  const { t, n } = useT();
  const [tab, setTab] = useState<"keys" | "services">("keys");
  const [keys, setKeys] = useState<Key[]>(seedKeys);
  const [ints, setInts] = useState(seedInt);
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({ name: "", scopes: ["reports:read"] as string[] });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState("");
  const [toRevoke, setToRevoke] = useState<Key | null>(null);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (d.name.trim().length < 3) er.name = t("Say what will use this key.");
    if (!d.scopes.length) er.scopes = t("Pick at least one scope.");
    setErrs(er);
    if (Object.keys(er).length) return;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const s = "tva_live_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    setKeys([{ id: `k-${crypto.randomUUID()}`, name: d.name.trim(), prefix: s.slice(0, 13), scopes: d.scopes, created: new Date().toISOString().slice(0, 10), lastUsed: "Never" }, ...keys]);
    setSecret(s);
  };
  const rotate = (k: Key) => toast(`${k.name} ${t("rotated. Update the key where it's used within 24 hours.")}`, "warn");
  const groups = [...new Set(ints.map((i) => i.kind))];
  const scopeBadges = (k: Key) => (
    <span className="flex flex-wrap gap-1">
      {k.scopes.map((s) => (
        <Badge key={s} className="font-mono !text-[0.68rem]">
          {s}
        </Badge>
      ))}
    </span>
  );

  return (
    <>
      <PageHeader
        title="API keys and integrations"
        sub="Keys for Tradevics AI and other systems, plus the payment, meeting and messaging services the academy uses."
        actions={
          tab === "keys" && (
            <button
              className={headerBtn}
              onClick={() => {
                setOpen(true);
                setSecret("");
                setErrs({});
                setD({ name: "", scopes: ["reports:read"] });
              }}
            >
              <Plus size={16} strokeWidth={2.4} /> {t("Create API key")}
            </button>
          )
        }
      />

      <StatStrip
        items={[
          { label: "API keys", value: n(keys.length), icon: KeyRound },
          { label: "Services connected", value: `${n(ints.filter((i) => i.connected).length)}/${n(ints.length)}`, icon: PlugZap },
          { label: "Service groups", value: n(groups.length), icon: Plug },
        ]}
      />

      <ListTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "keys", label: "API keys", count: keys.length },
          { id: "services", label: "Services", count: ints.length },
        ]}
      />

      {tab === "keys" ? (
        <ListPanel>
          <MobileList isEmpty={keys.length === 0} empty="No API keys yet.">
            {keys.map((k) => (
              <li key={k.id} className="p-4">
                <p className="flex items-center gap-2 font-semibold">
                  <KeyRound size={14} className="text-faint" /> {k.name}
                </p>
                <p className="tnum mt-0.5 font-mono text-xs text-muted">{k.prefix}••••••••</p>
                <div className="mt-2">{scopeBadges(k)}</div>
                <p className="mt-2 text-xs text-faint">
                  {t("Created")} {k.created} · {t("Last used")} {t(k.lastUsed)}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <CardAction icon={RotateCw} label="Rotate" onClick={() => rotate(k)} />
                  <CardAction icon={ShieldOff} label="Revoke" danger onClick={() => setToRevoke(k)} />
                </div>
              </li>
            ))}
          </MobileList>
          <TableBox>
            <thead>
              <tr>
                <th>{t("Name")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Key")}</th>
                <th className="!pl-6">{t("Scopes")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Created")}</th>
                <th className="w-px whitespace-nowrap !pl-6">{t("Last used")}</th>
                <th className="w-px whitespace-nowrap text-right">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td className="font-medium">
                    <span className="flex items-center gap-2">
                      <KeyRound size={14} className="text-faint" /> {k.name}
                    </span>
                  </td>
                  <td className="tnum whitespace-nowrap !pl-6 font-mono text-xs text-muted">{k.prefix}••••••••</td>
                  <td className="!pl-6">{scopeBadges(k)}</td>
                  <td className="tnum whitespace-nowrap !pl-6 text-muted">{k.created}</td>
                  <td className="whitespace-nowrap !pl-6 text-muted">{t(k.lastUsed)}</td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-1">
                      <RowAction icon={RotateCw} label="Rotate" srLabel={`${t("Rotate")} ${k.name}`} onClick={() => rotate(k)} />
                      <RowAction icon={ShieldOff} label="Revoke" srLabel={`${t("Revoke")} ${k.name}`} danger onClick={() => setToRevoke(k)} />
                    </span>
                  </td>
                </tr>
              ))}
              {keys.length === 0 && <EmptyRow cols={6} text="No API keys yet." />}
            </tbody>
          </TableBox>
        </ListPanel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <Section key={g} title={g}>
              <ul className="divide-y divide-line">
                {ints
                  .filter((i) => i.kind === g)
                  .map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3.5 text-sm sm:px-5">
                      <span className="min-w-0">
                        <span className="block font-medium">{i.name}</span>
                        <span className={`block text-xs ${i.connected ? "text-mint" : "text-faint"}`}>{i.connected ? t("Connected") : t("Not connected")}</span>
                      </span>
                      <Switch
                        on={i.connected}
                        onChange={(v) => {
                          setInts(ints.map((x) => (x.id === i.id ? { ...x, connected: v } : x)));
                          toast(v ? `${i.name} ${t("connected")}` : `${i.name} ${t("disconnected")}`, v ? "ok" : "warn");
                        }}
                        label={i.name}
                      />
                    </li>
                  ))}
              </ul>
            </Section>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={secret ? t("Copy your key now") : t("Create API key")}>
        {secret ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">{t("This is the only time the full key is shown. Store it in your secrets manager.")}</p>
            <div className="flex items-center gap-2 rounded-lg border border-line bg-[#faf9f7] px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-sm">{secret}</code>
              <button
                className="btn btn-ghost btn-sm !rounded-md !px-2"
                onClick={() => {
                  navigator.clipboard?.writeText(secret).catch(() => {});
                  toast(t("Key copied"));
                }}
                aria-label={t("Copy key")}
              >
                <Copy size={14} />
              </button>
            </div>
            <div className="flex justify-end">
              <button className="btn btn-primary !rounded-lg" onClick={() => setOpen(false)}>
                {t("I've stored it")}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={create} noValidate className="grid gap-4">
            <RequiredNote />
            <Field label="Name" error={errs.name} required>
              <input className={inputCls} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder={t("What will use this key?")} autoComplete="off" />
            </Field>
            <fieldset>
              <legend className="mb-1.5 text-[0.8rem] font-medium">
                {t("Scopes")}
                <span className="ml-0.5 text-rose" aria-hidden>
                  *
                </span>
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {scopes.map((s) => (
                  <label key={s} className="flex h-10 items-center gap-2 rounded-lg border border-line px-3 font-mono text-[0.8rem]">
                    <input type="checkbox" checked={d.scopes.includes(s)} onChange={() => setD({ ...d, scopes: d.scopes.includes(s) ? d.scopes.filter((x) => x !== s) : [...d.scopes, s] })} className="h-4 w-4 accent-[var(--accent)]" />
                    {s}
                  </label>
                ))}
              </div>
              {errs.scopes && <span className="mt-1 block text-xs text-rose">{errs.scopes}</span>}
            </fieldset>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-ghost !rounded-lg" onClick={() => setOpen(false)}>
                {t("Cancel")}
              </button>
              <button className="btn btn-primary !rounded-lg">{t("Create key")}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!toRevoke} onClose={() => setToRevoke(null)} title={t("Revoke this key?")}>
        {toRevoke && (
          <div>
            <p className="font-semibold">{toRevoke.name}</p>
            <p className="tnum mt-1 font-mono text-xs text-muted">{toRevoke.prefix}••••••••</p>
            <p className="mt-3 text-sm leading-relaxed text-muted">{t("Anything using it stops working at once. This can't be undone.")}</p>
            <ConfirmButtons
              confirm="Revoke key"
              icon={ShieldOff}
              onCancel={() => setToRevoke(null)}
              onConfirm={() => {
                setKeys(keys.filter((x) => x.id !== toRevoke.id));
                toast(`${toRevoke.name} ${t("revoked")}`, "warn");
                setToRevoke(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
