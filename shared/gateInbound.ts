/**
 * THE GATE'S INBOUND TABS: QUESTIONS, JOINING AND INVESTORS (the lead, 30 Nov 2026, item 5, and his four answers the
 * same day). The forms people send through the village's doors stand on the one Gate board beside Roles and Ventures,
 * with the same tools on every card: people's votes, comments and the story.
 *
 *   - WHO READS: Questions and Joining, the board's own readers (the onboarding role's holders and anyone
 *     `intake.moderate` lets read the desk). Investors, admins and founders only. An agent account reads none (the
 *     applicant doors' guard), and a person's own connector reads only as far as that person may.
 *   - WHERE A MOVE HAPPENS: on the board, one step at a time, with one confirm that says what happens and who is told.
 *     Accepting a membership letter or a request to join (either one admits a member) or an investor's answer (it opens
 *     the investor page to them) stays on the form's own page, as Accept and Decline stay on a proposal's page.
 *   - A CARD'S REF is `sub-<the submission's id>`: never an application ref (shared/applicationReview.ts `kindOfRef`
 *     stays `op-` and `sa-`), so no application path ever reads one.
 *
 * PURE: no I/O. The server reads the rows (server/repos/gateInbound.ts); the board draws them.
 */

import type { LetterState } from "./letterAnswer";

export const INBOUND_TABS = ["questions", "joining", "investors"] as const;
export type InboundTab = (typeof INBOUND_TABS)[number];

/**
 * Which forms stand in which tab (the coordinator's list, 30 Nov 2026). Questions: Ask for the Details, contact
 * requests, partnership offers and requests to visit; press and volunteer join it once those forms exist.
 */
export const INBOUND_TYPES: Readonly<Record<InboundTab, readonly string[]>> = {
  questions: ["prosperity-packet", "contact", "partner", "visit-inquiry"],
  joining: ["membership-request", "membership-508", "resident"],
  investors: ["investor-interest", "investor"],
};

/** The tab a form type stands in, or null for a form no tab holds. */
export function inboundTabOf(type: string): InboundTab | null {
  for (const tab of INBOUND_TABS) if (INBOUND_TYPES[tab].includes(type)) return tab;
  return null;
}

/** Whether only admins and founders read this tab (the lead, 30 Nov 2026: investors). */
export const adminsOnly = (tab: InboundTab): boolean => tab === "investors";

/** The steps a form walks on the board, in order: the pipeline's own statuses (server/index.ts), declined aside. */
export const INBOUND_STEPS = ["new", "reviewing", "in-conversation", "accepted"] as const;
export type InboundStep = (typeof INBOUND_STEPS)[number];

/** The board's columns: the steps a form still waits at. Accepted and declined forms have left the board. */
export const INBOUND_COLUMNS = ["new", "reviewing", "in-conversation"] as const;
export type InboundColumn = (typeof INBOUND_COLUMNS)[number];

/** A form still on the board. A form with no status yet is new. */
export const onBoard = (status: string): status is InboundColumn => (INBOUND_COLUMNS as readonly string[]).includes(status);

/** Forms whose acceptance admits a member or opens the investor page: accepted on the form's own page, never by a move. */
const ACCEPTED_ON_ITS_PAGE = new Set(["membership-508", "membership-request", "investor-interest", "investor"]);

/** The step a move from the board takes this form to, or null when the next step is not a move here. */
export function nextInboundStep(type: string, status: string): InboundStep | null {
  const i = (INBOUND_STEPS as readonly string[]).indexOf(status);
  if (i < 0 || i >= INBOUND_STEPS.length - 1) return null;
  const next = INBOUND_STEPS[i + 1];
  if (next === "accepted" && ACCEPTED_ON_ITS_PAGE.has(type)) return null;
  return next;
}

/** Whether accepting this form happens on its own page (the board says so, and opens it). */
export const acceptedOnItsPage = (type: string): boolean => ACCEPTED_ON_ITS_PAGE.has(type);

const FORM_REF = /^sub-[A-Za-z0-9_-]{4,58}$/;
/** The board's ref for a submission. */
export const formRefOf = (id: string): string => `sub-${id}`;
/** The submission id a form card's ref names, or null for a ref that is not a form card's. */
export function formIdOf(ref: unknown): string | null {
  return typeof ref === "string" && FORM_REF.test(ref) ? ref.slice(4) : null;
}

/** One form as the board reads it (`GET /api/admin/gate-cards/inbound`). Contact details are not on it. */
export interface InboundCard {
  ref: string;
  id: string;
  type: string;
  /** The name they gave, or null. */
  name: string | null;
  /** When it arrived (ISO). */
  arrived: string | null;
  status: InboundColumn;
  /** Sent by a member (signed in), who is told when it moves in the village; a stranger is told nothing by a move. */
  member: boolean;
  /** The step a move would take it to, or null. */
  next: InboundStep | null;
  /** Whether the person is told when it moves to `next` (a member, and a move that has words). */
  toldOnNext: boolean;
  /**
   * An investor interest form only (the Investors tab, an admin's or a founder's alone): how the person reached the
   * village, the server's own key-holder test (shared/investorInterest.ts `namesAHolder`). "Let them in" is offered for
   * an account or an address the entrance proved, never for an address nobody proved: that key would open the page to
   * nobody (the lead, 2 Dec 2026: "Let them in" on the Gate card too).
   */
  reached?: InvestorReached;
  /** The form's task id in Sera, when it is one of Sera's tasks (shared/submissionHandling.ts): a reason kept on Remove,
   *  Redirect or a decision is told to Sera only then, as on the forms desk. An id, never the form's words. */
  seraTaskId?: string;
  /** The last letter somebody here wrote back (shared/formLetter.ts): when, their first name and what became of it. */
  replied?: { at: string; by: string | null; letter: LetterState };
}

/** How an investor reached the village: by their account, from an address the entrance proved, or one nobody proved. */
export type InvestorReached = "account" | "proven" | "unproven";

/** `GET /api/admin/gate-cards/inbound`: the cards by tab, each tab only for a reader who may read it. */
export interface InboundRead {
  tabs: Partial<Record<InboundTab, InboundCard[]>>;
  /** Whether this reader may move a form (`intake.moderate`, the pipeline route's own gate). */
  mayMove: boolean;
  /** Whether the form's own page opens for this reader (the forms desk is an admin's or a founder's today). */
  mayOpen: boolean;
}
