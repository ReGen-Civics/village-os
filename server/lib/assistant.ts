/**
 * One assistant engine (S76).
 *
 * Five call sites each grew their own copy of the same eight steps: check for a
 * key, check the per-IP burst limit, check the global daily cap, validate the
 * message list, build a system prompt, POST to Anthropic, dig a JSON object out
 * of the reply, and map a failure onto a status code. They had already drifted
 * in their limits, their fallback sentences and their error shapes, and every
 * new mode copied whichever one was nearest.
 *
 * This file is that shared half. A mode is a row in a table plus a system
 * prompt, so adding one is a decision about what she may see, never ninety
 * lines of plumbing.
 *
 * Two things this fixes beyond the duplication:
 *
 * ONE POOL BECOMES SEVEN BUDGETS. Every path shared a single 600-per-day cap,
 * so a founder in a long setup session could starve the public proposal guide
 * for the rest of the day, and the person it failed for was a stranger trying
 * to offer the village something. Budgets are per mode and the public surface
 * keeps its own.
 *
 * THE BORROWED KEY (Rye, 2026-08-03). A village runs on its own Anthropic key.
 * Until it has one, a deployment MAY fall back to a platform key, and that
 * fallback is an env var set at provisioning, never an admin toggle: a screen
 * that lets a deployment start spending someone else's money is a screen that
 * eventually does. Borrowed usage carries its own smaller allowance so a demo
 * fork cannot spend a production village's headroom.
 */

import { fenceForPrompt, toolNameToKey } from "./villageReaders";
import { providerFor, type ProviderId, type ToolResult, type WireMessage } from "./assistantProviders";
import { guardedFetchJson } from "./toolcheck";
import { PLATFORM_CALLS, notePlatformCall, type PlatformCallOutcome } from "./integrations";
import { seraGuideQuestion, type SeraAsk } from "./seraGuideQuestion";
import { numberVar } from "./variables";
import { refusalWords } from "./refuse";

export type AssistantMode =
  | "proposal"
  | "concierge"
  | "member"
  | "launch"
  | "organize"
  | "studio"
  | "synthesize"
  | "journal"
  | "roleGuide"
  | "card"
  | "adminHelper"
  | "fieldHelp"
  | "powerHelp"
  | "translate"
  | "find"
  | "fixIntake"
  | "fixJudge";

export interface ModeSpec {
  audience: "public" | "member" | "admin";
  /** Calls per day for THIS mode. The sum is the deployment's real ceiling. */
  dailyBudget: number;
  /** Reply cap. A mode that drafts needs more room than one that asks. */
  maxTokens: number;
  /** How many reader calls one turn may make before she must answer. */
  toolCalls: number;
  /**
   * ONE PERSON'S ASKS AN HOUR, for a mode whose audience is "admin" (27 Nov
   * 2026). An admin mode's day belongs to a few named people, and until now
   * only the helper counted each of them: every other admin mode had a day
   * and the network's burst guard, so one signed-in admin on a script, or on
   * a changing network, could spend a mode's whole day in minutes. Counted
   * once per ask in `callAssistant`, beside the burst guard, on the user id
   * the route passes. Each number is one a person working normally never
   * meets: the helper's is the sixty it always had, and the others sit at or
   * under the network guard's thirty. A mode for members or the public has
   * none: its share of the day is `userDaySlice`.
   */
  personPerHour?: number;
}

/**
 * The public surface gets the largest budget on purpose: it is the one a
 * stranger meets, and the one whose failure costs the village something it
 * cannot see. Admin modes are used by a handful of named people who can be
 * told why they ran out.
 */
export const ASSISTANT_MODES: Record<AssistantMode, ModeSpec> = {
  proposal: { audience: "public", dailyBudget: 250, maxTokens: 800, toolCalls: 0 },
  concierge: { audience: "member", dailyBudget: 100, maxTokens: 400, toolCalls: 0 },
  member: { audience: "member", dailyBudget: 100, maxTokens: 700, toolCalls: 2 },
  launch: { audience: "admin", dailyBudget: 50, maxTokens: 700, toolCalls: 0, personPerHour: 30 },
  organize: { audience: "admin", dailyBudget: 50, maxTokens: 800, toolCalls: 2, personPerHour: 30 },
  studio: { audience: "admin", dailyBudget: 150, maxTokens: 1600, toolCalls: 4, personPerHour: 40 },
  // Its two call sites (the synthesis route and its batch) post upstream themselves and never reach
  // `callAssistant`, so this number waits for the day they do.
  synthesize: { audience: "admin", dailyBudget: 25, maxTokens: 2000, toolCalls: 0, personPerHour: 10 },
  // The journal's guide and its feedback shaping (server/routes/journal.ts).
  // Its own bucket, so an evening of journalling cannot spend the concierge's
  // day. No tools: the member's own data arrives prefetched and fenced, and
  // the guide has nothing else to reach for.
  journal: { audience: "member", dailyBudget: 150, maxTokens: 700, toolCalls: 0 },
  // The role proposal guide (server/routes/roleGuide.ts). It writes back a
  // whole role card, so it needs the room a draft does. No tools: the member's
  // proposal, their circle's charter and the season goals arrive prefetched.
  roleGuide: { audience: "member", dailyBudget: 150, maxTokens: 2400, toolCalls: 0 },
  // A live session's card (server/lib/sessionCard.ts): the guide weaves a reading
  // from facts the card already computed. Its own bucket, so a room pulling
  // card after card cannot spend the journal's day. No tools: the facts arrive
  // prefetched, and a card that cannot be woven is served plain.
  card: { audience: "member", dailyBudget: 120, maxTokens: 1400, toolCalls: 0 },
  // The Admin helper (server/routes/adminHelper.ts): the village's guide in a
  // panel beside Admin, answering "how do I" and proposing one dial change at
  // a time for the admin to apply. Three reader calls a turn: find the page or
  // setting, then the org chart or the open requests if the question needs
  // them. She writes nothing herself; the admin's Apply goes through the dial's own
  // route, and since Rye's word of 11 Dec 2026 an act she prepares on an
  // application (a letter, a move, a note) runs only on the admin's Approve,
  // through the Gate route the page uses (shared/guideActs.ts). Room for a few
  // drafted letters in one answer ("approve all 4").
  adminHelper: { audience: "admin", dailyBudget: 120, maxTokens: 3000, toolCalls: 3, personPerHour: 60 },
  // "Talk it out" beside a long text box (server/routes/fieldGuide.ts): a
  // member talks a field through with their own guide and gets a draft in
  // their voice. Its own bucket, so drafting a profile never spends the
  // journal's day. No tools: it sees only the box and the conversation.
  fieldHelp: { audience: "member", dailyBudget: 200, maxTokens: 1200, toolCalls: 0 },
  // "Want more to do here?" on the Fire (server/routes/powerGuide.ts): a member says what they want to do and the guide
  // names the powers or roles that fit, from the member's own catalogue. No tools: she never grants anything.
  powerHelp: { audience: "member", dailyBudget: 150, maxTokens: 900, toolCalls: 0 },
  // Machine drafts of the village's own words in another language
  // (server/routes/contentTranslations.ts). Off unless the server says so
  // (CONTENT_MACHINE_DRAFTS=on); a holder of the power asks, a page at a time.
  // No tools: the English arrives in the message.
  translate: { audience: "admin", dailyBudget: 60, maxTokens: 4000, toolCalls: 0, personPerHour: 30 },
  // Find anything's guide (server/routes/search.ts): when a search finds little, the guide names one to three
  // places from the reader's own list. Public, because a visitor is the one most often lost; strangers draw on the
  // anonymous slices of this day. No tools: the list arrives in the prompt, and nothing else does.
  find: { audience: "public", dailyBudget: 200, maxTokens: 500, toolCalls: 0 },
  // The fix desk's guide (server/routes/fixDeskIntake.ts): a signed-in person's words about a fault or a wish, read
  // back as a kind, a title, two or three sentences and at most two questions. Its own bucket, so a run of reports
  // never spends the journal's day. No tools: the words and the page's path arrive fenced in the message.
  fixIntake: { audience: "member", dailyBudget: 150, maxTokens: 600, toolCalls: 0 },
  // The fix desk's judge (server/lib/fixDeskJudge.ts, the fix-desk-judge job): one waiting report at a time, sorted
  // into a lane with a reason and a work order for the desk. A job asks it, with no person, so its whole day is
  // its own and a spent day only means reports wait for a person. No tools: the report arrives fenced.
  fixJudge: { audience: "admin", dailyBudget: 100, maxTokens: 1200, toolCalls: 0, personPerHour: 20 },
};

/**
 * What an admin mode with no number of its own gets: the network guard's
 * ceiling. No mode ships without one (the engine's test holds that), so this
 * only answers for a row added later and forgotten.
 */
export const ADMIN_PERSON_PER_HOUR = 30;

/** One person's asks an hour on this mode, or null for a mode that is not an admin's. */
export function personPerHour(spec: ModeSpec): number | null {
  return spec.audience === "admin" ? Math.max(0, spec.personPerHour ?? ADMIN_PERSON_PER_HOUR) : null;
}

/** Conversation limits, shared so no mode can quietly widen them. */
export const MAX_TURNS = 40;
// The one number, shared with the box a person types in (shared/assistantLimits.ts), so the two never disagree.
export { MAX_MESSAGE_CHARS } from "../../shared/assistantLimits";
import { MAX_MESSAGE_CHARS } from "../../shared/assistantLimits";

/**
 * The burst guard's ceiling per hour, for a caller that names no other. Keyed
 * on the network by default; see `AssistantRequest.burstKey`.
 */
export const ASSIST_BURST_PER_HOUR = 30;

/**
 * ONE ACCOUNT'S SHARE OF A SHARED DAY (security audit, 15 Nov 2026). A
 * member-facing mode's day budget is the whole village's, so one free account
 * asking all day could spend it for everybody. Each signed-in caller of a
 * non-admin mode on the village or platform key also counts on a slice of
 * their own, a share of the mode's day, checked before the shared bucket so
 * a refused slice spends none of it. Admin modes are used by a few named
 * people and keep the whole day; a member's own key pays its own allowance.
 *
 * The share and its floor are village dials (`assistant.account_day_share_percent`,
 * `assistant.account_day_share_floor`; defaults 25 and 5). Caps fail closed:
 * a share of 0 gives a signed-in account no calls on the shared key at all,
 * whatever the floor says, and a floor of 0 is no floor.
 */
export const USER_DAY_SHARE_PERCENT_DIAL = "assistant.account_day_share_percent";
export const USER_DAY_SHARE_FLOOR_DIAL = "assistant.account_day_share_floor";
export function userDaySlice(spec: ModeSpec): number {
  const percent = Math.max(0, numberVar(USER_DAY_SHARE_PERCENT_DIAL));
  if (percent === 0) return 0;
  const floor = Math.max(0, numberVar(USER_DAY_SHARE_FLOOR_DIAL));
  return Math.min(spec.dailyBudget, Math.max(floor, Math.ceil((spec.dailyBudget * percent) / 100)));
}

/**
 * The words when the limiter itself cannot be read. Every bucket in this file
 * guards money spent upstream, so a count that could not be taken refuses the
 * call (fails CLOSED), where the rest of the platform's limits fail open.
 */
export const LIMITS_UNREADABLE = "The guide cannot check its limits right now. Try again shortly.";
export const SHARE_SPENT = "You have used your share of the guide for today. It rests until tomorrow.";

/**
 * CALLERS WITH NO ACCOUNT HAVE A DAY OF THEIR OWN (security audit, 15 Nov
 * 2026). The public `proposal` mode's day is 250 calls, and every stranger on
 * the visitor guide and the application's voice drafts drew on all of it, so
 * a few addresses could spend the day a signed-in applicant or member then
 * found empty. Together, callers with no account may spend this much of the
 * mode's day, and one address (an IPv6 /64 counts as one) this much of that.
 *
 * Both are village dials (`assistant.anonymous_day_calls`, default 150, and
 * `assistant.anonymous_address_day_calls`, default 40). Caps fail closed: 0
 * means no calls for callers with no account. Only the public `proposal`
 * mode takes strangers; any other mode a stranger reached would get the same
 * dials, never more than its own day.
 */
export const ANON_DAY_DIAL = "assistant.anonymous_day_calls";
export const ANON_ADDRESS_DAY_DIAL = "assistant.anonymous_address_day_calls";

/** The day slices for a caller with no account on `mode`: their own address (`ipBucket` from shared/openProposals, so a /64 is one), then the strangers' pool. */
export function anonymousDaySlices(mode: AssistantMode, address: string): Array<{ key: string; max: number }> {
  const pool = Math.min(ASSISTANT_MODES[mode].dailyBudget, Math.max(0, numberVar(ANON_DAY_DIAL)));
  return [
    { key: `address:${address}`, max: Math.min(pool, Math.max(0, numberVar(ANON_ADDRESS_DAY_DIAL))) },
    { key: "anonymous", max: pool },
  ];
}

/**
 * One place for the model id, which was pasted into five call sites and would
 * have drifted the first time anyone changed one of them. Per-mode overrides
 * belong in ASSISTANT_MODES when someone picks them against the current
 * lineup: drafting a role description from a brief and collecting proposal
 * fields are different jobs and should not be forced onto one tier forever.
 */
export const DEFAULT_ASSISTANT_MODEL = "claude-haiku-4-5-20251001";

/**
 * The Admin helper's model (2026-11-09): it reads the whole Admin map and
 * proposes changes an admin will apply, so it runs on the stronger tier. Kept
 * here beside the default, the one place model ids live.
 */
export const ADMIN_HELPER_MODEL = "claude-sonnet-5-5";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * What one answer cost upstream.
 *
 * All four fields, never a subset. `inputTokens` is the UNCACHED remainder
 * only, so a caller that sums it alone under-reports the moment anyone turns
 * prompt caching on, and the under-report looks exactly like a saving.
 */
export interface AssistantUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
}

/** One tool as the wire wants it. Readers take no arguments, so the schema is empty. */
export interface AssistantTool {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown> };
}

/**
 * The wire's message shape (`WireMessage`, in assistantProviders.ts) is NOT
 * `ChatMessage`. A tool turn carries content blocks, and `sanitizeMessages`
 * filters on `typeof m.content === "string"`, so feeding these back through the
 * validator would silently drop every one of them. Internal on purpose: the
 * loop builds it from sanitized ChatMessages and nothing outside constructs one.
 */

// ── Injected deps, so this file needs none of the server's globals ───────────

export interface AssistantDeps {
  /** The village's OWN key, from the secrets store. Empty when unset. */
  villageKey(): string;
  /** True when this bucket has already had `max` hits inside the window. */
  rateLimited(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /**
   * The limiter's full answer, `unavailable` included. When wired, every
   * bucket here reads it and refuses on `unavailable` (fail closed: these
   * buckets guard spend). Absent, `rateLimited` is read as before.
   */
  limitState?(bucket: string, max: number, windowMs: number): Promise<"under" | "over" | "unavailable">;
  /** Injected for tests. Defaults to global fetch against the Anthropic endpoint. */
  fetchImpl?: typeof fetch;
  /**
   * The SSRF-guarded POST for a MEMBER-typed endpoint (round 4, lane L6). An
   * OpenAI-compatible base URL is a URL a member typed, so it is dialled the
   * way every other admin- or member-entered host is: range-checked, pinned
   * to the vetted address, redirects re-checked per hop, body capped. Defaults
   * to `guardedFetchJson`; injected for tests, which run no network.
   */
  guardedPostJson?(url: string, body: unknown, headers: Record<string, string>): Promise<any>;
}

let deps: AssistantDeps = {
  villageKey: () => "",
  rateLimited: async () => false,
};

/** One spend bucket: the limiter's answer, with a boolean-only limiter read as it always was. */
async function spendGate(bucket: string, max: number, windowMs: number): Promise<"under" | "over" | "unavailable"> {
  if (deps.limitState) return deps.limitState(bucket, max, windowMs);
  return (await deps.rateLimited(bucket, max, windowMs)) ? "over" : "under";
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function wireAssistant(d: AssistantDeps): void {
  deps = d;
}

// ── The key ──────────────────────────────────────────────────────────────────

/**
 * `member` (round 4, lane L6): the person asking brought their own key. It is
 * resolved per request from `AssistantRequest.memberKey`, never from the deps,
 * because it belongs to one member and a module-level dep would make one
 * member's key everybody's.
 */
/** `sera`: the org memory service's agent answered (server/lib/seraGuideCall.ts), no Anthropic key spent. */
export type KeySource = "village" | "platform" | "member" | "sera";

export interface ResolvedKey {
  key: string;
  /** A key is never Sera's: she answers through the connection, not a key. */
  source: Exclude<KeySource, "sera">;
}

/** A member's own key, already decrypted by memberSecrets on its way here. */
export interface MemberKey {
  provider: ProviderId;
  key: string;
  baseUrl?: string | null;
  /** The member's own model name for an OpenAI-compatible endpoint. */
  model?: string | null;
}

/** How many calls a day one member's own key may make through this server. */
export const MEMBER_KEY_DAILY_CAP = 200;

/**
 * The village's own key always wins, with no admin action and no restart: the
 * moment a founder saves theirs, borrowing stops.
 *
 * The platform key is read from the environment at call time and is never
 * written to app_config, never returned by the secrets route (not even masked,
 * since it is not the village's secret to see), and never present in /health,
 * the platform handshake, or the launch checklist.
 */
export function resolveKey(env: NodeJS.ProcessEnv = process.env, memberKey?: MemberKey | null): ResolvedKey | null {
  // A member's own key wins over both. It is their money and their provider.
  const mine = (memberKey?.key ?? "").trim();
  if (mine) return { key: mine, source: "member" };
  const own = (deps.villageKey() ?? "").trim();
  if (own) return { key: own, source: "village" };
  const platform = (env.PLATFORM_ASSISTANT_KEY ?? "").trim();
  if (platform) return { key: platform, source: "platform" };
  return null;
}

/**
 * Borrowed usage has its own, smaller allowance.
 *
 * ABSENT and ZERO are different answers and must not be conflated: `Number("")`
 * is 0, so reading the unset variable as a number made "nobody configured an
 * allowance" mean "allow nothing", and borrowing would have looked broken with
 * no message explaining why. Absent means the default; an explicit 0 still
 * means zero, the way every other cap in this platform fails closed.
 */
export function platformDailyCap(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PLATFORM_ASSISTANT_DAILY_CAP;
  if (raw === undefined || String(raw).trim() === "") return 100;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 100;
}

// ── Validation ───────────────────────────────────────────────────────────────

export type Sanitized = { ok: true; messages: ChatMessage[] } | { ok: false; error: string };

/**
 * One validator for every mode. Roles other than user and assistant are
 * dropped, each message is capped, the conversation is bounded, and the last
 * message must be from the person: a request that ends on an assistant turn is
 * either a bug or someone trying to put words in her mouth.
 */
export function sanitizeMessages(incoming: unknown): Sanitized {
  if (!Array.isArray(incoming)) return { ok: false, ...refusalWords("assistant.messagesRequired", "messages required") };
  if (incoming.length > MAX_TURNS) return { ok: false, ...refusalWords("assistant.conversationTooLong", "conversation too long") };
  const messages = incoming
    .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
    .map((m: any) => ({ role: m.role as "user" | "assistant", content: String(m.content).slice(0, MAX_MESSAGE_CHARS) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return { ok: false, ...refusalWords("assistant.lastMessageMustUser", "last message must be from the user") };
  }
  return { ok: true, messages };
}

/**
 * Dig the JSON object out of a reply.
 *
 * Every mode instructs the model to answer with one JSON object and every mode
 * had its own brace-slicing copy. A model that wraps the object in prose, or
 * fences it, still has its answer read; a model that returns nothing usable
 * falls back to the caller's sentence instead of showing a member a stack.
 */
export function parseJsonReply<T = any>(text: string, fallback: T): T {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return fallback;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  try {
    return JSON.parse(start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed) as T;
  } catch {
    return fallback;
  }
}

/** A reply the provider stopped because it ran out of room, on either wire. */
function cutOff(stopReason: string | null | undefined): boolean {
  return stopReason === "max_tokens" || stopReason === "length";
}

/**
 * The named string fields of a reply that was asked to be one JSON object,
 * read so that a member never sees raw model output. Null when nothing could
 * be read, and the caller then serves its own sentence.
 *
 * `parseJsonReply` alone was not enough for a caller that shows the words: on
 * a failed parse the callers served `call.text` as it came, so a reply cut off
 * at the token cap, or valid JSON followed by prose holding a stray brace,
 * reached the page as `{"reply": "I hear how much...`. Three readings, in
 * order:
 *
 *   1. The whole object parses: each field is its string, or "" when the
 *      model left it out or gave it another type.
 *   2. It does not: each field is recovered from a COMPLETE JSON string in
 *      the text, closing quote and all, and unescaped. A string the cut-off
 *      ended inside is never served, because half a sentence is a fragment.
 *   3. Nothing was recovered, and `proseField` is named: plain prose with no
 *      brace and no fence, which the provider ended on its own, is the
 *      model's whole answer in its own words and goes in that field.
 *
 * Anything else is unreadable, and the answer is null.
 */
export function readReplyFields<K extends string>(
  text: string,
  fields: readonly K[],
  opts: { stopReason?: string | null; proseField?: K } = {},
): Record<K, string> | null {
  const raw = String(text ?? "");
  const empty = () => Object.fromEntries(fields.map((f) => [f, ""])) as Record<K, string>;

  const parsed = parseJsonReply<unknown>(raw, null);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const out = empty();
    for (const f of fields) {
      const v = (parsed as Record<string, unknown>)[f];
      if (typeof v === "string") out[f] = v;
    }
    return out;
  }

  const salvaged = empty();
  let found = false;
  for (const f of fields) {
    const escaped = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`"${escaped}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(raw);
    if (!m) continue;
    // A raw newline inside a string is invalid JSON and a common slip, so
    // control characters are escaped before the string is read.
    const body = m[1].replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    try {
      salvaged[f] = JSON.parse(`"${body}"`) as string;
      found = true;
    } catch {
      // A malformed escape is not the model's words either.
    }
  }
  if (found) return salvaged;

  const prose = raw.trim();
  if (opts.proseField && prose && !/[{}]|```/.test(prose) && !cutOff(opts.stopReason)) {
    const out = empty();
    out[opts.proseField] = prose;
    return out;
  }
  return null;
}

// ── The call ─────────────────────────────────────────────────────────────────

export interface AssistantRequest {
  mode: AssistantMode;
  system: string;
  messages: ChatMessage[];
  /** Per-call override. Defaults to the mode's cap. */
  maxTokens?: number;
  model: string;
  /** For the per-IP burst guard. */
  clientIp: string;
  /**
   * The burst guard's bucket, for a caller that knows a better one than the
   * network. Absent, it is `assist:<clientIp>`, which is right for a stranger
   * and every existing caller. A signed-in member surface passes a key of its
   * own per member, because a whole team often shares one house router, and
   * one member's long evening on a network-wide bucket throttled every other
   * member behind it.
   */
  burstKey?: string;
  /** That bucket's ceiling per hour. Absent, ASSIST_BURST_PER_HOUR. */
  burstPerHour?: number;
  /**
   * Smaller day ceilings inside the mode's shared day, checked before it on
   * each upstream call, each counted on `assistant-day:<mode>:slice:<key>`.
   * The public surfaces name one for every caller with no account, so
   * strangers together cannot spend what signed-in people use. Not read on a
   * member's own key, which never touches the shared day.
   */
  daySlices?: Array<{ key: string; max: number }>;
  /**
   * Who is asking, for the usage row. Null on the public surfaces.
   * `user_id` cannot be backfilled once rows exist, so it goes in from the
   * first row even though nothing enforces a per-user ceiling yet.
   */
  userId?: string | null;
  /**
   * The tools this VIEWER may call, already filtered by the reader catalog.
   * On the request and not on the deps: the reader ctx is per-viewer, and a
   * module-level dep would make one caller's catalog everybody's.
   */
  tools?: AssistantTool[];
  /** Runs one tool by its WIRE name and hands back the reader's own result. */
  runTool?(name: string): Promise<{ ok: true; key: string; data: unknown } | { ok: false; error: string }>;
  /**
   * Reader results the CALLER already read, for the question it already knows
   * they answer (Lane K1).
   *
   * The tool loop costs two POSTs to use a reader: one that comes back asking
   * for it, and one that reads the result. When the caller can tell which
   * reader a question wants before asking, the first POST buys nothing except
   * the model's agreement. Filling this skips it.
   *
   * Present and non-empty turns tools OFF for this request. That is the whole
   * point and it is not a suggestion to the model: a request that both carries
   * the data and offers the tools can still spend a round trip asking for what
   * it was already given. One POST, and `iterations` says 1 honestly.
   *
   * The data is fenced with `fenceForPrompt`, the same fence the loop puts
   * around a tool result, because it is the same member-written text arriving
   * by a shorter road. Audience gating is NOT relaxed here and is not this
   * file's job: the caller reads through `callReader`, which refuses a reader
   * the viewer may not see, exactly as it does for the loop.
   */
  prefetch?: { key: string; data: unknown }[];
  /**
   * The asker's own key (round 4, lane L6). Wins over the village and platform
   * keys, skips the mode's day bucket and the platform cap, and pays its own
   * `assistant-member-day:${userId}` allowance instead. The per-IP burst guard
   * still runs first: it is about a caller, not about whose money is spent.
   */
  memberKey?: MemberKey | null;
  /**
   * SERA ANSWERS INSTEAD (2026-11-09). Present when the person asking chose
   * Sera as their guide and the village's connection can answer
   * (`seraGuideAsk`). The burst guard and the mode's day budget still run;
   * then one `ask_sera` question carries `system`, the `prefetch` and the
   * conversation, and its words come back as `text` for the caller's own
   * parser. There is no tool loop on this road, so a caller that wants a
   * reader read puts it in `prefetch`.
   */
  sera?: SeraAsk | null;
  /**
   * ONE DEADLINE FOR THE WHOLE ANSWER (2026-12-07, Scarlet's "That did not
   * send."). A route a member waits on sits behind a gateway that answers
   * with its own non-JSON page when the app is slow, and a member mode can
   * make up to three provider calls in a row, none of them bounded. Set,
   * every provider call shares this budget in milliseconds, and running out
   * answers 502 assistant-error as JSON before the gateway does. Absent,
   * nothing changes for any existing caller.
   */
  deadlineMs?: number;
}

/**
 * What a REFUSED answer already cost (Lane Q).
 *
 * A tool loop that exhausts the day budget on its second iteration refuses
 * with 503 and no text, which is the honest end of that turn. The first
 * iteration still happened: real tokens were bought upstream and the reply is
 * in the wire history. The usage writer used to be reachable only through the
 * ok-guard at each call site, so that spend was recorded NOWHERE, and the only
 * measurement anyone has of what the assistant costs quietly under-counted
 * exactly the conversations that ran long enough to be expensive.
 *
 * Present only when at least one upstream call completed. A refusal before the
 * first POST (unknown mode, burst limit, no key, budget already spent at i=0)
 * carries nothing, because nothing was bought.
 */
export interface AssistantSpend {
  /** Summed across the iterations that COMPLETED before the refusal. */
  usage: AssistantUsage;
  /** Upstream POSTs that completed. Always >= 1 when this is present. */
  iterations: number;
  keySource: KeySource;
  stopReason: string | null;
}

export type AssistantResult =
  | {
      ok: true;
      text: string;
      keySource: KeySource;
      /** Summed across every iteration, so one answer reports one cost. */
      usage: AssistantUsage;
      stopReason: string | null;
      /** Upstream POSTs behind this answer. */
      iterations: number;
      /** Reader keys actually called, in order, for the transparency line. */
      toolsUsed: string[];
    }
  | {
      ok: false;
      status: number;
      error: string;
      spent?: AssistantSpend;
      /**
       * Set when the refusal is the mode's whole day spent, so a caller can say "today" where it would otherwise
       * say "not now" (Find anything, server/routes/search.ts). Additive: the status and the error are unchanged.
       * Set on the village and platform keys' road; the Sera road keeps its answer as it was.
       */
      reason?: "day";
    };

/**
 * The endpoint and the reply shape live in `assistantProviders.ts` now (round
 * 4, lane L6): `anthropicUrl` still honours ANTHROPIC_BASE_URL exactly as it
 * did here, and the OpenAI-compatible adapter sits beside it.
 */

/**
 * The caller's system prompt with the reader results appended (Lane K1).
 *
 * The system prompt and not a message, for two reasons. The organize route
 * already fences its call syntheses into the system prompt, so this is the
 * road that exists. And the alternative breaks something: `sanitizeMessages`
 * guarantees the conversation ends on the person's own turn, and slipping a
 * data turn in before it either breaks that guarantee or edits words the
 * person wrote.
 *
 * The instruction sentence matters. Without it a model handed data it did not
 * ask for tends to acknowledge the data instead of answering from it.
 */
function withPrefetched(system: string, prefetched: { key: string; data: unknown }[]): string {
  return [
    system,
    "",
    "THE VILLAGE DATA FOR THIS QUESTION, read from the database before this message.",
    "You did not have to ask for it and there is nothing further to request. Answer from it.",
    ...prefetched.map((p) => fenceForPrompt(p.key, p.data)),
  ].join("\n");
}

/**
 * The record each answer keeps, read by the launch journey's `assistant-key`
 * row (server/lib/launchProofs.ts): one answer from the guide is what proves
 * its key works. A member's own key keeps none. It is theirs, and it says
 * nothing about the village's.
 */
async function noteReply(source: KeySource, outcome: PlatformCallOutcome): Promise<void> {
  if (source === "village") await notePlatformCall(PLATFORM_CALLS.guideReply, outcome);
  else if (source === "platform") await notePlatformCall(PLATFORM_CALLS.guideReplyBorrowed, outcome);
}

/**
 * Every guard, then the call, then as many tool turns as the mode allows.
 *
 * The per-IP burst limit runs first and ONCE, because it is a guard about a
 * caller and not about spend: an admin surface where every founder shares one
 * office IP would otherwise throttle the village for its own use. A caller
 * that names a `burstKey` is counted on that bucket in place of its network.
 * An admin mode then counts the PERSON, once, on `assistant-person:<mode>:<user
 * id>` at the mode's `personPerHour`, for every route that passes a user id.
 *
 * The day budget and the borrowed-key ceiling moved INSIDE the loop, one of
 * each immediately before each POST. `overLimit` counts and inserts in the
 * same call, so leaving a copy outside would charge the bucket twice for one
 * answer. The consequence is deliberate and has to be said out loud: a
 * `dailyBudget` of 50 is 50 upstream calls, which is roughly 25 tool-using
 * conversations, and the number a single biller is billed against stays
 * honest.
 *
 * The iteration ceiling is a LOCAL INTEGER and not a bucket. `overLimit`
 * catches its own database errors and returns false, so a loop that asked the
 * rate limiter where to stop would be unbounded for as long as MySQL hiccups.
 *
 * EVERY BUCKET HERE FAILS CLOSED (security audit, 15 Nov 2026). With
 * `limitState` wired, a limiter that cannot be read refuses the call with
 * LIMITS_UNREADABLE, because each bucket stands between a caller and money
 * spent upstream. `overLimit` elsewhere still fails open for its own callers.
 */
export async function callAssistant(req: AssistantRequest): Promise<AssistantResult> {
  const spec = ASSISTANT_MODES[req.mode];
  if (!spec) return { ok: false, status: 400, error: `unknown assistant mode: ${String(req.mode)}` };

  const burstKey = req.burstKey || `assist:${req.clientIp}`;
  const burst = await spendGate(burstKey, req.burstPerHour ?? ASSIST_BURST_PER_HOUR, 60 * 60 * 1000);
  if (burst === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE) };
  if (burst === "over") return { ok: false, status: 429, ...refusalWords("common.slowDownMomentThenKeep", "Slow down a moment, then keep going.") };

  // One person's hour on an admin mode (`ModeSpec.personPerHour`), counted once
  // per ask like the burst guard and refused in its words. Before the Sera
  // road, so whoever answers, one person cannot spend the mode's day alone.
  const hourly = personPerHour(spec);
  if (hourly !== null && req.userId) {
    const person = await spendGate(`assistant-person:${req.mode}:${req.userId}`, hourly, 60 * 60 * 1000);
    if (person === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE) };
    if (person === "over") return { ok: false, status: 429, ...refusalWords("common.slowDownMomentThenKeep", "Slow down a moment, then keep going.") };
  }

  if (req.sera) return callSeraRoad(req, spec, req.sera);

  const resolved = resolveKey(process.env, req.memberKey);
  if (!resolved) return { ok: false, status: 503, error: "assistant-unavailable" };
  // Which wire to speak. Only a member's key can name a provider; the village
  // and platform keys are Anthropic keys and always were.
  const providerId: ProviderId = resolved.source === "member" ? (req.memberKey?.provider ?? "anthropic") : "anthropic";
  const provider = providerFor(providerId);
  const baseUrl = resolved.source === "member" ? req.memberKey?.baseUrl ?? null : null;
  // A member's own OpenAI-compatible endpoint needs the member's own model
  // name; the platform's Anthropic model id means nothing to it.
  const model = resolved.source === "member" && providerId === "openai_compatible"
    ? String(req.memberKey?.model ?? "").trim() || req.model
    : req.model;

  // LANE K1: prefetched data replaces the tools rather than joining them. A
  // request carrying both can still spend a POST asking for what it holds.
  const prefetched = req.prefetch ?? [];
  const useTools = prefetched.length === 0 && Boolean(req.tools?.length) && spec.toolCalls > 0;
  const system = prefetched.length > 0 ? withPrefetched(req.system, prefetched) : req.system;
  const wire: WireMessage[] = req.messages.map((m) => ({ role: m.role, content: m.content }));
  const usage: AssistantUsage = {
    inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0,
  };
  // The loop pushes a key when it CALLS a reader. A prefetched key was read
  // before this function ran, so it is seeded here and the transparency line
  // shows the same thing on both roads.
  const toolsUsed: string[] = prefetched.map((p) => p.key);
  let iterations = 0;
  let stopReason: string | null = null;
  let text = "";

  const doFetch = deps.fetchImpl ?? fetch;
  const deadline = req.deadlineMs && req.deadlineMs > 0 ? AbortSignal.timeout(req.deadlineMs) : undefined;

  // LANE Q: what a refusal from here on has already bought. Spreads to nothing
  // before the first completed POST, so every existing refusal shape is byte
  // for byte what it was.
  const spent = (): { spent?: AssistantSpend } =>
    iterations > 0 ? { spent: { usage, iterations, keySource: resolved.source, stopReason } } : {};

  for (let i = 0; i <= spec.toolCalls; i++) {
    if (deadline?.aborted) {
      console.error(`[assistant:${req.mode}] ran past its ${req.deadlineMs}ms deadline after ${iterations} call(s)`);
      return { ok: false, status: 502, error: "assistant-error", ...spent() };
    }
    const today = new Date().toISOString().slice(0, 10);
    if (resolved.source === "member") {
      // LANE L6: a member's own key spends the member's own money, so it
      // neither charges the mode's day bucket nor meets the platform cap. It
      // has its own allowance because this server is still the one making
      // the calls, and a runaway loop is a runaway loop whoever is billed.
      const mine = await spendGate(`assistant-member-day:${req.userId ?? "anon"}:${today}`, MEMBER_KEY_DAILY_CAP, DAY_MS);
      if (mine === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE), ...spent() };
      if (mine === "over") return { ok: false, status: 503, error: "assistant-unavailable", ...spent() };
    } else {
      // The caller's own slices of the shared day come first, so a caller
      // refused on theirs spends none of the village's.
      const slices = [...(req.daySlices ?? [])];
      if (req.userId && spec.audience !== "admin") slices.push({ key: `user:${req.userId}`, max: userDaySlice(spec) });
      for (const slice of slices) {
        const got = await spendGate(`assistant-day:${req.mode}:slice:${slice.key}:${today}`, slice.max, DAY_MS);
        if (got === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE), ...spent() };
        if (got === "over") return { ok: false, status: 429, ...refusalWords("assistant.usedShareGuideTodayRests", SHARE_SPENT), ...spent() };
      }
      const day = await spendGate(`assistant-day:${req.mode}:${today}`, spec.dailyBudget, DAY_MS);
      if (day === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE), ...spent() };
      if (day === "over") {
        // Mid-loop this is not a partial answer, it is no answer: the last reply
        // was a tool request and carries no text. Refusing is the honest end.
        // Serving what we have would hand a caller their own fallback sentence
        // at HTTP 200 with nothing in the log.
        if (i > 0) console.warn(`[assistant:${req.mode}] day budget ran out mid-loop after ${iterations} call(s)`);
        return { ok: false, status: 503, error: "assistant-unavailable", reason: "day", ...spent() };
      }
      // A borrowed key spends someone else's allowance, so it carries a second,
      // smaller ceiling on top of the mode's own.
      if (resolved.source === "platform") {
        const cap = platformDailyCap();
        if (cap === 0) return { ok: false, status: 503, error: "assistant-unavailable", ...spent() };
        const borrowed = await spendGate(`assistant-platform-day:${today}`, cap, DAY_MS);
        if (borrowed === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE), ...spent() };
        if (borrowed === "over") return { ok: false, status: 503, error: "assistant-unavailable", ...spent() };
      }
    }

    const request = provider.request({
      key: resolved.key,
      baseUrl,
      model,
      maxTokens: req.maxTokens ?? spec.maxTokens,
      system,
      messages: wire,
      tools: useTools ? req.tools : undefined,
      toolChoice: useTools ? (i === spec.toolCalls ? "none" : "auto") : undefined,
    });

    let data: any;
    try {
      if (providerId === "openai_compatible") {
        // A member-typed host goes through the pinned, range-checked dialer,
        // never bare fetch: bare fetch follows redirects into private ranges.
        const post = deps.guardedPostJson
          ?? ((url: string, body: unknown, headers: Record<string, string>) =>
            guardedFetchJson(url, 60_000, { method: "POST", body, headers }));
        data = await post(request.url, request.body, request.headers);
      } else {
        const r = await doFetch(request.url, {
          method: "POST",
          headers: request.headers,
          body: JSON.stringify(request.body),
          ...(deadline ? { signal: deadline } : {}),
        });
        if (!r.ok) {
          // The key never reaches a log line, whoever it belongs to.
          // Status and the provider's error type only: the body can echo what
          // was sent (a voice transcript, a member's words), so it is never logged.
          console.error(`[assistant:${req.mode}] ${provider.id} error`, r.status, await providerErrorType(r));
          await noteReply(resolved.source, { ok: false, status: String(r.status), detail: `${provider.id} answered ${r.status}` });
          return { ok: false, status: 502, error: "assistant-error", ...spent() };
        }
        data = await r.json();
      }
    } catch (err) {
      // The guarded dialer throws its refusal or the upstream status as the
      // message; neither carries the key or the body.
      console.error(`[assistant:${req.mode}] ${provider.id}`, String((err as any)?.message ?? err).slice(0, 200));
      await noteReply(resolved.source, { ok: false, status: "network", detail: `${provider.id} could not be reached` });
      return { ok: false, status: 502, error: "assistant-error", ...spent() };
    }
    await noteReply(resolved.source, { ok: true });

    iterations += 1;
    const reply = provider.parse(data);
    usage.inputTokens += reply.usage.inputTokens;
    usage.outputTokens += reply.usage.outputTokens;
    usage.cacheCreationInputTokens += reply.usage.cacheCreationInputTokens;
    usage.cacheReadInputTokens += reply.usage.cacheReadInputTokens;
    stopReason = reply.stopReason;
    text = reply.text;

    if (stopReason !== "tool_use" || !useTools || !req.runTool) break;
    if (reply.calls.length === 0) break;

    // The assistant turn goes back RAW, in the provider's own shape, so the
    // tool ids survive and the next request does not 400 on results that
    // answer nothing.
    wire.push(reply.assistantTurn);
    const results: ToolResult[] = [];
    for (const call of reply.calls) {
      const key = toolNameToKey(call.name);
      toolsUsed.push(key);
      try {
        const out = await req.runTool(call.name);
        // `callReader` applies capTokens and NOT the fence, so fencing here is
        // the loop's job. Every reader result is member-written text heading
        // into a prompt, which is the widest injection surface there is.
        results.push(out.ok
          ? { id: call.id, content: fenceForPrompt(out.key, out.data) }
          : { id: call.id, content: out.error, isError: true });
      } catch (err) {
        console.error(`[assistant:${req.mode}] reader ${key} threw`, err);
        results.push({ id: call.id, content: `${key} could not be read`, isError: true });
      }
    }
    wire.push(...provider.toolResults(results));
  }

  if (stopReason === "tool_use") {
    // The loop ended still wanting a tool, so `text` is empty and the caller's
    // parseJsonReply is about to serve its own fallback sentence at HTTP 200.
    // Nothing else would say so.
    console.warn(`[assistant:${req.mode}] loop ended on tool_use after ${iterations} call(s), reply is empty`);
  }
  return { ok: true, text, keySource: resolved.source, usage, stopReason, iterations, toolsUsed };
}

/**
 * The Sera road, after the burst guard: the caller's own share of the mode's
 * day, the day itself, then ONE question. Usage reads zero tokens because none of the village's Anthropic
 * money was spent; the row still says it happened, with `keySource: "sera"`.
 */
async function callSeraRoad(req: AssistantRequest, spec: ModeSpec, ask: SeraAsk): Promise<AssistantResult> {
  const today = new Date().toISOString().slice(0, 10);
  // The caller's own share first, as on a shared key: Sera's answers draw on the
  // same day, so without it one member could spend the whole village's.
  const slices = [...(req.daySlices ?? [])];
  if (req.userId && spec.audience !== "admin") slices.push({ key: `user:${req.userId}`, max: userDaySlice(spec) });
  for (const slice of slices) {
    const got = await spendGate(`assistant-day:${req.mode}:slice:${slice.key}:${today}`, slice.max, DAY_MS);
    if (got === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE) };
    if (got === "over") return { ok: false, status: 429, ...refusalWords("assistant.usedShareGuideTodayRests", SHARE_SPENT) };
  }
  const day = await spendGate(`assistant-day:${req.mode}:${today}`, spec.dailyBudget, DAY_MS);
  if (day === "unavailable") return { ok: false, status: 503, ...refusalWords("assistant.guideCannotCheckItsLimits", LIMITS_UNREADABLE) };
  if (day === "over") return { ok: false, status: 503, error: "assistant-unavailable" };
  const prefetch = req.prefetch ?? [];
  const said = await ask(seraGuideQuestion({ system: req.system, prefetch, conversation: req.messages }));
  if (!said.ok) {
    console.error(`[assistant:${req.mode}] sera could not answer`);
    return { ok: false, status: 502, error: "assistant-error" };
  }
  return {
    ok: true,
    text: said.text,
    keySource: "sera",
    usage: { inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    stopReason: "end_turn",
    iterations: 1,
    toolsUsed: prefetch.map((p) => p.key),
  };
}

/**
 * The provider's error TYPE from a refused call ("rate_limit_error"), read
 * from the body and never the body itself. Anything that is not a short
 * snake_case word reads "unknown", so no input the body echoed reaches a log.
 */
export async function providerErrorType(r: { text(): Promise<string> }): Promise<string> {
  try {
    const body = JSON.parse(await r.text());
    const type = body?.error?.type ?? body?.type;
    return typeof type === "string" && /^[a-z_]{1,40}$/.test(type) ? type : "unknown";
  } catch {
    return "unknown";
  }
}

/** Whether this deployment is currently spending the platform's key. */
export function borrowingPlatformKey(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveKey(env)?.source === "platform";
}

/**
 * WHOSE KEY THE GUIDE WOULD SPEND, in three answers rather than two.
 *
 * The launch checklist asked `borrowingPlatformKey()` and treated a false as
 * "this village has its own". A deployment with NO key at all is not
 * borrowing either, so nothing configured read as good news: the checklist
 * said "The guide runs on this village's own key" two lines below
 * `assistant-key` correctly reporting that there is no key. A readiness list
 * exists to tell a founder the truth about their deployment before they go
 * live, so a false green on it is worse than a missing row.
 *
 * It is three states because the question has three answers, and the boolean
 * could only ever name two of them.
 */
export function assistantKeyOwner(env: NodeJS.ProcessEnv = process.env): "own" | "platform" | "none" {
  const source = resolveKey(env)?.source;
  if (source === "platform") return "platform";
  return source ? "own" : "none";
}

/**
 * The launch checklist's own words for each of those three, kept beside the
 * function that decides which one applies rather than in server/index.ts. The
 * borrowed and own sentences are unchanged; only the third is new.
 */
export function assistantOwnKeyReadiness(env: NodeJS.ProcessEnv = process.env): { state: "ok" | "missing"; detail: string } {
  const owner = assistantKeyOwner(env);
  if (owner === "platform") return { state: "missing", detail: "Running on the platform's key. Add your own before handoff so nobody else's rotation can switch the guide off" };
  if (owner === "own") return { state: "ok", detail: "The guide runs on this village's own key" };
  return { state: "missing", detail: "No key at all, so there is nothing to move onto your own. Connect the guide first, or leave it off deliberately" };
}
