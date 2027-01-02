/**
 * The member door's client half (seat settings PR4): read one application, and
 * the three acts a page can take on it.
 *
 * Every call carries the member's token. The read answers 401 to anybody who
 * does not hold terms.read, and the page says "members read applications"
 * rather than "something went wrong", so the status travels with the answer.
 */
// A value import of the runtime, so the build compiles this file's messages (client/src/config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { BeyondAnswers } from "@shared/beyondTheRole";
import type { ProposalGoal } from "@shared/proposalGoals";
import { authToken } from "@/lib/gameApi";
import type { RenewalRisk } from "@shared/renewalPay";
import type { ApplicationStatus } from "@shared/seatApplications";
import type { ServedAlignment } from "@/components/alignment/alignmentsApi";
import type { AdviceOut, ConsentOut } from "@/components/roleProposal/proposalApi";

export interface ServedApplication {
  id: string;
  href: string;
  status: ApplicationStatus;
  statusWords: string;
  /** The application whose terms this one amends (seat settings PR8), or null. */
  supersedesId?: string | null;
  /**
   * Whether this reader may read the saved split a decider kept in Compare (the split route's own test:
   * `intake.moderate`, or holding the role that welcomes people). Only the one-application read says it; the page asks
   * the split only when it is true, so nobody else's page carries the route's 401.
   */
  readsSavedSplit?: boolean;
  /** Whether this reader has a walkthrough to read (the walkthrough route's own test). Only the one-application read says it. */
  readsWalkthrough?: boolean;
  /** They hold the role now and accepting would be asked about first (shared/renewalPay.ts). Only the one-application read says it, to whoever may adopt. */
  renewal?: RenewalRisk;
  candidate: { id: string; name: string | null };
  seats: Array<{ id: string; name: string; aim: string | null }>;
  note: string | null;
  /** The goals for the first moon: the member's list, or an older application's words as one goal (joining lane PR 1). */
  goals?: ProposalGoal[];
  /** About you (joining lane PR 2): sent only to the people who decide it, never to anybody else. */
  /** The terms we offer, with the history: the deciders only (joining lane PR 4). */
  offer?: import("@/components/openProposal/TermsWeOffer").ServedDeciderOffer | null;
  /**
   * Beyond the role (shared/beyondTheRole.ts): the four answers as written, for the people who decide, the welcoming
   * role, the people asked, and the candidate themselves. Null for anyone else, and when nothing was written.
   */
  beyond?: BeyondAnswers | null;
  aboutYou?: { references: Array<{ name: string; how: string; contact: string }>; about: { based?: string; languages?: string; story?: string }; backgroundCheck: { needed: boolean; because: "no_references" | "role" | null; consent?: { at: string; version: string } } | null } | null;
  /** For the candidate: how many references they gave, a count and nothing more. */
  referencesGiven?: number | null;
  /** What is left of the older words beside the goals: the aim and the terms choice. */
  deliverables: string | null;
  settings: unknown;
  term: { endsOn: string; followsSeason: boolean; seasonId: string | null };
  startsOn: string | null;
  adoptedVia: "holder" | "ballot" | null;
  adoptedBy: string | null;
  ballotId: string | null;
  /** True when the village's vote carried and the decision has not landed yet. */
  carried?: boolean;
  decidedAt: string | null;
  /** The day it was decided, in the village's calendar. */
  decidedOn?: string | null;
  createdAt: string | null;
  /** The words the parties align with, and where each party stands (PR5). */
  alignment?: ServedAlignment;
  /**
   * The role proposal it came from (role proposals PR B): where the circle's
   * consent stands for this reader, and the decision record in words once
   * adopted. Null for an ordinary application; absent from an older server.
   */
  proposal?: {
    id: string;
    changesRoles: boolean;
    consent: ConsentOut | null;
    decided: string | null;
    /** The advice on it, never counted toward consent (shared/proposalAskedRoles.ts). Null for a reader it is not for. */
    advice?: AdviceOut[] | null;
    /** This reader holds an advising role and may still advise. */
    mayAdvise?: boolean;
  } | null;
  /** Who adopts it in this village, in words, while it waits (E8); null once decided, absent from the list. */
  whoAdopts?: string | null;
  you?: {
    isCandidate: boolean;
    mayAdopt: boolean;
    mayEditTerms?: boolean;
    mayPutToVillage: boolean;
    mayWithdraw: boolean;
    holdsThePower: boolean;
  };
}

export type ApplicationAnswer<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

const headers = (): Record<string, string> => {
  const t = authToken();
  return { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
};

async function call<T>(path: string, method: "GET" | "POST" = "GET"): Promise<ApplicationAnswer<T>> {
  try {
    const res = await fetch(path, { method, headers: headers(), ...(method === "POST" ? { body: "{}" } : {}) });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, error: String(body?.message ?? body?.error ?? i18n._(msg({ message: "Something went wrong. Try again", context: "role application, a call failed" }))) };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, status: 0, error: i18n._(msg({ message: "Nothing answered. Check your connection and try again", context: "role application, no answer from the village" })) };
  }
}

const base = (id: string) => `/api/governance/role-applications/${encodeURIComponent(id)}`;

export const fetchApplication = (id: string) => call<{ application: ServedApplication }>(base(id));
/** Every application, for a reader holding terms.read. The profile keeps the reader's own open ones. */
export const fetchApplications = () => call<{ applications: ServedApplication[] }>("/api/governance/role-applications");
export const adoptApplication = (id: string) => call<{ status: ApplicationStatus; message?: string }>(`${base(id)}/adopt`, "POST");
export const withdrawApplication = (id: string) => call<{ status: ApplicationStatus }>(`${base(id)}/withdraw`, "POST");
