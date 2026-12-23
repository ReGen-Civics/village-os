/**
 * THE CROWDPOOL'S 7-DAY MEMBER NOTICE (K14, under K6; crowdpool lane ENGINE).
 *
 * K6: a steward never acts on an offer that names them while another holder of `crowdpool.manage` exists. With none
 * (a small village whose one steward is a co-founder), the act opens a 7-day member notice that a village vote can
 * stop, and then lets the act go ahead. K14: ENGINE builds it once, for the steward's acts on an offer and for FLOW's
 * first key on a delivery (`NOTICE_REQUIRED`). Money in keeps its own notice (`in_notice`), and no notice here ever
 * stands in for a second key on cash or goods: money in's sign-off decides that alone.
 *
 * HOW IT RUNS:
 *   1. The press that needs another holder, finding none, opens a notice for exactly that act on exactly that offer
 *      (`act` and its `params`, `noticeActKey`), and with it a village vote (`CROWDPOOL_NOTICE`, the existing ballot
 *      engine) that asks one question: stop it? The act does not happen; the answer is `NOTICE_RUNNING`.
 *   2. The vote runs the notice's 7 days. A vote that carries stops the notice (`stopped`), and the act never goes
 *      ahead while the offer stays as it was. A vote that fails, or that too few vote on, stops nothing.
 *   3. Once the 7 days have passed and the vote has closed without stopping it, the notice has passed. The SAME press
 *      by a steward then goes ahead, once (`acted`), judged by every other rule on the offer as it then stands.
 *
 * WHAT ENDS ONE WITHOUT THE ACT (decided by ENGINE, the coordinator's defaults of 2026-12-22):
 *   - the person edits the offer, it moves to another state, or its campaign changes status: the offer is no longer
 *     the one the village was told about (`offer-changed`, by the fingerprint below, read at every press);
 *   - the offer or its campaign ends (withdrawn, removed: `offer-ended`);
 *   - another holder of the power is seated: the ordinary route opens, and that holder acts (`other-holder`);
 *   - the vote is withdrawn or never lands (`vote-withdrawn`, `vote-unlanded`): fail closed.
 *   A press after an end opens a fresh notice on the offer as it now stands.
 *
 * A campaign marked TEST (K46) opens no village vote: nothing of a TEST campaign reaches the members. Its notice runs
 * its 7 days and passes with no vote, which is enough to try the flow, since a TEST campaign never issues anything.
 *
 * This file is pure: the shapes both sides read, and the arithmetic. The table is server/repos/crowdpoolNotices.ts.
 */

/** The ballot subject of the stop vote (`ballots.subject_type`). */
export const CROWDPOOL_NOTICE = "crowdpool_notice";

/** How long a notice runs. K6's "7-day member notice". */
export const NOTICE_DAYS = 7;

/** The acts a notice can stand for. Each is one press of one route. */
export const NOTICE_ACTS = ["move", "lot", "agree", "offer-place", "accept-all", "delivery-confirm"] as const;
export type NoticeAct = (typeof NOTICE_ACTS)[number];

/** open: running; passed: ran its days unstopped, the act may go ahead once; acted: it did. stopped and ended never act. */
export const NOTICE_STATES = ["open", "passed", "acted", "stopped", "ended"] as const;
export type NoticeState = (typeof NOTICE_STATES)[number];

/** Why a notice ended without its act. */
export const NOTICE_END_REASONS = ["offer-changed", "offer-ended", "other-holder", "vote-withdrawn", "vote-unlanded", "no-vote"] as const;
export type NoticeEndReason = (typeof NOTICE_END_REASONS)[number];

/** What each act pins: the press that goes ahead must be this one, with these values. */
export interface NoticeParams {
  move: { to: string; lotId: string | null };
  lot: { lotId: string | null };
  agree: { partId: string; valueMinor: number | null; addOn: "accepted" | "declined" | null; secondKey: boolean };
  "offer-place": Record<string, never>;
  "accept-all": Record<string, never>;
  "delivery-confirm": { deliveryId: string };
}

/** One act and its values, as a press names it. */
export type NoticeAsk = { [A in NoticeAct]: { act: A; params: NoticeParams[A] } }[NoticeAct];

/** The notice as the steward's offer read carries it (ROOM's gap 8), and as the room shows it. */
export interface CrowdpoolNoticeView {
  id: string;
  act: NoticeAct;
  params: Record<string, unknown>;
  state: NoticeState;
  opensAt: string;
  endsAt: string;
  stoppedAt: string | null;
  endedAt: string | null;
  endReason: NoticeEndReason | null;
  actedAt: string | null;
  /** The stop vote; null for a TEST campaign, which asks the members nothing. */
  ballotId: string | null;
  test: boolean;
}

/** JSON with its keys in code-unit order at every depth, so two presses with the same values give the same text. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}

/** The act and its values as one string: a notice stands for exactly this press and no other. */
export function noticeActKey(ask: NoticeAsk): string {
  return `${ask.act}:${canonicalJson(ask.params)}`;
}

/** What of an offer, its campaign and its state the village was told about. Steward-set values are not in it. */
export interface NoticeFacts {
  campaignStatus: string;
  state: string;
  seatKind: string;
  place: unknown;
  holders: ReadonlyArray<{ ref: string; userId: string | null; emailKey?: string | null }>;
  /** The person's parts as they stated them: each part without the fields a steward writes. */
  parts: ReadonlyArray<Record<string, unknown>>;
}

/** Fields a steward writes on a part (an agreed value, a proposal waiting for a second key): never in the fingerprint. */
const STEWARD_PART_FIELDS = new Set(["agreedValueMinor", "agreedBy", "agreedAt", "agreedSecondKeyBy", "pendingValueMinor", "pendingBy", "applicationId", "openProposalId"]);

/** The text a notice's fingerprint is taken over: the same text for the same offer, whatever order its rows came back in. */
export function noticeFactsText(f: NoticeFacts): string {
  const holders = [...f.holders].map((h) => ({ ref: h.ref, userId: h.userId ?? null, emailKey: h.emailKey ?? null })).sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  const parts = [...f.parts]
    .map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !STEWARD_PART_FIELDS.has(k))))
    .sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  return canonicalJson({ campaignStatus: f.campaignStatus, state: f.state, seatKind: f.seatKind, place: f.place, holders, parts });
}

/** A vote's outcome as the notice keeps it. */
export type NoticeVoteOutcome = "passed" | "failed" | "no_quorum";

/**
 * Whether an open notice has passed at `now`: its days are over, and its vote closed without stopping it (a TEST
 * campaign's has no vote). An open notice with no vote outside a TEST campaign never passes: fail closed.
 */
export function noticePasses(n: { state: NoticeState; endsAt: Date; ballotId: string | null; voteOutcome: NoticeVoteOutcome | null; test: boolean }, now: Date): boolean {
  if (n.state !== "open" || now.getTime() < n.endsAt.getTime()) return false;
  if (n.ballotId === null) return n.test;
  return n.voteOutcome === "failed" || n.voteOutcome === "no_quorum";
}
