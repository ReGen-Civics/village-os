/**
 * THE VILLAGE CONNECTOR: a remote MCP server on the member's own agent token
 * (End of Moon addendum v6, B4).
 *
 *   POST /api/agent/v1/mcp   Streamable HTTP, stateless, one JSON-RPC message
 *                            per request, answered as JSON
 *
 * This file is the protocol and the tool table, and nothing else. It makes no
 * database call and holds no permission of its own: every tool names the
 * holder's OWN route, and the HTTP wiring (server/routes/agentMcp.ts) runs
 * that route as the holder, so `authedUser`, the one capability gate and
 * `requireModule` answer exactly as they do on the web. A token only ever
 * narrows what its holder can do, the rule at the top of
 * server/lib/agentTokens.ts, and this surface must never grow a second
 * permission system.
 *
 * ── A READ SAYS IT IS ONE ─────────────────────────────────────────────────
 * `tools/list` tells the client which tools only read (`readOnlyHint`), and a
 * client asks its person before every call of a tool that does not say so,
 * a plain GET included. So the admin paths have two tools over one floor
 * (`openAdminCall`): `admin_read` takes a GET or a HEAD and is announced as a
 * read, and `admin_request` takes every method and is announced as a write.
 * Both answer a read the same way and leave the same record. `admin_read`
 * asks nobody, so it is the stricter of the two: it answers only the reads a
 * village has named (its own list and the shipped reads), and never a read
 * kept for a person's yes (`adminReadKept`). Its reads run where no write can
 * be made (server/lib/readOnlyMark.ts), so a GET that writes is refused.
 * Everything else goes through `admin_request`.
 *
 * ── SCOPES ────────────────────────────────────────────────────────────────
 * `tools/list` shows only the tools the token's scopes open, and `tools/call`
 * refuses any other, so a token minted with `moon.read` alone lists no write
 * tool (check 31).
 *
 * ── WRITES: THE SAME TWO CALLS AS EVERY AGENT WRITE ──────────────────────
 * A write tool called without `confirmToken` writes nothing. It answers with
 * an echo of exactly what would be written, read fresh from the holder's own
 * route, and a confirm token bound to that echo, the holder and the tool
 * (`mintConfirmToken`). Called again with the same arguments and the token,
 * it reads the state again, rebuilds the echo, and writes only when the token
 * binds THAT echo. A token works once: the HTTP wiring spends it the moment
 * it verifies (`createConfirmSpendBook` in ./agentTokens), so the same token
 * sent again is refused even where the echo would still match, as it would
 * for an admin path or a moon write that leaves nothing versioned behind.
 *
 * ── SERA'S TOOLS WRITE AT ONCE, AND ARE UNDONE INSTEAD ───────────────────
 * The `sera.undoable` tools are the one exception to the two calls, and they
 * say so (`writesAtOnce`). Sera's agent acts for no single member who could
 * say yes, so each write lands at once, is recorded with what puts it back,
 * and can be undone for 30 days by the agent or a steward while nobody has
 * touched it (server/lib/seraAgent.ts). Check 31 covers the member's own
 * write tools; these are held instead by their undo.
 *
 * ── WHAT NO TOOL EVER DOES ───────────────────────────────────────────────
 * Send a recap or an invoice, take one back, issue, approve, return, mark
 * paid, or read or change a pay route. A person presses those in the app.
 * The one tool that sends anything is `send_applicant_letters` (server/lib/agentMcpLetters.ts): a person's own letters
 * to applicants, on their quoted yes.
 * No tool in this table names a route that does any of them, and
 * server/lib/agentMcp.test.ts walks the table to hold that.
 *
 * ── REDACTION ─────────────────────────────────────────────────────────────
 * Every tool result passes through `redactToolResult`, which drops any key
 * with a word matching the moon pack's forbidden list (`PACK_FORBIDDEN_KEY`,
 * read word by word: `NOT_MONEY_WORDS`), any key naming a pay route, a legal
 * name or an address, and the whole names on `CONNECTOR_REDACTED_NAMES`,
 * whose values say an amount in words, at any depth. An invoice block comes
 * as where it stands, its two days and what stands in the way of sending it
 * (`INVOICE_KEPT`), and nothing else of it. The note on a returned recap
 * comes as the reviewer typed it, and is left out when it is one the site
 * composes with a figure (`isComposedReturnNote`). A record of one field's
 * change loses what was proposed and accepted when the field it names says
 * pay or another amount (`namesAmountField`). A field named for the last
 * characters of a key is left out (`namesLastCharacters`), and the fields
 * beside it that say whether a key is set stay.
 * It runs for every holder, a `cash.pay` holder included.
 */
import { ADMIN_READ_METHODS, adminRequestDecision, isShippedAgentRead, readFloor, leadApprovalSubject, leadApprovedBodyProblem, leadSeatTarget, readLeadApproval, stripContactData, withoutApproval, type AdminPathTool, type AdminRequestDecision, type AgentAdminPathsDoc, type LeadApprovalSubject, type LeadApprovedKind, type LeadSeatFacts, type SeatPowerFacts } from "../../shared/agentAdmin";
import { LIVE_VIEW_ADMIN_REFUSED, refusedForAdminView, refusedForAnAgent, setUpPageForAnAgent } from "./liveViewAdmin";
import { FULL_ACCESS_KEPT, FULL_ACCESS_WORDS, READS_OPEN_KEPT, DESK_BESIDE, DESK_BY, DESK_NOTE, fullAccessBodyProblem, fullAccessDecision, fullAccessDesk, fullAccessEmailSend, recordedPath, recipientsProblem, type FullAccessRecipients, type FullAccessSendKind } from "../../shared/agentFullAccess";
import { POWER_DOOR_WORDS, powerDoorDetail, powerDoorEcho, powerDoorProblem, powerDoorWrite, type PowerDoorDetail, type PowerDoorFacts } from "../../shared/agentPowerDoor";
import { MOON_ROUTES, PACK_FORBIDDEN_KEY, rangeChangedNote } from "../../shared/moonRecap";
import { ACCOMPLISHED_WORDS } from "../../shared/accomplishedReview";
import { LIBRARY_API, LIBRARY_LIMITS, libraryItemUrl, readDay } from "../../shared/sessionLibrary";
import { ITEM_AIMS, cleanLine, cleanText } from "../../shared/sessions";
import { HANDOFF_LIMITS, HANDOFF_REFUSALS, HANDOFFS_URL } from "../../shared/roleTaskHandoff";
import { isDayKey } from "../../shared/memberTasks";
import { echoHash, type AgentScope } from "./agentTokens";
import { AGENT_CONFIRM_HREF, AGENT_CONFIRM_WORDS, detailTooLong, LEAD_APPROVED_NEEDS_PRESS, type AgentConfirmation, type ConfirmKind, type ConfirmState } from "../../shared/agentWriteConfirm";
import { boundEcho, personYesFor } from "./agentPersonYes";
import { adminBatchTool } from "./agentMcpBatch";
import { INBOX_TOOLS, TIER_B_TOOLS } from "./agentMcpTierB";
import { PROPOSAL_TOOLS } from "./agentMcpProposals";
import { CONSENT_TOOLS } from "./agentMcpConsent";
import { MOVE_ON_TOOLS } from "./agentMcpMoveOn";
import { LETTER_TOOLS } from "./agentMcpLetters";
import { refusalWords } from "./refuse";
import type { AgentLetterRow } from "../../shared/agentLetters";

/** The protocol revisions this server speaks, newest first. */
// 2025-03-26 is not offered: it predates the resource metadata a 401 points at, which is how a connector finds the sign-in.
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18"] as const;

/** The JSON-RPC error codes this server answers with. */
export const RPC = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

// ── Redaction ────────────────────────────────────────────────────────────────

/**
 * Keys a connector result never carries, beside the moon pack's own list. The pack's list reads `currency`, the word
 * for one, so the word for many is here.
 */
export const CONNECTOR_REDACTED_KEY = /route|legal_?name|address|private_?detail|currencies/i;

/**
 * NAMES A CONNECTOR RESULT NEVER CARRIES WHOLE, each read as a whole key, word for word: `basisLine` and `basis_line`
 * are one name, and a longer key such as `invoiceNeeded` is another name and stays.
 *
 *   invoice          the invoice block of a moon and of a review queue row. A result keeps where it stands, its two
 *                    days and what stands in the way of sending it (`INVOICE_KEPT`) and nothing else of it: no
 *                    line, no arithmetic in words, nothing of what was agreed beside what was delivered, no payer's
 *                    block, no work summary, and no key the block gains later
 *   basis line       one invoice line's arithmetic, in words
 *   authority note   what a payer may pay, in words, with its monthly ceiling
 *
 * A member reads each of these in the app. server/lib/agentMcp.amounts.test.ts walks every tool with a paid member's
 * bodies and fails on a figure with a currency or a token in any value or key, so a sentence in those bodies that
 * belongs on this list is found whatever its key is called.
 */
export const CONNECTOR_REDACTED_NAMES: ReadonlySet<string> = new Set(["invoice", "basis line", "authority note"]);

/**
 * What a result keeps of an invoice block: its status, its status line, the day it is expected, the day it was paid,
 * and the sentence that says what stands in the way of sending a draft. That sentence is one of the fixed ones
 * `invoiceSendRefusal` answers (shared/moonRecap.ts), and none of them holds an amount, a name or an address.
 */
export const INVOICE_KEPT: ReadonlySet<string> = new Set(["status", "statusLine", "expectedOn", "paidOn", "sendRefusal"]);

/**
 * THE NOTE ON A RETURNED RECAP. A reviewer types it, and a member's own assistant reads what the member may read (the
 * lead, 30 Nov 2026), so a typed note comes as it was written. Two notes are composed by the site around a figure: the
 * one that says what Finance set on a range line (`rangeChangedNote`) and the one that says what a Treasurer proposes
 * (`ACCOMPLISHED_WORDS.returned`). Each opens with fixed words ahead of its figure, and those words are taken here
 * from the composers themselves, so a composer that is reworded moves this with it. A note that opens with either is
 * left out, and the member reads it in the app.
 */
const COMPOSED_NOTE_MARK = "{figure}";
const COMPOSED_NOTE_OPENINGS: readonly string[] = [
  rangeChangedNote([COMPOSED_NOTE_MARK], COMPOSED_NOTE_MARK).split(COMPOSED_NOTE_MARK)[0] ?? "",
  ACCOMPLISHED_WORDS.returned(COMPOSED_NOTE_MARK, COMPOSED_NOTE_MARK, "").split(COMPOSED_NOTE_MARK)[0] ?? "",
];

/** True for a note the site composed around a figure: it opens with the fixed words of one of the two composers. */
export function isComposedReturnNote(note: unknown): boolean {
  return typeof note === "string" && COMPOSED_NOTE_OPENINGS.some((opening) => opening.trim().length > 0 && note.startsWith(opening));
}

/**
 * WORDS THAT ONLY LOOK LIKE MONEY (the coordinator, 8 Dec 2026). The money rule used to test the whole key as one
 * string, so "pay" hid `payload` (an org draft's change, hidden from the person asked to say Yes to it), "fee" hid
 * `feedback` and "tax" hid `syntax`. The rule now reads a key word by word (camelCase, snake_case and kebab-case
 * split apart) and drops the key when any word holds a money stem, unless that whole word is on this list. A new
 * word nobody listed still hides, so the rule fails closed: `paywall` or `payamount` stays out.
 */
export const NOT_MONEY_WORDS: ReadonlySet<string> = new Set([
  "payload", "payloads", "feedback", "feedbacks", "syntax", "coffee",
  "generate", "generated", "generates", "operate", "operated", "operates", "operator", "operators",
  "separate", "separated", "separately", "moderate", "moderated", "moderator", "moderators", "accurate",
  "curate", "curated", "curator", "curators", "celebrate", "celebrated", "decorate", "decorated", "integrate", "integrated",
]);

/** A key's words, lower-cased: `payloadAmount` is payload and amount, `pay_route` is pay and route. */
export function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * THE LAST CHARACTERS OF A KEY (the coordinator, 30 Dec 2026, on the lead's ruling that an agent never reads a secret
 * or an integration key, masked or not). A person setting a key up reads that it is set, where it lives and its last
 * four characters. A result of this connector keeps the fields that say a key is set and where it lives, and leaves
 * out a field named for its last characters, in every tool, for every agent.
 *
 * The server shows those characters in a field under two names: `last4` for a village key (`secretStatus`,
 * server/lib/secrets.ts), a member's own model key, a key waiting for a co-sign and a circle's own calendar, and
 * `urlLast4` for a calendar address. The rule reads a name word by word, so `last4`, `urlLast4`, `last_four` and
 * `keyLast4Chars` are all such a name. It reads names only and no sentence: the two pages that say those characters
 * in a sentence, the mail settings page and the memory service's status, are pages no agent is handed
 * (`SET_UP_PAGES_REFUSED_TO_EVERY_AGENT`, server/lib/liveViewAdmin.ts).
 * server/lib/agentKeyParts.test.ts holds the store's answer to this rule, field by field, and
 * server/agentKeyParts.routes.e2e.test.ts asks a built server for each GET path the code writes whole and looks
 * through each whole answer, by value.
 */
export function namesLastCharacters(key: string): boolean {
  return /(?:^| )last ?(?:4|four)(?: (?:chars?|characters?|digits?))?$/.test(keyWords(key).join(" "));
}

/** True when a key is one no connector result may carry whole. */
export function isRedactedKey(key: string): boolean {
  if (CONNECTOR_REDACTED_KEY.test(key)) return true;
  if (namesLastCharacters(key)) return true;
  const words = keyWords(key);
  if (CONNECTOR_REDACTED_NAMES.has(words.join(" "))) return true;
  return words.some((w) => !NOT_MONEY_WORDS.has(w) && PACK_FORBIDDEN_KEY.test(w));
}

/**
 * An invoice block as a result carries it: the keys on `INVOICE_KEPT` whose value is words or nothing. A block that
 * is null stays null, and a value under the name that is no block is left out.
 */
function invoiceAsKept(value: unknown): Record<string, string | null> | null | undefined {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (INVOICE_KEPT.has(k) && (typeof v === "string" || v === null)) out[k] = v;
  }
  return out;
}

/** The two keys that hold a change record's values: what was proposed, and what a person accepted. */
const CHANGE_VALUE_KEYS: ReadonlySet<string> = new Set(["proposed", "accepted"]);

/** The moon pack's money words, each as a whole word: pay, amount, minor, currency and the rest of `PACK_FORBIDDEN_KEY`. */
export const MONEY_WORDS: ReadonlySet<string> = new Set(PACK_FORBIDDEN_KEY.source.split("|"));

/** A whole name that says pay and holds no money word: a role's value in tokens, which the role routes' own pay list names. */
const AMOUNT_FIELD_NAMES: ReadonlySet<string> = new Set(["value tokens"]);

/**
 * A RECORD OF ONE FIELD'S CHANGE NAMES THE FIELD IN A VALUE: `{ field: "pay.amountMinor", proposed, accepted }` is how
 * a lesson says what a person changed before accepting (`fieldDiffs`, shared/proposedChanges.ts). True when that dotted
 * name says pay or another amount: one of its parts is a name on `CONNECTOR_REDACTED_NAMES` or `AMOUNT_FIELD_NAMES`, or
 * has a money word as a whole word, one or many (`pay`, `payCeiling`, `amountMinor`, `fees`). Such a record keeps the
 * name and loses the two values. A name that only holds a money word inside another word (`strategyLine`, `feeling`,
 * `payerNote`) is no amount, and its record keeps both.
 */
export function namesAmountField(field: unknown): boolean {
  if (typeof field !== "string") return false;
  const money = (w: string) => MONEY_WORDS.has(w) || (w.endsWith("s") && MONEY_WORDS.has(w.slice(0, -1)));
  return field.split(".").some((part) => {
    const words = keyWords(part);
    const name = words.join(" ");
    return CONNECTOR_REDACTED_NAMES.has(name) || AMOUNT_FIELD_NAMES.has(name) || words.some(money);
  });
}

/** The value with every redacted key removed, at any depth. Arrays keep their order. */
export function redactToolResult(value: unknown, depth = 0): unknown {
  if (depth > 40) return null;
  if (Array.isArray(value)) return value.map((v) => redactToolResult(v, depth + 1));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const hideValues = namesAmountField(record.field);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      if (keyWords(k).join(" ") === "invoice") {
        const kept = invoiceAsKept(v);
        if (kept !== undefined) out[k] = kept;
        continue;
      }
      if (isRedactedKey(k)) continue;
      if (keyWords(k).join(" ") === "returned note" && isComposedReturnNote(v)) continue;
      if (hideValues && CHANGE_VALUE_KEYS.has(k)) continue;
      out[k] = redactToolResult(v, depth + 1);
    }
    return out;
  }
  return value;
}

// ── What a tool may ask of the server ────────────────────────────────────────

/** One call to the holder's own route, as the holder. */
export interface RouteAnswer {
  status: number;
  body: unknown;
  /** A `readOnly` call whose route tried to write as it answered. The write was refused and the answer dropped. */
  writeRefused?: true;
}

export interface ToolContext {
  /** Runs `method path` as the holder and answers with the route's status and JSON. */
  /**
   * Calls a route as the holder. `asMember` marks the call to be answered as a plain member would be
   * (server/lib/readAsMember.ts): the connector's open reads use it outside /api/admin/ (the lead, 25 Nov 2026).
   * `readOnly` marks a call that may not write whatever its handler does (server/lib/readOnlyMark.ts): every read
   * `admin_read` makes.
   */
  dispatch: (method: "GET" | "HEAD" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown, opts?: { asMember?: boolean; readOnly?: boolean }) => Promise<RouteAnswer>;
  /** A confirm token bound to this tool, this holder and this echo. */
  mintConfirm: (tool: string, echo: unknown) => { token: string; expiresAt: string };
  /**
   * Whether `token` binds this tool, this holder and this echo, and why not. It is spent as it verifies. `again` leaves
   * it unspent within its ten minutes, for the one tool whose every write is held once by its own record
   * (`send_applicant_letters`, server/lib/agentMcpLetters.ts), so one yes can finish a batch that stopped part way.
   */
  verifyConfirm: (tool: string, token: unknown, echo: unknown, opts?: { again?: boolean }) => { ok: true } | { ok: false; reason: string; sentence: string };
  /** What this token was given, for a tool two scopes open. Absent: neither. */
  scopes?: readonly AgentScope[];
  /** The rows of a letters preview, kept for its second call (server/lib/agentLetterRows.ts), bound to this holder. Absent: none are kept. */
  letterRows?: { keep(token: string, rows: readonly AgentLetterRow[]): void; take(token: string): AgentLetterRow[] | null; drop(token: string): void };
  /** The token's holder. `admin_request` and `admin_read` refuse any path naming them. */
  holderId?: string;
  /** The village's agent paths list (shared/agentAdmin.ts). Only `admin_request` and `admin_read` read it. */
  adminPaths?: () => Promise<AgentAdminPathsDoc>;
  /** Whether the Anchor has recorded its approval of AI agents (shared/agentProposals.ts). Reads of applicant and member data wait on it. */
  applicantDataOpen?: () => Promise<boolean>;
  /** Sera's undoable actions (server/lib/seraAgent.ts). Only the `sera.undoable` tools use it. */
  sera?: {
    run: (tool: "link_sera_person" | "suggest_task" | "set_board_access" | "draft_agenda_item" | "suggest_moon_item", args: Record<string, unknown>) => Promise<{ ok: true; result: Record<string, unknown> } | { ok: false; error: string }>;
    undo: (actionId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  };
  /**
   * The village's lead-approved writes (shared/agentAdmin.ts, LEAD_APPROVED_WRITES): whether the opt-in is on,
   * the facts of the seat a seating or unseating reaches, and the record and notice a seating or unseating leaves.
   */
  leadApproved?: {
    on: () => Promise<boolean>;
    seat: (target: { roleId: string } | { seatingId: string }) => Promise<LeadSeatFacts | null>;
    /**
     * The record every approved write leaves, keyed on `writeKey`: one admin-only audit event saying who the AGENT
     * says approved it, stored BEFORE the write is dispatched, and it throws when it cannot be stored, so nothing is
     * written without it (audit, 15 Nov 2026).
     */
    recorded: (a: LeadApprovalRecordInput) => Promise<void>;
    /** After the route answered: the notice and the memory record for a write, or an event saying it was refused. Never throws. */
    settled: (a: LeadApprovalRecordInput, outcome: "written" | "refused") => Promise<void>;
  };
  /**
   * The full-access switch (the lead, 20 Nov 2026; shared/agentFullAccess.ts): whether THIS holder's agent has full
   * access now (a live seat in the role a person named), and the audit each full-access write leaves BEFORE it is
   * dispatched, which throws when it cannot be stored, so nothing is written without it.
   */
  fullAccess?: {
    on: () => Promise<boolean>;
    /** Reads open (the lead, 25 Nov 2026): a person opened this role's agent's reads, under the read floor. Absent reads as closed. */
    readsOpen?: () => Promise<boolean>;
    recorded: (a: { method: string; path: string; summary: string; approvedBy: string; approvalNote: string; recipients?: FullAccessRecipients | null; what?: string; confirmed?: ConfirmedInApp }) => Promise<void>;
    /**
     * Who an email send reaches (the lead, 24 Nov 2026), read fresh by the server at both calls, or null when it
     * cannot say. A send with no answer is refused, so nothing goes to people the preview did not name.
     */
    recipients?: (send: { kind: FullAccessSendKind; params: Record<string, string> }, body: Record<string, unknown> | undefined) => Promise<FullAccessRecipients | null>;
    /**
     * THE POWER-GROUP DOOR (the lead, 1 Dec 2026; shared/agentPowerDoor.ts): the group a door write names, and the
     * person a holder write names, read fresh by the server at both calls. Absent or null: the write is refused.
     */
    powerFacts?: (groupId: string, userId: string | null) => Promise<PowerDoorFacts | null>;
    /** After a door write was made: one record queued for the organisational memory, with the quoted permission. Never throws. */
    remember?: (a: { writeKey: string; what: string; target: string; changed: string[]; approvedBy: string; approvalNote: string; summary: string; method: string; confirmedInAppAt?: string | null }) => Promise<void>;
  };
  /** This write is gathered under one yes with a write to a module's own desk, so its quote may name a guest too (the lead, 29 Dec 2026). */
  besideDesk?: true;
  /**
   * A PERSON'S YES, PRESSED IN THE APP (shared/agentWriteConfirm.ts): ask the holder for it on one write, read the
   * yes for a write (waiting, confirmed or declined, never lapsed), and spend it once. Absent: every write that needs
   * the press is refused, so nothing waits on a yes nobody can give.
   */
  personYes?: {
    ask: (a: { tool: string; kind: ConfirmKind; method: string | null; path: string | null; echoHash: string; summary: string; platformSays: string | null; detail: AgentConfirmation["detail"]; agentSays: AgentConfirmation["agentSays"] }) => Promise<{ id: string; status: ConfirmState; expiresAt: string }>;
    find: (tool: string, echoHash: string) => Promise<PersonYes | null>;
    spend: (id: string) => Promise<boolean>;
  };
  /** Writes one `agent_actions` row. Only the admin and Sera tools record through it. */
  recordAction?: (a: { scope: string; tool: string; method: string | null; path: string | null; echoHash: string; state: "done" | "refused" | "asked" }) => Promise<void>;
}

/** A person's yes as the second call reads it. */
export interface PersonYes {
  id: string;
  status: ConfirmState;
  decidedBy: string | null;
  decidedAt: string | null;
}

/** Who pressed Yes in the app, and when: written into the records as a fact, beside the agent's statement. */
export interface ConfirmedInApp {
  userId: string;
  at: string;
  /** The card that was pressed: one write's own, or a batch's, shared by every write it covers. */
  id?: string;
}

/** One lead-approved write as its record names it (server/lib/agentLeadApproval.ts). */
export interface LeadApprovalRecordInput {
  kind: LeadApprovedKind;
  roleId: string | null;
  path: string;
  method: string;
  subject: LeadApprovalSubject;
  /** Who the agent SAYS approved it, and its words for that approval: the agent's claim, never verified. */
  approvedBy: string;
  approvalNote: string;
  summary?: string;
  writeKey: string;
  /** Who pressed Yes in the app, when the write waited for it. Absent: no person confirmed it in the app. */
  confirmed?: ConfirmedInApp;
}

/** What a tool answers: a result to show, or a refusal in words. */
export type ToolOutcome =
  /** `mark` words the audit line for this call (such as "read (open)"); it never reaches the caller. */
  | { ok: true; result: unknown; mark?: string }
  | { ok: false; error: string; detail?: unknown };

export interface ToolDef {
  name: string;
  /** The scope a token must carry to list or call this tool. */
  scope: AgentScope;
  /** Another scope that opens this tool too. The tool itself asks which it holds for each thing it does (`ctx.scopes`). */
  orScope?: AgentScope;
  /** Writes go through the two calls; reads answer at once. */
  kind: "read" | "write";
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Every route this tool may call, as `METHOD /path` with `:param` holes. The table test reads these. */
  routes: readonly string[];
  /** For a tool that reads or writes by its arguments: whether THIS call writes. */
  writes?: (args: Record<string, unknown>) => boolean;
  /** A write that can change or remove what is there, for the client's own warning. */
  destructive?: boolean;
  /** A write that lands on the first call, held by its undo instead of a confirmToken (Sera's tools only). */
  writesAtOnce?: boolean;
  /**
   * A read that still leaves the connector's audit line (server/routes/agentMcp.ts), which a read otherwise does
   * not: `admin_read`, whose reads have left one for as long as they went through `admin_request`.
   */
  keepsLine?: boolean;
  run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolOutcome>;
}

const NO_ARGS = { type: "object", properties: {}, additionalProperties: false } as const;

/** A route's refusal, in the route's own words when it gave any. */
function refusal(what: string, a: RouteAnswer): ToolOutcome {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  const words = typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `status ${a.status}`;
  return { ok: false, error: `${what}: ${words}`, detail: { status: a.status } };
}

/** Of a write's answer on a path the rule names, the two parts that are the write's own: `changed` and `result`. */
function ownWordsOfAWrite(body: unknown): { changed?: unknown; result?: unknown } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const own = { ...("changed" in b ? { changed: b.changed } : {}), ...("result" in b ? { result: b.result } : {}) };
  return Object.keys(own).length ? own : null;
}

/**
 * A role's power groups as the holder reads them, for `seat_power` (the lead, 20 Nov 2026): the route's own GET,
 * so its gate answers for the holder. A route that is not there, or refuses, reads as no such role.
 */
async function readSeatPower(ctx: ToolContext, path: string): Promise<SeatPowerFacts> {
  const a = await ctx.dispatch("GET", path);
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, any>;
  if (a.status !== 200 || !b.seat) return { found: false, isExample: false, linked: [], groups: [] };
  const groups = ((Array.isArray(b.groups) ? b.groups : []) as unknown[]).filter((g): g is Record<string, unknown> => !!g && typeof g === "object").map((g) => ({
    id: String(g.id ?? ""),
    capabilities: Array.isArray(g.capabilities) ? g.capabilities.map(String) : [],
    grantsAdmin: g.grantsAdmin === true,
    isExample: !!g.isExample,
  }));
  return { found: true, isExample: !!b.seat.isExample, linked: Array.isArray(b.roleIds) ? b.roleIds.map(String) : [], groups };
}

// ── The board, for mark_my_task ──────────────────────────────────────────────

/** The board actions an agent may press for its holder. Each is the board's own route. */
export const BOARD_ACTIONS = ["done", "remove", "undo"] as const;
export type BoardAction = (typeof BOARD_ACTIONS)[number];

interface BoardTask {
  id: string;
  title: string;
  status: string;
  version: number;
}

function boardTasks(body: unknown): BoardTask[] {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const all = [b.open, b.done, b.removed].flatMap((list) => (Array.isArray(list) ? list : []));
  return all
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .map((t) => ({ id: String(t.id ?? ""), title: String(t.title ?? ""), status: String(t.status ?? ""), version: Number(t.version ?? 0) }));
}

/** Which statuses each action presses from. The board's own route still decides. */
const PRESSES_FROM: Record<BoardAction, readonly string[]> = {
  done: ["open"],
  remove: ["open"],
  undo: ["done", "removed"],
};

// ── The tool table ───────────────────────────────────────────────────────────


/** `:name` holes in a MOON_ROUTES path, filled and encoded. */
const fill = (path: string, params: Record<string, string>) => path.replace(/:([A-Za-z]+)/g, (_m, k: string) => encodeURIComponent(params[k] ?? ""));

/**
 * A write through one of the member's own moon routes, in the two calls: the
 * first answers the echo and a token, the second writes only when the token
 * binds the same echo. The route's own checks (Draft only, the member's own
 * recap) still decide.
 */
async function twoCallWrite(
  tool: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
  method: "PUT" | "PATCH" | "POST",
  path: string,
  body: Record<string, unknown>,
): Promise<ToolOutcome> {
  const echo = { method, path, body };
  if (args.confirmToken === undefined) {
    const { token, expiresAt } = ctx.mintConfirm(tool, echo);
    return { ok: true, result: { confirmRequired: true, echo, confirmToken: token, expiresAt, message: `Nothing was written. Show this to the member, and after their yes call ${tool} again with the same arguments and this confirmToken.` } };
  }
  const check = ctx.verifyConfirm(tool, args.confirmToken, echo);
  if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
  const a = await ctx.dispatch(method, path, body);
  if (a.status >= 300) return a.status === 404 ? { ok: false, error: NOT_OPEN } : refusal("My moon did not take that", a);
  return { ok: true, result: { written: true, echo, answer: a.body } };
}

/** How many agenda items one withdraw_agenda_item call may name. */
export const WITHDRAW_MAX = 20;

/** What a moon tool says while its route is not on this server, or the moon review is off. */
const NOT_OPEN = "My moon is not open here yet: the moon review is off in this village, or this server does not carry that part of it.";

/** Sera's closed list (server/lib/seraAgent.ts holds what each does and how it is undone). */
type SeraToolName = "link_sera_person" | "suggest_task" | "set_board_access" | "draft_agenda_item" | "suggest_moon_item";
const SERA_TOOL_DEFS: ReadonlyArray<{ name: SeraToolName; title: string; description: string; inputSchema: Record<string, unknown> }> = [
  {
    name: "link_sera_person",
    title: "Link a member to their Sera person",
    description: "Links a member to their Sera owner id. Never replaces a link that exists, and never links one owner to two members or one member to two owners. Undoable for 30 days.",
    inputSchema: { type: "object", properties: { userId: { type: "string" }, seraOwnerId: { type: "string" } }, required: ["userId", "seraOwnerId"], additionalProperties: false },
  },
  {
    name: "suggest_task",
    title: "Suggest a task on a member's board",
    description: "Puts a task on a member's board as a suggestion they keep or remove. Nobody is notified. Undoable for 30 days while the member has not touched it.",
    inputSchema: {
      type: "object",
      properties: {
        userId: { type: "string" },
        title: { type: "string" },
        tier: { type: "string", enum: ["high", "priority", "not_yet"] },
        horizon: { type: "string", enum: ["today", "week", "later"] },
        dueOn: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["userId", "title"],
      additionalProperties: false,
    },
  },
  {
    name: "set_board_access",
    title: "Turn a member's task board on or off",
    description: "Turns a member's task board on or off. Undoable for 30 days while nobody has switched it since.",
    inputSchema: { type: "object", properties: { userId: { type: "string" }, on: { type: "boolean" } }, required: ["userId", "on"], additionalProperties: false },
  },
  {
    name: "draft_agenda_item",
    title: "Draft an agenda item",
    description: "Puts a draft in a circle's agenda library, or in none in particular. A person brings it to the room. Undoable for 30 days while nobody has edited it or brought it to a room.",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string" }, circleId: { type: "string" }, aim: { type: "string" }, note: { type: "string" } },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "suggest_moon_item",
    title: "Suggest an item on a member's moon",
    description: "Adds a suggested item to a member's Draft recap for that moon, which the member keeps or drops. Undoable for 30 days while it is still a suggestion.",
    inputSchema: {
      type: "object",
      properties: { userId: { type: "string" }, cycleId: { type: "string" }, text: { type: "string" } },
      required: ["userId", "cycleId", "text"],
      additionalProperties: false,
    },
  },
];

// ── The admin paths: one floor and one read, under two tools ─────────────────

/** A call the floor let through as a write, with what `admin_request` needs to make it. */
interface AdminWrite {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  summary: string;
  echo: Record<string, unknown>;
  decision: Extract<AdminRequestDecision, { ok: true }>;
  /** The village's lead-approved writes, as read at this call. */
  leadOn: boolean;
  /** One `agent_actions` row for this call, under the tool that was called. */
  record: (state: "done" | "refused" | "asked", hash: string) => Promise<void>;
}

/** What `admin_read` answers to anything but a read. Nothing is dispatched before it. */
const ADMIN_READ_ONLY =
  "admin_read only reads: its method is GET or HEAD. To change something, call admin_request with the same path. It shows the person what it would do before anything is written. Nothing was written.";

/**
 * WHAT `admin_read` LEAVES FOR A PERSON'S YES (the coordinator, 27 Dec 2026).
 *
 * `admin_read` is announced as a read, so a client asks its person nothing before a call of it. A read made here has
 * no person looking at it, so it makes no read of these two kinds, at any level of access, and points the caller at
 * `admin_request`:
 *
 *   - whatever the read floor keeps for a person (`readFloor`, shared/agentAdmin.ts), applicant data until the Anchor
 *     opens it included;
 *   - whatever the admin live view never reads (`refusedForAdminView`, server/lib/liveViewAdmin.ts), a list a guard
 *     test holds against every GET path in the server.
 *
 * Both lists are the ones those rules are built from. There is no third list here, and this rule wins over the
 * village's own list. The key and the words of the rule that kept the read, or null.
 */
export function adminReadKept(path: string, opts: { applicantDataOpen?: boolean } = {}): { key: string; words: string } | null {
  const floored = readFloor(path, opts);
  if (floored) return floored;
  const listed = refusedForAdminView(path);
  return listed ? { key: "export_or_key_state", words: `A whole export or download, key state and agent tokens are never read without a person looking (${LIVE_VIEW_ADMIN_REFUSED[listed]}).` } : null;
}

/** What `admin_read` adds to the rule's own words when it leaves a read for a person. Nothing is dispatched before it. */
const ADMIN_READ_KEPT =
  "admin_read leaves this read for a person's yes. Ask for it through admin_request with the same path: the person approves each call of that tool before it is sent, and it answers what the village's rules allow. Nothing was read.";

/**
 * `admin_read` ANSWERS ONLY THE READS A VILLAGE HAS NAMED (the coordinator, 27 Dec 2026).
 *
 * It asks nobody, so it answers a read only where a person's standing yes names the path: the village's own agent
 * paths list, which a person saves, or one of the shipped reads. Full access alone names nothing, so a read that
 * passes on it is refused here and goes through `admin_request`. "Reads open" does not count as cover in this change
 * either. It becomes cover with the read floor's next change.
 */
const ADMIN_READ_NOT_NAMED =
  "This read is not on the village's list of paths an agent may read, and full access alone does not open it to admin_read. Ask for it through admin_request with the same path: the person approves each call of that tool before it is sent. An admin who is a person can add the path to the agent paths list, and admin_read reads it from then on. Nothing was read.";

/** What `admin_read` answers when the route tried to write as it answered: the write was refused, and the answer is dropped. */
const ADMIN_READ_WRITES =
  "This path writes something when it is read, so admin_read leaves it. Ask for it through admin_request with the same path: the person approves each call of that tool before it is sent. Nothing was written.";

/**
 * WHAT `admin_request` AND `admin_read` SHARE: the arguments read one way, the record, the floor, and the read.
 *
 * The floor is `fullAccessDecision` with the village's list, the Anchor's switch for applicant data, full access and
 * reads open, each read fresh at this call, and a path naming the holder is refused by it. A call the floor refuses is
 * recorded and answered here. A read the floor lets through is dispatched, recorded and answered here, so both tools
 * answer it alike. Only a write comes back to the caller, and only `admin_request` is ever handed one: from
 * `admin_read` any method but GET and HEAD is refused before the floor is asked, and a call the floor would treat as a
 * write is refused after, so no path through `admin_read` reaches a write. A read the floor lets through is still
 * refused from `admin_read` when it is one kept for a person's yes (`adminReadKept`), or one that neither the village's
 * list nor the shipped reads name (`ADMIN_READ_NOT_NAMED`), and recorded as refused. And a GET that writes is no read:
 * `admin_read` dispatches `readOnly`, so the database refuses the write and the answer is dropped (`ADMIN_READ_WRITES`).
 */
async function openAdminCall(tool: AdminPathTool, args: Record<string, unknown>, ctx: ToolContext): Promise<{ outcome: ToolOutcome } | AdminWrite> {
  if (!ctx.adminPaths || !ctx.recordAction) return { outcome: { ok: false, ...refusalWords("agent.adminToolNotOpenServer", "The admin tool is not open on this server.") } };
  const method = String(args.method ?? "").toUpperCase();
  const path = typeof args.path === "string" ? args.path : "";
  const rawBody = args.body && typeof args.body === "object" && !Array.isArray(args.body) ? (args.body as Record<string, unknown>) : undefined;
  // A client that connected before `summary` existed holds a cached schema that refuses the argument, so the
  // sentence may ride in body.summary instead. It is read and taken out of the body the same way at both calls,
  // so the echo the confirm token covers is stable, and it never reaches the route. The top-level one wins.
  const { summary: bodySummary, ...bodyRest } = rawBody ?? {};
  const body = rawBody ? bodyRest : undefined;
  const plain = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 400) : "");
  const summary = plain(args.summary) || plain(bodySummary);
  // The summary is the caller's words to the person, never the route's input. It rides in the echo so the
  // sentence the person read at the preview is the one the confirmToken covers.
  const echo: Record<string, unknown> = summary ? { summary, method, path, body: body ?? null } : { method, path, body: body ?? null };
  const record = (state: "done" | "refused" | "asked", hash: string) =>
    ctx.recordAction!({ scope: "admin", tool, method: method.slice(0, 8) || null, path: recordedPath(path).slice(0, 500) || null, echoHash: hash, state });
  const readOnly = async (): Promise<{ outcome: ToolOutcome }> => {
    await record("refused", echoHash(echo));
    return { outcome: { ok: false, error: ADMIN_READ_ONLY, detail: { code: "read_only" } } };
  };
  if (tool === "admin_read" && !(ADMIN_READ_METHODS as readonly string[]).includes(method)) return readOnly();

  const leadOn = ctx.leadApproved ? await ctx.leadApproved.on() : false;
  // The full-access switch (the lead, 20 Nov 2026): read at every call, so it ends when the holder's seat does.
  const fullOn = ctx.fullAccess ? await ctx.fullAccess.on() : false;
  // Reads open (the lead, 25 Nov 2026): only with full access, read at every call, and closed when it cannot be read.
  const readsOpen = fullOn && ctx.fullAccess?.readsOpen ? await ctx.fullAccess.readsOpen().catch(() => false) : false;
  const applicantDataOpen = ctx.applicantDataOpen ? await ctx.applicantDataOpen() : false;
  const doc = await ctx.adminPaths();
  const decision = fullAccessDecision(method, path, doc, ctx.holderId ?? null, {
    applicantDataOpen,
    leadApprovedWrites: leadOn,
    fullAccess: fullOn,
    readsOpen,
  });
  if (!decision.ok) {
    await record("refused", echoHash(echo));
    // The full-access role's agent is told, in plain words, what the floor still keeps (the lead, 24 Nov 2026).
    return { outcome: { ok: false, error: decision.words, detail: { code: decision.code, ...(fullOn ? { stillAPersons: readsOpen ? [...FULL_ACCESS_KEPT, ...READS_OPEN_KEPT] : FULL_ACCESS_KEPT } : {}) } } };
  }
  // A READ answers here. Nothing a write reads comes before it: the floor names a lead-approved rule, a power-group
  // door or an email send only for a write, so a read goes from the floor straight to its route.
  if (!decision.write) {
    const full = decision.fullAccess === true;
    // What a person reads for themselves (30 Dec 2026): a read the rule names (`REFUSED_TO_AN_AGENT`,
    // server/lib/liveViewAdmin.ts) is refused to the full-access role's agent, with "Reads open" ticked and with it
    // clear, before anything is sent. The named set-up pages of a key (`SET_UP_PAGES_REFUSED_TO_EVERY_AGENT`) are
    // refused here to every agent, whichever role it serves and whatever the village's own list names. Both tools
    // refuse them here, in the same words, before `admin_read` adds its own two rules.
    if (full ? refusedForAnAgent(path) : setUpPageForAnAgent(path)) {
      await record("refused", echoHash(echo));
      return { outcome: { ok: false, error: FULL_ACCESS_WORDS.neverRead, detail: { code: "always_a_person", ...(full ? { stillAPersons: readsOpen ? [...FULL_ACCESS_KEPT, ...READS_OPEN_KEPT] : FULL_ACCESS_KEPT } : {}) } } };
    }
    // The stricter of the two (`adminReadKept`): a read kept for a person's yes is never made without one.
    const kept = tool === "admin_read" ? adminReadKept(path, { applicantDataOpen }) : null;
    if (kept) {
      await record("refused", echoHash(echo));
      return { outcome: { ok: false, error: `${kept.words} ${ADMIN_READ_KEPT}`, detail: { code: "kept_for_a_person", kept: kept.key } } };
    }
    // A person's standing yes: the village's list or a shipped read, asked without full access. Full access is no cover.
    if (tool === "admin_read" && !adminRequestDecision("GET", path, doc, ctx.holderId ?? null, { applicantDataOpen }).ok) {
      await record("refused", echoHash(echo));
      return { outcome: { ok: false, error: ADMIN_READ_NOT_NAMED, detail: { code: "not_named_for_reading" } } };
    }
    const open = decision.readOpen === true;
    // A GET may write as it answers. Nobody is asked before `admin_read`, so its read runs where no write can be made.
    const readOnlyCall = tool === "admin_read";
    // A read that broke or took too long is recorded as well: it was made, and nobody was asked before it.
    const a = await ctx.dispatch(method === "HEAD" ? "HEAD" : "GET", path, undefined, decision.asMember || readOnlyCall ? { ...(decision.asMember ? { asMember: true } : {}), ...(readOnlyCall ? { readOnly: true } : {}) } : undefined).catch(async (e: unknown) => {
      await record("refused", echoHash(echo));
      throw e;
    });
    if (a.writeRefused) {
      await record("refused", echoHash(echo));
      return { outcome: { ok: false, error: ADMIN_READ_WRITES, detail: { code: "writes_when_read" } } };
    }
    await record(a.status < 300 ? "done" : "refused", echoHash(echo));
    // The shipped reads of powers, and every full-access read, come back without contact data.
    const answer = full || isShippedAgentRead("GET", path) ? stripContactData(a.body) : a.body;
    if (a.status >= 300) return { outcome: refusal("The admin path refused", a) };
    return { outcome: open ? { ok: true, result: answer, mark: "read (open)" } : { ok: true, result: answer } };
  }
  if (tool === "admin_read") return readOnly();
  return { method, path, body, summary, echo, decision, leadOn, record };
}

export const MCP_TOOLS: readonly ToolDef[] = [
  {
    name: "get_my_moon",
    scope: "moon.read",
    kind: "read",
    title: "My moon",
    description:
      "The holder's recap for the current moon, when the moon review is open in this village, and the holder's task board with each task's status and when it was done. Read only.",
    inputSchema: NO_ARGS,
    routes: [`GET ${MOON_ROUTES.myMoon}`, "GET /api/member-tasks/me"],
    async run(_args, ctx) {
      const [moon, board] = await Promise.all([ctx.dispatch("GET", MOON_ROUTES.myMoon), ctx.dispatch("GET", "/api/member-tasks/me")]);
      if (moon.status >= 500) return refusal("My moon could not be read", moon);
      if (board.status >= 500) return refusal("The task board could not be read", board);
      const b = (board.body && typeof board.body === "object" ? board.body : {}) as Record<string, unknown>;
      return {
        ok: true,
        result: {
          // 404 is the moon review being off, or not open yet: there is no recap to read.
          moon: moon.status === 200 ? moon.body : null,
          moonNote: moon.status === 200 ? null : "There is no recap to read here yet: the moon review is not open in this village.",
          board: board.status === 200 ? { open: b.open ?? [], done: b.done ?? [], removed: b.removed ?? [] } : null,
          boardNote: board.status === 200 ? null : "The task board is off for this member.",
        },
      };
    },
  },
  {
    name: "get_my_seats",
    scope: "moon.read",
    kind: "read",
    title: "My roles",
    description: "The roles the holder holds, with each role's purpose and accountabilities, from their own role card. Read only.",
    inputSchema: NO_ARGS,
    routes: ["GET /api/people/me/role-card"],
    async run(_args, ctx) {
      const a = await ctx.dispatch("GET", "/api/people/me/role-card");
      return a.status === 200 ? { ok: true, result: a.body } : refusal("The role card could not be read", a);
    },
  },
  {
    name: "get_season",
    scope: "moon.read",
    kind: "read",
    title: "The season",
    description: "The village's running season and its goals. Read only.",
    inputSchema: NO_ARGS,
    routes: ["GET /api/season"],
    async run(_args, ctx) {
      const a = await ctx.dispatch("GET", "/api/season");
      return a.status === 200 ? { ok: true, result: a.body } : refusal("The season could not be read", a);
    },
  },
  {
    name: "mark_my_task",
    scope: "tasks.write",
    kind: "write",
    title: "Mark a task on my board",
    description:
      "Presses Done, Let go (remove, with a reason) or Undo on one of the holder's own board tasks, exactly as a tap on the board does, so Sera hears it the same way. Call it first without confirmToken: it writes nothing and answers with what it would do and a confirmToken. Show that to the member, and after their yes call it again with the same arguments and the confirmToken.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "The board task's id, from get_my_moon." },
        action: { type: "string", enum: [...BOARD_ACTIONS] },
        reason: { type: "string", description: "For remove: why the task goes. One of the board's own reasons." },
        note: { type: "string", description: "For remove: an optional note, with no email or phone number in it." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be written." },
      },
      required: ["taskId", "action"],
      additionalProperties: false,
    },
    routes: ["GET /api/member-tasks/me", "POST /api/member-tasks/me/:id/done", "POST /api/member-tasks/me/:id/remove", "POST /api/member-tasks/me/:id/undo"],
    async run(args, ctx) {
      const taskId = typeof args.taskId === "string" ? args.taskId.slice(0, 64) : "";
      const action = String(args.action ?? "") as BoardAction;
      if (!taskId) return { ok: false, ...refusalWords("agent.nameTaskTaskidGetMy", "Name the task: taskId, from get_my_moon.") };
      if (!(BOARD_ACTIONS as readonly string[]).includes(action)) return { ok: false, ...refusalWords("agent.actionOne", "action is one of {BOARD_ACTIONS}.", { BOARD_ACTIONS: BOARD_ACTIONS.join(", ") }) };
      const reason = action === "remove" && typeof args.reason === "string" ? args.reason.slice(0, 40) : null;
      const note = action === "remove" && typeof args.note === "string" ? args.note.slice(0, 500) : null;

      const board = await ctx.dispatch("GET", "/api/member-tasks/me");
      if (board.status !== 200) return refusal("The task board could not be read", board);
      const task = boardTasks(board.body).find((t) => t.id === taskId);
      if (!task) return { ok: false, ...refusalWords("agent.taskNotHolderSBoard", "That task is not on the holder's board.") };
      if (!PRESSES_FROM[action].includes(task.status)) {
        return { ok: false, error: `That task is ${task.status}, so ${action} does not apply to it.` };
      }
      const echo = { taskId: task.id, title: task.title, from: task.status, action, reason, note, version: task.version };

      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("mark_my_task", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            echo,
            confirmToken: token,
            expiresAt,
            message: "Nothing was written. Show this to the member, and after their yes call mark_my_task again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("mark_my_task", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };

      const body: Record<string, unknown> = { version: task.version, context: { surface: "assistant" } };
      if (reason) body.reason = reason;
      if (note) body.note = note;
      const done = await ctx.dispatch("POST", `/api/member-tasks/me/${encodeURIComponent(task.id)}/${action}`, body);
      if (done.status >= 300) return refusal("The board did not take that", done);
      return { ok: true, result: { written: true, echo, board: done.body } };
    },
  },
  {
    name: "hand_task_to_role",
    scope: "tasks.write",
    kind: "write",
    title: "Hand a task to a role",
    description:
      "Hands a new task to one of the village's roles, exactly as the holder does from their profile: it waits on the role's holders (or, while nobody holds it, the circle's lead, then the stewards), who accept it, suggest a change or decline it, and the holder hears each answer. Nothing is accepted on its own. Call it first without confirmToken: it writes nothing and answers with the task, the role's name and a confirmToken. Show that to the member, and after their yes call it again with the same arguments and the confirmToken. Call it with no roleId (a title is not needed then) to see the roles a task can go to.",
    inputSchema: {
      type: "object",
      properties: {
        roleId: { type: "string", description: "The role's id. Call this tool without one to list the roles, or read them with get_roles." },
        title: { type: "string", description: `What the task is, in one line (up to ${HANDOFF_LIMITS.title} characters).` },
        note: { type: "string", description: `Anything the role should know (up to ${HANDOFF_LIMITS.note} characters). Optional, with no email or phone number in it.` },
        dueOn: { type: "string", description: "By when, as YYYY-MM-DD, from the village's today on. Optional." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be sent." },
      },
      required: ["title"],
      additionalProperties: false,
    },
    routes: ["GET /api/member-tasks/redirect-targets", `POST ${HANDOFFS_URL}`],
    async run(args, ctx) {
      // A member whose own task list is off gets 403 list_off from both routes (memberTaskBridge `member`, roleTaskHandoffs `sender`).
      const listOff = (a: RouteAnswer) => a.status === 403 && (a.body as { error?: unknown } | null)?.error === "list_off";
      if (args.roleId !== undefined && args.roleId !== null && typeof args.roleId !== "string") return { ok: false, ...refusalWords("agent.roleidRoleSId", "roleId is a role's id.") };
      const roleId = typeof args.roleId === "string" ? args.roleId.trim() : "";

      // The roles a task can go to, read live: the same list the profile's form offers. People are never read out.
      const targets = await ctx.dispatch("GET", "/api/member-tasks/redirect-targets");
      if (listOff(targets)) return { ok: false, ...refusalWords("agent.tasksCannotHandedHere", "Tasks cannot be handed on from here. {listOff}", { listOff: HANDOFF_REFUSALS.listOff }) };
      if (targets.status !== 200) return refusal("The roles could not be read", targets);
      const roles = (Array.isArray((targets.body as { roles?: unknown })?.roles) ? (targets.body as { roles: unknown[] }).roles : [])
        .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
        .map((r) => ({ id: String(r.id ?? ""), name: String(r.name ?? "") }))
        .filter((r) => r.id);
      if (!roleId) return { ok: false, ...refusalWords("agent.nameRoleRoleidOneRoles", "Name the role: roleId, one of the roles listed here."), detail: { roles } };
      const role = roles.find((r) => r.id === roleId);
      if (!role) return { ok: false, ...refusalWords("agent.roleNotOneTaskGo", "That role is not one a task can go to now. Pick one listed here."), detail: { roles } };

      // The handoff route's own cleaning (parseHandoffWords), so the echo the member says yes to is what is sent.
      const title = cleanLine(args.title, HANDOFF_LIMITS.title + 1);
      if (!title) return { ok: false, ...refusalWords("agent.sayWhatTaskTitle", "Say what the task is: a title.") };
      if (title.length > HANDOFF_LIMITS.title) return { ok: false, ...refusalWords("common.keepTitleCharacters", "Keep the title to {title} characters.", { title: HANDOFF_LIMITS.title }) };
      const note = cleanText(args.note, HANDOFF_LIMITS.note + 1);
      if (note && note.length > HANDOFF_LIMITS.note) return { ok: false, ...refusalWords("agent.keepNoteCharacters", "Keep the note to {note} characters.", { note: HANDOFF_LIMITS.note }) };
      // The shape and a real date here; "from the village's today on" stays with the route, which knows the village's day.
      if (args.dueOn !== undefined && args.dueOn !== null && args.dueOn !== "" && !isDayKey(args.dueOn)) {
        return { ok: false, ...refusalWords("agent.dueonRealDayYyyyMm", "dueOn is a real day as YYYY-MM-DD.") };
      }
      const dueOn = typeof args.dueOn === "string" && args.dueOn ? args.dueOn : null;

      const body = { roleId: role.id, title, note, dueOn };
      const echo = { method: "POST", path: HANDOFFS_URL, role: role.name, body };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("hand_task_to_role", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            echo,
            confirmToken: token,
            expiresAt,
            message: "Nothing was sent. Show this to the member, and after their yes call hand_task_to_role again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("hand_task_to_role", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      // The route checks the role is live, the day is from today on, and its hourly limit, as it does for the form.
      const a = await ctx.dispatch("POST", HANDOFFS_URL, body);
      if (listOff(a)) return { ok: false, ...refusalWords("agent.taskNotHanded", "The task was not handed on. {listOff}", { listOff: HANDOFF_REFUSALS.listOff }) };
      if (a.status >= 300) return refusal("The task was not handed on", a);
      return { ok: true, result: { written: true, echo, id: (a.body as { id?: unknown } | null)?.id ?? null } };
    },
  },
  {
    name: "add_agenda_item",
    scope: "sessions.write",
    kind: "write",
    title: "Add an agenda item",
    description:
      "Adds an item to the agenda library, for one or several circles or for none in particular, exactly as the holder adding it on the sessions page does: it waits there until somebody brings it into a session. Call it first without confirmToken: it writes nothing and answers with what it would add, the questions the member has not answered yet (ask them, they help the circle's sessions find it), and a confirmToken. Show that to the member, and after their yes call it again with the same arguments and the confirmToken.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: `What the item is, in one line (up to ${LIBRARY_LIMITS.title} characters).` },
        circleId: { type: "string", description: "The circle whose sessions it is for: its id or its name, as the member says it. Leave it out for no circle in particular. A name that matches no circle is refused with the list of circles." },
        aim: { type: "string", enum: [...ITEM_AIMS], description: "What the room does with it: report, explore or decide. Optional." },
        note: { type: "string", description: "Anything the room should read first. Optional, with no email or phone number in it." },
        alsoCircles: {
          type: "array",
          maxItems: LIBRARY_LIMITS.circles - 1,
          items: { type: "string" },
          description: "Other circles it should be suggested for, beyond circleId: each by id or name. Optional; needs circleId.",
        },
        outcomeWanted: { type: "string", description: `What would settle it, in one line (up to ${LIBRARY_LIMITS.outcomeWanted} characters). Optional.` },
        neededBy: { type: "string", description: "The day it is needed by, as YYYY-MM-DD. Optional. The circle's sessions see what is needed soonest first." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be added." },
      },
      required: ["title"],
      additionalProperties: false,
    },
    routes: ["GET /api/sessions", `POST ${LIBRARY_API}`],
    async run(args, ctx) {
      // The library route's own cleaning (cleanBrought), so the echo the member says yes to is what is stored.
      const title = cleanLine(args.title, LIBRARY_LIMITS.title + 1);
      if (!title) return { ok: false, ...refusalWords("agent.giveItemTitle", "Give the item a title.") };
      if (title.length > LIBRARY_LIMITS.title) return { ok: false, ...refusalWords("common.keepTitleCharacters", "Keep the title to {title} characters.", { title: LIBRARY_LIMITS.title }) };
      const note = cleanText(args.note, LIBRARY_LIMITS.note + 1);
      if (note && note.length > LIBRARY_LIMITS.note) return { ok: false, ...refusalWords("agent.keepNoteCharacters", "Keep the note to {note} characters.", { note: LIBRARY_LIMITS.note }) };
      if (args.aim !== undefined && args.aim !== null && typeof args.aim !== "string") return { ok: false, ...refusalWords("common.aimOne", "aim is one of {ITEM_AIMS}.", { ITEM_AIMS: ITEM_AIMS.join(", ") }) };
      const aim = typeof args.aim === "string" && args.aim ? args.aim : null;
      if (aim && !(ITEM_AIMS as readonly string[]).includes(aim)) return { ok: false, ...refusalWords("common.aimOne", "aim is one of {ITEM_AIMS}.", { ITEM_AIMS: ITEM_AIMS.join(", ") }) };
      if (args.circleId !== undefined && args.circleId !== null && typeof args.circleId !== "string") return { ok: false, ...refusalWords("agent.circleidCircleSIdGet", "circleId is a circle's id, from get_roles.") };
      const asked = typeof args.circleId === "string" && args.circleId.trim() ? args.circleId.trim() : null;
      if (asked && asked.length > 64) return { ok: false, error: "That is not a circle's id or name." };
      // The questions asked when an item is added (0460, the lead, 7 Dec 2026), each optional.
      const alsoAsked = args.alsoCircles === undefined || args.alsoCircles === null ? [] : args.alsoCircles;
      if (!Array.isArray(alsoAsked) || alsoAsked.some((c) => typeof c !== "string" || !c.trim() || c.length > 64)) return { ok: false, error: "alsoCircles is a list of circles' ids or names." };
      if (alsoAsked.length > LIBRARY_LIMITS.circles - 1) return { ok: false, error: `Up to ${LIBRARY_LIMITS.circles} circles in all.` };
      if (alsoAsked.length && !asked) return { ok: false, error: "Name its circle in circleId first; alsoCircles are the others." };
      if (args.outcomeWanted !== undefined && args.outcomeWanted !== null && typeof args.outcomeWanted !== "string") return { ok: false, error: "outcomeWanted is one line of words." };
      const outcomeWanted = cleanLine(args.outcomeWanted, LIBRARY_LIMITS.outcomeWanted + 1) || null;
      if (outcomeWanted && outcomeWanted.length > LIBRARY_LIMITS.outcomeWanted) return { ok: false, error: `Keep what would settle it to ${LIBRARY_LIMITS.outcomeWanted} characters.` };
      const neededBy = args.neededBy === undefined || args.neededBy === null || args.neededBy === "" ? null : readDay(args.neededBy);
      if (args.neededBy !== undefined && args.neededBy !== null && args.neededBy !== "" && !neededBy) return { ok: false, error: "neededBy is a day as YYYY-MM-DD." };
      // A circle by its id or by its name, read from the sessions page's own list, so the tool needs no roles.read
      // (the coordinator, 7 Dec 2026: an assistant without get_roles guessed a name and the library refused it).
      let circleId: string | null = null;
      const alsoIds: string[] = [];
      if (asked) {
        const list = await ctx.dispatch("GET", "/api/sessions");
        if (list.status === 404) return { ok: false, error: "The agenda library is not open here: the sessions module is off in this village." };
        if (list.status !== 200) return refusal("The circles could not be read", list);
        const circles = ((((list.body as { circles?: unknown[] } | null)?.circles ?? []) as unknown[]).filter((c): c is { id: string; name: string } =>
          !!c && typeof (c as { id?: unknown }).id === "string" && typeof (c as { name?: unknown }).name === "string"));
        const found = matchCircle(asked, circles);
        if (!found) {
          return {
            ok: false,
            error: `No circle is called "${asked}". Ask the member which of these it is for, or leave the circle out for none in particular.`,
            detail: { circles: circles.map((c) => ({ id: c.id, name: c.name })) },
          };
        }
        circleId = found.id;
        for (const other of alsoAsked) {
          const more = matchCircle(other.trim(), circles);
          if (!more) {
            return {
              ok: false,
              error: `No circle is called "${other.trim()}". Ask the member which of these it is for.`,
              detail: { circles: circles.map((c) => ({ id: c.id, name: c.name })) },
            };
          }
          alsoIds.push(more.id);
        }
      }
      const all = circleId ? Array.from(new Set([circleId, ...alsoIds])) : [];
      // Only the keys that were answered, so an item added the old way is the body it always was.
      const body = {
        title,
        aim,
        note,
        circleId,
        ...(all.length > 1 ? { circleIds: all } : {}),
        ...(outcomeWanted ? { outcomeWanted } : {}),
        ...(neededBy ? { neededBy } : {}),
      };
      const questions = [
        ...(circleId && all.length < 2 ? ["Should it be suggested for any other circles too? (alsoCircles)"] : []),
        ...(outcomeWanted ? [] : ["What would settle it? (outcomeWanted)"]),
        ...(neededBy ? [] : ["Is it needed by a certain day? (neededBy, YYYY-MM-DD)"]),
      ];
      const echo = { method: "POST", path: LIBRARY_API, body };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("add_agenda_item", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            echo,
            ...(questions.length ? { questions } : {}),
            confirmToken: token,
            expiresAt,
            message: questions.length
              ? "Nothing was added. Ask the member the questions here (each is optional), then show them what would be added, and after their yes call add_agenda_item again with the final arguments: a changed answer needs a new first call for its own confirmToken."
              : "Nothing was added. Show this to the member, and after their yes call add_agenda_item again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("add_agenda_item", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      // The library's own route checks the circle and every limit again, as it does for a tap on the page.
      const a = await ctx.dispatch("POST", LIBRARY_API, body);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.agendaLibraryNotOpenHere", "The agenda library is not open here: the sessions module is off in this village.") };
      if (a.status >= 300) return refusal("The agenda library did not take that", a);
      return { ok: true, result: { written: true, echo, answer: a.body } };
    },
  },
  {
    // The lead, 20 Nov 2026: the sibling of add_agenda_item, through the member door, whose own check decides.
    name: "withdraw_agenda_item",
    scope: "sessions.write",
    kind: "write",
    destructive: true,
    title: "Withdraw agenda items",
    description:
      `Withdraws items from the agenda library, exactly as the holder pressing Withdraw on the sessions page does, so it withdraws only what the holder may withdraw. Name one id or several, up to ${WITHDRAW_MAX}, from GET /api/sessions (library.items). Call it first without confirmToken: it writes nothing and answers with the titles it would withdraw, and which it may not, and a confirmToken. Show that to the member, and after their yes call it again with the same ids and the confirmToken.`,
    inputSchema: {
      type: "object",
      properties: {
        itemIds: { type: "array", maxItems: WITHDRAW_MAX, items: { type: ["number", "string"] }, description: "The agenda items' ids, from library.items." },
        itemId: { type: ["number", "string"], description: "One item's id, when there is only one." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be withdrawn." },
      },
      additionalProperties: false,
    },
    routes: ["GET /api/sessions", `DELETE ${LIBRARY_API}/:itemId`],
    async run(args, ctx) {
      const raw = [...(Array.isArray(args.itemIds) ? args.itemIds : []), ...(args.itemId !== undefined && args.itemId !== null ? [args.itemId] : [])];
      const ids = Array.from(new Set(raw.map((x) => (typeof x === "number" ? x : typeof x === "string" && /^\d{1,12}$/.test(x.trim()) ? Number(x.trim()) : NaN)))).filter((n) => Number.isSafeInteger(n) && n > 0);
      if (raw.length && ids.length !== new Set(raw.map(String)).size) return { ok: false, ...refusalWords("agent.eachIdAgendaItemS", "Each id is an agenda item's number, from library.items.") };
      if (!ids.length) return { ok: false, ...refusalWords("agent.nameItemsItemidsLibraryItems", "Name the items: itemIds, from library.items on GET /api/sessions.") };
      if (ids.length > WITHDRAW_MAX) return { ok: false, ...refusalWords("agent.upItemsOnce", "Up to {WITHDRAW_MAX} items at once.", { WITHDRAW_MAX }) };
      ids.sort((x, y) => x - y);
      // What the holder sees, read fresh at both calls, so the token covers exactly the titles the member said yes to.
      const list = await ctx.dispatch("GET", "/api/sessions");
      if (list.status === 404) return { ok: false, ...refusalWords("agent.agendaLibraryNotOpenHere", "The agenda library is not open here: the sessions module is off in this village.") };
      if (list.status !== 200) return refusal("The agenda library could not be read", list);
      const cards = (((list.body as { library?: { items?: unknown[] } } | null)?.library?.items ?? []) as unknown[])
        .filter((c): c is Record<string, unknown> => !!c && typeof c === "object");
      const items = ids.map((id) => {
        const c = cards.find((x) => Number(x.id) === id);
        return { id, title: c ? String(c.title ?? "") : null, canWithdraw: !!c && c.canWithdraw === true };
      });
      const going = items.filter((i) => i.canWithdraw).map((i) => ({ id: i.id, title: i.title }));
      const refused = items.filter((i) => !i.canWithdraw).map((i) => ({ id: i.id, title: i.title, why: i.title === null ? "not one the holder can see" : "not one the holder may withdraw" }));
      if (!going.length) return { ok: false, ...refusalWords("agent.noneTheseItemHolderMay", "None of these is an item the holder may withdraw, so nothing would be withdrawn."), detail: { refused } };
      const echo = { method: "DELETE", withdraw: going };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("withdraw_agenda_item", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            echo,
            refused,
            confirmToken: token,
            expiresAt,
            message: "Nothing was withdrawn. Show the member these titles, and after their yes call withdraw_agenda_item again with the same ids and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("withdraw_agenda_item", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      // Each through the member door, one by one: the library's own check answers for each, as it does for a tap.
      const results: Array<{ id: number; title: string | null; withdrawn: boolean; error?: string }> = [];
      for (const g of going) {
        const a = await ctx.dispatch("DELETE", libraryItemUrl(g.id));
        if (a.status < 300) results.push({ id: g.id, title: g.title, withdrawn: true });
        else {
          const why = refusal("The agenda library did not take that", a);
          results.push({ id: g.id, title: g.title, withdrawn: false, error: why.ok ? "" : why.error });
        }
      }
      const n = results.filter((r) => r.withdrawn).length;
      if (!n) return { ok: false, ...refusalWords("agent.nothingWithdrawn", "Nothing was withdrawn."), detail: { results } };
      return { ok: true, result: { written: true, echo, withdrawn: n, results } };
    },
  },
  {
    name: "import_moon_pack",
    scope: "moon.write",
    kind: "write",
    title: "Import a moon pack",
    description:
      "Imports a moon pack (the strict JSON shape the guide gives, never with amounts) into the member's Draft recap. The first call writes nothing and answers the preview: what would be added, merged and skipped, with a confirmToken. After the member's yes, call again with the same pack and the token.",
    inputSchema: {
      type: "object",
      properties: { cycleId: { type: "string" }, pack: { type: "object" }, confirmToken: { type: "string" } },
      required: ["cycleId", "pack"],
      additionalProperties: false,
    },
    routes: [`POST ${MOON_ROUTES.importPack}`],
    async run(args, ctx) {
      const cycle = typeof args.cycleId === "string" ? args.cycleId.slice(0, 32) : "";
      if (!cycle) return { ok: false, ...refusalWords("common.nameMoonCycleid", "Name the moon: cycleId.") };
      const path = fill(MOON_ROUTES.importPack, { cycle });
      // The preview is read fresh on both calls, so a token binds exactly what would be written now.
      const preview = await ctx.dispatch("POST", path, { pack: args.pack });
      if (preview.status === 404) return { ok: false, ...refusalWords("agent.myMoonNotOpenHere", NOT_OPEN) };
      if (preview.status >= 300) return refusal("The pack was refused", preview);
      const p = (preview.body && typeof preview.body === "object" ? preview.body : {}) as Record<string, unknown>;
      const echo = { cycle, previewHash: p.previewHash ?? null, preview: p.preview ?? null };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("import_moon_pack", echo);
        return { ok: true, result: { confirmRequired: true, echo, confirmToken: token, expiresAt, message: "Nothing was written. Show the member what would be added, merged and skipped, and after their yes call import_moon_pack again with the same pack and this confirmToken." } };
      }
      const check = ctx.verifyConfirm("import_moon_pack", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      const done = await ctx.dispatch("POST", path, { pack: args.pack, confirm: true, previewHash: p.previewHash });
      if (done.status >= 300) return refusal("The import did not go through", done);
      return { ok: true, result: { written: true, answer: done.body } };
    },
  },
  {
    name: "update_moon_item",
    scope: "moon.write",
    kind: "write",
    title: "Change an item on my moon",
    description: "Changes one item on the member's Draft recap: its words, its state (kept or dropped), its status, its role or its proof. Two calls, like every write here.",
    inputSchema: {
      type: "object",
      properties: { itemId: { type: "string" }, fields: { type: "object", description: "The fields to change, as the My moon page sends them." }, confirmToken: { type: "string" } },
      required: ["itemId", "fields"],
      additionalProperties: false,
    },
    routes: [`PATCH ${MOON_ROUTES.editItem}`],
    async run(args, ctx) {
      const id = typeof args.itemId === "string" ? args.itemId.slice(0, 64) : "";
      const fields = args.fields && typeof args.fields === "object" && !Array.isArray(args.fields) ? (args.fields as Record<string, unknown>) : null;
      if (!id || !fields) return { ok: false, ...refusalWords("agent.nameItemItemidWhatChanges", "Name the item (itemId) and what changes (fields).") };
      return twoCallWrite("update_moon_item", args, ctx, "PATCH", fill(MOON_ROUTES.editItem, { id }), fields);
    },
  },
  {
    name: "set_moon_goals",
    scope: "moon.write",
    kind: "write",
    title: "Set my goals for next moon",
    description: "Sets the member's goals for the next moon on their recap. Two calls, like every write here.",
    inputSchema: {
      type: "object",
      properties: {
        cycleId: { type: "string" },
        goals: { type: "array", items: { type: "object", properties: { text: { type: "string" }, carriedFromId: { type: "string" } }, required: ["text"] } },
        confirmToken: { type: "string" },
      },
      required: ["cycleId", "goals"],
      additionalProperties: false,
    },
    routes: [`PUT ${MOON_ROUTES.nextGoals}`],
    async run(args, ctx) {
      const cycle = typeof args.cycleId === "string" ? args.cycleId.slice(0, 32) : "";
      if (!cycle || !Array.isArray(args.goals)) return { ok: false, ...refusalWords("agent.nameMoonCycleidGoals", "Name the moon (cycleId) and the goals.") };
      return twoCallWrite("set_moon_goals", args, ctx, "PUT", fill(MOON_ROUTES.nextGoals, { cycle }), { goals: args.goals });
    },
  },
  {
    name: "get_review_queue",
    scope: "moon.review",
    kind: "read",
    title: "The review queue",
    description: "For a member who reviews recaps: the moon's queue, always without amounts, pay routes, legal names or addresses, whoever asks. Read only.",
    inputSchema: { type: "object", properties: { cycleId: { type: "string" } }, additionalProperties: false },
    routes: [`GET ${MOON_ROUTES.queue}`],
    async run(args, ctx) {
      const cycle = typeof args.cycleId === "string" ? args.cycleId.slice(0, 32) : "";
      const a = await ctx.dispatch("GET", `${MOON_ROUTES.queue}${cycle ? `?cycle=${encodeURIComponent(cycle)}` : ""}`);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.myMoonNotOpenHere", NOT_OPEN) };
      return a.status === 200 ? { ok: true, result: a.body } : refusal("The queue could not be read", a);
    },
  },
  {
    name: "get_seat_signals",
    scope: "moon.review",
    kind: "read",
    title: "Role signals",
    description: "For a member who reviews recaps: role signals. This server carries no role signals, so the tool answers that it is not open here. Read only.",
    inputSchema: { type: "object", properties: { cycleId: { type: "string" } }, additionalProperties: false },
    routes: ["GET /api/moon-review/signals"],
    async run(args, ctx) {
      const cycle = typeof args.cycleId === "string" ? args.cycleId.slice(0, 32) : "";
      const a = await ctx.dispatch("GET", `/api/moon-review/signals${cycle ? `?cycle=${encodeURIComponent(cycle)}` : ""}`);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.myMoonNotOpenHere", NOT_OPEN) };
      return a.status === 200 ? { ok: true, result: a.body } : refusal("The signals could not be read", a);
    },
  },
  {
    name: "admin_request",
    scope: "admin",
    kind: "write",
    title: "Call an admin path",
    description:
      "Calls one admin path the village has opened to agents, as the holder, with the holder's own admin checks. GET answers at once. A read goes through admin_read, which asks no permission and answers the same for a path on the village's list, and leaves every other read to this tool. A write answers first with what it would do and a confirmToken; call again with the same arguments and the token to make it. Some writes a person makes in the app, and the answer says so. Every write also carries summary, the first argument: one plain sentence a non-technical person can read in the permission box, naming the people and roles by name, with no ids and no jargon, such as: Remove the duplicate record of Ana on the Gardener role. She keeps the role. A client that connected before summary existed, whose tool list has no summary argument, puts the same sentence in body.summary; it is taken out before the route sees the body, and summary wins when both are there. The sentence is shown to the person with the platform's own line on what the call does, and kept in the audit. A role card, org draft, wording or seating write carries approvedBy and approvalNote in its body: who approved it and their approval in this chat, quoted; it is kept in the village's audit and its organisational memory. Erasure, money, secrets, the veto, the break-glass and the agent accounts are never reachable here. With full access, the holder's agent may make a power group (name and purpose only, born with no powers and nobody in it), rename a group or reword what it is for (name and purpose only), give a power group its powers, or add or remove a group's holder, each with the holder's Yes in the app and their permission quoted in approvedBy and approvalNote, and never a never-list power (the veto, the break-glass, the admin panel, secrets, money, erasure, the agent accounts), never a group that carries one, and never an agent account as holder. With full access, an email send states who it goes to, and how many, in the first call's answer under recipients, and a refusal from the floor lists what stays a person's under stillAPersons. With full access, a camp's set-up opens too: POST /api/camp/desk/start, then POST /api/camp/desk/import with a whole prepared camp as body.file, which fills only what is empty. GET /api/camp/desk/words reads the camp's own words, each with its place (sharedNames are places two texts share, which a person changes), and PATCH there changes them: body.changes is a list of {where, was, now}, was being exactly what stands there. A place ending in Es is the Spanish beside it: change both, and the answer's otherLanguageLeft names one left behind. page.pictures is a picture on each line: its day or nothing, its https address, what it shows, and the same in Spanish, with | between them. GET /api/camp/desk/schedule reads the times of the week (hasOffer: a guest's session is placed there; placeMark: a mark when a place is written, which only a person reads), and PUT there sets the whole week: body is {was, now}, was being the list exactly as read, its marks too, and now every time there should be, each with day, start, end, kind (held, open or meal), title, titleEs, text and textEs and nothing else. A time that keeps its day, start and title keeps its place and its guests' session; any other is new and has no place, and the answer's placesGone names the ones a person writes again. A time guests have put something in never goes or moves here. PUT /api/camp/desk/replies writes down answers guests gave by email: body is {replies: [{name, reply, days}]}, 1 to 40 of them, each name as the guest list has it, reply being coming with its days as YYYY-MM-DD or cant with none, and nothing else. It never overwrites an answer that is there and carries no private words, so leave out all else an email says, and the answer's notSaved names who is left for a person to look at. Anything else on that desk, and writing to a guest, stays a person's. A batch that writes there holds nothing else but switching the camp on. Always open to read: GET /api/sessions (each circle's coming meeting, its rhythms by key under comingUp.rows[].rhythms, and the waiting agenda items under library.items) and GET /api/sessions/circles/{circleId}/summary. To put items on a meeting's agenda, use propose_changes with kind session_agenda.",
    inputSchema: {
      type: "object",
      properties: {
        summary: {
          type: "string",
          description:
            "Required for any write, optional for a read. One plain sentence a non-technical person understands, naming people and roles by name, with no ids and no jargon. Example: Remove the duplicate record of Ana on the Gardener role. She keeps the role.",
        },
        method: { type: "string", enum: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] },
        path: { type: "string", description: "The admin path, such as /api/admin/member-tasks/access. No query string." },
        body: { type: "object", description: "The JSON body for a write." },
        confirmToken: { type: "string", description: "From the first call of a write. Leave it out to see what would be written." },
      },
      required: ["method", "path"],
      additionalProperties: false,
    },
    // The routes this tool may reach are the village's list, not this table. "Always a person" is in shared/agentAdmin.ts.
    routes: [],
    destructive: true,
    writes: (args) => !["GET", "HEAD"].includes(String(args.method ?? "").toUpperCase()),
    async run(args, ctx) {
      // The floor and the read are `admin_read`'s too (`openAdminCall`): a refusal or a read is answered there.
      const opened = await openAdminCall("admin_request", args, ctx);
      if ("outcome" in opened) return opened.outcome;
      const { method, path, body, summary, decision, leadOn } = opened;
      let echo = opened.echo;
      let hash = echoHash(echo);
      const record = (state: "done" | "refused" | "asked") => opened.record(state, hash);
      const full = decision.fullAccess === true;
      /** A module's own desk (the lead, 29 Dec 2026): what it carries about guests is shown to the holder and kept nowhere. */
      const desk = full ? fullAccessDesk(method, path) : null;
      // A lead-approved write (the lead's ruling, 10 and 11 Nov 2026): the body is checked at both calls, and a
      // seat's facts are read fresh each time, so a seat that gained a veto between the two calls is refused.
      const lead = decision.leadApproved ?? null;
      let seatRoleId: string | null = null;
      if (lead) {
        const target = leadSeatTarget(lead, path);
        const seat = target && ctx.leadApproved ? await ctx.leadApproved.seat(target) : null;
        seatRoleId = seat?.roleId ?? (target && "roleId" in target ? target.roleId : null);
        // A role's power groups are read through the route's own GET, as the holder, at both calls.
        const seatPower = lead === "seat_power" ? await readSeatPower(ctx, path) : null;
        if (lead === "seat_power") seatRoleId = path.split("/")[4] ?? null;
        // Every write the switch made possible carries the approval; the role editor with the switch off is as before.
        const problem = leadApprovedBodyProblem(lead, path, body, { holderId: ctx.holderId ?? null, seat, seatPower, approvalRequired: leadOn || full || lead !== "role_edit" });
        if (problem) {
          await record("refused");
          return { ok: false, error: problem, detail: { code: "lead_approved_refused" } };
        }
      }
      // A full-access write carries the approval, and its body never names a power an agent may not hand out.
      if (full && decision.write) {
        const approval = readLeadApproval(body);
        const problem = approval.ok ? fullAccessBodyProblem(withoutApproval(body)) : approval.words;
        if (problem) {
          await record("refused");
          return { ok: false, error: problem, detail: { code: "full_access_refused" } };
        }
      }
      // THE POWER-GROUP DOOR (the lead, 1 Dec 2026; shared/agentPowerDoor.ts): giving a group its powers, or adding or
      // removing a holder. The server reads the group and the person fresh at both calls, refuses the never-list, a
      // group that carries one of those powers and an agent account as holder, and the facts ride in the echo, so a
      // group that changed between the two calls is asked again. The person's Yes names group, power and person.
      let powerDetail: PowerDoorDetail | null = null;
      const door = full && decision.write ? powerDoorWrite(method, path) : null;
      if (door) {
        const ask = withoutApproval(body) as Record<string, unknown> | undefined;
        const userId = door.kind === "group_holder" && typeof ask?.userId === "string" ? ask.userId.trim() : null;
        // A new group has nothing to read yet: it is born empty, and its name and purpose already ride in the echo.
        const creating = door.kind === "group_create";
        let facts: PowerDoorFacts | null = null;
        if (!creating) {
          try {
            facts = ctx.fullAccess?.powerFacts ? await ctx.fullAccess.powerFacts(door.groupId, userId) : null;
          } catch (err) {
            console.warn("[agent-mcp] a power group could not be read", (err as Error)?.message);
            facts = null;
          }
        }
        const problem = powerDoorProblem(door.kind, ask, facts, ctx.holderId ?? null);
        if (problem || (!creating && !facts)) {
          await record("refused");
          return { ok: false, error: problem ?? POWER_DOOR_WORDS.noFacts, detail: { code: "power_door_refused", stillAPersons: FULL_ACCESS_KEPT } };
        }
        powerDetail = powerDoorDetail(door.kind, ask, facts);
        if (facts) {
          echo = { ...echo, powerDoor: powerDoorEcho(facts) };
          hash = echoHash(echo);
        }
      }
      // AN EMAIL SEND names its recipients before the yes (the lead, 24 Nov 2026): read fresh by the server at both
      // calls, shown in the preview, and carried in the echo the confirmToken covers, so an audience that moved
      // between the two calls is asked again. A send the server cannot name the recipients of is refused.
      let recipients: FullAccessRecipients | null = null;
      const send = full && decision.write ? fullAccessEmailSend(method, path) : null;
      if (send) {
        let read: FullAccessRecipients | null = null;
        try {
          read = ctx.fullAccess?.recipients ? await ctx.fullAccess.recipients({ kind: send.kind, params: send.params }, body) : null;
        } catch (err) {
          console.warn("[agent-mcp] the recipients of a send could not be read", (err as Error)?.message);
          read = null;
        }
        const problem = recipientsProblem(send.kind, read);
        if (problem || !read) {
          await record("refused");
          return { ok: false, error: problem ?? "The platform could not say who this email goes to, so it was not sent.", detail: { code: "recipients_unknown" } };
        }
        recipients = { to: read.to, count: read.count, names: read.names.slice(0, 20) };
        echo = { ...echo, recipients };
        hash = echoHash(echo);
      }
      if (decision.confirm === "person") {
        await record("refused");
        return {
          ok: false,
          error: `A person makes this change in the app: ${decision.entry.label}. Tell them what you would change, and they press it there.`,
          detail: { code: "person_confirms", echo },
        };
      }
      if (summary.length < 8) {
        await record("refused");
        return { ok: false, ...refusalWords("agent.sayWhatDoesOnePlain", "Say what this does in one plain sentence, naming the people and roles, in summary or, if your connector has no summary argument yet, in body.summary. The person sees it before they approve."), detail: { code: "summary_required" } };
      }
      // What the platform itself says the call does, where it has a line for it, so the person reads both.
      const platformSays = lead
        ? leadApprovalSubject(lead, path, body, seatRoleId).what
        : powerDetail
          ? `${powerDetail.sentence} Asked by the operations role's agent, with your permission quoted in the chat`
          : send && recipients
          ? `${send.label}, sent by the operations role's agent on your yes. It goes to ${recipients.to} (${recipients.count} ${recipients.count === 1 ? "person" : "people"})`
          : full
            ? `${desk ? `${desk.label}. Made` : "A change made"} with the operations role's full access`
            : null;
      // A PERSON'S YES (shared/agentWriteConfirm.ts): every full-access write, and a lead-approved one while the switch
      // says so, waits for the holder to press Yes in the app, and the token is bound to that yes.
      const pressKind: ConfirmKind | null = full ? "full_access" : lead && LEAD_APPROVED_NEEDS_PRESS ? "lead_approved" : null;
      if (pressKind && !ctx.personYes) {
        await record("refused");
        return { ok: false, ...refusalWords("agent.serverCannotAskPersonsYes", AGENT_CONFIRM_WORDS.notWired), detail: { code: "person_yes_not_wired" } };
      }
      if (args.confirmToken === undefined) {
        let asked: { id: string; status: ConfirmState; expiresAt: string } | null = null;
        if (pressKind) {
          const approval = readLeadApproval(body);
          // The card shows exactly what is sent (8 Dec 2026): a person said Yes to an org draft whose changes it never showed.
          const detail: AgentConfirmation["detail"] = {
            ...(recipients ? { recipients: { to: recipients.to, count: recipients.count } } : powerDetail ? { power: powerDetail } : {}),
            writes: [{ method, path, summary, platformSays, body: withoutApproval(body) ?? null, agentSays: approval.ok ? { by: approval.approvedBy, note: approval.approvalNote } : null }],
          };
          if (detailTooLong(detail)) {
            await record("refused");
            return { ok: false, error: AGENT_CONFIRM_WORDS.tooLong, detail: { code: "too_long" } };
          }
          asked = await ctx.personYes!.ask({
            tool: "admin_request", kind: pressKind, method, path, echoHash: echoHash(echo), summary, platformSays, detail,
            agentSays: approval.ok ? { by: approval.approvedBy, note: approval.approvalNote } : null,
          });
        }
        const { token, expiresAt } = ctx.mintConfirm("admin_request", boundEcho(echo, asked?.id ?? null));
        await record("asked");
        return {
          ok: true,
          result: {
            confirmRequired: true,
            summary,
            ...(platformSays ? { platformSays } : {}),
            ...(recipients ? { recipients } : {}),
            ...(powerDetail ? { power: powerDetail } : {}),
            echo,
            confirmToken: token,
            expiresAt,
            ...(asked ? { personYes: { id: asked.id, status: asked.status, where: AGENT_CONFIRM_HREF, expiresAt: asked.expiresAt } } : {}),
            message: `${summary}${platformSays ? ` The platform describes it as: ${platformSays}.` : ""} ${asked ? (asked.status === "confirmed" ? AGENT_CONFIRM_WORDS.pressed : AGENT_CONFIRM_WORDS.waiting(AGENT_CONFIRM_HREF)) : "Nothing was written. Call admin_request again with the same arguments and this confirmToken to make it."}`,
          },
        };
      }
      let yes: PersonYes | null = null;
      if (pressKind) {
        const found = await personYesFor(ctx, "admin_request", echo);
        if (!found.ok) {
          await record("refused");
          return { ok: false, error: found.error, detail: { code: found.code } };
        }
        yes = found.yes;
      }
      const check = ctx.verifyConfirm("admin_request", args.confirmToken, boundEcho(echo, yes?.id ?? null));
      if (!check.ok) {
        await record("refused");
        return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      }
      // The yes is spent once, by this write: a second spend of the same yes finds it gone.
      if (yes && !(await ctx.personYes!.spend(yes.id))) {
        await record("refused");
        return { ok: false, ...refusalWords("agent.yesNoLongerWaitingPressed", AGENT_CONFIRM_WORDS.gone), detail: { code: "person_yes_spent" } };
      }
      const confirmed: ConfirmedInApp | undefined = yes?.decidedBy ? { userId: yes.decidedBy, at: yes.decidedAt ?? new Date().toISOString(), id: yes.id } : undefined;
      // RECORDED BEFORE IT IS WRITTEN (audit, 15 Nov 2026): keyed on the spent confirm token, so one write is one key
      // and a retried record is a no-op. A record that cannot be stored stops the write: nothing is dispatched.
      let approvalRecord: LeadApprovalRecordInput | null = null;
      if (lead && ctx.leadApproved) {
        const approval = readLeadApproval(body);
        if (approval.ok) {
          approvalRecord = {
            kind: lead,
            roleId: seatRoleId,
            path,
            method,
            subject: leadApprovalSubject(lead, path, body, seatRoleId),
            approvedBy: approval.approvedBy,
            approvalNote: approval.approvalNote,
            summary,
            writeKey: echoHash({ token: String(args.confirmToken) }).slice(0, 24),
            ...(confirmed ? { confirmed } : {}),
          };
          try {
            await ctx.leadApproved.recorded(approvalRecord);
          } catch (err) {
            console.error("[agent-mcp] the approval record failed, so the write was not made", err);
            await record("refused");
            return { ok: false, ...refusalWords("agent.recordChangeCouldNotKept", "The record of this change could not be kept, so nothing was written. Try again in a moment."), detail: { code: "record_failed" } };
          }
        }
      }
      // A full-access write the lead-approved record did not already cover is audited with its note, before it is made.
      if (full && !approvalRecord) {
        const approval = readLeadApproval(body);
        try {
          if (!approval.ok || !ctx.fullAccess) throw new Error("no approval to record");
          await ctx.fullAccess.recorded({ method, path, summary: desk ? desk.label : ctx.besideDesk ? DESK_BESIDE : summary, approvedBy: desk || ctx.besideDesk ? DESK_BY : approval.approvedBy, approvalNote: desk || ctx.besideDesk ? DESK_NOTE : approval.approvalNote, ...(recipients ? { recipients } : {}), ...(powerDetail ? { what: powerDetail.sentence } : {}), ...(confirmed ? { confirmed } : {}) });
        } catch (err) {
          console.error("[agent-mcp] the full-access record failed, so the write was not made", err);
          await record("refused");
          return { ok: false, ...refusalWords("agent.recordChangeCouldNotKept", "The record of this change could not be kept, so nothing was written. Try again in a moment."), detail: { code: "record_failed" } };
        }
      }
      // The approval is the connector's record, never the route's input: it is taken out before the route sees the body.
      const a = await ctx.dispatch(method as "POST" | "PUT" | "PATCH" | "DELETE", path, lead || full ? withoutApproval(body) : body ?? {});
      await record(a.status < 300 ? "done" : "refused");
      if (approvalRecord && ctx.leadApproved) await ctx.leadApproved.settled(approvalRecord, a.status < 300 ? "written" : "refused").catch(() => undefined);
      // A power-group write the route made is kept in the organisational memory with the quoted permission (the lead, 1 Dec 2026).
      if (door && powerDetail && a.status < 300 && ctx.fullAccess?.remember) {
        const approval = readLeadApproval(body);
        if (approval.ok) {
          await ctx.fullAccess
            .remember({
              writeKey: echoHash({ token: String(args.confirmToken) }).slice(0, 24),
              what: powerDetail.sentence,
              target: door.kind === "group_create" ? powerDetail.group : door.groupId,
              changed: [door.kind === "group_create" ? "group" : door.kind === "group_words" ? "words" : door.kind === "group_power" ? "capabilities" : "holders"],
              approvedBy: approval.approvedBy,
              approvalNote: approval.approvalNote,
              summary,
              method,
              confirmedInAppAt: confirmed?.at ?? null,
            })
            .catch(() => undefined);
        }
      }
      if (a.status >= 300) return refusal("The admin path refused", a);
      // A write to a path the rule names hands back what the write says of itself: the names of the settings it set
      // (`changed`), and how a send went (`result`). The rest of its answer stays in the app.
      return { ok: true, result: { written: true, echo, answer: refusedForAnAgent(path) ? ownWordsOfAWrite(a.body) : a.body } };
    },
  },
  {
    // The read `admin_request` makes, announced as a read, so a client asks its person nothing before one. It makes no read kept for a person's yes.
    name: "admin_read",
    scope: "admin",
    kind: "read",
    keepsLine: true,
    title: "Read an admin path",
    description:
      "Reads one admin path the village has opened to agents, as the holder, with the holder's own admin checks. It takes GET or HEAD, answers at once, changes nothing and asks no permission. It answers what admin_request answers for the same read, under the same rules: erasure, money, secrets and the agent accounts are never reachable here, and with full access a refusal from the floor lists what stays a person's under stillAPersons. It is the stricter of the two. It reads only a path the village's agent paths list names or a read that ships open: full access alone opens nothing here, with reads open or closed. And a read kept for a person's yes (money, secrets and key state, contact details, sign-in, voice, erasure, a whole export or download, and applicant data until the Anchor opens it) is refused here even on the list, as is a path that writes something when it is read. These refusals point to admin_request. Every read is recorded with its path. Always open to read: GET /api/sessions (each circle's coming meeting, its rhythms by key under comingUp.rows[].rhythms, and the waiting agenda items under library.items) and GET /api/sessions/circles/{circleId}/summary. Any other method is refused: a change goes through admin_request.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string", enum: [...ADMIN_READ_METHODS], description: "GET when left out." },
        path: { type: "string", description: "The admin path, such as /api/admin/member-tasks/access. No query string." },
      },
      required: ["path"],
      additionalProperties: false,
    },
    // The routes this tool may reach are the village's list, as they are for admin_request.
    routes: [],
    async run(args, ctx) {
      // Only the method and the path go on: a body, a summary or a confirmToken sent here is never read.
      const opened = await openAdminCall("admin_read", { method: args.method ?? "GET", path: args.path }, ctx);
      // Every read is answered there and everything else is refused there, so nothing comes back to make.
      return "outcome" in opened ? opened.outcome : { ok: false, error: ADMIN_READ_ONLY, detail: { code: "read_only" } };
    },
  },
  // One yes for several admin writes (the lead, 8 Dec 2026; server/lib/agentMcpBatch.ts): admin_request, gathered.
  adminBatchTool(() => MCP_TOOLS.find((t) => t.name === "admin_request")!),
  ...TIER_B_TOOLS,
  ...INBOX_TOOLS,
  ...PROPOSAL_TOOLS,
  // Consent between meetings: the person's own asks, and their answer after their yes (server/lib/agentMcpConsent.ts).
  ...CONSENT_TOOLS,
  // Moving applications on: the holder's next steps, and an ask their own Yes in the app runs (server/lib/agentMcpMoveOn.ts).
  ...MOVE_ON_TOOLS,
  ...LETTER_TOOLS,
  ...SERA_TOOL_DEFS.map((d): ToolDef => ({
    name: d.name,
    scope: "sera.undoable",
    kind: "write",
    title: d.title,
    description: d.description,
    inputSchema: d.inputSchema,
    routes: [],
    writesAtOnce: true,
    destructive: d.name === "set_board_access",
    async run(args, ctx) {
      if (!ctx.sera) return { ok: false, ...refusalWords("agent.seraSToolsNotOpen", "Sera's tools are not open on this server.") };
      const out = await ctx.sera.run(d.name, args);
      return out.ok ? { ok: true, result: out.result } : { ok: false, error: out.error };
    },
  })),
  {
    name: "undo_sera_action",
    scope: "sera.undoable",
    kind: "write",
    writesAtOnce: true,
    destructive: true,
    title: "Undo one of Sera's actions",
    description: "Puts back one action this agent took, within 30 days, while nobody has touched what it wrote since. Answers why when it cannot.",
    inputSchema: { type: "object", properties: { actionId: { type: "string" } }, required: ["actionId"], additionalProperties: false },
    routes: [],
    async run(args, ctx) {
      if (!ctx.sera) return { ok: false, ...refusalWords("agent.seraSToolsNotOpen", "Sera's tools are not open on this server.") };
      const id = typeof args.actionId === "string" ? args.actionId.slice(0, 64) : "";
      if (!id) return { ok: false, ...refusalWords("agent.nameActionActionid", "Name the action: actionId.") };
      const out = await ctx.sera.undo(id);
      return out.ok ? { ok: true, result: { written: true, undone: true, actionId: id } } : { ok: false, error: out.error };
    },
  },
];

/** The tools a token with these scopes may list and call. */
/**
 * The circle a member named, by id or by name: an exact id first, then a name
 * with case and spacing set aside, then a name with "the" and "circle" set aside.
 * Null when nothing matches or two circles would.
 */
export function matchCircle<C extends { id: string; name: string }>(asked: string, circles: readonly C[]): C | null {
  const byId = circles.find((c) => c.id === asked);
  if (byId) return byId;
  const plain = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();
  const bare = (v: string) => plain(v).replace(/^the /, "").replace(/ circle$/, "");
  for (const key of [plain, bare]) {
    const hits = circles.filter((c) => key(c.name) === key(asked));
    if (hits.length === 1) return hits[0]!;
    if (hits.length > 1) return null;
  }
  return null;
}

/** Whether a token with these scopes may list and call this tool. */
const opensWith = (t: ToolDef, scopes: readonly AgentScope[]): boolean => scopes.includes(t.scope) || (!!t.orScope && scopes.includes(t.orScope));

export function toolsFor(scopes: readonly AgentScope[]): ToolDef[] {
  return MCP_TOOLS.filter((t) => opensWith(t, scopes));
}

/** Whether this JSON-RPC message calls a write tool, for the rate bucket. */
export function callsWriteTool(message: unknown): boolean {
  const m = (message && typeof message === "object" ? message : {}) as Record<string, any>;
  if (m.method !== "tools/call") return false;
  const name = String(m.params?.name ?? "");
  const tool = MCP_TOOLS.find((t) => t.name === name);
  if (!tool || tool.kind !== "write") return false;
  const args = (m.params?.arguments && typeof m.params.arguments === "object" ? m.params.arguments : {}) as Record<string, unknown>;
  return tool.writes ? tool.writes(args) : true;
}

/** Whether a call of this tool leaves the connector's audit line: every write, and a read that keeps its line. */
export function leavesAuditLine(tool: Pick<ToolDef, "kind" | "keepsLine">): boolean {
  return tool.kind === "write" || tool.keepsLine === true;
}

/**
 * How one tool call ended, as the audit line words it. A write: "written", "asked" on its first call, "refused" on a
 * second call that wrote nothing. A read that keeps its line (`admin_read`) never asks anybody, so it is "read" or
 * "refused". A tool's own mark, such as "read (open)", comes first.
 */
export function toolCallOutcome(tool: Pick<ToolDef, "kind" | "writesAtOnce">, outcome: ToolOutcome, args: Record<string, unknown>): string {
  if (outcome.ok && outcome.mark) return outcome.mark;
  if (tool.kind === "read") return outcome.ok ? "read" : "refused";
  const confirming = args.confirmToken !== undefined || !!tool.writesAtOnce;
  const wrote = outcome.ok && (outcome.result as { written?: unknown } | null)?.written === true;
  return wrote ? "written" : confirming ? "refused" : "asked";
}

// ── The protocol ─────────────────────────────────────────────────────────────

export interface McpServerInfo {
  /** The village's own name, from its brand setting. Never written in code. */
  name: string;
  version: string;
}

export interface McpCall {
  scopes: readonly AgentScope[];
  info: McpServerInfo;
  ctx: ToolContext;
  /** Told once per tools/call, after the tool ran, for the audit line. */
  onToolCall?: (tool: ToolDef, outcome: ToolOutcome, args: Record<string, unknown>) => Promise<void> | void;
}

/** One JSON-RPC answer, or null for a notification, which takes no answer. */
export type McpReply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } } | null;

const rpcError = (id: string | number | null, code: number, message: string, data?: unknown): McpReply => ({
  jsonrpc: "2.0",
  id,
  error: data === undefined ? { code, message } : { code, message, data },
});

const INSTRUCTIONS =
  "This connector reads the member's own moon, roles and task board, and presses their own board for them. Every write asks first: call it without confirmToken, show the member what it would do, and call again with the token after their yes. It never sends money or recaps, approves, issues or pays anything. Every result passes a filter on field names: a field named for pay, an amount, a currency, a pay route, a legal name or an address is left out, and an invoice comes as where it stands, its two days and what stands in the way of sending it.";

/** Answer one JSON-RPC message. Never throws: a tool's failure is a result with isError. */
export async function handleMcpMessage(message: unknown, call: McpCall): Promise<McpReply> {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    return rpcError(null, RPC.invalidRequest, "Send one JSON-RPC 2.0 message per request.");
  }
  const m = message as Record<string, any>;
  const isNotification = !("id" in m);
  const id: string | number | null = typeof m.id === "string" || typeof m.id === "number" ? m.id : null;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") {
    return isNotification ? null : rpcError(id, RPC.invalidRequest, "Send a JSON-RPC 2.0 request with a method.");
  }
  if (isNotification) return null;
  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, any>;

  switch (m.method) {
    case "initialize": {
      const asked = String(params.protocolVersion ?? "");
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: call.info.name, version: call.info.version },
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: toolsFor(call.scopes).map((t) => ({
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: { readOnlyHint: t.kind === "read", destructiveHint: t.kind === "write" && !!t.destructive, idempotentHint: t.kind === "read", openWorldHint: false },
          })),
        },
      };
    case "tools/call": {
      const name = String(params.name ?? "");
      const tool = MCP_TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(id, RPC.invalidParams, `There is no tool called ${name.slice(0, 60)}.`);
      if (!opensWith(tool, call.scopes)) {
        return rpcError(id, RPC.invalidParams, `This token was not given the ${tool.scope} scope, so ${tool.name} is closed to it.`);
      }
      const args = (params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {}) as Record<string, unknown>;
      let outcome: ToolOutcome;
      try {
        outcome = await tool.run(args, call.ctx);
      } catch (e) {
        outcome = { ok: false, error: "The tool could not finish. Nothing more was written." };
        console.warn(`[agent-mcp] ${tool.name} threw`, (e as Error)?.message);
      }
      if (call.onToolCall) {
        try {
          await call.onToolCall(tool, outcome, args);
        } catch (e) {
          console.warn("[agent-mcp] could not record the call", (e as Error)?.message);
        }
      }
      const payload = redactToolResult(outcome.ok ? outcome.result : { error: outcome.error, ...(outcome.detail === undefined ? {} : { detail: outcome.detail }) });
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload) }],
          structuredContent: payload && typeof payload === "object" && !Array.isArray(payload) ? payload : { value: payload },
          isError: !outcome.ok,
        },
      };
    }
    default:
      return rpcError(id, RPC.methodNotFound, `This server does not answer ${String(m.method).slice(0, 60)}.`);
  }
}
