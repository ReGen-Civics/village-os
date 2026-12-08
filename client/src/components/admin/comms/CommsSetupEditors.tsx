/**
 * THE PROVIDER HALF OF COMMS SETTINGS: one editor each for the key, the
 * sending domain, the sender, delivery reports and the test email (the comms
 * build spec 5.15, items 1 to 4 and 13). The village's own words and people
 * (items 5 to 12) are in CommsSetupWords.tsx.
 *
 * Every editor saves through the server and redraws from the server's answer,
 * so what the checklist says is always what was stored. A refusal is shown
 * in the server's own words, on the editor that was refused.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState } from "react";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { refusal } from "@/components/admin/adminApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { commsCall, whenOf, whenOfIso, type DomainPanel, type SettingsPayload } from "./commsSettingsApi";

export interface EditorProps {
  data: SettingsPayload;
  password: string;
  /** Take the fresh payload a save answered with. */
  apply(next: SettingsPayload): void;
}

export const inputCls =
  "w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-teal-deep/40";
export const primaryCls =
  "min-h-[44px] px-4 text-sm rounded-lg bg-teal-deep text-white font-medium hover:bg-teal-deep-dark disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-teal-deep";
export const secondaryCls =
  "min-h-[44px] px-3 text-sm rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-deep";

/** A sentence the server refused with, kept on the editor it belongs to. */
export function Refused({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2" role="alert">
      {text}
    </p>
  );
}

/** Numbered steps to do by hand in the provider's dashboard. */
export function Steps({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return (
    <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700 mt-2">
      {steps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

/**
 * Save through one call and redraw from what the server answered. Returns
 * the answer's body on success, null on a refusal (already shown).
 */
export function useSaver(props: EditorProps) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const save = useCallback(
    async (path: string, method: "POST" | "PUT", body: unknown, saidOk: string): Promise<SettingsPayload | null> => {
      setBusy(true);
      setRefused(null);
      const r = await commsCall<SettingsPayload>(path, props.password, { method, body });
      setBusy(false);
      if (!r.ok) {
        const sentence = refusal(r.data, t({ message: "That was not saved.", context: "mail settings, when a save is refused with no reason given" }));
        setRefused(sentence);
        toast.error(sentence);
        return null;
      }
      if (r.data?.checklist) props.apply(r.data);
      if (saidOk) toast.success(saidOk);
      return r.data;
    },
    [props, t],
  );
  /**
   * The same write for the floating save bar: it answers what the server said
   * (ok only when the write landed) and says nothing itself, because the bar
   * is what says "Saved" or names the refusal.
   */
  const saveForBar = useCallback(
    async (path: string, method: "POST" | "PUT", body: unknown): Promise<SaveResult> => {
      setRefused(null);
      const r = await commsCall<SettingsPayload>(path, props.password, { method, body });
      if (!r.ok) return { ok: false, reason: refusal(r.data, t({ message: "That was not saved.", context: "mail settings, when a save is refused with no reason given" })) };
      if (r.data?.checklist) props.apply(r.data);
      return { ok: true };
    },
    [props, t],
  );
  return { busy, refused, setRefused, save, saveForBar };
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={t({ message: `Copy ${label}`, context: "mail settings, copy button beside a value: what it copies" })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error(t({ message: "Your browser would not copy it. Select the text and copy it by hand.", context: "mail settings, copy button: the browser refused" }));
        }
      }}
      className="inline-flex items-center justify-center w-8 h-8 rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 shrink-0"
    >
      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
    </button>
  );
}

// ── 1. The Resend API key ───────────────────────────────────────────────────

export function ApiKeyEditor(props: EditorProps) {
  const { t } = useLingui();
  const { data } = props;
  const [draft, setDraft] = useState("");
  const { busy, refused, save } = useSaver(props);

  // The key saves through the existing secrets route, which answers with the
  // masked statuses and not with this screen's payload, so the screen is read
  // again after it.
  const submit = async () => {
    // After launch the key may wait for a co-sign (202), and the toast says so.
    const r = await save("/admin/integrations/resend_api_key", "PUT", { value: draft.trim() }, "");
    if (r === null) return;
    toast.success((r as { asked?: boolean; message?: string }).asked ? String((r as { message?: string }).message) : t({ message: "Key saved", context: "mail settings, API key: toast after saving" }));
    setDraft("");
    const fresh = await commsCall<SettingsPayload>("/admin/comms/settings", props.password);
    if (fresh.ok) props.apply(fresh.data);
  };
  const key = data.key;
  const last4 = key.last4;
  const keyDetails = [
    last4 ? t({ message: `ending in ${last4}`, context: "mail settings, API key: the last four characters of the saved key" }) : "",
    key.source === "env" ? t({ message: "from the host's settings", context: "mail settings, API key: the key comes from the host's own settings" }) : "",
  ]
    .filter(Boolean)
    .join(", ");
  const keyLine = keyDetails
    ? t({ message: `A key is set, ${keyDetails}. It is never shown again once saved.`, context: "mail settings, API key: a key is saved, with where it comes from" })
    : t({ message: "A key is set. It is never shown again once saved.", context: "mail settings, API key: a key is saved" });

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        {key.configured
          ? keyLine
          : t({ message: "Make a key at resend.com/api-keys and paste it here. Choose full access, and this screen can add your domain and connect delivery reports for you.", context: "mail settings, API key: how to make one" })}
      </p>
      {!data.secretsKeySet && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <Trans context="mail settings, API key: the server cannot store a key safely">This server has no village-secrets key, so a key typed here cannot be stored safely. Ask whoever runs the server to set
          VILLAGE_SECRETS_KEY, or to set RESEND_API_KEY in the host's settings.</Trans>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <label className="flex-1 min-w-[220px]">
          <span className="sr-only"><Trans context="mail settings, API key: label of the key field">Resend API key</Trans></span>
          <input
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={key.configured ? t({ message: "Paste a new key to replace it", context: "mail settings, API key: placeholder when a key is already saved" }) : "re_..." /* i18n-ok: the shape of a Resend key, not words */}
            className={inputCls}
          />
        </label>
        <button type="button" onClick={submit} disabled={busy || !draft.trim()} className={primaryCls}>
          {busy ? t({ message: "Saving...", context: "mail settings, API key: save button while saving" }) : t({ message: "Save key", context: "mail settings, API key: save button" })}
        </button>
      </div>
      <Refused text={refused} />
    </div>
  );
}

// ── 2. The sending domain ───────────────────────────────────────────────────

export function DomainEditor(props: EditorProps) {
  const { t } = useLingui();
  const { data, password } = props;
  const s = data.settings;
  const [draft, setDraft] = useState(s.domain);
  const [panel, setPanel] = useState<DomainPanel | null>(data.domainPanel ?? null);
  const [looking, setLooking] = useState(false);
  const { busy, refused, save } = useSaver(props);

  const look = useCallback(async () => {
    setLooking(true);
    const r = await commsCall<DomainPanel>("/admin/comms/settings/domain", password);
    setLooking(false);
    if (r.ok) setPanel(r.data);
  }, [password]);

  useEffect(() => {
    if (s.domain) void look();
  }, [s.domain, look]);

  const after = (r: SettingsPayload | null) => {
    if (r?.domainPanel) setPanel(r.domainPanel);
  };

  const status = panel?.status ?? s.domainStatus;
  const checkedAt = whenOfIso(s.domainCheckedAt);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="flex-1 min-w-[220px]">
          <span className="sr-only"><Trans context="mail settings, sending domain: label of the domain field">Sending domain</Trans></span>
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="example.org" // i18n-ok: an example domain, not words
            className={inputCls}
          />
        </label>
        <button
          type="button"
          disabled={busy || !draft.trim() || draft.trim().toLowerCase() === s.domain}
          onClick={async () => after(await save("/admin/comms/settings/domain", "POST", { name: draft }, t({ message: "Domain added", context: "mail settings, sending domain: toast after adding the domain" })))}
          className={primaryCls}
        >
          {busy ? t({ message: "Working...", context: "mail settings, sending domain: button while working" }) : s.domain ? t({ message: "Use this domain", context: "mail settings, sending domain: button to change to the domain typed" }) : t({ message: "Add domain", context: "mail settings, sending domain: button to add the first domain" })}
        </button>
      </div>
      <Refused text={refused} />

      {s.domain && (
        <div className="border border-gray-200 rounded-xl p-3 bg-white">
          <p className="text-sm text-gray-800">
            <span className="font-medium">{s.domain}</span>:{" "}
            {status === "verified"
              ? t({ message: "verified", context: "mail settings, sending domain: the domain is verified" })
              : status === "failed" || status === "temporary_failure"
                ? t({ message: "Resend could not find the records yet", context: "mail settings, sending domain: verification has not found the DNS records" })
                : panel?.byHand || !s.domainId
                  ? t({ message: "this key cannot check it", context: "mail settings, sending domain: the key can only send, so it cannot check the domain" })
                  : t({ message: "waiting for its DNS records", context: "mail settings, sending domain: waiting for the DNS records" })}
            {s.domainCheckedAt ? t({ message: `, checked ${checkedAt}`, context: "mail settings, sending domain: when it was last checked" }) : ""}
            {looking ? ` ${t({ message: "(checking...)", context: "mail settings, sending domain: a check is running" })}` : ""}
          </p>
          {panel?.error && <p className="text-xs text-amber-800 mt-1">{panel.error}</p>}

          {panel && panel.records.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <p className="text-xs text-gray-600 mb-2">
                <Trans context="mail settings, sending domain: how to add the DNS records">Add each record wherever your domain's DNS is managed. Copy the name and the value exactly.</Trans>
              </p>
              <table className="min-w-[560px] w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-gray-600 border-b border-gray-200">
                    <th className="py-1 pr-2 font-medium"><Trans context="mail settings, sending domain, DNS table column: the record's purpose">For</Trans></th>
                    <th className="py-1 pr-2 font-medium"><Trans context="mail settings, sending domain, DNS table column: the record type">Type</Trans></th>
                    <th className="py-1 pr-2 font-medium"><Trans context="mail settings, sending domain, DNS table column: the record name">Name</Trans></th>
                    <th className="py-1 pr-2 font-medium"><Trans context="mail settings, sending domain, DNS table column: the record value">Value</Trans></th>
                    <th className="py-1 pr-2 font-medium"><Trans context="mail settings, sending domain, DNS table column: the record priority">Priority</Trans></th>
                    <th className="py-1 font-medium"><Trans context="mail settings, sending domain, DNS table column: whether the record was found">Seen</Trans></th>
                  </tr>
                </thead>
                <tbody>
                  {panel.records.map((r, i) => (
                    <tr key={`${r.type}-${r.name}-${i}`} className="border-b border-gray-100 align-top">
                      <td className="py-2 pr-2 text-gray-700">{r.record}</td>
                      <td className="py-2 pr-2 text-gray-700">{r.type}</td>
                      <td className="py-2 pr-2">
                        <div className="flex items-start gap-1">
                          <code className="break-all text-gray-900">{r.name}</code>
                          <CopyButton value={r.name} label={t({ message: `the ${r.type} record's name`, context: "mail settings, sending domain: what the copy button beside a record name copies" })} />
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex items-start gap-1">
                          <code className="break-all text-gray-900">{r.value}</code>
                          <CopyButton value={r.value} label={t({ message: `the ${r.type} record's value`, context: "mail settings, sending domain: what the copy button beside a record value copies" })} />
                        </div>
                      </td>
                      <td className="py-2 pr-2 text-gray-700">{r.priority ?? ""}</td>
                      <td className="py-2 text-gray-700">{r.status === "verified" ? t({ message: "yes", context: "mail settings, sending domain, DNS table: the record was found" }) : t({ message: "not yet", context: "mail settings, sending domain, DNS table: the record was not found yet" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(panel?.byHand || !s.domainId) && (
            <div className="mt-3">
              <p className="text-sm text-gray-700"><Trans context="mail settings, sending domain: the key can only send, so the steps are by hand">This key can only send, so add and verify the domain in Resend by hand:</Trans></p>
              <Steps steps={panel?.steps ?? []} />
            </div>
          )}

          <div className="flex flex-wrap gap-2 mt-3">
            {s.domainId ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => after(await save("/admin/comms/settings/domain/verify", "POST", {}, ""))}
                className={secondaryCls}
              >
                <Trans context="mail settings, sending domain: button to check verification">Check verification</Trans>
              </button>
            ) : s.domainStatus === "verified" ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => after(await save("/admin/comms/settings/domain/confirm", "POST", { verified: false }, t({ message: "Confirmation taken back", context: "mail settings, sending domain: toast after taking back the confirmation" })))}
                className={secondaryCls}
              >
                <Trans context="mail settings, sending domain: button to take back the confirmation">Take back my confirmation</Trans>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={async () => after(await save("/admin/comms/settings/domain/confirm", "POST", { verified: true }, t({ message: "Confirmed", context: "mail settings, sending domain: toast after confirming the domain is verified" })))}
                className={secondaryCls}
              >
                <Trans context="mail settings, sending domain: button to confirm Resend says the domain is verified">Resend says it is verified</Trans>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 3. The sender ───────────────────────────────────────────────────────────

export function SenderEditor(props: EditorProps) {
  const { t } = useLingui();
  const { data } = props;
  const domain = data.settings.domain;
  const [name, setName] = useState(data.sender.name);
  const [address, setAddress] = useState(data.sender.address);
  const { refused, saveForBar } = useSaver(props);
  const changes = (name !== data.sender.name ? 1 : 0) + (address !== data.sender.address ? 1 : 0);
  return (
    <div className="space-y-3">
      {data.sender.line && (
        <p className="text-sm text-gray-600">
          <Trans context="mail settings, sender: the address emails go out as">Emails go out as <code className="text-gray-900">{data.sender.line}</code></Trans>
          {data.sender.source === "env" ? t({ message: ", from the host's EMAIL_FROM setting. Saving here takes over from it.", context: "mail settings, sender: the sender comes from the host's own setting" }) : "."}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="mail settings, sender: label of the name field">Name people see</Trans></span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t({ message: "Your village's name", context: "mail settings, sender: placeholder of the name field" })} className={inputCls} />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="mail settings, sender: label of the address field">Address</Trans></span>
          <input
            type="email"
            inputMode="email"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={domain ? `hello@${domain}` : "hello@example.org"} // i18n-ok: an example address, not words
            className={inputCls}
          />
        </label>
      </div>
      <p className="text-xs text-gray-500">
        {domain ? t({ message: `The address has to end in @${domain}.`, context: "mail settings, sender: the address must be on the sending domain" }) : t({ message: "Add the sending domain first. The address has to be on it.", context: "mail settings, sender: no sending domain yet" })}
      </p>
      <SaveBar
        count={changes}
        onSave={async () => (!name.trim() || !address.trim() ? { ok: false, reason: t({ message: "Give the sender a name and an address.", context: "mail settings, sender: the name or address is blank" }) } : saveForBar("/admin/comms/settings/sender", "PUT", { name, address }))}
        onDiscard={() => { setName(data.sender.name); setAddress(data.sender.address); }}
        what={t({ message: "the sender", context: "save bar, what is being saved: the sender" })}
      />
      <Refused text={refused} />
    </div>
  );
}

// ── 4. Delivery reports ─────────────────────────────────────────────────────

export function DeliveryReportsEditor(props: EditorProps) {
  const { t } = useLingui();
  const { data } = props;
  const w = data.webhook;
  const connectedBy = w.connectedBy;
  const connectedAt = w.connectedAt ? whenOfIso(w.connectedAt) : "";
  const events = w.events.join(", ");
  const endpoint = w.url || t({ message: "the address of this site, followed by /api/comms/webhooks/resend", context: "mail settings, delivery reports, by-hand step 2: the address when the server does not know its own" });
  const whoWhen = [
    connectedBy ? t({ message: `by ${connectedBy}`, context: "mail settings, delivery reports: who connected them" }) : "",
    connectedAt ? t({ message: `on ${connectedAt}`, context: "mail settings, delivery reports: when they were connected" }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const connectedLine = `${whoWhen ? t({ message: `Connected ${whoWhen}`, context: "mail settings, delivery reports: connected, by whom and when" }) : t({ message: "Connected", context: "mail settings, delivery reports: connected" })}${w.byHand ? `, ${t({ message: "by hand", context: "mail settings, delivery reports: the steps were done by hand" })}` : ""}.`;
  const [steps, setSteps] = useState<string[]>([]);
  const [handOpen, setHandOpen] = useState(false);
  const [secret, setSecret] = useState("");
  const { busy, refused, save } = useSaver(props);

  const connect = async () => {
    const r = await save("/admin/comms/settings/webhook", "POST", {}, "");
    if (!r) return;
    if (r.byHand) {
      // The key can only send. The steps open below, which says so better
      // than a toast that fades.
      setSteps(r.steps ?? []);
      setHandOpen(true);
    } else {
      toast.success(t({ message: "Delivery reports connected", context: "mail settings, delivery reports: toast after connecting" }));
    }
  };

  return (
    <div className="space-y-3">
      {w.configured ? (
        <p className="text-sm text-gray-600">
          {w.source === "env"
            ? t({ message: "Connected through the host's RESEND_WEBHOOK_SECRET setting.", context: "mail settings, delivery reports: connected through the host's own setting" })
            : connectedLine}{" "}
          {w.lastReportAt ? t({ message: `The last report arrived ${whenOf(w.lastReportAt)}.`, context: "mail settings, delivery reports: when the last report arrived" }) : t({ message: "No report has arrived yet.", context: "mail settings, delivery reports: no report yet" })}
        </p>
      ) : (
        <p className="text-sm text-gray-600">
          <Trans context="mail settings, delivery reports: what the connect button does">One press makes the webhook in Resend and keeps its signing secret here, so every report is checked before it counts.</Trans>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={connect} disabled={busy} className={primaryCls}>
          {busy ? t({ message: "Connecting...", context: "mail settings, delivery reports: connect button while working" }) : w.configured ? t({ message: "Connect again", context: "mail settings, delivery reports: connect button when already connected" }) : t({ message: "Connect delivery reports", context: "mail settings, delivery reports: connect button" })}
        </button>
        <button type="button" onClick={() => setHandOpen((v) => !v)} className={secondaryCls} aria-expanded={handOpen}>
          {handOpen ? t({ message: "Hide the steps by hand", context: "mail settings, delivery reports: button that hides the by-hand steps" }) : t({ message: "Do it by hand instead", context: "mail settings, delivery reports: button that shows the by-hand steps" })}
        </button>
      </div>
      {w.configured && w.source !== "env" && (
        <p className="text-xs text-gray-500">
          <Trans context="mail settings, delivery reports: connecting again makes a second webhook">Connecting again makes a second webhook in Resend. Remove the older one in Resend's dashboard so its reports stop.</Trans>
        </p>
      )}
      <Refused text={refused} />

      {handOpen && (
        <div className="border border-gray-200 rounded-xl p-3 bg-white space-y-2">
          <Steps
            steps={
              steps.length
                ? steps
                : [
                    t({ message: "Open resend.com/webhooks and add an endpoint.", context: "mail settings, delivery reports, by-hand step 1" }),
                    t({ message: `Paste this address as the endpoint: ${endpoint}`, context: "mail settings, delivery reports, by-hand step 2" }),
                    t({ message: `Tick these events: ${events}.`, context: "mail settings, delivery reports, by-hand step 3" }),
                    t({ message: "Save it, copy the signing secret Resend shows (it starts with whsec_), and paste it below.", context: "mail settings, delivery reports, by-hand step 4" }),
                  ]
            }
          />
          {w.url && (
            <div className="flex items-start gap-2">
              <code className="text-xs bg-gray-50 border border-gray-200 rounded px-2 py-1 break-all flex-1 text-gray-900">{w.url}</code>
              <CopyButton value={w.url} label={t({ message: "the delivery-report address", context: "mail settings, delivery reports: what the copy button beside the address copies" })} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <label className="flex-1 min-w-[220px]">
              <span className="sr-only"><Trans context="mail settings, delivery reports: label of the signing secret field">Signing secret</Trans></span>
              <input
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="whsec_..." // i18n-ok: the shape of a signing secret, not words
                className={inputCls}
              />
            </label>
            <button
              type="button"
              disabled={busy || !secret.trim()}
              onClick={async () => {
                if (await save("/admin/comms/settings/webhook", "PUT", { secret }, t({ message: "Signing secret saved", context: "mail settings, delivery reports: toast after saving the signing secret" }))) setSecret("");
              }}
              className={primaryCls}
            >
              <Trans context="mail settings, delivery reports: button to save the signing secret">Save secret</Trans>
            </button>
          </div>
          {w.configured && w.source === "admin" && (
            <p className="text-xs text-gray-500"><Trans context="mail settings, delivery reports: where to disconnect">To disconnect, use the danger zone at the foot of this page.</Trans></p>
          )}
        </div>
      )}
    </div>
  );
}

