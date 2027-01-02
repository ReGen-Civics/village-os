/**
 * THE CROWDPOOL'S MEMBER NOTICE (K49, which replaces K14's notice per act; under K6; crowdpool lane ENGINE).
 *
 * K6: a steward never answers an offer that names them while somebody else holds `crowdpool.manage`. With nobody else
 * (a small village whose one steward is a co-founder), the village is told and may stop it. K49 builds that around the
 * OFFER:
 *
 *   1. A press by a steward named on the offer, with nobody else to answer it, writes nothing and answers
 *      `NOTICE_NEEDED`. The room then shows one panel with what members will read, word for word, and one button that
 *      opens the notice: the steward's consent to show those figures. One live notice an offer, one vote, one bell.
 *   2. It covers the whole answer to that offer as sent: agreeing values at or under what the person stated (K18),
 *      shortlisting and accepting. A lot only when the notice names it. Waitlisting and an add-on's value are somebody
 *      else's (K51 point 6).
 *   3. Passed, those acts go ahead for `coverDays`, each checked again under the campaign lock with the fingerprint, in
 *      the transaction that writes. Then it expires.
 *   4. A stop is final in that campaign, and covers the offer as well as the person (K51 point 2): the person stopped
 *      answers no offer that names them, nobody named on the stopped offer answers it, and nobody answers their own
 *      offer that names the person stopped. Somebody named on none of them still answers.
 *   5. The vote and the permission are two things (K51 point 1). Ending a notice takes back the permission only: its
 *      vote runs its full days (server/lib/ballots.ts refuses every early close and every withdrawal for this subject),
 *      and a vote that carries stops the person whatever state the notice is in.
 *   6. The roll leaves out everyone the offer names, and no delegated vote passes through them.
 *   7. More yes than no stops it, with a turnout of `turnoutPct` or the village's own lower number. A tie stops nothing.
 *
 * This file is pure: the numbers, the shapes, and the rules both sides read. The table is server/repos/crowdpoolNotices.ts.
 */

/** The ballot subject of the stop vote (`ballots.subject_type`). */
export const CROWDPOOL_NOTICE = "crowdpool_notice";

/** Who opens and, when a notice ends on its own, closes the stop vote: the system, never a person. */
export const NOTICE_SYSTEM = "sys:crowdpool-notice";

/**
 * K49's numbers, in ONE place: Rye may change them (point 7). The vote runs `voteDays`; a passed notice covers its acts
 * for `coverDays`; more yes than no stops it once `turnoutPct` of the roll has voted (or the village's own quorum, when
 * that is lower); a notice left with no vote after `healMinutes` adopts the vote that names it, or ends.
 */
export const NOTICE_RULES = { voteDays: 7, coverDays: 30, turnoutPct: 20, healMinutes: 5 } as const;

/** open: the vote runs; passed: the acts it covers may go ahead; stopped: final; ended and expired: over without a stop. */
export const NOTICE_STATES = ["open", "passed", "stopped", "ended", "expired"] as const;
export type NoticeState = (typeof NOTICE_STATES)[number];

/** Why a notice ended without a stop. */
export const NOTICE_END_REASONS = ["offer-changed", "offer-ended", "vote-unlanded", "no-vote"] as const;
export type NoticeEndReason = (typeof NOTICE_END_REASONS)[number];

/** The notice as the steward's offer read carries it, and as the room shows it. */
export interface CrowdpoolNoticeView {
  id: string;
  state: NoticeState;
  /** The lot the notice names, for an offer of a lot; null for a seat or no place. */
  lotId: string | null;
  opensAt: string;
  /** When the vote closes. */
  endsAt: string;
  /** Passed: until when its acts may go ahead. */
  coversUntil: string | null;
  stoppedAt: string | null;
  endedAt: string | null;
  endReason: NoticeEndReason | null;
  /** The stop vote; null for a TEST campaign, which asks the members nothing. */
  ballotId: string | null;
  /** K51 point 1: the notice ended, and its vote still runs (or has closed and is not yet read): it still counts. */
  voteStillCounts: boolean;
  test: boolean;
}

/** The turnout the stop needs: `turnoutPct`, or the village's own quorum when that is lower. */
export function noticeTurnoutPct(villageQuorumPct: number): number {
  const village = Number.isFinite(villageQuorumPct) ? Math.max(0, villageQuorumPct) : NOTICE_RULES.turnoutPct;
  return Math.min(NOTICE_RULES.turnoutPct, village);
}

/** How many people must vote for a stop to count, on a roll of `rollSize` (the engine's quorum, read as heads). */
export function noticeTurnoutHeads(rollSize: number, turnoutPct: number): number {
  return Math.ceil((Math.max(0, rollSize) * turnoutPct) / 100);
}

/** The rule in people, as the page and the words say it. */
export function noticeRuleSentence(rollSize: number, turnoutPct: number): string {
  const heads = Math.max(1, noticeTurnoutHeads(rollSize, turnoutPct));
  return `At least ${heads} of ${rollSize} vote, and more say yes than no.`;
}

/** JSON with its keys in code-unit order at every depth, so the same facts give the same text. */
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

/**
 * What the village was told about (point 3): the offer as its person sent it, the campaign's token rate, the lot the
 * notice names (its label, place and price) and its category's minimum. Never what a steward or a delivery writes.
 */
export interface NoticeFacts {
  seatKind: string;
  /** The person's place, without the lot a steward assigns. */
  place: unknown;
  holders: ReadonlyArray<{ ref: string; userId: string | null; emailKey?: string | null }>;
  parts: ReadonlyArray<Record<string, unknown>>;
  rate: unknown;
  lot: { id: string; label: unknown; place: unknown; minimumMinor: unknown } | null;
  categoryMinimumMinor: unknown;
}

/** Fields a steward or a delivery writes on a part: never in the fingerprint (review M8). */
const NOT_THE_PERSONS = new Set(["agreedValueMinor", "agreedBy", "agreedAt", "agreedSecondKeyBy", "pendingValueMinor", "pendingBy", "applicationId", "openProposalId", "deliveredMinor", "addOn"]);

/** The text a notice's fingerprint is taken over: the same for the same facts, whatever order rows came back in. */
export function noticeFactsText(f: NoticeFacts): string {
  const holders = [...f.holders].map((h) => ({ ref: h.ref, userId: h.userId ?? null, emailKey: h.emailKey ?? null })).sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  const parts = [...f.parts]
    // An add-on came after the offer was sent: the notice is about the offer as sent.
    .filter((p) => p.addOn === undefined || p.addOn === null)
    .map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !NOT_THE_PERSONS.has(k))))
    .sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  const place = f.place && typeof f.place === "object" ? Object.fromEntries(Object.entries(f.place as Record<string, unknown>).filter(([k]) => k !== "assignedLotId")) : f.place;
  return canonicalJson({ seatKind: f.seatKind, place, holders, parts, rate: f.rate ?? null, lot: f.lot, categoryMinimumMinor: f.categoryMinimumMinor ?? null });
}

/** One press, as the notice judges it (point 2). */
export type NoticeAct =
  | { act: "value"; valueMinor: number | null; ceilingMinor: number | null; needsSecondKey: boolean; addOn: boolean }
  | { act: "shortlist"; lotId: string | null }
  | { act: "waitlist"; positionAsked: boolean }
  | { act: "lot"; lotId: string | null }
  | { act: "accept"; lotId: string | null }
  | { act: "other" };

/**
 * Whether a passed notice covers this press: agreeing a value at or under the person's own figure on a part of the
 * offer as sent, shortlisting and accepting on the lot the notice names (or on no lot, for a seat), and assigning that
 * lot. Clearing a value, a value that needs a second key, an add-on's value or answer, another lot, waitlisting,
 * declining and sending it back are not the answer the village was told about: somebody else answers those (K51 point
 * 6: so the words hold as they are, and no order of waiting is needed).
 */
export function noticeCovers(noticeLotId: string | null, a: NoticeAct): boolean {
  switch (a.act) {
    case "value":
      return a.valueMinor !== null && a.ceilingMinor !== null && !a.needsSecondKey && !a.addOn && a.valueMinor <= a.ceilingMinor;
    case "shortlist":
    case "accept":
      return a.lotId === noticeLotId;
    case "lot":
      return a.lotId !== null && a.lotId === noticeLotId;
    case "waitlist":
    case "other":
      return false;
  }
}

/**
 * K51 point 7: what a title, a label or a name may carry into the vote's sentence. Quotation marks, control characters
 * and text-direction marks come out, so nothing can close the vote's own quotes, break its line, or turn its text round.
 */
const NOT_IN_A_SENTENCE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029"\u00ab\u00bb\u2039\u203a\u201c\u201d\u201e\u201f\u2033\u2036\u301d\u301e\u301f\uff02\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;

/** The campaign's title (or a lot's label) as the vote names it: one line, at most `max` characters, never forging the vote's words. */
export function oneLineTitle(title: string, max = 80): string {
  const line = String(title ?? "")
    .replace(NOT_IN_A_SENTENCE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max / 2 ? cut.slice(0, space) : cut).trim();
}

/** A person's first name, the only part of their name the vote says (point 13), cleaned as a title is (K51 point 7). */
export function firstNameOf(name: string | null | undefined): string | null {
  const first = oneLineTitle(String(name ?? ""), 200).split(" ")[0] ?? "";
  return first === "" ? null : first.slice(0, 40);
}
