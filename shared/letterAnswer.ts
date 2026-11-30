/**
 * WHAT REALLY HAPPENED TO AN APPLICANT'S LETTER (QA pass 4, P4-3: with no mail connected the Gate said "Done. Maya
 * has been told by email" while no email went and the server logged "did not go by email: skipped").
 *
 * Every route an act at the Gate runs answers with `letter`, one of:
 *   - `sent`      the provider took it (or took it earlier under the same key: `earlier`);
 *   - `queued`    it waits in the post office's outbox and goes when the outbox is drained;
 *   - `not_sent`  it did not go, and `why` says why in the words the decide routes already use (`NotSentWhy`);
 *   - `none`      this act sent no letter to the applicant at all.
 * The page says that answer after the press, never the act's promise. Before the press, the walkthrough's `mail`
 * says whether this village can send email at all, so a consequence line never promises a letter that cannot go.
 *
 * PURE and shared: the server folds the post office's results into one answer here, and the client reads the same type.
 */
import type { NotSentWhy } from "./openProposalDecide";

export type LetterState = "sent" | "queued" | "not_sent" | "none";

export interface LetterAnswer {
  state: LetterState;
  /** Why it did not go, when `state` is `not_sent`. */
  why?: NotSentWhy;
  /** The same letter had already gone under the same key, so nothing new went now. */
  earlier?: true;
}

/** Whether this village can send email at all: a provider key and a sender. `unknown` when the server could not say. */
export type MailReadiness = "ready" | "not_connected" | "unknown";

/** One post office answer, as `PostResult` carries it (shared/comms/contracts.ts). */
export interface PostedLetter {
  status: string;
  reason?: string | null;
}

const WENT = new Set(["sending", "sent", "delivered"]);

/** Why one posted letter did not go, in `NotSentWhy` words. A missing key or sender is "not set up", as either one is. */
export function whyNotPosted(r: PostedLetter): NotSentWhy {
  if (r.reason === "not_configured" || r.reason === "no_api_key" || r.reason === "no_sender") return "not_set_up";
  if (r.reason === "bad_address") return "bad_address";
  return "failed";
}

/** The answer for one posted letter. */
export function answerOfPost(r: PostedLetter): LetterAnswer {
  if (WENT.has(r.status)) return { state: "sent" };
  if (r.status === "duplicate") return { state: "sent", earlier: true };
  if (r.status === "queued") return { state: "queued" };
  return { state: "not_sent", why: whyNotPosted(r) };
}

/**
 * The one answer for every letter an act posted to the applicant. Nothing posted: `none`. Any letter that did not go
 * makes the whole answer `not_sent` (the first such letter's reason), because a line saying "told" would then be false;
 * otherwise any letter still waiting makes it `queued`; otherwise `sent`.
 */
export function letterAnswerOf(posted: readonly PostedLetter[]): LetterAnswer {
  if (!posted.length) return { state: "none" };
  const answers = posted.map(answerOfPost);
  const notSent = answers.find((a) => a.state === "not_sent");
  if (notSent) return notSent;
  if (answers.some((a) => a.state === "queued")) return { state: "queued" };
  return answers.every((a) => a.earlier) ? { state: "sent", earlier: true } : { state: "sent" };
}

/** A `letter` read off a route's answer, or null when the answer carries none (an older server, or a refusal). */
export function readLetterAnswer(body: unknown): LetterAnswer | null {
  const l = (body as { letter?: unknown } | null)?.letter as Partial<LetterAnswer> | undefined;
  if (!l || typeof l !== "object") return null;
  if (l.state !== "sent" && l.state !== "queued" && l.state !== "not_sent" && l.state !== "none") return null;
  const why = l.why === "not_set_up" || l.why === "bad_address" || l.why === "no_address" || l.why === "failed" ? l.why : undefined;
  return { state: l.state, ...(why ? { why } : {}), ...(l.earlier === true ? { earlier: true as const } : {}) };
}

/** The walkthrough's `mail`, read safely. */
export function readMailReadiness(v: unknown): MailReadiness {
  return v === "ready" || v === "not_connected" ? v : "unknown";
}
