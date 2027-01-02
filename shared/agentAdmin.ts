/**
 * WHICH ADMIN PATHS AN AGENT MAY CALL (End of Moon addendum v6, B6, with the
 * three changes approved on 3 November).
 *
 * The connector's `admin_request(method, path, body)` calls an admin path as
 * its holder. Two lists decide whether it may, and the holder's own route
 * gates still run after both. `admin_read(method, path)` is the same call for
 * a GET or a HEAD alone, under the same lists, announced to a client as a
 * read so that it asks its person nothing before one (`ADMIN_PATH_TOOLS`).
 * It is the stricter of the two: it answers only the reads a village has
 * named, and never a read the read floor below keeps for a person
 * (`adminReadKept`, server/lib/agentMcp.ts). The two lists:
 *
 *   THE ALLOW-LIST is data, in the `agent-admin-paths` document, and an admin
 *   who is a person edits it. A path not on it stays closed to the agent,
 *   which means a NEW admin route is closed until somebody adds it. It ships
 *   holding the Operations paths B6 names that exist today: task-board
 *   access, the Sera bridge's view and sync, and the moon rhythm.
 *
 *   ALWAYS A PERSON is code, and nothing on the allow-list overrides it:
 *   erasing a member, powers and capabilities, the money and the moon
 *   review's approvals, secrets, and the agent accounts and tokens
 *   themselves. An allow-list that names one of these is refused when it is
 *   saved and again when it is used.
 *
 * WHO CONFIRMS. Each allowed write says who confirms it. `agent`: the agent
 * may confirm its own call through the two-call contract, which keeps an
 * exact record and stops an accidental write; only the Operations writes on
 * the shipped list are marked so. `person`: the write changes members or a
 * setting next to money, so the connector does not make it, and a person
 * makes it in the app. A path an admin adds is `person` unless they say
 * otherwise.
 *
 * 20 NOVEMBER 2026 (the lead: "you should be able to do this, make it so and
 * get it done"; "For my role only (ops) I should have the power for agents to
 * just about everything for me, and if not using the accept proposal route"):
 * withdrawing agenda items, two more shipped reads, the `seat_power` write, and
 * a full-access switch tied to one ROLE, with a floor that stays a person's.
 * The whole record is the comment above LEAD_APPROVED_WRITES_VARIABLE below.
 *
 * 24 NOVEMBER 2026 (the lead: "just for my role, let's also build into it that
 * my bot is able to do this in admin and change settings and send emails and
 * have a super agent permissions so that all I have to do is give you the yes
 * in this dialog box and you're able to do it"): for the full-access role
 * only, the floor narrows to open the village's modules, variables and
 * settings and sending email, each send naming its recipients before the yes.
 * The record is the comment above LEAD_APPROVED_WRITES_VARIABLE, after the 20
 * November one.
 *
 * 25 NOVEMBER 2026 (the lead: "Can we also update the agent permissions so
 * that you never need my permission to read, only to write?"): READS OPEN, a
 * second switch beside full access, for the full-access seat only. Any GET or
 * HEAD under /api/ without the list, under the read floor (`READ_FLOOR`,
 * `readFloor`, below), answered as a plain member outside /api/admin/
 * (server/lib/readAsMember.ts). Writes are unchanged.
 *
 * 1 DECEMBER 2026 (the lead: "Also I want you to have the power to help me
 * create these power groups, you can do these as long as you have direct
 * permission from me and record that I gave you permission to do so."): THE
 * POWER-GROUP DOOR, for the full-access seat's agent only
 * (shared/agentPowerDoor.ts). Making a group (born empty), renaming or
 * rewording one (2 Dec 2026), giving a group its powers, and adding or
 * removing a holder, each with the holder's Yes in the app naming group, power and
 * person, approvedBy and approvalNote quoting the permission, kept in the
 * audit and the organisational memory. Never the veto, the break-glass, the
 * admin panel, secrets, money or pay, erasure, the agent accounts or their
 * tokens; never a group carrying one; never an agent account as holder.
 * The other power writes keep what the 20 November ruling gave the seat.
 */

import { BREAK_GLASS_SEAT, isBadgeGrantable } from "./capabilities";
import { namesValueRoute } from "./valueRoutes";

export const AGENT_ADMIN_PATHS_DOC = "agent-admin-paths";

export const ADMIN_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type AdminMethod = (typeof ADMIN_METHODS)[number];

/**
 * The connector's tools that call an admin path by its name: `admin_request`, which reads and writes, and
 * `admin_read`, which only reads. Both leave the method and the path on their record, so whoever words that record
 * (the Macaw Nest) asks here which tools carry one.
 */
export const ADMIN_PATH_TOOLS = ["admin_request", "admin_read"] as const;
export type AdminPathTool = (typeof ADMIN_PATH_TOOLS)[number];

/** The methods `admin_read` takes. Any other is `admin_request`'s. */
export const ADMIN_READ_METHODS = ["GET", "HEAD"] as const;

/** Whether a record's tool is one that calls an admin path by its name. */
export function isAdminPathTool(tool: string | null | undefined): tool is AdminPathTool {
  return (ADMIN_PATH_TOOLS as readonly string[]).includes(String(tool ?? ""));
}

export type AdminConfirm = "agent" | "person";

export interface AllowedAdminPath {
  method: AdminMethod;
  /** A path with `:name` for one segment, such as `/api/admin/member-tasks/access/:userId`. */
  path: string;
  /** Who confirms a write. Ignored for GET, which writes nothing. */
  confirm: AdminConfirm;
  /** What this path is for, in a few words. */
  label: string;
}

export interface AgentAdminPathsDoc {
  paths: AllowedAdminPath[];
}

/** The Operations paths B6 names that exist on the platform today. */
export const DEFAULT_AGENT_ADMIN_PATHS: AgentAdminPathsDoc = {
  paths: [
    { method: "GET", path: "/api/admin/member-tasks/access", confirm: "agent", label: "Who has a task board" },
    { method: "PUT", path: "/api/admin/member-tasks/access/:userId", confirm: "agent", label: "Turn a member's task board on or off" },
    { method: "GET", path: "/api/admin/member-tasks/bridge", confirm: "agent", label: "Organisational Memory: links, queue and last sync" },
    { method: "POST", path: "/api/admin/member-tasks/bridge/sync", confirm: "agent", label: "Run the Organisational Memory sync now" },
    { method: "GET", path: "/api/moon-review/rhythm", confirm: "agent", label: "The moon rhythm" },
    { method: "PUT", path: "/api/moon-review/rhythm", confirm: "agent", label: "Move a moon's days, the send hour or the guide link" },
  ],
};

/**
 * READS THE CONNECTOR ALWAYS HAS, beside the village's list (the Operations Steward, 17 Nov 2026: an agent finds
 * Thursday's meeting and sees what is already on it before it proposes items for it). GET only: each answers what
 * the token's holder would read on /sessions, as them, so the circles' coming meetings and the agenda items waiting
 * for them, under the agenda library's own visibility rule. They are code, so a village whose stored list predates
 * them has them too. Every write stays closed: an agenda item reaches a meeting through propose_changes, kind
 * `session_agenda`, and a person accepts it.
 */
export const SHIPPED_AGENT_READS: readonly AllowedAdminPath[] = [
  { method: "GET", path: "/api/sessions", confirm: "agent", label: "Live Sessions: coming meetings, each circle's rhythms, and the waiting agenda items" },
  { method: "GET", path: "/api/sessions/circles/:circleId/summary", confirm: "agent", label: "One circle's meetings: its rhythms, next meeting and what waits for it" },
  // The lead, 20 Nov 2026: what a role's power groups are, and which powers the village holds where. Read only; the
  // connector strips contact data from both answers (`stripContactData`), and the route's own gate still decides.
  { method: "GET", path: "/api/admin/org-roles/:id/power-groups", confirm: "agent", label: "One role's power groups, and every group it could carry" },
  { method: "GET", path: "/api/admin/capabilities/holding", confirm: "agent", label: "Which powers the village holds, and which role carries each" },
];

/** Whether a GET is one of the reads the connector always has. */
export function isShippedAgentRead(method: string, path: string): boolean {
  return String(method ?? "").toUpperCase() === "GET" && SHIPPED_AGENT_READS.some((e) => pathMatches(e.path, path));
}

/** Keys that carry a way to reach a person, a legal name, or name the account a warning is about. Never in a connector read (legal names and postal lines added by the lead, 25 Nov 2026). */
const CONTACT_KEY = /e-?mail|phone|mobile|whats-?app|telegram|signal|contact_?(?:detail|info)|leftEmptyByRemoval|legal_?name|legalName|full_?legal|postal|street|address_?line/i;

/** The value with every contact key removed, at any depth (the lead, 20 Nov 2026). Arrays keep their order. */
export function stripContactData(value: unknown, depth = 0): unknown {
  if (depth > 40) return null;
  if (Array.isArray(value)) return value.map((v) => stripContactData(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (CONTACT_KEY.test(k)) continue;
      out[k] = stripContactData(v, depth + 1);
    }
    return out;
  }
  return value;
}

// ── Reads open: the read floor (the lead, 25 Nov 2026) ───────────────────────
//
// THE LEAD'S RULING OF 25 NOVEMBER 2026, binding, in the lead's words:
//
//   "Can we also update the agent permissions so that you never need my permission to read, only to write?"
//
// FOR THE FULL-ACCESS SEAT ONLY, and only once a person ticks "Reads open" beside the switch in Admin, Players,
// Agents (off by default; `PUT /api/admin/agent-accounts/full-access/reads-open`, which the `agents` rule keeps out
// of every agent's reach). Then the agent of whoever holds that seat reads any GET or HEAD under /api/ without the
// person-saved list. Every other agent keeps the list for reads too. Writes are exactly as before: the list or full
// access, the two-call confirm, and the person's quoted yes.
//
//   THE FLOOR HOLDS FOR READS: the deny-list below, one category each, and it fails closed on a floor word, so an
//   unknown path naming pay, a secret, a token, an applicant, an invoice, the ledger, the treasury, a payout, a voice,
//   erasure, a contact or an email address stays refused. Applicant data opens only with the Anchor's approval of AI
//   agents, as before. Contact keys and legal names are stripped from every full-access answer (`stripContactData`).
//
//   A PLAIN MEMBER'S READ: outside /api/admin/, an open read the list did not already name is answered as a plain
//   member (server/lib/readAsMember.ts): isAdmin false, the editor's door closed, canReadTerms false, so an agent
//   read never carries pay terms because its holder is an admin. /api/admin/ reads need the holder's admin gate,
//   and the floor is what keeps money and secrets out of them.
//
//   AUDIT: each open read keeps the connector's audit line, marked "read (open)".

/**
 * THE HYPHA MODULE'S DOORS (2 Jan 2027). Whose wallet is whose, the two people who read the words on Hypha, a list of
 * moves, where a token lives, a contract started: each press there says something about people, words or money that only
 * a person may say, so every write is a person's. Its pages hold names beside wallets, and the ledger's rows, so a read
 * is a person's too, but for the pages named here, which hold settings and counts. A route added later is closed until
 * somebody names it here. The public page, `GET /api/hypha`, is anybody's. `to-hypha` and `link-hypha` are the same
 * acts under a proposal's own address.
 */
const HYPHA_OPEN_READS = /^\/api\/(hypha|admin\/hypha\/(parts|launch|signals))\/?$/i;
export function isHyphaPersonsPath(method: string, path: string): boolean {
  if (/^\/api\/(admin\/)?hypha(\/|$)/i.test(path)) return !(/^(GET|HEAD)$/i.test(method) && HYPHA_OPEN_READS.test(path));
  return /\/(to|link)-hypha\/?$/i.test(path);
}

/**
 * THE READ FLOOR, for the full-access role's agent with "Reads open" on (shared/agentFullAccess.ts): a deny-list of
 * path patterns, one per category, checked before any open read. A category refuses the read whatever the route
 * would answer. Applicant data alone opens with the Anchor's approval of AI agents, as it always has.
 */
export const READ_FLOOR: ReadonlyArray<{ key: string; words: string; test: (path: string) => boolean; anchorOpens?: true }> = [
  {
    key: "secrets",
    words: "Secrets and integration keys, masked or not, are never read by an agent.",
    test: (p) => /secret|integration|api-?key|credential|\/keys?(\/|$)|signing|webhook|email-?config|key-rights|vault/i.test(p),
  },
  {
    key: "applicants",
    words: "Applicant data is closed to agents until the Anchor records its approval of AI agents.",
    test: (p) => /applicant|applications?|join-?requests?|open-?proposals?|score-?cards?|\/scores?(\/|$)|interviews?|recusals?|first-?repl|decision-?letter|letter-?drafts?/i.test(p),
    anchorOpens: true,
  },
  {
    key: "money",
    words: "Money is never read by an agent: pay amounts, payers, invoices, payments, ledger rows and the treasury.",
    test: (p) =>
      /launch\/contributions|pay|invoice|ledger|treasury|wallet|cash|settle|exchange|mint|refund|purchase|budget|owed|economy|\/terms?(\/|$)|terms-?offer|\/comps?(\/|$)|\/api\/(admin\/)?tokens?(\/|$)|token-jobs|\/moon-review\/(?!rhythm$)|\/cycles?(\/|$)|redemption|balances?/i.test(p),
  },
  {
    key: "hypha",
    words: "Members' wallets, the sealed books and the moves to Hypha are never read by an agent.",
    test: (p) => isHyphaPersonsPath("GET", p),
  },
  {
    key: "contact",
    words: "Members' contact details and legal names are never read by an agent.",
    test: (p) => /contact|e-?mail-?address|\/e-?mails?(\/|$)|phone|legal-?name|address-?book|\/comms\/people(\/|$)|whats-?app|postal/i.test(p),
  },
  {
    key: "signin",
    words: "Sign-in, sessions and tokens, an agent's own among them, are never read by an agent.",
    test: (p) => /\/auth(\/|$)|login|sign-?in|password|oauth|\/tokens?(\/|$)|revoke-sessions|\/me\/sessions|\/(users|players|members)\/[^/]+\/sessions|magic-?link|passkey|\/session(\/|$)/i.test(p),
  },
  {
    key: "agent_paths",
    words: "The agent path list, the agent accounts and their tokens are never read by an agent.",
    test: (p) => /\/agent(s)?(\/|$)|agent-admin-paths|agent-accounts|agent-actions|agent-proposals|ai-?agents?-?approval/i.test(p),
  },
  {
    key: "voice",
    words: "Voice recordings are only ever heard by a person.",
    test: (p) => /voice|recording/i.test(p),
  },
  {
    key: "erasure",
    words: "Erasure records are never read by an agent.",
    test: (p) => /eras(e|ure)|anonymi[sz]|forget|hard-?delete/i.test(p),
  },
];

/**
 * FAIL CLOSED: a path that names any of these words is refused even if no category above was written for it, so a
 * route added tomorrow under one of these names is closed on the day it lands. Applicant words alone pass with the
 * Anchor's approval.
 */
export const READ_FLOOR_WORDS = /pay|secret|token|invoice|ledger|treasury|payout|voice|erasure|contact|e-?mail-?address/i;
const READ_FLOOR_APPLICANT_WORDS = /applicant|application/i;

/** The read-floor category this read falls under, with its words, or null. Pure. */
export function readFloor(path: string, opts: { applicantDataOpen?: boolean } = {}): { key: string; words: string } | null {
  const p = String(path ?? "");
  for (const r of READ_FLOOR) {
    if (r.anchorOpens && opts.applicantDataOpen === true) continue;
    if (r.test(p)) return { key: r.key, words: r.words };
  }
  if (READ_FLOOR_WORDS.test(p)) return { key: "floor_word", words: "This read names something that stays a person's to read: money, secrets, sign-in, voice, erasure or contact details." };
  if (opts.applicantDataOpen !== true && READ_FLOOR_APPLICANT_WORDS.test(p)) return { key: "applicants", words: READ_FLOOR[1]!.words };
  return null;
}

/** The things an agent never does through the connector, whatever the allow-list says. */
export type PersonMode =
  /** Refused for every method. */
  | "always"
  /** Refused for a write; a GET answers once an admin has put the path on the list. */
  | "writes"
  /** Applicant and member personal data: a write is always refused, and a GET waits for the Anchor's approval of AI agents. */
  | "personal";

/**
 * The words-only routes name a SECTION or a PATHWAY in their last segment, and a page called "page-journey-steward" or
 * "governance" is wording, not a power. `PUT /api/admin/content/:section` is guarded by its own shape validator and
 * `/api/admin/faqs/:pathway` writes question and answer text, so the powers rule reads those paths with that one
 * segment blanked. Only the powers rule does this: every other rule still reads the whole path.
 */
const WORDS_ONLY_ROUTE = /^(\/api\/admin\/(?:content|faqs)\/)[^/]+((?:\/[^/]+)?)$/i;
/**
 * The role editor's save, `POST /api/org/role-edit/:id`, names a ROLE in its last segment, and a role whose id is
 * "events-gatherings-steward" is a role's name, not a power (9 Dec 2026: the connector refused that card's words for the
 * "steward" in its id). The save writes words only: `leadApprovedBodyProblem` holds its body to words, parameters,
 * archetypes and sections, and its pay, holders and listing stay a person's. Only that exact path is read with the id
 * blanked; the editor's import, history, revert and drafts routes keep the whole-path reading, and so does every other rule.
 */
const ROLE_EDIT_SAVE = /^(\/api\/org\/role-edit\/)[^/]+$/i;
function withoutWordsSegment(p: string): string {
  return p.replace(WORDS_ONLY_ROUTE, "$1_$2").replace(ROLE_EDIT_SAVE, "$1_");
}

/** Every path of the camp but its door and the number that says something moved, which answer a stranger too. */
export const isCampPath = (path: string): boolean => /^\/api\/camp(\/|$)/i.test(path) && !/^\/api\/camp\/(door|rev)\/?$/i.test(path);

export const ALWAYS_A_PERSON: ReadonlyArray<{ key: string; words: string; mode: PersonMode; test: (method: string, path: string) => boolean }> = [
  {
    key: "erasure",
    mode: "always",
    words: "Erasing or anonymising a member is always a person's act.",
    test: (m, p) => /anonymi[sz]|erase|erasure|forget/i.test(p) || (m === "DELETE" && /^\/api\/admin\/(players|users|members)\/[^/]+$/i.test(p)),
  },
  {
    key: "powers",
    mode: "writes",
    words: "Power handover, the break-glass, power groups and capabilities are always a person's act.",
    test: (_m, p) => /power|break-?glass|override|capabilit|badge|handover|veto|steward|admin-access|governance|\/org\/(drafts|seatings|roles)|\/roles(\/|$)|\/stages?(\/|$)/i.test(withoutWordsSegment(p)),
  },
  {
    key: "money",
    mode: "always",
    words: "Payers, pay routes, and the moon review's approvals, invoices and payments are always a person's act. So is any route that moves value on the ledger.",
    // THE PATH PATTERN, and every route whose HANDLER can reach a ledger posting whatever its path says
    // (shared/valueRoutes.ts, read off the handlers and held to them by server/valueRoutes.test.ts). The pattern
    // alone missed library credits, a stay's nights and a role account's redemption (security fix, 28 Nov 2026).
    test: (m, p) =>
      /launch\/contributions|payer|pay-?route|\/pay(\/|$)|invoice|payout|payment|cash|settle|ledger|wallet|treasury|exchange|mint|approv|refund|\/comps?(\/|$)|purchase|budget|\/cycles?(\/|$)|economy|owed|\/api\/admin\/tokens|token-jobs|role-?pay|\/terms?(\/|$)|terms-?offer|\/moon-review\/(?!rhythm$)/i.test(p) ||
      namesValueRoute(m, p),
  },
  {
    key: "hypha",
    mode: "always",
    words: "What passes between the village and Hypha is a person's to read and to press: whose wallet is whose, which words match, and every move of a token.",
    test: (m, p) => isHyphaPersonsPath(m, p),
  },
  {
    key: "members",
    mode: "writes",
    words: "Letting a member in, a member leaving, and removing one are always a person's act.",
    // Answering a form (`PUT /api/admin/submissions/:id/status`) lets a member in when it accepts a signed Love Letter,
    // and pays for accepted work, so it is in this rule and so in the full-access floor (30 Nov 2026).
    // Writing back to whoever sent it (`/write`, shared/formLetter.ts) is a letter, and a person sends every letter.
    test: (_m, p) => /\/exits?(\/|$|-)|hard-?delete|invit|\/submissions\/[^/]+\/(status|write)$/i.test(p),
  },
  {
    key: "settings",
    mode: "writes",
    words: "Sending letters and email, and the village's modules, variables and settings, are always a person's act.",
    test: (_m, p) => /\/letters?(\/|$)|\/send(\/|$)|email-?config|\/comms(\/|$)|\/modules?(\/|$)|variables|settings|\/brand(\/|$)|\/launch(\/|$)/i.test(p),
  },
  {
    // Role journey L13, tier C: the acts a machine only ever proposes. Adopting an application, seating, publishing a draft,
    // sending a first reply or a decision letter, and setting a role's pay or terms (the 24 Sept ruling: a person or a vote adopts).
    key: "tier_c",
    mode: "writes",
    words: "Adopting, seating, publishing, changing powers, sending, setting pay or terms, inviting and erasing are always a person's act. A connector proposes them and a person does them.",
    test: (_m, p) => /adopt|seat-?claims?|seatings?|publish|first-?repl|decision-?letter|letter-?drafts?|\/hold(s|ers)(\/|$)/i.test(p),
  },
  {
    // An applicant's kept voice (Rye, 14 Nov 2026): no assistant or agent tool ever gets it, whatever the Anchor's
    // approval opens (security sweep, 14 Nov 2026; shared/voiceNotes.ts). Before "personal", which a GET can pass.
    key: "voice",
    mode: "always",
    words: "An applicant's voice recordings are only ever heard by a person.",
    test: (_m, p) => /\/voice(\/|$)/i.test(p),
  },
  {
    // Proposals side by side (the lead, 20 Nov 2026): reading candidates beside each other is a person's look, and no
    // assistant or agent tool gets it, whatever the Anchor's approval opens. Before "personal", which a GET can pass.
    key: "compare",
    mode: "always",
    // The splits saved there (the lead, 20 Nov 2026) are under the same door, read and written by people alone.
    words: "Comparing proposals side by side, and the splits saved there, are only ever a person's to read or write.",
    test: (_m, p) => /proposal-?compare/i.test(p),
  },
  {
    // Applicant and member personal data (role journey L13, part B). Reads open only with the Anchor's approval of AI agents.
    key: "personal",
    mode: "personal",
    words: "Applicant and member personal data (open proposals, applications, scores, join requests, member details) is closed to agents until the Anchor records its approval of AI agents, and changing it is always a person's act.",
    test: (_m, p) => /join-?requests?|open-?proposals?|applications?|score-?cards?|\/scores?(\/|$)|interviews?|recusals?|\/(players|users|members)(\/|$)/i.test(p),
  },
  {
    key: "secrets",
    mode: "always",
    words: "Secrets and integration keys are always a person's act.",
    test: (_m, p) => /secret|integration|api-?key|credential|\/keys?(\/|$)/i.test(p),
  },
  {
    key: "accounts",
    mode: "always",
    words: "A member's admin flag, sign-in and sessions are always a person's act.",
    test: (_m, p) => /\/(users|players|members)\/[^/]+\/(role|revoke-sessions|send-password-link|password|email)$/i.test(p),
  },
  {
    key: "agents",
    mode: "always",
    words: "The agent accounts, their admin flag and their tokens are always a person's act. Proposed changes reach a person through propose_changes, and only a person accepts them.",
    test: (_m, p) => /\/agent(s)?(\/|$)|agent-admin-paths|agent-accounts|agent-actions|ai-?agents?-?approval|agent-proposals|\/api\/agent\/|\/api\/admin\/proposals(\/|$)/i.test(p),
  },
  {
    // The camp (30 Dec 2026): its desk holds who is invited, notes and votes about them, and what guests told only their
    // hosts, much of it in free text no key list can strip; its guests' page answers its reader as a guest. The set-up
    // writes the full-access seat's agent may make are named in `FULL_ACCESS_DESKS` (shared/agentFullAccess.ts), and only there.
    key: "camp",
    mode: "always",
    words: "The camp's desk and its guests' page are a person's to read and to change: who is invited, and what guests told their hosts.",
    test: (_m, p) => isCampPath(p),
  },
];

const SEGMENT = /^[A-Za-z0-9._~-]+$/;

/** The path's segments, or null when it is not a plain path an agent may name. */
function segmentsOf(path: string): string[] | null {
  if (typeof path !== "string" || !path.startsWith("/api/") || path.length > 400) return null;
  const parts = path.slice(1).split("/");
  if (parts.some((p) => p === "" || p === "." || p === ".." || !SEGMENT.test(p))) return null;
  return parts;
}

function patternSegments(pattern: string): string[] | null {
  if (typeof pattern !== "string" || !pattern.startsWith("/api/") || pattern.length > 400) return null;
  const parts = pattern.slice(1).split("/");
  if (parts.some((p) => p === "" || (!p.startsWith(":") && !SEGMENT.test(p)) || (p.startsWith(":") && !/^:[A-Za-z][A-Za-z0-9]*$/.test(p)))) return null;
  return parts;
}

/**
 * A pattern so open it stands for many routes: a `:name` in the area or the
 * resource (the first two parts after /api/admin, or the first after /api),
 * or as many `:name` parts as named ones. "Always a person" is tested on the
 * concrete path at every call as well, but a list should say what it opens.
 */
function tooOpen(segs: readonly string[]): boolean {
  const fixedHead = segs[1] === "admin" ? 3 : 2;
  if (segs.slice(0, fixedHead).some((p) => p.startsWith(":"))) return true;
  const params = segs.filter((p) => p.startsWith(":")).length;
  return params * 2 >= segs.length;
}

/** Whether a concrete path matches an allow-list pattern. */
export function pathMatches(pattern: string, path: string): boolean {
  const want = patternSegments(pattern);
  const got = segmentsOf(path);
  if (!want || !got || want.length !== got.length) return false;
  // Express matches a route's words without regard to case, so every rule here does too (security fix, 28 Nov 2026:
  // "/api/admin/LIBRARY/adjust" reached the same handler as the lowercase path while a rule compared it exactly).
  return want.every((w, i) => w.startsWith(":") || w.toLowerCase() === (got[i] ?? "").toLowerCase());
}

/** The first always-a-person rule this path falls under, or null. */
export function alwaysAPerson(
  method: string,
  path: string,
  selfUserId?: string | null,
  opts: AgentDecisionOpts = {},
): { key: string; words: string } | null {
  const m = String(method ?? "").toUpperCase();
  // The lead-approved writes lift only the rules their entry names, and only while the village has the opt-in on.
  const lifted = opts.leadApprovedWrites === true ? leadApprovedEntry(m, path)?.lifts ?? [] : [];
  for (const r of ALWAYS_A_PERSON) {
    if (!r.test(m, path)) continue;
    if ((lifted as readonly string[]).includes(r.key)) continue;
    // A read of a "writes" rule answers once an admin has listed it. Personal data reads wait for the Anchor's switch.
    if (m === "GET" && r.mode === "writes") continue;
    if (m === "GET" && r.mode === "personal" && opts.applicantDataOpen === true) continue;
    return { key: r.key, words: r.words };
  }
  if (selfUserId && path.toLowerCase().split("/").includes(String(selfUserId).toLowerCase())) {
    return { key: "agents", words: "An agent never acts on its own account through the connector." };
  }
  return null;
}

export type AdminRequestDecision =
  | { ok: true; entry: AllowedAdminPath; write: boolean; confirm: AdminConfirm; leadApproved?: LeadApprovedKind; fullAccess?: true; readOpen?: true; asMember?: true }
  | { ok: false; code: "bad_path" | "always_a_person" | "not_allowed"; words: string };

/** Whether an agent may call `method path` through `admin_request`, and who confirms it. */
export function adminRequestDecision(method: string, path: string, doc: AgentAdminPathsDoc, selfUserId?: string | null, opts: AgentDecisionOpts = {}): AdminRequestDecision {
  const m = String(method ?? "").toUpperCase();
  if (!(ADMIN_METHODS as readonly string[]).includes(m)) return { ok: false, code: "bad_path", words: `method is one of ${ADMIN_METHODS.join(", ")}.` };
  const bare = String(path ?? "");
  // The path is dispatched exactly as given, so a query string or a fragment is refused, never trimmed.
  if (/[?#%]/.test(bare) || !segmentsOf(bare)) return { ok: false, code: "bad_path", words: "path is a plain path starting with /api/, with no query string and no dots." };
  const person = alwaysAPerson(m, bare, selfUserId, opts);
  if (person) return { ok: false, code: "always_a_person", words: person.words };
  const entry = doc.paths.find((e) => e.method === m && pathMatches(e.path, bare)) ?? (m === "GET" ? SHIPPED_AGENT_READS.find((e) => pathMatches(e.path, bare)) : undefined);
  if (!entry) {
    return { ok: false, code: "not_allowed", words: "That admin path is not open to agents in this village. An admin who is a person can add it to the agent paths list." };
  }
  const write = m !== "GET";
  // An entry that lifts no rule opens nothing and only adds its body check, so it holds whatever the switch says:
  // the role editor refuses pay, budget line and funding source from an agent always (coordinator, 11 Nov 2026).
  const found = write ? leadApprovedEntry(m, bare) : null;
  const lead = found && (opts.leadApprovedWrites === true || found.lifts.length === 0) ? found : null;
  return { ok: true, entry, write, confirm: write ? entry.confirm : "agent", ...(lead ? { leadApproved: lead.kind } : {}) };
}

/**
 * The stored list, checked: a bad document reads as the shipped list, and an entry a person must make is refused.
 * `leadApprovedWrites` is the village's opt-in (below): with it on, a lead-approved write may be saved on the list.
 */
export function parseAgentAdminPaths(raw: unknown, opts: { leadApprovedWrites?: boolean } = {}): { ok: true; value: AgentAdminPathsDoc } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(r.paths)) return { ok: false, error: "Send {paths: [...]}." };
  if (r.paths.length > 100) return { ok: false, error: "A hundred paths at most." };
  const out: AllowedAdminPath[] = [];
  for (let i = 0; i < r.paths.length; i++) {
    const e: unknown = r.paths[i];
    const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    const method = String(x.method ?? "").toUpperCase();
    if (!(ADMIN_METHODS as readonly string[]).includes(method)) return { ok: false, error: `Path ${i + 1}: method is one of ${ADMIN_METHODS.join(", ")}.` };
    const path = String(x.path ?? "");
    const segs = patternSegments(path);
    if (!segs) return { ok: false, error: `Path ${i + 1}: write it as /api/... with :name for one part, and no query string.` };
    if (tooOpen(segs)) return { ok: false, error: `Path ${i + 1}: name the route itself. A :name may only stand for one member or one thing, after the words that say what the route is.` };
    const person = alwaysAPerson(method, path.replace(/:[A-Za-z][A-Za-z0-9]*/g, "x"), null, { applicantDataOpen: true, leadApprovedWrites: opts.leadApprovedWrites === true });
    if (person) return { ok: false, error: `Path ${i + 1}: ${person.words}` };
    const confirm: AdminConfirm = x.confirm === "agent" ? "agent" : "person";
    const label = String(x.label ?? "").trim().slice(0, 120);
    if (!label) return { ok: false, error: `Path ${i + 1}: give it a few words saying what it is for.` };
    out.push({ method: method as AdminMethod, path, confirm, label });
  }
  return { ok: true, value: { paths: out } };
}

/**
 * The list an agent is held to: the stored one when it parses, the shipped one otherwise.
 *
 * Read as if the opt-in were on, so a village that turns `agents.lead_approved_writes` off keeps the rest of
 * its list working. The lead-approved paths on it then refuse at every call, because `adminRequestDecision`
 * asks "always a person" again with the village's opt-in as it stands at that moment.
 */
export function effectiveAgentAdminPaths(stored: unknown): AgentAdminPathsDoc {
  if (stored === null || stored === undefined) return DEFAULT_AGENT_ADMIN_PATHS;
  // A path saved before the money rule named it (security fix, 28 Nov 2026) is left out, and the rest of the list keeps
  // working: one route that moves value never throws away a village's whole list. Every call to it is refused anyway.
  // So is a camp path saved before the camp's own rule (30 Dec 2026).
  const r = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : null;
  const kept = r && Array.isArray(r.paths)
    ? { ...r, paths: r.paths.filter((e) => {
        const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
        return !namesValueRoute(String(x.method ?? ""), String(x.path ?? "")) && !isCampPath(String(x.path ?? ""));
      }) }
    : stored;
  const parsed = parseAgentAdminPaths(kept, { leadApprovedWrites: true });
  return parsed.ok ? parsed.value : DEFAULT_AGENT_ADMIN_PATHS;
}

// ── LEAD-APPROVED WRITES ─────────────────────────────────────────────────────
/**
 * THE LEAD'S RULING (10 and 11 November 2026), binding, in the lead's words:
 *
 *   "I want you to extend agent powers to be able to make these changes -
 *   they're text changes and I'm still approving them here."
 *
 *   On seating: "they should be seated already and this is again one of those
 *   powers our connector should have. Especially when I'm giving the approval
 *   in chat here - this is the 'human decides' when I give the comment or
 *   approval in a prompt here."
 *
 * The connector is used by the lead's own AI coordinator, and the lead
 * approves each change in the chat before the coordinator confirms it. So the
 * human decision is still there; it is made in the conversation, and the
 * two-call confirm plus the approval carried in the body keep the record.
 *
 * ON BY DEFAULT SINCE 2026-11-11 (the lead). The game variable
 * `agents.lead_approved_writes` ships true. That opens nothing by itself: the
 * agent paths list is still saved only by a person, and every write still needs
 * the approval note. With it set false nothing below has any effect:
 * `alwaysAPerson` answers exactly as it did before (pinned by a regression test
 * over the whole list). A person sets it in Admin, Game Mechanics, Connector.
 * The agent can never turn it on or off: no variable under `agents.` is a
 * wording variable.
 *
 * WHAT IT OPENS, AND HOW NARROWLY. Each entry below names one route and the
 * always-a-person rules it lifts for that route alone. Only `powers`, `tier_c`
 * and `settings` may ever be lifted (`LIFTABLE_RULES`); erasure, money, the
 * members rules, personal data, secrets, accounts and the agent accounts are
 * never lifted, so a role id or variable key that also reads as money is still
 * refused. The path is only half the check: `leadApprovedBodyProblem` reads
 * the body of every such write and refuses pay, value, cash, budget lines,
 * powers and agent seats, and a seat whose powers a badge could not carry.
 *
 * WHAT STAYS A PERSON'S, unchanged: erasure, money (pay, value, cash, payers,
 * invoices, approvals), secrets, the agent accounts and their tokens,
 * granting capabilities or badges directly (power groups, the capabilities
 * routes, `/api/admin/roles/:id/holders` on the power-group plane), publishing
 * a draft, settings and brand, and the moon review's approvals.
 *
 * THE ROUTE GATES STILL RUN AS THE TOKEN'S HOLDER. The connector acts as the
 * account that minted its `vat_` token or connected it through OAuth
 * (`resolveAgent`, server/index.ts, signs the holder's own session), and the
 * `admin` scope is only ever given to an admin. When the lead connects from
 * their own profile, the holder IS the lead: `story.tell` (content, FAQs, story
 * pages), `org.seat` (seating, unseating, the onboarding path) and `dial.set`
 * (variables) are asked of the lead's own account. On a key the village has
 * not taken up, an admin passes; on a key the village holds, the lead needs a
 * live seat carrying it, as in the app. Lifting a rule here only lets the call
 * reach the route; the one capability gate decides there. Nothing in code
 * grants a power. A seating never seats the holder (`self` below).
 */
/**
 * THE LEAD'S RULING OF 20 NOVEMBER 2026, binding, in the lead's words:
 *
 *   "you should be able to do this, make it so and get it done"
 *
 *   "For my role only (ops) I should have the power for agents to just about
 *   everything for me, and if not using the accept proposal route."
 *
 * Four things, each narrow, and each still asked of the one capability gate as the token's holder:
 *
 *   1. `withdraw_agenda_item` (server/lib/agentMcp.ts): the sibling of add_agenda_item. It withdraws through the
 *      member door, `DELETE /api/sessions/library/:itemId`, whose own check (`withdrawItem`) decides, so it withdraws
 *      only what the holder may. Up to 20 at once, in two calls.
 *
 *   2. Two more reads in `SHIPPED_AGENT_READS`: a role's power groups and which powers the village holds. GET only,
 *      without the person-saved list, with contact data stripped (`stripContactData`).
 *
 *   3. `seat_power`, a lead-approved write on `PUT /api/admin/org-roles/:id/power-groups`, lifting `powers` for that
 *      route alone. ADDITIVE ONLY: a group the role carries now and the body leaves out is refused, so taking a
 *      group away stays a person's act. It refuses any group carrying the veto, the break-glass, money, a power a
 *      badge may never carry, or the admin panel (`isFloorCapability`, built from BADGE_GRANTABLE, BREAK_GLASS_SEAT,
 *      MONEY_OR_POWER_KEY and the money rule below), and it always carries approvedBy and approvalNote.
 *
 *   4. THE FULL-ACCESS SWITCH, tied to a ROLE and never a person (shared/agentFullAccess.ts). An admin setting names
 *      one role. It reaches only an agent token whose holder holds a live seat in that role at the moment of the
 *      call, so it drops off when the seat changes hands. Off by default; only a person sets it, through the agent
 *      accounts settings, which the `agents` rule keeps always a person's. Turning it on or off is recorded with
 *      who did it (audience admin) and posted as a notice to the Anchor Circle's role holders, so the village sees
 *      that the operations role's agent has full access. With it on, for that token only:
 *        a) `admin_request` reaches `/api/admin/` paths without the person-saved list and the lead-approved list,
 *           every write in two calls, carrying approvedBy and approvalNote, and audited with the note;
 *        b) `accept_proposals` accepts or discards waiting changes as the review page does, as the holder, once the
 *           approval note names the batch code or every change's code.
 *      THE FLOOR stays a person's act with it on: the `ALWAYS_A_PERSON` rules for secrets, erasure, money, members,
 *      accounts, the agent accounts, voice, comparing and applicant data, and the veto, break-glass and letters or
 *      email parts of the powers, settings and tier C rules (`FULL_ACCESS_FLOOR`). The rules are reused, so a new
 *      route matching one is covered. With the switch off, nothing above it changes (a regression test walks the
 *      whole list).
 */
/**
 * THE LEAD'S RULING OF 24 NOVEMBER 2026, binding, in the lead's words:
 *
 *   "just for my role, let's also build into it that my bot is able to do this
 *   in admin and change settings and send emails and have a super agent
 *   permissions so that all I have to do is give you the yes in this dialog box
 *   and you're able to do it."
 *
 * FOR THE FULL-ACCESS ROLE ONLY (shared/agentFullAccess.ts): the agent of the live holder of the one role a person
 * named in Admin, Players, Agents. No other agent gains anything, and with the switch off nothing changes. With it
 * on, that agent may now, through `admin_request`, each in two calls:
 *
 *   1. CHANGE THE VILLAGE'S SETTINGS: game variables (`PUT /api/admin/variables/:key`) including Email and
 *      reminders, module lifecycles and module settings, the village settings, brand and launch, and the Comms
 *      settings, sender, paths, words and journeys.
 *
 *   2. SEND EMAIL: the Comms test, a letter's test and send, a journey step's test, turning a journey on or off,
 *      trying a failed email again, and a letter to a role's waitlist (`FULL_ACCESS_EMAIL_SENDS`). The server reads
 *      each send's recipients fresh at both calls (server/lib/agentFullAccess.ts) and the preview states them, with
 *      the count for a letter or a waitlist letter. They ride in the echo the confirmToken covers, so an audience
 *      that changed between the two calls is refused and asked again. A send whose recipients the platform cannot
 *      name before it goes stays a person's (`isUnnamedSend`).
 *
 * Every opened write keeps the two-call confirm (the confirmToken is the person's yes), carries approvedBy and
 * approvalNote, and is recorded through recordEvent BEFORE it is made, marked as an agent's act on its holder's yes,
 * with the recipients of a send. `FULL_ACCESS_KEPT` is the short list the agent reads of what it still cannot do.
 *
 * THE FLOOR KEEPS, unchanged, even for that role: secrets and integration keys (the email provider's key, webhook and
 * domain among them); money and value and anything that pays; erasure and anonymising; letting members in or out and
 * a member's sign-in or admin flag; the agent accounts, their tokens and the full-access switch itself, so no agent
 * widens its own power; the veto and the break-glass; applicant data under the Anchor's approval of AI agents, and
 * first replies and decision letters to applicants; voice recordings; a person's own yes or no to letters. No AI ever
 * selects, ranks or judges applicants. The switch itself stays a person's act.
 */
export const LEAD_APPROVED_WRITES_VARIABLE = "agents.lead_approved_writes";

/** The rules a lead-approved write may lift. Never erasure, money, members, personal, secrets, accounts or agents. */
export const LIFTABLE_RULES = ["powers", "tier_c", "settings"] as const;
export type LiftableRule = (typeof LIFTABLE_RULES)[number];

export type LeadApprovedKind = "role_text" | "role_edit" | "role_draft" | "seat" | "unseat" | "seat_note" | "wording_variable" | "seat_power";

export interface AgentDecisionOpts {
  /** Whether the Anchor has recorded its approval of AI agents (personal data reads). */
  applicantDataOpen?: boolean;
  /** Whether the village has turned on `agents.lead_approved_writes`. */
  leadApprovedWrites?: boolean;
}

/**
 * Game variables an agent may write under the opt-in: pure wording, or a switch that moves no money and changes
 * no power. A key is added here by a reviewed code change, never by a list edit.
 */
export const AGENT_WORDING_VARIABLES: readonly string[] = [
  "org.start_after_confidentiality",
  "org.start_after_membership",
  "org.start_after_paid_terms",
  "org.apply_needs_complete_card",
  "org.applicant_reply_days",
  "org.ccos_terms",
  // The pay shape's footnote: words beside the shape, never the shape or an amount (Rye, 15 Nov 2026).
  "org.pay_shape_note",
];

/**
 * The role card's word sections an agent may write through the role editor (Rye, 15 Nov 2026): the ideal
 * background, the qualities, the Digital Companion's lines, the dated deliverables and the onboarding steps
 * (the lead, 19 Nov 2026), the last day to apply, `applyBy` (the lead, 23 Nov 2026), and the related roles a lead role will
 * onboard, `relatedRoles`, role ids in order (the lead, 24 Nov 2026). The pay sections (paid, payShape, payNote,
 * payCeiling, paySplitNote) stay a person's; the editor keeps them as they are when they are not sent.
 */
export const AGENT_SECTION_KEYS: readonly string[] = ["idealBackground", "qualities", "aiSupport", "aiCompanion", "deliverables", "onboarding", "where", "applyBy", "relatedRoles"];

export interface LeadApprovedEntry {
  kind: LeadApprovedKind;
  method: AdminMethod;
  path: string;
  lifts: readonly LiftableRule[];
  /** A further test on the concrete path, for an entry narrower than its pattern. */
  when?: (segments: readonly string[]) => boolean;
}

export const LEAD_APPROVED_WRITES: readonly LeadApprovedEntry[] = [
  // a. A role card's words: create and update. The body is held to ROLE_CARD_TEXT_KEYS.
  { kind: "role_text", method: "POST", path: "/api/admin/org/roles", lifts: ["powers"] },
  { kind: "role_text", method: "PUT", path: "/api/admin/org/roles/:id", lifts: ["powers"] },
  // The role card's own editor. No rule refuses its path; its body is checked with the switch on or off, so pay stays out.
  { kind: "role_edit", method: "POST", path: "/api/org/role-edit/:id", lifts: [] },
  // A draft of the org chart, terms on offer included, with publishing still a person's (tier_c is not lifted).
  { kind: "role_draft", method: "POST", path: "/api/admin/org/drafts", lifts: ["powers"] },
  { kind: "role_draft", method: "POST", path: "/api/admin/org/drafts/:id/changes", lifts: ["powers"] },
  { kind: "role_draft", method: "PUT", path: "/api/admin/org/drafts/:id/vision", lifts: ["powers"] },
  // b. Seating and unseating a person, with the lead's approval in the body.
  { kind: "seat", method: "POST", path: "/api/admin/org/roles/:id/holders", lifts: ["powers", "tier_c"] },
  { kind: "unseat", method: "DELETE", path: "/api/admin/org/seatings/:id", lifts: ["powers", "tier_c"] },
  // The focus and note on a live seating, which leaves the holder and the term alone.
  { kind: "seat_note", method: "PATCH", path: "/api/admin/org/seatings/:id", lifts: ["powers", "tier_c"] },
  // c. The wording and the non-money switches among the game variables, by name.
  { kind: "wording_variable", method: "PUT", path: "/api/admin/variables/:key", lifts: ["settings"], when: (s) => AGENT_WORDING_VARIABLES.includes((s[s.length - 1] ?? "").toLowerCase()) },
  // d. A role's power groups, added to and never taken from (the lead, 20 Nov 2026). The body check refuses a group
  // carrying the veto, the break-glass, money or the admin panel, and any group the role carries now left out.
  { kind: "seat_power", method: "PUT", path: "/api/admin/org-roles/:id/power-groups", lifts: ["powers"] },
];

/** The lead-approved entry a concrete call falls under, or null. Pure; says nothing about the opt-in. */
export function leadApprovedEntry(method: string, path: string): LeadApprovedEntry | null {
  const m = String(method ?? "").toUpperCase();
  const segs = segmentsOf(path);
  if (!segs) return null;
  return LEAD_APPROVED_WRITES.find((e) => e.method === m && pathMatches(e.path, path) && (!e.when || e.when(segs))) ?? null;
}

/** The body keys a direct role write may carry: words and listing details. Anything else is refused by name. */
export const ROLE_CARD_TEXT_KEYS: readonly string[] = [
  "id", "name", "circleId", "aim", "domain", "whyItMatters", "accountabilities", "seats", "recruiting", "listed",
  "authority", "firstYearOutcomes", "first90DayOutcomes", "locationExpectations", "compensationReality",
  "evidenceRequired", "howChosen", "howChosenGloss", "icon", "color", "order", "archetypes", "statusOverride",
  "statusOverrideDays", "villageGoals", "track", "selectionCriteria", "conversations", "conversationMode",
  "whereWorked", "languages", "reviewAfterDays", "accessBundle", "bookingUrl",
];

/**
 * Who may hold a role (0374). Whether an agent may fill a role is a person's decision, so an agent never sets it
 * through the connector, whatever the switch says.
 */
const PERSON_ONLY_ROLE_KEYS = ["heldBy"];
/** Keys that carry money or power, refused in a draft's payload and the role editor's details. */
const MONEY_OR_POWER_KEY = /value|cash|pay|budget|funded|capabilit|power|grantsAdmin|admin|badge|veto/i;
/** The terms-on-offer groups that record money (MONEY_GROUPS in shared/seatSettings.ts). */
const TERMS_MONEY_GROUPS = ["pay", "allowance", "bonus"];
// Retiring a role is drafted too (Rye, 15 Nov 2026); publishing the draft stays a person's act (tier_c is not lifted).
const DRAFT_OPS = ["create_seat", "update_seat", "rest_seat"];

/**
 * What the platform knows about a role's power groups, read fresh at each call from the route's own GET
 * (`GET /api/admin/org-roles/:id/power-groups`, as the token's holder), for `seat_power`.
 */
export interface SeatPowerFacts {
  /** False when there is no such role. */
  found: boolean;
  isExample: boolean;
  /** The groups the role carries now. */
  linked: readonly string[];
  /** Every group the role could carry, with what each carries. */
  groups: ReadonlyArray<{ id: string; capabilities: readonly string[]; grantsAdmin: boolean; isExample: boolean }>;
}

/**
 * The money capabilities by module, for the keys whose own names do not say money: a funding pot belongs to the
 * crowdpool module and the member rate to stays, both in `MONEY_MODULES` (shared/regenImport.ts).
 */
const MONEY_CAPABILITY_MODULE: Readonly<Record<string, string>> = { pot: "crowdpool", stay: "stays" };
/** `MONEY_MODULES` (shared/regenImport.ts), copied so the client panel does not load that file; a test holds the two equal. */
export const MONEY_MODULE_IDS: readonly string[] = ["exchange", "redemption", "commerce", "stays", "crowdpool"];

/**
 * A capability an agent never hands out, under any switch (the lead, 20 Nov 2026): one a badge may never carry
 * (`BADGE_GRANTABLE`, the steward's veto among them), the break-glass seat itself (`BREAK_GLASS_SEAT`), a key whose
 * name reads as money or power (`MONEY_OR_POWER_KEY`), or one the money rule of `ALWAYS_A_PERSON` reads as money
 * (payments, payouts, treasury, ledger, mint, settlement, exchange), or one of a money module.
 */
export function isFloorCapability(cap: string): boolean {
  const c = String(cap ?? "");
  if (!isBadgeGrantable(c) || c === BREAK_GLASS_SEAT || MONEY_OR_POWER_KEY.test(c)) return true;
  const money = ALWAYS_A_PERSON.find((r) => r.key === "money");
  if (money?.test("PUT", `/${c.split(".").join("/")}`)) return true;
  const head = c.split(".")[0] ?? "";
  return MONEY_MODULE_IDS.includes(head) || MONEY_MODULE_IDS.includes(MONEY_CAPABILITY_MODULE[head] ?? "");
}

/** What the platform knows about the seat a seating or unseating reaches, read fresh at each call. */
export interface LeadSeatFacts {
  /** False when there is no such role, or no live seating with that id. */
  found: boolean;
  /** The role the seat is, for the record. */
  roleId?: string | null;
  isExample: boolean;
  /** Every capability the seat's linked power groups carry. */
  capabilities: readonly string[];
  /** Whether a linked power group opens the admin panel. */
  grantsAdmin: boolean;
  /** For an unseating: the seating is an agent's. */
  seatingIsAgent?: boolean;
  /** For an unseating: who holds it, so an agent never unseats itself. */
  seatingUserId?: string | null;
}

/**
 * The fields an approval carries in the body of EVERY lead-approved write (role card words, org drafts, the wording
 * variables, seating and unseating). Stripped before the route sees the body, and kept as the record: one admin-only
 * audit event and one record sent to the village's organisational memory (server/lib/agentLeadApproval.ts).
 *
 * The lead, 11 Nov 2026: "ensure that agents are acting as people with their permission and agreement in Claude so
 * it's all recorded here in Claude and in Sera." The connector acts as the person who connected it; the approval says
 * which person agreed to this one change, in their own words.
 */
export const APPROVAL_FIELDS = ["approvedBy", "approvalNote"] as const;

export const LEAD_APPROVAL_WORDS = {
  approval:
    "Every lead-approved write through the connector carries the approval: approvedBy (who approved it) and approvalNote (their approval in the chat, quoted or summed up). Ask them, then send it again with both.",
  agentSeat: "Seating or unseating an agent is a person's act in the app.",
  self: "An agent never seats or unseats itself.",
  missingSeat: "There is no such role or live seating to change.",
  example: "A standing example is never changed through the connector.",
  ungrantable:
    "This role carries a power a badge may never carry (the steward's veto and the break-glass among them), or it opens the admin panel. The village fills it by its own vote, and a person does it.",
  variable: "That game variable is not one an agent may set. A person sets it in Admin, Variables.",
  draftOp: "An agent may draft a role's creation, its words or its retirement. Other draft changes are a person's to make.",
  powerRemoved: "An agent only adds power groups to a role. Taking one away is a person's act in the app.",
  powerFloor:
    "That power group carries the steward's veto, the break-glass, money, a power a badge may never carry, or the admin panel. A person gives it in the app, or the village votes.",
} as const;

/** The approval a seating or unseating carries, read and checked. */
export function readLeadApproval(body: Record<string, unknown> | undefined): { ok: true; approvedBy: string; approvalNote: string } | { ok: false; words: string } {
  const by = typeof body?.approvedBy === "string" ? body.approvedBy.replace(/\s+/g, " ").trim() : "";
  const note = typeof body?.approvalNote === "string" ? body.approvalNote.trim() : "";
  if (by.length < 2 || by.length > 120 || note.length < 4 || note.length > 2000) return { ok: false, words: LEAD_APPROVAL_WORDS.approval };
  return { ok: true, approvedBy: by, approvalNote: note };
}

/** The body as the route should see it: the approval fields taken out. */
export function withoutApproval(body: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(body ?? {}) };
  for (const k of APPROVAL_FIELDS) delete out[k];
  return out;
}

/** The seat a seating or unseating names: the role id, or the seating id. */
export function leadSeatTarget(kind: LeadApprovedKind, path: string): { roleId: string } | { seatingId: string } | null {
  const segs = segmentsOf(path);
  if (!segs) return null;
  if (kind === "seat") return { roleId: segs[4] ?? "" };
  if (kind === "unseat" || kind === "seat_note") return { seatingId: segs[4] ?? "" };
  return null;
}

/**
 * THE BODY HALF OF THE GATE, for a call `adminRequestDecision` marked lead-approved. Null when the write may go
 * ahead; the sentence saying why when it may not. Pure: the seat's facts are read by the caller and passed in.
 */
export function leadApprovedBodyProblem(
  kind: LeadApprovedKind,
  path: string,
  body: Record<string, unknown> | undefined,
  ctx: {
    holderId?: string | null;
    seat?: LeadSeatFacts | null;
    /** For `seat_power`: the role's power groups as they are now. */
    seatPower?: SeatPowerFacts | null;
    /**
     * Whether this write must carry the approval. True unless the caller says otherwise: the one exception is the
     * role editor with the village's switch off, which agents could already reach before the switch existed.
     */
    approvalRequired?: boolean;
  } = {},
): string | null {
  // The approval first, for every kind: a write the switch made possible never goes ahead unattributed.
  if (ctx.approvalRequired !== false) {
    const approval = readLeadApproval(body);
    if (!approval.ok) return approval.words;
  }
  const b = withoutApproval(body);
  const keys = Object.keys(b);
  switch (kind) {
    case "role_text": {
      const bad = keys.filter((k) => !ROLE_CARD_TEXT_KEYS.includes(k));
      return bad.length ? `An agent writes a role's words and listing details. These stay a person's: ${bad.slice(0, 8).join(", ")}.` : null;
    }
    case "role_edit": {
      const bad = keys.filter((k) => !["words", "parameters", "archetypes", "sections"].includes(k));
      const params = b.parameters && typeof b.parameters === "object" && !Array.isArray(b.parameters) ? Object.keys(b.parameters) : [];
      bad.push(...params.filter((k) => MONEY_OR_POWER_KEY.test(k) || PERSON_ONLY_ROLE_KEYS.includes(k)).map((k) => `parameters.${k}`));
      if (b.sections !== undefined) {
        const s = b.sections && typeof b.sections === "object" && !Array.isArray(b.sections) ? Object.keys(b.sections) : null;
        if (!s) bad.push("sections");
        else bad.push(...s.filter((k) => !AGENT_SECTION_KEYS.includes(k)).map((k) => `sections.${k}`));
      }
      return bad.length ? `An agent writes a role's words and listing details. These stay a person's: ${bad.slice(0, 8).join(", ")}.` : null;
    }
    case "role_draft": {
      if (!path.endsWith("/changes")) return null;
      if (!DRAFT_OPS.includes(String(b.op ?? ""))) return LEAD_APPROVAL_WORDS.draftOp;
      const payload = b.payload && typeof b.payload === "object" && !Array.isArray(b.payload) ? (b.payload as Record<string, unknown>) : {};
      const bad = Object.keys(payload).filter((k) => (k !== "termsOffer" && MONEY_OR_POWER_KEY.test(k)) || PERSON_ONLY_ROLE_KEYS.includes(k));
      const terms = payload.termsOffer;
      if (terms && typeof terms === "object" && !Array.isArray(terms)) {
        bad.push(...Object.keys(terms).filter((g) => TERMS_MONEY_GROUPS.includes(g)).map((g) => `termsOffer.${g}`));
      } else if (terms !== undefined && terms !== null) {
        bad.push("termsOffer");
      }
      return bad.length ? `An agent drafts a role's words and the wording of its terms. Money and powers stay a person's: ${bad.slice(0, 8).join(", ")}.` : null;
    }
    case "seat":
    case "unseat":
    case "seat_note": {
      // Seating always carries the approval, whatever the caller asked.
      const approval = readLeadApproval(body);
      if (!approval.ok) return approval.words;
      if (b.isAgent || b.agentSlug) return LEAD_APPROVAL_WORDS.agentSeat;
      if (kind === "seat_note") {
        const bad = keys.filter((k) => k !== "focus" && k !== "note");
        if (bad.length) return `An agent changes a seating's focus and note. Nothing else on it: ${bad.slice(0, 8).join(", ")}.`;
      }
      const seat = ctx.seat;
      if (!seat || !seat.found) return LEAD_APPROVAL_WORDS.missingSeat;
      if (seat.isExample) return LEAD_APPROVAL_WORDS.example;
      if ((kind === "unseat" || kind === "seat_note") && seat.seatingIsAgent) return LEAD_APPROVAL_WORDS.agentSeat;
      const who = kind === "seat" ? (typeof b.userId === "string" ? b.userId : null) : seat.seatingUserId ?? null;
      if (ctx.holderId && who === ctx.holderId) return LEAD_APPROVAL_WORDS.self;
      if (seat.grantsAdmin || seat.capabilities.some((c) => !isBadgeGrantable(c) || c === BREAK_GLASS_SEAT)) return LEAD_APPROVAL_WORDS.ungrantable;
      return null;
    }
    case "wording_variable": {
      const segs = segmentsOf(path) ?? [];
      return AGENT_WORDING_VARIABLES.includes(segs[segs.length - 1] ?? "") ? null : LEAD_APPROVAL_WORDS.variable;
    }
    case "seat_power": {
      // The approval always, whatever the caller asked: this write hands a role more powers.
      const approval = readLeadApproval(body);
      if (!approval.ok) return approval.words;
      const bad = keys.filter((k) => k !== "roleIds");
      if (bad.length) return `An agent sends the role's power groups and nothing else: ${bad.slice(0, 8).join(", ")}.`;
      if (!Array.isArray(b.roleIds) || b.roleIds.some((x) => typeof x !== "string")) return "Send roleIds: the role's power groups as a list of ids.";
      const facts = ctx.seatPower;
      if (!facts || !facts.found) return LEAD_APPROVAL_WORDS.missingSeat;
      if (facts.isExample) return LEAD_APPROVAL_WORDS.example;
      const wanted = new Set(b.roleIds as string[]);
      const dropped = facts.linked.filter((id) => !wanted.has(id));
      if (dropped.length) return LEAD_APPROVAL_WORDS.powerRemoved;
      for (const id of Array.from(wanted)) {
        if (facts.linked.includes(id)) continue;
        const g = facts.groups.find((x) => x.id === id);
        if (!g) return `There is no power group called ${id.slice(0, 60)}.`;
        if (g.isExample) return LEAD_APPROVAL_WORDS.example;
        if (g.grantsAdmin || g.capabilities.some(isFloorCapability)) return LEAD_APPROVAL_WORDS.powerFloor;
      }
      return null;
    }
  }
}

/** What one lead-approved write changed, said without any member's personal data: names of fields, never values. */
export interface LeadApprovalSubject {
  /** A short sentence: "Changed a role card's words". */
  what: string;
  /** The role, draft or variable it reached, by id or key; null when the call names none. */
  target: string | null;
  /** The field names the write carried (approval fields and member ids left out). */
  changed: string[];
}

const keysOf = (v: unknown): string[] => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v as object) : []);
const idLike = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);

/** The record's subject for one lead-approved write. Pure. */
export function leadApprovalSubject(kind: LeadApprovedKind, path: string, body: Record<string, unknown> | undefined, seatRoleId?: string | null): LeadApprovalSubject {
  const segs = segmentsOf(path) ?? [];
  const b = withoutApproval(body);
  const top = Object.keys(b).filter((k) => k !== "userId");
  switch (kind) {
    case "role_text":
      return segs.length > 4
        ? { what: "Changed a role card's words", target: segs[4] ?? null, changed: top }
        : { what: "Created a role card", target: idLike(b.id) ?? idLike(b.name), changed: top };
    case "role_edit": {
      const nested = [...keysOf(b.words).map((k) => `words.${k}`), ...keysOf(b.parameters).map((k) => `parameters.${k}`)];
      return { what: "Changed a role's words in the role editor", target: segs[3] ?? null, changed: [...top.filter((k) => k !== "words" && k !== "parameters"), ...nested] };
    }
    case "role_draft":
      if (path.endsWith("/changes")) {
        return { what: `Drafted a role change (${String(b.op ?? "change").slice(0, 24)})`, target: idLike(b.orgRoleId) ?? segs[4] ?? null, changed: keysOf(b.payload) };
      }
      if (path.endsWith("/vision")) return { what: "Wrote an org chart draft's vision", target: segs[4] ?? null, changed: top };
      return { what: "Started an org chart draft", target: idLike(b.title), changed: top };
    case "seat":
      return { what: "Seated a member in a role", target: seatRoleId ?? segs[4] ?? null, changed: [] };
    case "unseat":
      return { what: "Ended a seating", target: seatRoleId ?? null, changed: [] };
    case "seat_note":
      return { what: "Changed a seating's note", target: seatRoleId ?? null, changed: top.filter((k) => k === "focus" || k === "note") };
    case "wording_variable":
      return { what: "Set a wording variable", target: segs[segs.length - 1] ?? null, changed: ["value"] };
    case "seat_power":
      return { what: "Gave a role more power groups", target: segs[3] ?? null, changed: ["roleIds"] };
  }
}

// ── PASTING A LIST IN THE PANEL ──────────────────────────────────────────────

export interface PastedPathsPlan {
  /** The whole list as it would be saved: every path already there, then the new ones. */
  merged: AllowedAdminPath[];
  added: AllowedAdminPath[];
  changed: Array<{ before: AllowedAdminPath; after: AllowedAdminPath }>;
  unchanged: number;
}

/**
 * A pasted list merged into the list on screen, by method and path, for Admin, Agents, "Paste a list".
 *
 * Nothing already on the list is ever dropped: a pasted path that is there already replaces its confirm and label,
 * and a new one is added at the end. The pasted list is read by the save parser itself, so a path the save would
 * refuse is refused here with the same reason, and the merged list is read again, which catches the hundred-path
 * limit. Pure; the person still presses Save, and the server reads it a third time.
 */
export function mergePastedAgentPaths(
  current: readonly AllowedAdminPath[],
  pasted: unknown,
  opts: { leadApprovedWrites?: boolean } = {},
): { ok: true; plan: PastedPathsPlan } | { ok: false; error: string } {
  let raw = pasted;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ok: false, error: "That is not JSON. Paste a list shaped like {\"paths\": [...]}." };
    }
  }
  if (Array.isArray(raw)) raw = { paths: raw };
  const read = parseAgentAdminPaths(raw, opts);
  if (!read.ok) return { ok: false, error: `In the pasted list: ${read.error}` };
  const key = (e: { method: string; path: string }) => `${e.method} ${e.path}`;
  const merged = current.map((e) => ({ ...e }));
  const added: AllowedAdminPath[] = [];
  const changed: PastedPathsPlan["changed"] = [];
  let unchanged = 0;
  for (const e of read.value.paths) {
    const at = merged.findIndex((x) => key(x) === key(e));
    if (at < 0) {
      if (!added.some((x) => key(x) === key(e))) {
        merged.push(e);
        added.push(e);
      }
      continue;
    }
    const before = merged[at];
    if (before.confirm === e.confirm && before.label === e.label) {
      unchanged++;
      continue;
    }
    merged[at] = e;
    changed.push({ before, after: e });
  }
  const whole = parseAgentAdminPaths({ paths: merged }, opts);
  if (!whole.ok) return { ok: false, error: `With the pasted paths added: ${whole.error}` };
  return { ok: true, plan: { merged, added, changed, unchanged } };
}
