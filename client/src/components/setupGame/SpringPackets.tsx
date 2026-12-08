/**
 * THE SEED PACKETS FOR THE SPRING PLOT. One packet per planting, and every
 * button here goes through the route Comms Settings or Integrations already
 * uses (setupGameApi.ts), so a step done here is done there too.
 *
 * WHO WRITES THE WORDS. Where the closed seed catalog holds a seed for a step
 * (the account, the domain, delivery reports, the sender), its title, what it
 * grants, its cost and its undo come from the catalog through the server. For
 * the key, the test letter and opening the post office, the packet says what
 * the code does today in the platform's own words: the catalog's key seed
 * describes a send-only key the platform mints from a setup key, and that flow
 * is not built yet, so quoting it here would promise something untrue.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { DomainPanel, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import {
  addDomain,
  checkKeyRights,
  confirmDomain,
  connectReports,
  pasteReportsSecret,
  plantResendKey,
  readComms,
  readDomain,
  said,
  savePostalAddress,
  saveSender,
  sendTestLetter,
  switchModule,
  verifyDomain,
  type SeedState,
} from "./setupGameApi";
import { suggestedDomain, type BeatId } from "./springModel";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import type { ModuleLifecycle } from "@shared/modules";
import { msg } from "@lingui/core/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";

export interface PacketProps {
  beat: BeatId | "done";
  /** Looking back at a planting that is already done. */
  revisit: boolean;
  comms: SettingsPayload | null;
  domain: DomainPanel | null;
  seeds: Record<string, SeedState>;
  village: string;
  phase: "before-launch" | "after-launch";
  accountTicked: boolean;
  onAccount: () => void;
  setComms: (p: SettingsPayload) => void;
  setDomain: (d: DomainPanel | null) => void;
  onBack: () => void;
}

interface Words {
  title: string;
  kind: string;
  note: string;
  grants: string;
  who: string;
  cost: string;
  undo: string;
  keystone?: boolean;
}

const say = (m: MessageDescriptor): string => i18n._(m);

function wordsFor(beat: BeatId, seeds: Record<string, SeedState>, phase: PacketProps["phase"]): Words {
  const founder = phase === "before-launch"
    ? say(msg({ message: "Any founder, before launch.", context: "Spring plot packet, who may act before launch" }))
    : say(msg({ message: "A founder, with a second founder's yes after launch.", context: "Spring plot packet, who may act after launch" }));
  const fromSeed = (id: string, kind: string, note: string, who: string): Words => {
    const s = seeds[id];
    return {
      title: s?.title ?? id,
      kind,
      note,
      grants: s?.consequence ?? "",
      who,
      cost: s?.cost ?? "",
      undo: s?.undo ?? "",
      keystone: s?.keystone,
    };
  };
  switch (beat) {
    case "account":
      return fromSeed(
        "resend-account",
        say(msg({ message: "Hand-carried", context: "Spring plot packet, the account step: kind of planting" })),
        say(msg({ message: "Only a founder can do this", context: "Spring plot packet, the account step: note" })),
        say(msg({ message: "You, on resend.com.", context: "Spring plot packet, the account step: who" })),
      );
    case "key":
      return {
        title: say(msg({ message: "Plant the sending key", context: "Spring plot packet, the key step: title" })),
        kind: say(msg({ message: "Hand-carried", context: "Spring plot packet, the key step: kind of planting" })),
        note: say(msg({ message: "The paste goes straight to the root cellar", context: "Spring plot packet, the key step: note" })),
        grants: say(msg({ message: "Lets the village send email through Resend. With full access, this screen can also add your domain and connect delivery reports for you.", context: "Spring plot packet, the key step: what it grants" })),
        who: say(msg({ message: "The root cellar holds it. Nobody sees it again, only its last four characters.", context: "Spring plot packet, the key step: who holds it" })),
        cost: say(msg({ message: "Free within Resend's free tier.", context: "Spring plot packet, the key step: cost" })),
        undo: say(msg({ message: "Delete the key at resend.com/api-keys, and clear it under Integrations. Email stops at once.", context: "Spring plot packet, the key step: how to undo it" })),
      };
    case "stones":
      return fromSeed(
        "resend-sending-domain",
        say(msg({ message: "Copy and paste", context: "Spring plot packet, the DNS stones step: kind of planting" })),
        say(msg({ message: "Tells the internet your letters are real", context: "Spring plot packet, the DNS stones step: note" })),
        say(msg({ message: "You, where your web address lives, with a copy button per record.", context: "Spring plot packet, the DNS stones step: who" })),
      );
    case "reports":
      return fromSeed(
        "resend-webhook-secret",
        say(msg({ message: "One press", context: "Spring plot packet, the delivery reports step: kind of planting" })),
        say(msg({ message: "Your agent connects it with the key", context: "Spring plot packet, the delivery reports step: note" })),
        say(msg({ message: "Any founder.", context: "Spring plot packet, who may act on a step any founder can do" })),
      );
    case "sign":
      return fromSeed(
        "email-from",
        say(msg({ message: "Your words", context: "Spring plot packet, the signature step: kind of planting" })),
        say(msg({ message: "The name and address on every letter", context: "Spring plot packet, the signature step: note" })),
        say(msg({ message: "Any founder.", context: "Spring plot packet, who may act on a step any founder can do" })),
      );
    case "nursery":
      return {
        title: say(msg({ message: "Nursery: one test letter", context: "Spring plot packet, the test letter step: title" })),
        kind: say(msg({ message: "Live check", context: "Spring plot packet, the test letter step: kind of planting" })),
        note: say(msg({ message: "Bees visit when Resend reports it delivered", context: "Spring plot packet, the test letter step: note" })),
        grants: say(msg({ message: "One test letter to you. Nobody else gets mail.", context: "Spring plot packet, the test letter step: what it grants" })),
        who: say(msg({ message: "You press send. Resend's delivery report says if it landed.", context: "Spring plot packet, the test letter step: who" })),
        cost: say(msg({ message: "Free.", context: "Spring plot packet, a step that costs nothing" })),
        undo: say(msg({ message: "Nothing to undo.", context: "Spring plot packet, the test letter step: how to undo it" })),
      };
    case "transplant":
      return {
        title: say(msg({ message: "Open the post office", context: "Spring plot packet, the open-the-post-office step: title" })),
        kind: say(msg({ message: "Keystone", context: "Spring plot packet, kind of planting that holds others up" })),
        note: say(msg({ message: "Read slowly", context: "Spring plot packet, the open-the-post-office step: note" })),
        grants: say(msg({ message: "Comms switches on for members. Welcomes, receipts and every journey you have switched on start sending.", context: "Spring plot packet, the open-the-post-office step: what it grants" })),
        who: founder,
        cost: say(msg({ message: "Your Resend plan. The free tier covers a small village to start.", context: "Spring plot packet, the open-the-post-office step: cost" })),
        undo: say(msg({ message: "Switch Comms back to preview in the Module Library. Pause all in Comms Settings stops every letter at once.", context: "Spring plot packet, the open-the-post-office step: how to undo it" })),
        keystone: true,
      };
    case "trade":
      return {
        title: say(msg({ message: "Trade the master key for a sending key", context: "Spring plot packet, the trade-the-key step: title" })),
        kind: say(msg({ message: "Keystone", context: "Spring plot packet, kind of planting that holds others up" })),
        note: say(msg({ message: "The paste goes straight to the root cellar", context: "Spring plot packet, the key step: note" })),
        grants: say(msg({ message: "The village keeps sending in its own name. The new key can only send, and only from your domain, so a key that leaks cannot touch your Resend account.", context: "Spring plot packet, the trade-the-key step: what it grants" })),
        who: founder,
        cost: say(msg({ message: "Free.", context: "Spring plot packet, a step that costs nothing" })),
        undo: say(msg({ message: "Paste the full-access key back. Then delete whichever key you no longer use at resend.com/api-keys.", context: "Spring plot packet, the trade-the-key step: how to undo it" })),
        keystone: true,
      };
  }
}

const RESEND_SIGNUP = "https://resend.com/signup";
const RESEND_KEYS = "https://resend.com/api-keys";

function Facts({ w }: { w: Words }) {
  return (
    <dl className="sg-facts">
      <dt><Trans context="SpringPackets, dt">Grants</Trans></dt>
      <dd>{w.grants}</dd>
      <dt><Trans context="SpringPackets, dt">Who</Trans></dt>
      <dd>{w.who}</dd>
      <dt><Trans context="SpringPackets, dt">Cost</Trans></dt>
      <dd>{w.cost}</dd>
      <dt><Trans context="SpringPackets, dt">Undo</Trans></dt>
      <dd>{w.undo}</dd>
    </dl>
  );
}

function Shell({ w, done, children }: { w: Words; done?: boolean; children: ReactNode }) {
  const { t } = useLingui();
  return (
    <section className={`sg-packet${w.keystone && !done ? " keystone" : ""}`} aria-live="polite">
      <div className="sg-phead">
        <h2>{w.title}</h2>
        <span className={`sg-chip${done ? " done" : w.keystone ? " gold" : ""}`}>{done ? t({ message: "Done", context: "Spring plot packet, chip on a planting that is finished" }) : w.kind}</span>
      </div>
      <div className="sg-prov"><Trans context="SpringPackets, div">Seed packet from the Email guild · {w.note}</Trans></div>
      <Facts w={w} />
      <div className="sg-pbody">{children}</div>
    </section>
  );
}

/** Calls a planting, shows what the server said, and redraws from its answer. */
function useDoing() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function doing<T>(call: () => Promise<{ ok: boolean; data: T }>, fallback: string): Promise<T | null> {
    setBusy(true);
    setError("");
    try {
      const r = await call();
      if (!r.ok) {
        setError(said(r.data, fallback));
        return null;
      }
      return r.data;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, doing };
}

function ErrorLine({ text }: { text: string }) {
  return text ? (
    <div className="sg-msg" role="alert">
      {text}
    </div>
  ) : null;
}

export default function SpringPacket(props: PacketProps) {
  const { t } = useLingui();
  const { beat, revisit, comms, seeds, phase } = props;
  const toEmail = comms?.testEmail?.toEmail ?? "";
  if (beat === "done") {
    return (
      <section className="sg-packet" aria-live="polite">
        <div className="sg-phead">
          <h2><Trans context="SpringPackets, h2">The spring runs</Trans></h2>
          <span className="sg-chip water"><Trans context="SpringPackets, span">Water layer established</Trans></span>
        </div>
        <div className="sg-pbody">
          <dl className="sg-facts" style={{ padding: 0 }}>
            <dt><Trans context="SpringPackets, dt">Live check</Trans></dt>
            <dd>{toEmail
              ? <Trans context="SpringPackets, dd, with the address">The latest test letter was reported delivered to {toEmail}.</Trans>
              : <Trans context="SpringPackets, dd">The latest test letter was reported delivered.</Trans>}</dd>
            <dt><Trans context="SpringPackets, dt">Sender</Trans></dt>
            <dd>{comms?.sender.line || t({ message: "Not set", context: "Spring plot packet, the sender line when none is set" })}</dd>
            <dt><Trans context="SpringPackets, dt">Harvest</Trans></dt>
            <dd><Trans context="SpringPackets, dd">Renew the key once a year.</Trans></dd>
          </dl>
          <div className="sg-actions">
            <a className="sg-primary" href="/admin?tab=comms-letters">
              <Trans context="SpringPackets, a">Write your first letter
            </Trans></a>
            <a className="sg-link" href="/admin?tab=comms-settings">
              <Trans context="SpringPackets, a">Open Comms Settings
            </Trans></a>
          </div>
        </div>
      </section>
    );
  }
  const w = wordsFor(beat, seeds, phase);
  if (revisit) {
    return (
      <Shell w={w} done>
        <div className="sg-msg calm"><Trans context="SpringPackets, div">This planting is done. The words above say what it grants and how to undo it.</Trans></div>
        <div className="sg-actions">
          <button type="button" className="sg-primary" onClick={props.onBack}>
            <Trans context="SpringPackets, button">Back to where we are
          </Trans></button>
        </div>
      </Shell>
    );
  }
  return (
    <Shell w={w}>
      {beat === "account" && <AccountBody {...props} />}
      {beat === "key" && <KeyBody {...props} />}
      {beat === "stones" && <StonesBody {...props} />}
      {beat === "reports" && <ReportsBody {...props} />}
      {beat === "sign" && <SignBody {...props} />}
      {beat === "nursery" && <NurseryBody {...props} />}
      {beat === "transplant" && <TransplantBody {...props} />}
      {beat === "trade" && <TradeBody {...props} />}
    </Shell>
  );
}

function AccountBody({ onAccount }: PacketProps) {
  const [checked, setChecked] = useState(false);
  return (
    <>
      <ol className="sg-steps">
        <li>
          <Trans context="SpringPackets, li">Open{" "}
          <a href={RESEND_SIGNUP} target="_blank" rel="noreferrer">
            resend.com/signup
          </a>{" "}
          in a new tab.
        </Trans></li>
        <li><Trans context="SpringPackets, li">Sign up with a shared village address, such as ops@, that forwards to every founder.</Trans></li>
        <li><Trans context="SpringPackets, li">Click the link Resend emails you, then come back here.</Trans></li>
      </ol>
      <label className="sg-check">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span><Trans context="SpringPackets, span">I checked the address bar. The page I signed up on was really resend.com.</Trans></span>
      </label>
      <div className="sg-actions">
        <button type="button" className="sg-primary" onClick={onAccount}>
          <Trans context="SpringPackets, button">I have the account
        </Trans></button>
      </div>
    </>
  );
}

function KeyBody({ comms, setComms }: PacketProps) {
  const { t } = useLingui();
  const [value, setValue] = useState("");
  const { busy, error, doing } = useDoing();
  if (comms && !comms.secretsKeySet) {
    return (
      <div className="sg-msg gold">
        <Trans context="SpringPackets, div">The root cellar has no lock yet. Its lock is VILLAGE_SECRETS_KEY, set on the hosting service by whoever runs your hosting. Once it is
        there, this step opens.
      </Trans></div>
    );
  }
  async function plant() {
    const v = value.trim();
    if (!v) return;
    const ok = await doing(() => plantResendKey(v), t({ message: "Resend's key did not save. Try again.", context: "Spring plot packet, the key did not save" }));
    if (ok === null) return;
    setValue("");
    const fresh = await readComms();
    if (fresh.ok) setComms(fresh.data);
  }
  return (
    <>
      <ol className="sg-steps">
        <li>
          <Trans context="SpringPackets, li">On{" "}
          <a href={RESEND_KEYS} target="_blank" rel="noreferrer">
            resend.com/api-keys
          </a>
          , press Create API Key.
        </Trans></li>
        <li><Trans context="SpringPackets, li">Name it for your village and choose Full access, so this screen can set up your domain for you.</Trans></li>
        <li><Trans context="SpringPackets, li">Copy it. Resend shows it only once.</Trans></li>
      </ol>
      <p className="sg-why"><Trans context="SpringPackets, p">Paste it here, never into a chat with any AI. Anything pasted into a chat is treated as public.</Trans></p>
      <div className="sg-field">
        <label htmlFor="sg-key"><Trans context="SpringPackets, label">Cellar door</Trans></label>
        <input
          id="sg-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={t({ message: "Starts with re_", context: "SpringPackets, placeholder" })}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void plant();
          }}
        />
      </div>
      <ErrorLine text={error || (value.trim() && !value.trim().startsWith("re_") ? t({ message: "Resend keys start with re_. Check you copied the whole key.", context: "Spring plot packet, the pasted key has the wrong shape" }) : "")} />
      <div className="sg-actions">
        <button type="button" className="sg-primary" disabled={busy || !value.trim()} onClick={() => void plant()}>
          {busy ? t({ message: "Planting", context: "Spring plot packet, button while the key is saved" }) : t({ message: "Plant it", context: "Spring plot packet, button that saves the pasted key" })}
        </button>
      </div>
    </>
  );
}

function TradeBody({ comms, setComms }: PacketProps) {
  const { t } = useLingui();
  const [value, setValue] = useState("");
  const { busy, error, doing } = useDoing();
  const onHost = comms?.key.source === "env";
  const full = comms?.settings.keyRights === "full";
  async function check() {
    const fresh = await doing(() => checkKeyRights(), t({ message: "Resend could not be asked about the key. Try again in a minute.", context: "Spring plot packet, the key rights check failed" }));
    if (fresh) setComms(fresh);
  }
  async function plant() {
    const v = value.trim();
    if (!v) return;
    const ok = await doing(() => plantResendKey(v), t({ message: "Resend's key did not save. Try again.", context: "Spring plot packet, the key did not save" }));
    if (ok === null) return;
    setValue("");
    // Ask about the new key straight away, so the answer is about this one.
    const fresh = await doing(() => checkKeyRights(), t({ message: "The key is planted. Press Check the key to look again.", context: "Spring plot packet, the key was saved but the check failed" }));
    if (fresh) setComms(fresh);
  }
  return (
    <>
      {full ? (
        <>
          <ol className="sg-steps">
            <li>
              <Trans context="SpringPackets, li">On{" "}
              <a href={RESEND_KEYS} target="_blank" rel="noreferrer">
                resend.com/api-keys
              </a>
              , press Create API Key.
            </Trans></li>
            <li><Trans context="SpringPackets, li">Name it for your village, choose Sending access, and pick your sending domain{comms?.settings.domain ? `, ${comms.settings.domain}` : ""}.</Trans></li>
            <li><Trans context="SpringPackets, li">Copy it. Resend shows it only once.</Trans></li>
            <li>{onHost ? t({ message: "The key in use is set on the hosting service, so put the new one in RESEND_API_KEY there and come back.", context: "Spring plot packet, trade step: the key lives on the hosting service" }) : t({ message: "Paste it here, never into a chat with any AI.", context: "Spring plot packet, trade step: where to paste the new key" })}</li>
            <li><Trans context="SpringPackets, li">Send yourself a test letter in Comms Settings. When it arrives, delete the old full-access key on resend.com.</Trans></li>
          </ol>
          {!onHost && (
            <div className="sg-field">
              <label htmlFor="sg-trade"><Trans context="SpringPackets, label">Cellar door</Trans></label>
              <input
                id="sg-trade"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={t({ message: "Starts with re_", context: "SpringPackets, placeholder" })}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void plant();
                }}
              />
            </div>
          )}
        </>
      ) : (
        <p className="sg-why"><Trans context="SpringPackets, p">Resend says what a key may do when asked. Nothing comes back out of the cellar, only its answer.</Trans></p>
      )}
      <ErrorLine text={error || (value.trim() && !value.trim().startsWith("re_") ? t({ message: "Resend keys start with re_. Check you copied the whole key.", context: "Spring plot packet, the pasted key has the wrong shape" }) : "")} />
      <div className="sg-actions">
        {full && !onHost && (
          <button type="button" className="sg-primary" disabled={busy || !value.trim()} onClick={() => void plant()}>
            {busy ? t({ message: "Planting", context: "Spring plot packet, button while the key is saved" }) : t({ message: "Plant the sending key", context: "Spring plot packet, trade step: button that saves the new key" })}
          </button>
        )}
        <button type="button" className={full && !onHost ? "sg-link" : "sg-primary"} disabled={busy} onClick={() => void check()}>
          {busy ? t({ message: "Asking Resend", context: "Spring plot packet, button while Resend is asked" }) : t({ message: "Check the key", context: "Spring plot packet, trade step: button that asks what the key may do" })}
        </button>
      </div>
    </>
  );
}

function CopyRow({ label, value, seen }: { label: ReactNode; value: string; seen: boolean }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);
  return (
    <div className="sg-copyrow">
      <div>
        <small>
          {label}
          {seen ? <span className="sg-seen"> <Trans context="SpringPackets, span">· seen</Trans></span> : null}
        </small>
        <code>{value}</code>
      </div>
      <button
        type="button"
        className="sg-copybtn"
        onClick={() => {
          navigator.clipboard
            .writeText(value)
            .then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => setCopied(false));
        }}
      >
        {copied ? t({ message: "Copied", context: "Spring plot packet, copy button after the value was copied" }) : t({ message: "Copy", context: "Spring plot packet, copy button beside a DNS record" })}
      </button>
    </div>
  );
}

function StonesBody({ comms, domain, setComms, setDomain }: PacketProps) {
  const { t } = useLingui();
  const [name, setName] = useState(() => suggestedDomain(comms));
  const { busy, error, doing } = useDoing();
  const named = comms?.settings.domain ?? "";
  async function after(p: SettingsPayload | null) {
    if (!p) return;
    setComms(p);
    if (p.domainPanel) setDomain(p.domainPanel);
    else {
      const d = await readDomain();
      if (d.ok) setDomain(d.data);
    }
  }
  if (!named) {
    return (
      <>
        <p className="sg-why"><Trans context="SpringPackets, p">Which web address do your letters come from? It is usually the one in your founders' own email addresses.</Trans></p>
        <div className="sg-field">
          <label htmlFor="sg-domain"><Trans context="SpringPackets, label">Your village's web address</Trans></label>
          <input id="sg-domain" type="text" inputMode="url" placeholder={t({ message: "yourvillage.org", context: "SpringPackets, placeholder" })} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <ErrorLine text={error} />
        <div className="sg-actions">
          <button type="button" className="sg-primary" disabled={busy || !name.trim()} onClick={async () => after(await doing(() => addDomain(name.trim()), t({ message: "Resend did not take that domain.", context: "Spring plot packet, the domain was refused" })))}>
            {busy ? t({ message: "Asking Resend", context: "Spring plot packet, button while Resend is asked" }) : t({ message: "Lay the stones", context: "Spring plot packet, button that adds the domain" })}
          </button>
        </div>
      </>
    );
  }
  if (domain?.byHand) {
    return (
      <>
        <ol className="sg-steps">
          {domain.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <ErrorLine text={error} />
        <div className="sg-actions">
          <button type="button" className="sg-primary" disabled={busy} onClick={async () => after(await doing(() => confirmDomain(true), t({ message: "That did not save.", context: "Spring plot packet, confirming the domain by hand did not save" })))}>
            <Trans context="SpringPackets, button">Resend says it is verified
          </Trans></button>
        </div>
      </>
    );
  }
  const records = domain?.records ?? [];
  return (
    <>
      <ol className="sg-steps">
        <li><Trans context="SpringPackets, li">Sign in where {named} lives (Cloudflare, GoDaddy, Namecheap, Squarespace or another) and open its DNS settings.</Trans></li>
        <li><Trans context="SpringPackets, li">Add each record below. Press Copy and paste the value.</Trans></li>
        <li><Trans context="SpringPackets, li">Come back and press Check the sky. DNS can take a few hours.</Trans></li>
      </ol>
      <div style={{ display: "grid", gap: 8 }}>
        {records.map((r, i) => {
          const n = i + 1;
          const record = r.record;
          const recordType = r.type;
          const recordName = r.name;
          const priority = r.priority;
          return (
          <CopyRow
            key={`${r.type}-${r.name}-${i}`}
            seen={/verified|valid/i.test(String(r.status))}
            value={r.value}
            label={
              <>
                <Trans context="SpringPackets, a DNS record: its number, record and type and name">{n}. {record} · type <b>{recordType}</b>, name <b>{recordName}</b></Trans>
                {priority !== null ? (
                  <Trans context="SpringPackets, a DNS record: its priority">, priority <b>{priority}</b></Trans>
                ) : null}
              </>
            }
          />
          );
        })}
        {records.length === 0 ? <div className="sg-msg calm"><Trans context="SpringPackets, div">Resend has not handed over the records yet. Press Check the sky.</Trans></div> : null}
      </div>
      {domain?.error ? <div className="sg-msg">{domain.error}</div> : null}
      <ErrorLine text={error} />
      <div className="sg-actions">
        <button type="button" className="sg-primary" disabled={busy} onClick={async () => after(await doing(() => verifyDomain(), t({ message: "Resend could not check just now.", context: "Spring plot packet, the domain check failed" })))}>
          {busy ? t({ message: "Looking at the sky", context: "Spring plot packet, button while the domain is checked" }) : t({ message: "Check the sky", context: "Spring plot packet, button that checks the domain" })}
        </button>
      </div>
    </>
  );
}

function ReportsBody({ comms, setComms }: PacketProps) {
  const { t } = useLingui();
  const [steps, setSteps] = useState<string[] | null>(null);
  const [secret, setSecret] = useState("");
  const { busy, error, doing } = useDoing();
  const reportsAddress = comms?.webhook.url || t({ message: "this village's own address", context: "Spring plot packet, stand-in for the address delivery reports arrive at" });
  async function connect() {
    const p = await doing(() => connectReports(), t({ message: "Delivery reports did not connect.", context: "Spring plot packet, delivery reports did not connect" }));
    if (!p) return;
    if (p.byHand && p.steps) setSteps(p.steps);
    setComms(p);
  }
  async function paste() {
    const p = await doing(() => pasteReportsSecret(secret.trim()), t({ message: "That secret did not save.", context: "Spring plot packet, the pasted signing secret did not save" }));
    if (p) {
      setSecret("");
      setComms(p);
    }
  }
  return (
    <>
      {steps ? (
        <>
          <ol className="sg-steps">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="sg-field">
            <label htmlFor="sg-whsec"><Trans context="SpringPackets, label">The signing secret</Trans></label>
            <input id="sg-whsec" type="password" autoComplete="off" placeholder={t({ message: "Starts with whsec_", context: "SpringPackets, placeholder" })} value={secret} onChange={(e) => setSecret(e.target.value)} />
          </div>
        </>
      ) : (
        <p className="sg-why"><Trans context="SpringPackets, p">Reports arrive at {reportsAddress}.</Trans></p>
      )}
      <ErrorLine text={error} />
      <div className="sg-actions">
        {steps ? (
          <button type="button" className="sg-primary" disabled={busy || !secret.trim()} onClick={() => void paste()}>
            <Trans context="SpringPackets, button">Plant the secret
          </Trans></button>
        ) : (
          <button type="button" className="sg-primary" disabled={busy} onClick={() => void connect()}>
            {busy ? t({ message: "Connecting", context: "Spring plot packet, button while delivery reports connect" }) : t({ message: "Connect delivery reports", context: "Spring plot packet, button that connects delivery reports" })}
          </button>
        )}
      </div>
    </>
  );
}

function SignBody({ comms, village, setComms }: PacketProps) {
  const { t } = useLingui();
  const domain = comms?.settings.domain ?? "";
  const [name, setName] = useState(() => comms?.sender.name || village);
  const [local, setLocal] = useState(() => {
    const a = comms?.sender.address ?? "";
    return a.includes("@") ? a.slice(0, a.indexOf("@")) : "hello";
  });
  const [postal, setPostal] = useState(() => comms?.settings.postalAddress ?? "");
  const { busy, error, doing } = useDoing();
  const senderDone = !!comms?.checklist.find((i) => i.key === "sender")?.done;
  async function save() {
    if (!senderDone || name !== comms?.sender.name) {
      const p = await doing(() => saveSender(name.trim(), `${local.trim()}@${domain}`), t({ message: "The sender did not save.", context: "Spring plot packet, the sender did not save" }));
      if (!p) return;
      setComms(p);
    }
    const q = await doing(() => savePostalAddress(postal.trim()), t({ message: "The postal address did not save.", context: "Spring plot packet, the postal address did not save" }));
    if (q) setComms(q);
  }
  return (
    <>
      <div className="sg-field">
        <label htmlFor="sg-sender-name"><Trans context="SpringPackets, label">The name on every letter</Trans></label>
        <MicInput id="sg-sender-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="sg-field">
        <label htmlFor="sg-sender-local"><Trans context="SpringPackets, label">The address it comes from</Trans></label>
        <input id="sg-sender-local" type="text" inputMode="email" value={local} onChange={(e) => setLocal(e.target.value)} aria-describedby="sg-at-domain" />
        <span id="sg-at-domain" className="sg-why">
          @{domain || t({ message: "your domain", context: "Spring plot packet, stand-in for the domain after the at sign" })}
        </span>
      </div>
      <div className="sg-field">
        <label htmlFor="sg-postal"><Trans context="SpringPackets, label">Postal address for the footer</Trans></label>
        <GrowingTextField id="sg-postal" value={postal} onChange={(e) => setPostal(e.target.value)} />
      </div>
      <p className="sg-why"><Trans context="SpringPackets, p">Bulk email law asks for a real postal address in every letter's footer.</Trans></p>
      <ErrorLine text={error} />
      <div className="sg-actions">
        <button type="button" className="sg-primary" disabled={busy || !name.trim() || !local.trim() || !postal.trim() || !domain} onClick={() => void save()}>
          {busy ? t({ message: "Signing", context: "Spring plot packet, button while the sender is saved" }) : t({ message: "Sign the letters", context: "Spring plot packet, button that saves the sender and postal address" })}
        </button>
      </div>
    </>
  );
}

function NurseryBody({ comms, setComms }: PacketProps) {
  const { t } = useLingui();
  const { busy, error, doing } = useDoing();
  const [watching, setWatching] = useState(false);
  const letter = comms?.testEmail ?? null;
  const toEmail = letter?.toEmail ?? "";
  const status = letter?.status ?? "";
  useEffect(() => {
    if (!watching) return;
    let tries = 0;
    const id = window.setInterval(async () => {
      tries += 1;
      const r = await readComms();
      if (r.ok) setComms(r.data);
      const delivered = !!r.data?.checklist?.find?.((i) => i.key === "test-email")?.done;
      if (delivered || tries > 30) {
        window.clearInterval(id);
        setWatching(false);
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [watching, setComms]);
  async function send() {
    const p = await doing(() => sendTestLetter(), t({ message: "The test letter did not go out.", context: "Spring plot packet, the test letter did not go out" }));
    if (!p) return;
    setComms(p);
    setWatching(true);
  }
  return (
    <>
      {letter ? (
        <div className="sg-msg calm">
          {letter.delivered
            ? <Trans context="SpringPackets, div, the latest test letter was delivered">Latest test letter to {toEmail}: reported delivered.</Trans>
            : watching
              ? <Trans context="SpringPackets, div, the latest test letter is not delivered and the page is watching">Latest test letter to {toEmail}: {status}. Watching for Resend's delivery report.</Trans>
              : <Trans context="SpringPackets, div, the latest test letter is not delivered">Latest test letter to {toEmail}: {status}.</Trans>}
        </div>
      ) : null}
      <ErrorLine text={error} />
      <div className="sg-actions">
        <button type="button" className="sg-primary" disabled={busy || watching} onClick={() => void send()}>
          {watching ? t({ message: "Waiting for the report", context: "Spring plot packet, button while the page waits for the delivery report" }) : letter ? t({ message: "Send another test letter", context: "Spring plot packet, button that sends a further test letter" }) : t({ message: "Send me a test letter", context: "Spring plot packet, button that sends the first test letter" })}
        </button>
      </div>
    </>
  );
}

const COMMS_LEVEL_WORD: Record<ModuleLifecycle, MessageDescriptor> = {
  off: msg({ message: "off", context: "Spring plot packet, the comms switch level written in a sentence" }),
  preview: msg({ message: "preview", context: "Spring plot packet, the comms switch level written in a sentence" }),
  members: msg({ message: "members", context: "Spring plot packet, the comms switch level written in a sentence" }),
  public: msg({ message: "public", context: "Spring plot packet, the comms switch level written in a sentence" }),
};

function TransplantBody({ comms, phase, setComms }: PacketProps) {
  const { t } = useLingui();
  const level = comms?.lifecycle ?? "off"; // i18n-ok: the lifecycle key, drawn through COMMS_LEVEL_WORD
  const levelWord: MessageDescriptor | undefined = COMMS_LEVEL_WORD[level as ModuleLifecycle];
  const commsLevel = levelWord ? i18n._(levelWord) : level;
  const [ready, setReady] = useState(false);
  const [filling, setFilling] = useState(false);
  const { busy, error, doing } = useDoing();
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const frame = window.requestAnimationFrame(() => setFilling(true));
    const id = window.setTimeout(() => setReady(true), reduce ? 1500 : 4000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(id);
    };
  }, []);
  async function open() {
    const r = await doing(() => switchModule("comms", "members"), t({ message: "Comms did not switch on.", context: "Spring plot packet, switching Comms on did not work" }));
    if (r === null) return;
    const fresh = await readComms();
    if (fresh.ok) setComms(fresh.data);
  }
  return (
    <>
      <div className="sg-msg gold">
        {phase === "before-launch"
          ? t({ message: "Before launch, any founder can do this alone. After launch, switching a module on takes the power to switch modules, or a vote.", context: "Spring plot packet, the open-the-post-office step: who may do it, before launch" })
          : t({ message: "Your village has launched. If you do not hold the power to switch modules, the Module Library will offer you a proposal instead.", context: "Spring plot packet, the open-the-post-office step: who may do it, after launch" })}
      </div>
      <p className="sg-why"><Trans context="SpringPackets, p">Comms is {commsLevel} right now.</Trans></p>
      <div className={`sg-readbar${filling ? " go" : ""}`} aria-hidden="true">
        <i />
      </div>
      <ErrorLine text={error} />
      <div className="sg-actions">
        <button type="button" className="sg-primary gold" disabled={!ready || busy} onClick={() => void open()}>
          {ready ? t({ message: "Yes, open the post office", context: "Spring plot packet, button that switches Comms on" }) : t({ message: "Take a moment to read the packet", context: "Spring plot packet, the button's label while the read-slowly timer runs" })}
        </button>
        <a className="sg-link" href="/modules/comms">
          <Trans context="SpringPackets, a">Open the Module Library instead
        </Trans></a>
      </div>
    </>
  );
}
