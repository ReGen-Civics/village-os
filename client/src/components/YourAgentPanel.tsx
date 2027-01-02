/**
 * Your agent (round 4, lane L6): the one Profile section where a member
 * connects their own agent to the village.
 *
 * Five parts. Bring your agent (personal access tokens, setup cards, the
 * skills, an agent inbox URL). Run the assistant on your key (the member's own
 * LLM key, encrypted at rest, last4 only ever comes back). About me for my
 * agent (a note with a privacy tier and the consent sentence). What the
 * assistant has said about you (every sentence, its source, correct or
 * withdraw). Drafts waiting for your yes (RSVPs the assistant proposed).
 *
 * Every call goes through gameFetch. Nothing here stores a token, a key or a
 * secret anywhere but the state that shows it once; the panel is the only
 * place a member ever sees the value, and closing the reveal is the end of it.
 * A new token or inbox secret copies itself and comes into view (lib/secretCopy).
 */
import VoiceArea from "@/components/voice/VoiceArea";
import { useEffect, useRef, useState } from "react";
import { Copy, KeyRound, Trash2, Webhook } from "lucide-react";
import { Canopy, Firefly } from "@/components/sacred/living";
import { gameFetch } from "@/lib/gameApi";
import { useIsAdmin } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { copyText, NOTICE_MS, startSecretCopy, useShownSecret } from "@/lib/secretCopy";
import ConnectorSetupPanel from "@/components/agent/ConnectorSetupPanel";
import { ticksFor, type TokenPurpose } from "@/components/agent/tokenPurpose";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import MicInput from "@/components/form/MicInput";
import type { NamedSeatPrice } from "@shared/seatPriceWords";

type Setup = {
  origin: string;
  skillsUrl: string;
  openapiUrl: string;
  tokenEnvVar: string;
  scopes: string[];
  readScopes: string[];
  intentsOpen: boolean;
  memberSecrets: boolean;
  memberSecretsSentence: string;
  providers: string[];
  signatureHeader: string;
};

type TokenRow = {
  id: string; name: string; prefix: string; scopes: string[]; createdAt: string; lastUsedAt: string | null;
  expiresAt: string; revokedAt: string | null; live: boolean;
};

type Inbox = { id: string; url: string; enabled: boolean; consecutiveFailures: number; disabledReason: string | null; lastDeliveryAt: string | null; lastStatus: string | null } | null;
type Delivery = { id: string; kind: string; attempts: number; deliveredAt: string | null; droppedAt: string | null; lastError: string | null; createdAt: string };
type KeyView = { provider: string; last4: string; baseUrl: string | null; model: string | null; setAt: string } | null;
type Profile = { aboutMe: string; aboutTier: "private" | "assistant" | "members"; matchingConsent: boolean };
type Statement = { id: string; text: string; sources: string[]; status: string; correction: string | null; createdAt: string };
type Draft = { id: string; kind: string; payload: { eventId: string; status: string }; source: string; status: string; createdAt: string; event: { id: string; title: string; startsAt: string; status: string } | null; price?: NamedSeatPrice };

/** Every scope the server knows has words here: YourAgentPanel.connect.test.tsx holds this to AGENT_SCOPES (the Macaw Nest audit). */
/*
 * What each scope lets a token do, one line per box in the mint. Lingui messages, so a member reading in Spanish
 * reads them in Spanish (the page used to hand them English whatever the language).
 */
export const SCOPE_WORDS: Record<string, MessageDescriptor> = {
  "calendar.read": msg({ message: "read the calendar", context: "your agent, what a token may do, one line per scope" }),
  "directory.read": msg({ message: "read circles, roles and the people you may already see", context: "your agent, what a token may do, one line per scope" }),
  "me.read": msg({ message: "read your own profile and your RSVPs", context: "your agent, what a token may do, one line per scope" }),
  "rsvp.write": msg({ message: "answer a gathering, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "intents.write": msg({ message: "post what you seek or offer, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "map.draft": msg({ message: "read the masterplan and draft the village map for you to review and publish", context: "your agent, what a token may do, one line per scope" }),
  "moon.read": msg({ message: "read your moon, your roles, the season and your task board", context: "your agent, what a token may do, one line per scope" }),
  "tasks.write": msg({ message: "mark your own board tasks Done, Let go or Undo, and hand a task to a role, each after your yes", context: "your agent, what a token may do, one line per scope" }),
  admin: msg({ message: "call the admin paths the village has opened to agents, as you, with your own admin checks (admins only)", context: "your agent, what a token may do, one line per scope" }),
  "sera.undoable": msg({ message: "for Sera's agent account only: link people, suggest tasks and moon items, draft agenda items and switch boards, each one undoable for 30 days", context: "your agent, what a token may do, one line per scope" }),
  "moon.write": msg({ message: "draft your own moon: import a moon pack, change an item, set next moon's goals, each after your yes", context: "your agent, what a token may do, one line per scope" }),
  "moon.review": msg({ message: "for a reviewer: read the review queue, never an amount the site writes itself", context: "your agent, what a token may do, one line per scope" }),
  "sessions.write": msg({ message: "add items to the agenda library for a circle's sessions, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "roles.read": msg({ message: "read the village's chart of roles: circles, open places and holders' first names, never pay or contact details", context: "your agent, what a token may do, one line per scope" }),
  "roles.propose": msg({ message: "draft a change to a role's card, or propose seating someone in a role, for a person to decide, each after your yes", context: "your agent, what a token may do, one line per scope" }),
  "letters.draft": msg({ message: "draft a reply to an application you look after, for you to read, change and send yourself, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "applicants.read": msg({ message: "if you hold interviews: see which applications wait on you, with no names or contact details", context: "your agent, what a token may do, one line per scope" }),
  "onboarding.write": msg({ message: "read your own onboarding path and tick its items done, each tick after your yes", context: "your agent, what a token may do, one line per scope" }),
  "settings.propose": msg({ message: "propose a change to a village setting or module, for a person to approve, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "listing.propose": msg({ message: "propose which roles the village lists, for a person to approve, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "pages.propose": msg({ message: "propose new words for a page of the village's site, for a person to approve, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "map.propose": msg({ message: "propose publishing the map draft you saved, for a person to approve, after your yes", context: "your agent, what a token may do, one line per scope" }),
  "consent.answer": msg({ message: "answer a proposal sent to your circle for consent (consent, advise, object or ask for a call), in your words and after your yes", context: "your agent, what a token may do, one line per scope" }),
  "applications.move": msg({ message: "move an application you name on to a later step: it asks, and you press Yes in Your work; or, when you give it express permission in the chat, it shows you the move and makes it on your quoted word, and the letter goes", context: "your agent, what a token may do, one line per scope" }),
  "applications.notes": msg({ message: "add cleaned notes or a transcript to one conversation of an application, on your permission quoted from the chat, marked as your agent's for you to check", context: "your agent, what a token may do, one line per scope" }),
  "applications.letters": msg({ message: "send your letters to the applicants you name, and close the ones you name with a no: it shows you every letter whole first, and sends on your yes quoted from the chat. A letter cannot be taken back", context: "your agent, what a token may do, one line per scope" }),
  "forms.letters": msg({ message: "send your replies to the people who sent a form that you name, such as a quest idea or an offer to work with us: it shows you every letter whole first, and sends on your yes quoted from the chat. A letter cannot be taken back", context: "your agent, what a token may do, one line per scope" }),
  "live.view": msg({ message: "for QA, offered while your role carries the live view: open the live game in a browser as you, for reading only. Mint it on its own, keep it in your own secrets store as LIVE_QA_TOKEN, and it lasts 7 days", context: "your agent, what a token may do, one line per scope" }),
  "live.view.admin": msg({ message: "for QA, offered to an admin whose role carries the live view: the same read-only view, reading Admin as you. It never writes, never reads exports, secrets or tokens, and lasts one day. Mint it on its own, only when a second pass over Admin needs it", context: "your agent, what a token may do, one line per scope" }),
};

const TIER_WORDS: Record<Profile["aboutTier"], MessageDescriptor> = {
  private: msg({ message: "Private: nobody reads it, not even the assistant", context: "your agent, who may read the note about you: nobody" }),
  assistant: msg({ message: "Assistant: the in-app assistant may read it when you ask it something", context: "your agent, who may read the note about you: the assistant" }),
  members: msg({ message: "Members: other members' agents may read it through the directory", context: "your agent, who may read the note about you: members' agents" }),
};

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "");

async function json<T>(res: Response): Promise<{ ok: boolean; status: number; data: T | any }> {
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-muted/60 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 font-display text-lg font-bold text-card-foreground mb-3">{icon}{title}</h3>
      {children}
    </section>
  );
}

function CopyLine({ value, already = false }: { value: string; already?: boolean }) {
  const { t } = useLingui();
  const [said, setSaid] = useState<"" | "copied" | "refused">("");
  const press = async () => {
    const copied = await copyText(value);
    setSaid(copied ? "copied" : "refused");
    if (copied) setTimeout(() => setSaid(""), 1500);
  };
  return (
    <>
      <div className="flex items-start gap-2">
        <code className="flex-1 min-w-0 break-all rounded-lg bg-card border border-border px-3 py-2 text-xs text-card-foreground">{value}</code>
        <button
          type="button"
          onClick={press}
          className="shrink-0 min-h-11 inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs text-card-foreground hover:bg-muted"
        >
          <Copy className="w-3.5 h-3.5" />
          {said === "copied"
            ? t({ message: "Copied", context: "your agent, button after copying a value" })
            : already
              ? t({ message: "Copy again", context: "your agent, button when the value was already copied" })
              : t({ message: "Copy", context: "your agent, button that copies a value" })}
        </button>
      </div>
      {said === "refused" && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          <Trans context="your agent, the browser refused a copy">This browser would not copy it. Select it and copy it yourself.</Trans>
        </p>
      )}
    </>
  );
}

/**
 * `startOpen`: the Macaw Nest (/nest) draws the panel unfolded, since the whole page is about agents. The connector's
 * card carries the id `connect-claude` and the mint `make-your-token`, which the Nest's two buttons reach.
 */
/**
 * `onTokensChange` hears every mint and revoke that the server accepted, so a page around the panel (the Macaw Nest's
 * "Get your agent set up" and its list of acts) can read itself again instead of waiting for a reload.
 */
export default function YourAgentPanel({ person, startOpen = false, onTokensChange }: { person?: string; startOpen?: boolean; onTokensChange?: () => void } = {}) {
  const { t } = useLingui();
  // `isAdmin` draws the connector switch, which saves a game variable: the account's own role.
  const isAdmin = useIsAdmin("account-role");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState("");

  // Tokens
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [tokenName, setTokenName] = useState("");
  const [tokenScopes, setTokenScopes] = useState<string[]>([]);
  // What the token is for (the Macaw Nest audit, F3): Claude through the connector starts where the connector's sign-in starts.
  const [purpose, setPurpose] = useState<TokenPurpose>("connector");
  const choosePurpose = (p: TokenPurpose) => {
    setPurpose(p);
    if (setup) setTokenScopes(ticksFor(p, setup.scopes, setup.readScopes));
  };
  const [minting, setMinting] = useState(false);
  // `copied` stays null while the browser has not answered: the card claims nothing until it does.
  const [revealed, setRevealed] = useState<{ token: string; name: string; copied: boolean | null } | null>(null);
  const [mintError, setMintError] = useState("");
  const [card, setCard] = useState<"claude" | "hermes" | "openclaw" | "curl">("claude");

  // Inbox
  const [inbox, setInbox] = useState<Inbox>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [inboxUrl, setInboxUrl] = useState("");
  const [inboxSecret, setInboxSecret] = useState("");
  const [secretCopied, setSecretCopied] = useState<boolean | null>(null);
  /*
   * COLLAPSED BY DEFAULT, and this is the whole reason the disclosure exists.
   * This section renders about 1,463 pixels of a page that is otherwise a third
   * shorter, and it is the least often needed thing on it: a member sets an
   * agent up once and never opens it again.
   */
  const [open, setOpen] = useState(startOpen);
  const [inboxBusy, setInboxBusy] = useState(false);
  const [inboxNote, setInboxNote] = useState("");

  // Key
  const [keyView, setKeyView] = useState<KeyView>(null);
  const [provider, setProvider] = useState("anthropic");
  const [keyValue, setKeyValue] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyNote, setKeyNote] = useState("");
  // The connector panel opens when an Anthropic key is saved (the lead, 2026-11-11).
  const [keySaved, setKeySaved] = useState(false);

  // Profile
  const [profile, setProfile] = useState<Profile>({ aboutMe: "", aboutTier: "private", matchingConsent: false });
  const [consentSentence, setConsentSentence] = useState("");
  const [profileNote, setProfileNote] = useState("");

  // Statements and drafts
  const [statements, setStatements] = useState<Statement[]>([]);
  const [correcting, setCorrecting] = useState<{ id: string; text: string } | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);

  const load = async () => {
    try {
      const [s, tk, i, k, p, st, d] = await Promise.all([
        gameFetch("/api/agent/setup").then(json<Setup>),
        gameFetch("/api/agent/tokens").then(json<{ tokens: TokenRow[] }>),
        gameFetch("/api/agent/inbox").then(json<{ inbox: Inbox; deliveries: Delivery[] }>),
        gameFetch("/api/agent/key").then(json<{ key: KeyView }>),
        gameFetch("/api/agent/profile").then(json<{ profile: Profile; consentSentence: string }>),
        gameFetch("/api/agent/statements").then(json<{ statements: Statement[] }>),
        gameFetch("/api/agent/drafts").then(json<{ drafts: Draft[] }>),
      ]);
      if (s.ok) { setSetup(s.data); setTokenScopes((prev) => (prev.length ? prev : ticksFor("connector", s.data.scopes, s.data.readScopes))); }
      if (tk.ok) setTokens(tk.data.tokens ?? []);
      if (i.ok) { setInbox(i.data.inbox ?? null); setDeliveries(i.data.deliveries ?? []); if (i.data.inbox?.url) setInboxUrl(i.data.inbox.url); }
      if (k.ok) setKeyView(k.data.key ?? null);
      if (p.ok) { setProfile(p.data.profile); setConsentSentence(p.data.consentSentence); }
      if (st.ok) setStatements(st.data.statements ?? []);
      if (d.ok) setDrafts(d.data.drafts ?? []);
    } catch {
      setError(t({ message: "Could not load this section. Reload the page", context: "your agent, the section did not load" }));
    }
  };
  useEffect(() => { void load(); }, []);
  const tokenBox = useShownSecret<HTMLDivElement>(revealed?.token);
  const secretBox = useShownSecret<HTMLDivElement>(inboxSecret);

  const mint = async () => {
    const clip = startSecretCopy(); // first: the browser only takes a copy during the press
    setMinting(true); setMintError("");
    const r = await gameFetch("/api/agent/tokens", { method: "POST", body: JSON.stringify({ name: tokenName, scopes: tokenScopes }) }).then(json<any>).catch(() => null);
    setMinting(false);
    if (!r?.ok) {
      clip.drop();
      const why = r?.data?.error ?? t({ message: "Could not mint a token", context: "your agent, minting a token failed" });
      setMintError(why);
      toast.error(why, { duration: NOTICE_MS });
      return;
    }
    const token: string = r.data.token;
    setRevealed({ token, name: tokenName, copied: null });
    void clip.give(token, { kind: "token", name: tokenName }).then((copied) => setRevealed((now) => (now && now.token === token ? { ...now, copied } : now)));
    setTokenName("");
    void load();
    onTokensChange?.();
  };
  /*
   * THE FOUR IN THIS FILE THAT DID NOT ASK (save honesty).
   *
   * Every other handler here goes through `json<T>` and reads `r.ok` before
   * it says a word. These four threw the answer away and let `load()` stand
   * in for it, so a refused revoke redrew the same token, a refused key
   * removal cleared the note that would have explained it, and a correction
   * to a public statement about somebody closed its own editor and lost the
   * text they had typed. Each now returns before it touches the screen.
   */
  const revoke = async (id: string) => {
    const r = await gameFetch(`/api/agent/tokens/${id}`, { method: "DELETE" }).then(json<any>);
    if (!r.ok) { setError(r.data?.error ?? t({ message: "Could not revoke that token", context: "your agent, revoking a token failed" })); return; }
    void load();
    onTokensChange?.();
  };

  const saveInbox = async () => {
    const clip = startSecretCopy();
    setInboxBusy(true); setInboxNote(""); setInboxSecret(""); setSecretCopied(null);
    const r = await gameFetch("/api/agent/inbox", { method: "PUT", body: JSON.stringify({ url: inboxUrl }) }).then(json<any>).catch(() => null);
    setInboxBusy(false);
    if (!r?.ok) { clip.drop(); setInboxNote(r?.data?.error ?? t({ message: "Could not save the inbox", context: "your agent, saving the agent inbox failed" })); return; }
    setInboxSecret(r.data.secret);
    if (r.data.secret) void clip.give(r.data.secret, { kind: "secret" }).then(setSecretCopied);
    else clip.drop();
    void load();
  };
  const testInbox = async () => {
    setInboxBusy(true); setInboxNote("");
    const r = await gameFetch("/api/agent/inbox/test", { method: "POST", body: "{}" }).then(json<any>);
    setInboxBusy(false);
    if (!r.ok) { setInboxNote(r.data?.error ?? t({ message: "Could not send a test", context: "your agent, sending a test to the inbox failed" })); return; }
    setInboxNote(r.data.sent > 0 ? t({ message: "Delivered. Your agent should have it now", context: "your agent, a test reached the inbox" }) : t({ message: "Queued. The first attempt did not get through; the village will retry", context: "your agent, a test is queued for another try" }));
    void load();
  };
  const removeInboxNow = async () => {
    const r = await gameFetch("/api/agent/inbox", { method: "DELETE" }).then(json<any>);
    if (!r.ok) { setInboxNote(r.data?.error ?? t({ message: "Could not remove the inbox", context: "your agent, removing the agent inbox failed" })); return; }
    setInboxUrl(""); setInboxSecret(""); void load();
  };

  const saveKey = async () => {
    setKeyBusy(true); setKeyNote("");
    const r = await gameFetch("/api/agent/key", { method: "PUT", body: JSON.stringify({ provider, key: keyValue, baseUrl, model }) }).then(json<any>);
    setKeyBusy(false);
    if (!r.ok) { setKeyNote(r.data?.error ?? t({ message: "Could not save the key", context: "your agent, saving the model key failed" })); return; }
    setKeyValue(""); setKeyNote(t({ message: "Saved. The assistant answers on your key from now on", context: "your agent, the model key was saved" }));
    if (provider === "anthropic") setKeySaved(true);
    void load();
  };
  const removeKey = async () => {
    const r = await gameFetch("/api/agent/key", { method: "DELETE" }).then(json<any>);
    if (!r.ok) { setKeyNote(r.data?.error ?? t({ message: "Could not remove the key", context: "your agent, removing the model key failed" })); return; }
    setKeyNote(""); void load();
  };

  const saveProfile = async (next: Partial<Profile>) => {
    setProfileNote("");
    const merged = { ...profile, ...next };
    setProfile(merged);
    const r = await gameFetch("/api/agent/profile", { method: "PUT", body: JSON.stringify(merged) }).then(json<any>);
    if (!r.ok) setProfileNote(r.data?.error ?? t({ message: "Could not save", context: "your agent, saving the note about you failed" }));
    else setProfileNote(t({ message: "Saved", context: "your agent, the note about you was saved" }));
  };

  const decideStatement = async (id: string, action: "correct" | "withdraw", correction?: string) => {
    const r = await gameFetch(`/api/agent/statements/${id}/${action}`, { method: "POST", body: JSON.stringify({ correction }) }).then(json<any>);
    // The editor stays open with the text still in it, which is the rule the
    // rest of this round settled on for a refused piece of writing.
    if (!r.ok) { setError(r.data?.error ?? t({ message: "Could not record that", context: "your agent, correcting or withdrawing a statement failed" })); return; }
    setCorrecting(null); void load();
  };
  // The yes carries the price this card shows. After a refusal the drafts are read again, so the card shows the price as it is now.
  // One press at a time: a second one waits until the first is answered and the card is read again.
  const deciding = useRef(false);
  const decideDraft = async ({ id, price }: Draft, action: "confirm" | "reject") => {
    if (deciding.current) return;
    deciding.current = true;
    setError("");
    const r = await gameFetch(`/api/agent/drafts/${id}/${action}`, { method: "POST", body: JSON.stringify({ price }) }).then(json<any>).catch(() => null);
    if (!r?.ok) setError(r?.data?.error ?? t({ message: "Could not decide that draft", context: "your agent, confirming or rejecting a draft failed" }));
    await load();
    deciding.current = false;
  };

  // A grey button says what it is waiting for, one thing at a time.
  const whyNot = !setup
    ? ""
    : !tokenName.trim()
      ? t({ message: "Name it first.", context: "your agent, why the mint button cannot be pressed" })
      : tokenScopes.length === 0
        ? t({ message: "Tick at least one thing it may do.", context: "your agent, why the mint button cannot be pressed" })
        : "";

  const deliveredCount = deliveries.filter((d) => d.deliveredAt).length;
  const deliveryCount = deliveries.length;
  const origin = setup?.origin ?? "";
  const envVar = setup?.tokenEnvVar ?? "VILLAGE_AGENT_TOKEN";
  const skillsUrl = setup?.skillsUrl ?? "";
  const cards: Record<typeof card, { label: string; text: string }> = {
    claude: {
      label: "Claude Code", // i18n-ok: a product name
      text: [
        `# in your shell, once (the value is the token you copied above)`,
        `export ${envVar}=...`,
        `export VILLAGE_ORIGIN=${origin}`,
        `# then tell Claude Code where the skills live:`,
        `# "Read ${skillsUrl} and follow the village-calendar skill; call the API with $${envVar}."`,
      ].join("\n"),
    },
    hermes: {
      label: "Hermes", // i18n-ok: a product name
      text: [
        `# ~/.hermes/skills/village-calendar/SKILL.md`,
        `curl -s ${origin}/api/agent/v1/skills/village-calendar/SKILL.md -o ~/.hermes/skills/village-calendar/SKILL.md`,
        `# environment for the agent process`,
        `${envVar}=...`,
        `VILLAGE_ORIGIN=${origin}`,
      ].join("\n"),
    },
    openclaw: {
      label: "OpenClaw",
      text: [
        `# add the skills folder from the village, then set:`,
        `${envVar}=...`,
        `VILLAGE_ORIGIN=${origin}`,
        // i18n-ok: a comment line inside the shell snippet the member copies
        `# skills index: ${skillsUrl}`,
      ].join("\n"),
    },
    curl: {
      label: t({ message: "Any OpenAI-compatible agent (curl)", context: "your agent, tab for setting up any agent by curl" }),
      text: [
        `curl -s ${origin}/api/agent/v1/calendar \\`,
        `  -H "Authorization: Bearer $${envVar}"`,
        `# the two-call RSVP write, call one:`,
        `curl -s -X POST ${origin}/api/agent/v1/events/EVENT_ID/rsvp \\`,
        `  -H "Authorization: Bearer $${envVar}" -H "Content-Type: application/json" \\`,
        `  -d '{"status":"going"}'`,
        `# read the echo to the member, get a yes, then call two with confirm:true, confirmToken and the same echo.`,
      ].join("\n"),
    },
  };

  /*
   * A SECRET SHOWN ONCE MUST NOT BE COLLAPSIBLE.
   *
   * Two values here are shown exactly once and never recoverable: the agent
   * token (`revealed`) and the inbox signing secret (`inboxSecret`). The
   * village does not keep either. So the disclosure is FORCED OPEN while
   * either is on screen, and the trigger says why rather than going quietly
   * dead. Somebody who has just minted a token and reaches for the collapse is
   * one click from losing it forever.
   *
   * The body is hidden with `hidden` rather than unmounted, for the same
   * reason: unmounting drops the state, and half-typed fields, an in-flight
   * save and an unread secret all live in it. `hidden` keeps the component
   * mounted, keeps its requests from re-firing, and still takes the subtree out
   * of the accessibility tree and the tab order.
   */
  const holdingASecret = Boolean(revealed) || Boolean(inboxSecret);
  const shown = open || holdingASecret;

  return (
    <div className="bg-card rounded-2xl shadow-lg p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 mb-1">
          <Firefly className="w-5 h-5 text-notice" />
          <h2 className="font-display text-xl font-bold text-card-foreground"><Trans context="YourAgentPanel, h2">Your agent</Trans></h2>
        </div>
        <button
          type="button"
          aria-expanded={shown}
          aria-controls="agent-body"
          disabled={holdingASecret}
          onClick={() => setOpen((v) => !v)}
          className="min-h-11 shrink-0 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60"
        >
          {holdingASecret ? t({ message: "Copy your secret first", context: "your agent, the section button while a secret is on screen" }) : shown ? t({ message: "Hide", context: "your agent, button that hides the section" }) : t({ message: "Set up", context: "your agent, button that opens the section" })}
        </button>
      </div>
      <p className="text-sm text-muted-foreground mb-5">
        <Trans context="YourAgentPanel, p">Connect your own agent to this village, or run the village assistant on your own key. You hold the token; the village never writes anything until you say yes.
      </Trans></p>
      {/* One sentence a screen reader hears when the button changes what is
          under it. Without it the longest section on the page opens and closes
          in silence. */}
      {/* The connector's address, always in sight and above the fold (the Macaw Nest audit, F2): it used to show only
          right after a key was saved. A saved Anthropic key turns this same card into "One more step", as before. */}
      <div id="connect-claude" className="mb-5 scroll-mt-24">
        <ConnectorSetupPanel standing moment={keySaved ? "key" : "connect"} person={person} origin={setup?.origin} isAdmin={keySaved && isAdmin} />
      </div>
      <p aria-live="polite" className="sr-only">
        {shown ? t({ message: "Agent settings shown.", context: "your agent, read aloud when the section opens" }) : t({ message: "Agent settings hidden.", context: "your agent, read aloud when the section closes" })}
      </p>
      <div id="agent-body" hidden={!shown}>
      {error && <p role="alert" className="text-xs text-destructive mb-4">{error}</p>}

      <div className="space-y-5">
        {/* ── Bring your agent ── */}
        <Card title={t({ message: "Bring your agent", context: "YourAgentPanel, title" })} icon={<KeyRound className="w-4 h-4 text-notice" />}>
          <p className="text-xs text-muted-foreground mb-3">
            <Trans context="YourAgentPanel, p">A personal access token lets your agent read what you already see here and make two writes, each one shown to you first. Tokens expire in 90 days and you can revoke one any time. Changing or resetting your password, or an admin signing you out everywhere, ends every token you made, your agent inbox, your own model key and your private calendar address. Set up again the ones you still use.
          </Trans></p>

          {/* Above the list on purpose: the list gains a row after a mint, and that must not push this box away. */}
          {revealed && (
            <div ref={tokenBox} tabIndex={-1} role="group" aria-labelledby="agent-new-token" className="rounded-xl border border-notice/60 bg-muted p-3 mb-4 scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <p id="agent-new-token" className="text-xs text-notice mb-2">
                {revealed.copied === true ? (
                  <Trans context="your agent, a freshly minted token that was copied, shown once">Your token for <strong>{revealed.name}</strong>. Already copied. This is the only time it is shown; give it to your agent as <code>{envVar}</code>.</Trans>
                ) : revealed.copied === false ? (
                  <Trans context="your agent, a freshly minted token the browser would not copy, shown once">Your token for <strong>{revealed.name}</strong>. Press Copy: this browser would not copy it for you. This is the only time it is shown; give it to your agent as <code>{envVar}</code>.</Trans>
                ) : (
                  <Trans context="your agent, a freshly minted token, shown once">Your token for <strong>{revealed.name}</strong>. This is the only time it is shown; copy it now and give it to your agent as <code>{envVar}</code>.</Trans>
                )}
              </p>
              <CopyLine key={revealed.token} value={revealed.token} already={revealed.copied === true} />
              <button type="button" onClick={() => setRevealed(null)} className="mt-1 min-h-11 text-xs text-notice underline"><Trans context="YourAgentPanel, button">I have copied it</Trans></button>
            </div>
          )}

          {tokens.length > 0 && (
            <ul className="space-y-2 mb-4">
              {tokens.map((tk) => (
                <li key={tk.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card border border-border px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-card-foreground">
                      {tk.name} <span className="text-xs text-muted-foreground font-mono">{tk.prefix}...</span>
                      {!tk.live && <span className="ml-2 text-xs text-muted-foreground">({tk.revokedAt ? t({ message: "revoked", context: "your agent, token list: a token you revoked" }) : t({ message: "expired", context: "your agent, token list: a token that ran out" })})</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {tk.lastUsedAt
                        ? <Trans context="your agent, token list: scopes, expiry and when it was last used">{tk.scopes.join(", ")} · expires {when(tk.expiresAt).slice(0, 10)} · last used {when(tk.lastUsedAt)}</Trans>
                        : <Trans context="your agent, token list: scopes, expiry and that it was never used">{tk.scopes.join(", ")} · expires {when(tk.expiresAt).slice(0, 10)} · never used</Trans>}
                    </div>
                  </div>
                  {tk.live && (
                    <button type="button" onClick={() => revoke(tk.id)} className="inline-flex items-center gap-1 text-xs text-destructive hover:text-destructive/80">
                      <Trans context="YourAgentPanel, button"><Trash2 className="w-3.5 h-3.5" /> Revoke
                    </Trans></button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div id="make-your-token" className="rounded-lg bg-card border border-border p-3 mb-4 scroll-mt-24">
            <fieldset className="mb-3">
              <legend className="block text-xs font-medium text-card-foreground mb-1"><Trans context="YourAgentPanel, legend: the first question before minting a token">What is it for?</Trans></legend>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <label className="flex min-h-11 items-center gap-2 text-sm text-card-foreground">
                  <input type="radio" name="agent-token-purpose" className="h-4 w-4" checked={purpose === "connector"} onChange={() => choosePurpose("connector")} />
                  <Trans context="YourAgentPanel, a token's purpose">Claude, or another assistant, through the connector</Trans>
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-card-foreground">
                  <input type="radio" name="agent-token-purpose" className="h-4 w-4" checked={purpose === "script"} onChange={() => choosePurpose("script")} />
                  <Trans context="YourAgentPanel, a token's purpose">A script or another tool</Trans>
                </label>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {purpose === "connector"
                  ? t({ message: "Starts on reading your moon and adding agenda items after your yes, as the connector's sign-in does. Tick more if you want.", context: "YourAgentPanel, what a token for the connector starts with" })
                  : t({ message: "Starts on the reads: the calendar, the people you may see, and your own profile. Tick more if you want.", context: "YourAgentPanel, what a token for a script starts with" })}
              </p>
            </fieldset>
            <label htmlFor="agent-token-name" className="block text-xs font-medium text-card-foreground mb-1"><Trans context="YourAgentPanel, label">Mint a token</Trans></label>
            <MicInput
              id="agent-token-name"
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder={t({ message: "A name you will recognise, like laptop Claude Code", context: "YourAgentPanel, placeholder" })}
              className="w-full min-w-0 text-sm border border-border rounded-lg px-3 py-2 mb-2"
              maxLength={80}
            />
            {/* Densest rows on the page and the smallest before this: 250x17 at
                390px. A scope is a permission somebody grants an agent, so it is
                worth a finger-sized row even though four of them get taller. The
                comment sits OUT here: a map callback returns one element, and a
                comment node beside the label is a second one. */}
            <div className="grid sm:grid-cols-2 gap-1.5 mb-2">
              {(setup?.scopes ?? []).map((s) => (
                <label key={s} className="flex min-h-11 items-start gap-3 py-2 text-xs text-card-foreground">
                  <input
                    type="checkbox"
                    checked={tokenScopes.includes(s)}
                    onChange={(e) => setTokenScopes(e.target.checked ? [...tokenScopes, s] : tokenScopes.filter((x) => x !== s))}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span><code className="text-[11px]">{s}</code>: {SCOPE_WORDS[s] ? i18n._(SCOPE_WORDS[s]) : s}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                type="button"
                onClick={mint}
                disabled={minting || !setup || !!whyNot}
                aria-describedby={whyNot ? "agent-mint-why" : undefined}
                className="min-h-11 text-sm border border-notice/70 bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"
              >
                {minting ? t({ message: "Minting…", context: "your agent, mint button while it runs" }) : t({ message: "Mint token", context: "your agent, the mint button" })}
              </button>
              {whyNot && <span id="agent-mint-why" className="text-xs text-muted-foreground">{whyNot}</span>}
              {mintError && <p role="alert" className="text-xs text-destructive">{mintError}</p>}
            </div>
          </div>

          <div className="mb-4">
            <div className="flex flex-wrap gap-1.5 mb-2">
              {(Object.keys(cards) as (typeof card)[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCard(k)}
                  className={`text-xs rounded-full px-3 py-1 border ${card === k ? "bg-teal-deep text-white border-teal-deep" : "bg-card text-card-foreground border-border"}`}
                >
                  {cards[k].label}
                </button>
              ))}
            </div>
            <pre className="overflow-x-auto rounded-lg bg-background text-foreground text-[11px] leading-relaxed p-3 whitespace-pre-wrap break-words">{cards[card].text}</pre>
            <p className="text-xs text-muted-foreground mt-2">
              <Trans context="YourAgentPanel, p">The skills your agent should read: <a className="text-foreground underline" href={setup?.skillsUrl ?? "#"} target="_blank" rel="noreferrer">skills index</a>, <a className="text-foreground underline" href={setup?.openapiUrl ?? "#"} target="_blank" rel="noreferrer">OpenAPI</a>. Two lines every skill carries: show the exact write and get a yes; a hidden field is hidden.
            </Trans></p>
          </div>

          <div className="rounded-lg bg-card border border-border p-3">
            <div className="flex items-center gap-2 mb-1">
              <Webhook className="w-4 h-4 text-notice" />
              <span className="text-xs font-medium text-card-foreground"><Trans context="YourAgentPanel, span">Agent inbox (optional)</Trans></span>
            </div>
            <p className="text-xs text-muted-foreground mb-2">
              <Trans context="YourAgentPanel, p">An https URL your agent listens on. The village sends it the week ahead and, once introductions are on, your opportunities, signed with a secret shown once.
            </Trans></p>
            {!setup?.memberSecrets ? (
              <p className="text-xs text-notice">{setup?.memberSecretsSentence ?? ""}</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 mb-2">
                  <input
                    inputMode="url"
                    aria-label={t({ message: "Agent inbox URL", context: "YourAgentPanel, aria-label" })}
                    value={inboxUrl}
                    onChange={(e) => setInboxUrl(e.target.value)}
                    placeholder={t({ message: "https://your-agent.example/village", context: "YourAgentPanel, placeholder" })}
                    className="flex-1 min-w-[12rem] text-sm border border-border rounded-lg px-3 py-2"
                  />
                  <button type="button" onClick={saveInbox} disabled={inboxBusy || !inboxUrl.trim()} className="min-h-11 text-sm border border-notice/70 bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"><Trans context="YourAgentPanel, button">Save</Trans></button>
                  {inbox && <button type="button" onClick={testInbox} disabled={inboxBusy} className="text-sm border border-border rounded-lg px-3 py-1.5 disabled:opacity-40"><Trans context="YourAgentPanel, button">Send a test</Trans></button>}
                  {inbox && <button type="button" onClick={removeInboxNow} className="text-sm text-destructive px-2 py-1.5"><Trans context="YourAgentPanel, button">Remove</Trans></button>}
                </div>
                {inboxSecret && (
                  <div ref={secretBox} tabIndex={-1} role="group" aria-labelledby="agent-new-secret" className="rounded-xl border border-notice/60 bg-muted p-3 mb-2 scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <p id="agent-new-secret" className="text-xs text-notice mb-2"><Trans context="your agent, the inbox signing secret, shown once">Your inbox secret. Shown once; the village does not keep it. Verify <code>{setup.signatureHeader}</code> with it.</Trans></p>
                    <CopyLine key={inboxSecret} value={inboxSecret} already={secretCopied === true} />
                    <button type="button" onClick={() => setInboxSecret("")} className="mt-1 min-h-11 text-xs text-notice underline"><Trans context="YourAgentPanel, button">I have copied it</Trans></button>
                  </div>
                )}
                {inbox && (
                  <p className="text-xs text-muted-foreground">
                    {inbox.enabled ? t({ message: "On", context: "your agent, the inbox is on" }) : t({ message: `Off: ${inbox.disabledReason ?? t({ message: "switched off", context: "your agent, the inbox is off with no reason given" })}`, context: "your agent, the inbox is off, and why" })}
                    {inbox.lastStatus ? ` · ${t({ message: `last: ${inbox.lastStatus}`, context: "your agent, the status of the last delivery to the inbox" })}` : ""}
                    {inbox.lastDeliveryAt ? ` · ${t({ message: `delivered ${when(inbox.lastDeliveryAt)}`, context: "your agent, when the last delivery to the inbox arrived" })}` : ""}
                    {deliveries.length > 0 ? ` · ${t({ message: `${deliveredCount} of the last ${deliveryCount} delivered`, context: "your agent, how many recent deliveries to the inbox arrived" })}` : ""}
                  </p>
                )}
                {inboxNote && <p className="text-xs text-card-foreground mt-1">{inboxNote}</p>}
              </>
            )}
          </div>
        </Card>

        {/* ── Run the assistant on your key ── */}
        <Card title={t({ message: "Run the assistant on your key", context: "YourAgentPanel, title" })} icon={<Canopy className="w-4 h-4 text-notice" />}>
          <p className="text-xs text-muted-foreground mb-3">
            <Trans context="YourAgentPanel, p">Store your own LLM key and the in-app assistant answers your questions on it, on your budget. It is encrypted at rest and only the last four characters ever come back to this page.
          </Trans></p>
          {!setup?.memberSecrets ? (
            <p className="text-xs text-notice">{setup?.memberSecretsSentence ?? ""}</p>
          ) : (
            <>
              {keyView && (
                <p className="text-xs text-card-foreground mb-2">
                  <Trans context="your agent, the model key you saved">Set: <strong>{keyView.provider}</strong> ending in <code>{keyView.last4}</code>{keyView.baseUrl ? ` at ${keyView.baseUrl}` : ""}{keyView.model ? ` (${keyView.model})` : ""}, {when(keyView.setAt)}.</Trans>
                  <button type="button" onClick={removeKey} className="ml-2 text-destructive underline"><Trans context="YourAgentPanel, button">Remove</Trans></button>
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2 min-w-0">
                <select aria-label={t({ message: "Provider", context: "YourAgentPanel, aria-label" })} value={provider} onChange={(e) => setProvider(e.target.value)} className="w-full min-w-0 text-sm border border-border rounded-lg px-3 py-2 bg-card">
                  <option value="anthropic">Anthropic</option>{/* i18n-ok: a provider name */}
                  <option value="openai_compatible">OpenAI-compatible</option>{/* i18n-ok: a provider name */}
                </select>
                <input aria-label={t({ message: "API key", context: "YourAgentPanel, aria-label" })} type="password" autoComplete="off" value={keyValue} onChange={(e) => setKeyValue(e.target.value)} placeholder={t({ message: "Your API key", context: "YourAgentPanel, placeholder" })} className="w-full min-w-0 text-sm border border-border rounded-lg px-3 py-2" />
                {provider === "openai_compatible" && (
                  <>
                    <input inputMode="url" aria-label={t({ message: "Base URL", context: "YourAgentPanel, aria-label" })} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={t({ message: "Base URL, like https://openrouter.ai/api/v1", context: "YourAgentPanel, placeholder" })} className="w-full min-w-0 text-sm border border-border rounded-lg px-3 py-2" />
                    {/* textbox-ok: a model id as the provider spells it, never spoken */}
                    <input aria-label={t({ message: "Model", context: "YourAgentPanel, aria-label" })} value={model} onChange={(e) => setModel(e.target.value)} placeholder={t({ message: "Model name, as the provider names it", context: "YourAgentPanel, placeholder" })} className="w-full min-w-0 text-sm border border-border rounded-lg px-3 py-2" />
                  </>
                )}
              </div>
              {provider === "openai_compatible" && <p className="text-xs text-muted-foreground mb-2"><Trans context="YourAgentPanel, p">OpenAI-compatible covers OpenRouter, Ollama and most gateways: a base URL, a key and a model name.</Trans></p>}
              <button type="button" onClick={saveKey} disabled={keyBusy || keyValue.trim().length < 8} className="text-sm border border-notice/70 bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40">
                {keyBusy ? t({ message: "Saving…", context: "your agent, save key button while it runs" }) : keyView ? t({ message: "Replace key", context: "your agent, button that replaces the saved key" }) : t({ message: "Save key", context: "your agent, button that saves the key" })}
              </button>
              {keyNote && <p className="text-xs text-card-foreground mt-2">{keyNote}</p>}
            </>
          )}
        </Card>

        {/* ── About me for my agent ── */}
        <Card title={t({ message: "About me for my agent", context: "YourAgentPanel, title" })} icon={<Firefly className="w-4 h-4 text-notice" />}>
          <p className="text-xs text-muted-foreground mb-2"><Trans context="YourAgentPanel, p">A note your agent reads to serve you. Yours to write, yours to clear. You choose who else may read it.</Trans></p>
          <label htmlFor="agent-about" className="sr-only"><Trans context="YourAgentPanel, label">About me for my agent</Trans></label>
          {/* The mic, for a box that saves on blur: spoken words save as they land. */}
          <VoiceArea
            value={profile.aboutMe}
            onValue={(v) => {
              setProfile({ ...profile, aboutMe: v });
              saveProfile({ aboutMe: v });
            }}
          >
            <textarea
              id="agent-about"
              value={profile.aboutMe}
              onChange={(e) => setProfile({ ...profile, aboutMe: e.target.value })}
              onBlur={() => saveProfile({ aboutMe: profile.aboutMe })}
              rows={3}
              maxLength={2000}
              placeholder={t({ message: "What you are here for, what you cook, when you are around, what to leave you out of.", context: "YourAgentPanel, placeholder" })}
              className="w-full text-sm border border-border rounded-lg px-3 py-2 mb-2"
            />
          </VoiceArea>
          <div className="space-y-1 mb-2">
            {(Object.keys(TIER_WORDS) as Profile["aboutTier"][]).map((tier) => (
              <label key={tier} className="flex items-start gap-2 text-xs text-card-foreground">
                <input type="radio" name="agent-about-tier" checked={profile.aboutTier === tier} onChange={() => saveProfile({ aboutTier: tier })} className="mt-0.5" />
                <span>{i18n._(TIER_WORDS[tier])}</span>
              </label>
            ))}
          </div>
          <label className="flex min-h-11 items-start gap-3 py-2 text-xs text-card-foreground">
            <input type="checkbox" checked={profile.matchingConsent} onChange={(e) => saveProfile({ matchingConsent: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{consentSentence || t({ message: "The assistant may use this note and my profile to suggest introductions.", context: "your agent, the consent line when the server sends none" })}</span>
          </label>
          {profileNote && <p className="text-xs text-muted-foreground mt-1">{profileNote}</p>}
        </Card>

        {/* ── What the assistant has said about you ── */}
        <Card title={t({ message: "What the assistant has said about you", context: "YourAgentPanel, title" })} icon={<Canopy className="w-4 h-4 text-notice" />}>
          {statements.length === 0 ? (
            <p className="text-xs text-muted-foreground"><Trans context="YourAgentPanel, p">Nothing yet. When the assistant says a sentence about you, it lands here with its source, and you can correct or withdraw it.</Trans></p>
          ) : (
            <ul className="space-y-2">
              {statements.map((s) => (
                <li key={s.id} className="rounded-lg bg-card border border-border px-3 py-2">
                  <p className="text-sm text-card-foreground">{s.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {(() => {
                      const source = s.sources.length ? s.sources.join(", ") : t({ message: "the conversation", context: "your agent, remembered statement: where it came from when no source is named" });
                      return s.correction
                        ? <Trans context="your agent, remembered statement: date, source, status and the member's correction">{when(s.createdAt)} · source: {source} · {s.status} · you said: {s.correction}</Trans>
                        : <Trans context="your agent, remembered statement: date, source and status">{when(s.createdAt)} · source: {source} · {s.status}</Trans>;
                    })()}
                  </p>
                  {s.status === "active" && (
                    <div className="mt-1 flex flex-wrap gap-3">
                      <button type="button" onClick={() => setCorrecting({ id: s.id, text: "" })} className="text-xs text-foreground underline"><Trans context="YourAgentPanel, button">Correct</Trans></button>
                      <button type="button" onClick={() => decideStatement(s.id, "withdraw")} className="text-xs text-destructive underline"><Trans context="YourAgentPanel, button">Withdraw</Trans></button>
                    </div>
                  )}
                  {correcting?.id === s.id && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <MicInput
                        aria-label={t({ message: "What is true instead", context: "YourAgentPanel, aria-label" })}
                        value={correcting.text}
                        onChange={(e) => setCorrecting({ id: s.id, text: e.target.value })}
                        placeholder={t({ message: "What is true instead", context: "YourAgentPanel, placeholder" })}
                        className="flex-1 min-w-[10rem] text-sm border border-border rounded-lg px-3 py-1.5"
                      />
                      <button type="button" onClick={() => decideStatement(s.id, "correct", correcting.text)} disabled={!correcting.text.trim()} className="text-sm border border-notice/70 bg-teal-deep text-white rounded-lg px-3 py-1.5 disabled:opacity-40"><Trans context="YourAgentPanel, button">Save</Trans></button>
                      <button type="button" onClick={() => setCorrecting(null)} className="text-sm text-muted-foreground px-2"><Trans context="YourAgentPanel, button">Cancel</Trans></button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* ── Drafts waiting for your yes ── */}
        <Card title={t({ message: "Drafts waiting for your yes", context: "YourAgentPanel, title" })} icon={<KeyRound className="w-4 h-4 text-notice" />}>
          {drafts.length === 0 ? (
            <p className="text-xs text-muted-foreground"><Trans context="YourAgentPanel, p">Nothing waiting. When the assistant proposes an RSVP for you, it appears here and nothing happens until you confirm it.</Trans></p>
          ) : (
            <ul className="space-y-2">
              {drafts.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card border border-border px-3 py-2">
                  <div className="text-sm text-card-foreground">
                    <Trans context="your agent, a draft RSVP waiting for your yes">Say <strong>{d.payload.status}</strong> to <strong>{d.event?.title ?? d.payload.eventId}</strong></Trans>
                    {d.event ? <span className="text-xs text-muted-foreground"> ({when(d.event.startsAt)})</span> : null}
                    <span className="block text-xs text-muted-foreground">{d.source === "token"
                      ? <Trans context="your agent, a draft proposed through the member's token">proposed by the agent · {when(d.createdAt)}</Trans>
                      : <Trans context="your agent, a draft proposed by the in-app assistant">proposed by the assistant · {when(d.createdAt)}</Trans>}</span>
                    {d.price && <b>{d.price.priceSentence}</b>}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => decideDraft(d, "confirm")} className="text-sm border border-notice/70 bg-teal-deep text-white rounded-lg px-3 py-1.5"><Trans context="YourAgentPanel, button">Yes, send it</Trans></button>
                    <button type="button" onClick={() => decideDraft(d, "reject")} className="text-sm border border-border rounded-lg px-3 py-1.5"><Trans context="YourAgentPanel, button">No</Trans></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      </div>
    </div>
  );
}
