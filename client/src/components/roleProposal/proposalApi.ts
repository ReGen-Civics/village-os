/**
 * The role proposal steps' calls (role proposals PR C), and the payload as the
 * page reads it. The contract is the server's (server/routes/roleProposals.ts,
 * #563 and #576): this file names its routes once and types what they send.
 *
 *   fetchMine         GET    /api/governance/role-proposals/mine
 *   startFromCard     POST   /api/governance/role-proposals/prefill
 *   fetchProposal     GET    /api/governance/role-proposals/:id
 *   saveProposal      PUT    /api/governance/role-proposals/:id
 *   discardDraft      DELETE /api/governance/role-proposals/:id
 *   fetchProposalCard GET    /api/governance/role-proposals/:id/card
 *   fetchSubmitWords  POST   /api/governance/role-proposals/:id/words
 *   setShare          POST   /api/governance/role-proposals/:id/share
 *   regenerateShare   POST   /api/governance/role-proposals/:id/share/regenerate
 *   shareOff          DELETE /api/governance/role-proposals/:id/share
 *   fetchComments     GET    /api/governance/role-proposals/:id/comments
 *   submitProposal    POST   /api/governance/role-proposals/:id/submit
 *   fetchShared       GET    /api/governance/role-proposals/shared/:token
 *   fetchSharedComments / postSharedComment   .../shared/:token/comments
 *
 * Every call carries the member's token and answers `{ ok: false, status,
 * error }` with the server's own sentence, so a page says what the server
 * said. A 400 also carries the `field` it named. An answer whose body was cut off
 * on its way is no answer: it reads as one that never came, so nothing is taken
 * for done on the strength of its first line.
 */
import type { BeyondAnswers } from "@shared/beyondTheRole";
// A value import of the runtime, so the build compiles the message below (config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { authToken } from "@/lib/gameApi";
import type { PlayerCardPayload } from "@shared/playerCardPayload";
import type { ConsentAnswer, ConsentState } from "@shared/roleProposalConsent";
import type { ProposalStatus, ShareAudience, SubmitRefusalKey, WordValue } from "@shared/roleProposals";
import type { SeatSettings } from "@shared/seatSettings";
import type { WorkPay } from "@shared/workValue";
import { readerLanguage } from "@/lib/readerLanguage";

export const PROPOSALS_URL = "/api/governance/role-proposals";

export type Answer<T> = { ok: true; data: T } | { ok: false; status: number; error: string; field?: string; body?: any };

/** The sentence for a call that never reached the server, in the reader's language. Call it when the answer is built. */
export const failed = (): string => i18n._(msg({ message: "That did not reach the server. Try again.", context: "role proposals, a call that never reached the server" }));

async function call<T>(path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: unknown, locale?: string, signal?: AbortSignal): Promise<Answer<T>> {
  const t = authToken();
  // A read that names the reader's language gets the card said in it (client/src/lib/readerLanguage.ts).
  const readIn = (readerLanguage(locale ?? "").headers as Record<string, string> | undefined) ?? {};
  try {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...readIn },
      ...(body !== undefined ? { body: JSON.stringify(body) } : method === "POST" ? { body: "{}" } : {}),
      ...(signal ? { signal } : {}),
    });
    const out = await res.json().catch(() => null);
    if (!res.ok) {
      // The sentence is `message`, or `error` itself when the route sends one there (a 400 names its field too).
      const sentence = typeof out?.message === "string" ? out.message : typeof out?.error === "string" && out.error.includes(" ") ? out.error : "";
      return {
        ok: false,
        status: res.status,
        error: sentence || failed(),
        ...(typeof out?.field === "string" ? { field: out.field } : {}),
        body: out,
      };
    }
    if (out === null) return { ok: false, status: 0, error: failed() };
    return { ok: true, data: out as T };
  } catch {
    return { ok: false, status: 0, error: failed() };
  }
}

/** One request, and no longer than `ms`: a line that never answers leaves nobody waiting on a button. */
export async function within<T>(ms: number, ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const clock = setTimeout(() => stop.abort(), ms);
  try {
    return await ask(stop.signal);
  } finally {
    clearTimeout(clock);
  }
}

// ── The payload ─────────────────────────────────────────────────────────────

/** One word field, posted against proposed. Gold when `changed`. */
export interface WordFieldOut {
  field: string;
  posted: WordValue;
  proposed: WordValue;
  changed: boolean;
}

export interface ProposalRoleOut {
  roleId: string;
  name: string;
  circle: { id: string; name: string } | null;
  live: boolean;
  fields: WordFieldOut[];
  changedCount: number;
  reviewOn?: string | null;
}

export interface NewRoleOut {
  id: string;
  name: string;
  circle: { id: string; name: string } | null;
  seats: number;
  fields: WordFieldOut[];
  reviewOn?: string | null;
}

export interface ConsentOut {
  state: ConsentState;
  /** The village's minimum of yeses when it sets one, else null or absent: today's rule (shared/proposalAskedRoles.ts). */
  needs?: number | null;
  words: string;
  closesAt: string | null;
  closesOn: string | null;
  asked: number;
  consented: number;
  objected: number;
  objections: string[];
  /** The titles of the roles the asked hold in the circle, for the tally (PR D). Absent from an older server. */
  roles?: { asked: string[]; consented: string[]; objected: string[] };
  record: string | null;
  you: { asked: boolean; answer: string | null; mayAnswer: boolean };
  /** An open round that can no longer reach the minimum of yeses (finding 57): never decided on its own. Absent from an older server. */
  stuck?: { needs: number; canAnswer: number; words: string } | null;
}

/** `POST /api/governance/role-applications/:id/consent`, what an asked holder's answer returns (PR B). */
export interface ConsentAnswerOut {
  answer: ConsentAnswer;
  carried: boolean;
  carriedWords: string | null;
  consent: ConsentOut;
}

export interface ShareOut {
  on: boolean;
  audience: ShareAudience;
  link: string | null;
  token: string | null;
  anyoneReaches: boolean;
  anyoneNote: string | null;
}

export interface SeasonWordsOut {
  aim: string | null;
  seasonalGoals: Array<{ title: string; doneWhen: string | null }>;
  servesGoals: Array<{ goal: string; howItHelps: string | null }>;
  /** The three answers, when this draft has them. Older drafts omit the field. */
  ownWords?: { love: string; offer: string; why: string };
  /** Beyond the role: the owner's read only (shared/roleProposals.ts seasonForReader). */
  beyond?: BeyondAnswers;
}

export interface ProposalOut {
  id: string;
  status: ProposalStatus;
  href: string;
  /** `begun`: the season is running already, on the village's own day, while its planning is still open. */
  target: { seasonId: string; name: string; startsOn: string; endsOn: string | null; begun?: boolean; ended: boolean } | null;
  targetWords: string | null;
  orgGoals: string[];
  roles: ProposalRoleOut[];
  newRoles: NewRoleOut[];
  limits: { maxRoles: number };
  frameworkTerms?: boolean;
  settings?: SeatSettings;
  season?: SeasonWordsOut;
  share?: ShareOut;
  mayEdit?: boolean;
  readyToSubmit?: boolean;
  submitBlocked?: string | null;
  /** The same reason by name (shared/roleProposals.ts SUBMIT_REFUSALS). Absent from an older server. */
  submitBlockedBy?: SubmitRefusalKey | null;
  /** The roles this member has asked for already, each with its application's page. Sent with their proposal when it is opened. */
  askedFor?: Record<string, string>;
  /** The roles they hold now, one entry for each agreement, and whether the terms on this draft are its own, word for word. Sent with it too. */
  held?: Array<{ roleIds: string[]; sameTerms: boolean }>;
  changesRoles?: boolean;
  application: { id: string; href: string } | null;
  consent: ConsentOut | null;
  decided: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  /** The village's day it was sent on. */
  submittedOn?: string | null;
}

export interface MineOut {
  nextSeason: { seasonId: string; name: string; startsOn: string; endsOn: string | null; begun?: boolean; goals: string[] } | null;
  nextSeasonWords: string | null;
  draftId: string | null;
  /** The names of the roles they hold that are on no proposal yet. */
  notProposed?: string[];
  proposals: ProposalOut[];
}

export interface CommentOut {
  id: string;
  text: string;
  mine: boolean;
  from?: string;
  writtenOn: string;
}

export interface SharedOut {
  proposal: ProposalOut;
  card: PlayerCardPayload | null;
  you: { isOwner: boolean; mayComment: boolean; tier: "member" | "public" };
}

/** What a PUT may carry: any of the four groups. A group sent replaces it whole. */
export interface ProposalUpdate {
  roles?: Array<{ roleId: string; words: Record<string, string | string[] | null>; reviewOn: string | null }>;
  newRoles?: Array<{ id?: string; circleId: string; seats?: number; words: Record<string, string | string[] | null>; reviewOn: string | null }>;
  settings?: SeatSettings;
  season?: SeasonWordsOut;
}

const one = (id: string) => `${PROPOSALS_URL}/${encodeURIComponent(id)}`;
const sharedPath = (token: string) => `${PROPOSALS_URL}/shared/${encodeURIComponent(token)}`;

export const fetchMine = () => call<MineOut>(`${PROPOSALS_URL}/mine`);
export const startFromCard = () => call<{ proposal: ProposalOut }>(`${PROPOSALS_URL}/prefill`, "POST");
export const fetchProposal = (id: string, signal?: AbortSignal) => call<{ proposal: ProposalOut }>(one(id), "GET", undefined, undefined, signal);
/** `signal` stops a save the page has given up on (./useAutosave.ts), so its late answer never overwrites a newer one. */
export const saveProposal = (id: string, update: ProposalUpdate, signal?: AbortSignal) => call<{ proposal: ProposalOut }>(one(id), "PUT", update, undefined, signal);
/** The draft goes for good; only its owner's, and only while it is a draft. */
export const discardDraft = (id: string) => call<{ success: boolean }>(one(id), "DELETE");
export const fetchProposalCard = (id: string, locale?: string) => call<PlayerCardPayload>(`${one(id)}/card`, "GET", undefined, locale);
/** `whoApproves` names who adopts it in this village, read from who holds the power (E8); an older server sends none. */
export const fetchSubmitWords = (id: string, signal?: AbortSignal) =>
  call<{ title: string; body: string; money: boolean; intent: string; whoApproves?: string | null }>(`${one(id)}/words`, "POST", undefined, undefined, signal);
export const setShare = (id: string, audience: ShareAudience) => call<{ share: ShareOut }>(`${one(id)}/share`, "POST", { audience });
export const regenerateShare = (id: string, audience: ShareAudience) => call<{ share: ShareOut }>(`${one(id)}/share/regenerate`, "POST", { audience });
export const shareOff = (id: string) => call<{ share: ShareOut }>(`${one(id)}/share`, "DELETE");
export const fetchComments = (id: string) => call<{ comments: CommentOut[] }>(`${one(id)}/comments`);
export const submitProposal = (id: string, alignedWords?: string, signal?: AbortSignal) =>
  call<{ proposal: ProposalOut | null; seasonPlanSaved: boolean; status?: string; message?: string }>(`${one(id)}/submit`, "POST", alignedWords === undefined ? {} : { alignedWords }, undefined, signal);
export const fetchShared = (token: string, locale?: string) => call<SharedOut>(sharedPath(token), "GET", undefined, locale);
export const fetchSharedComments = (token: string) => call<{ comments: CommentOut[] }>(`${sharedPath(token)}/comments`);
export const postSharedComment = (token: string, text: string) => call<{ comments: CommentOut[] }>(`${sharedPath(token)}/comments`, "POST", { text });

/** An asked holder consents or objects, keyed by the application their bell notice links (PR D). */
export const consentUrl = (applicationId: string) => `/api/governance/role-applications/${encodeURIComponent(applicationId)}/consent`;
export const answerConsent = (applicationId: string, answer: ConsentAnswer, reason?: string) =>
  call<ConsentAnswerOut>(consentUrl(applicationId), "POST", answer === "object" ? { answer, reason } : { answer });

/** One adviser's comment as the page reads it: the words, the day, and the advising roles of its author, never a name. */
export interface AdviceOut {
  text: string;
  on: string;
  roles: string[];
}

/** An adviser leaves advice on a role proposal (shared/proposalAskedRoles.ts). It never counts toward consent. */
export const giveAdvice = (applicationId: string, text: string) =>
  call<{ advice: AdviceOut[] }>(`/api/governance/role-applications/${encodeURIComponent(applicationId)}/advice`, "POST", { text });

// ── What the pick step reads beside the proposal ────────────────────────────

/** A role in `/api/org` as the pick step reads it. Holders are read for their ids only, never printed. */
export interface OrgRoleIn {
  id: string;
  name: string;
  circleId: string | null;
  seats: number;
  state?: string;
  holderCount?: number;
  holders?: Array<{ userId?: string | null; name?: string | null }>;
  isExample?: boolean;
  runbook?: string | null;
  /** What the role pays, at the `terms.read` tier (server/lib/workPay.ts). Absent below it. */
  pay?: WorkPay | null;
}

export interface OrgCircleIn {
  id: string;
  name: string;
  purpose?: string | null;
  isExample?: boolean;
  status?: string;
}

/** Applications as the list sends them, read for counts only: nobody's name is drawn. */
export interface ApplicationCountIn {
  status: string;
  candidate?: { id?: string | null };
  seats?: Array<{ id: string }>;
}

export const fetchApplicationsForCounts = () => call<{ applications: ApplicationCountIn[] }>("/api/governance/role-applications");

// ── An agent proposed by its keeper (0374, server/routes/agentRoleProposals.ts) ──

export interface AgentFormOut {
  season: { id: string; name: string | null; startsOn: string } | null;
  term: { startsOn: string; endsOn: string } | null;
  roles: Array<{ id: string; name: string; circle: string; aim: string | null }>;
  agents: Array<{ id: string; name: string; reach: Array<{ scope: string; words: string }> }>;
  keeper: { id: string; name: string };
  switchOffPlatform: string;
  message?: string;
  noAgents?: string;
}

export interface AgentProposalIn {
  agentUserId: string;
  keeper: boolean;
  what: string;
  switchOff: string;
  why: string;
  aim: string;
  roles: Array<{ roleId: string; note: string }>;
}

/** `GET /api/governance/agent-proposals/form`: the roles an agent may hold and the agents to pick. */
export const fetchAgentForm = () => call<AgentFormOut>("/api/governance/agent-proposals/form");
/** `POST /api/governance/agent-proposals`: the keeper sends it; the circle is asked. */
export const sendAgentProposal = (body: AgentProposalIn) => call<{ sent: true; id: string; href: string; message: string }>("/api/governance/agent-proposals", "POST", body);
