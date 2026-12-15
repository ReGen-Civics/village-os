/**
 * THE APPLICANT'S OFFER TRAIL, IN THEIR PROFILE (the lead, 8 Dec 2026, 59a: "yes and make a process in the profile for
 * tracking their offers and counters"). One place to follow every offer and counter-offer on their application: who
 * offered what, when, what is waiting on whom, and their own replies.
 *
 * Built from what is kept, never more:
 *  - YOUR PROPOSAL: the terms they sent, as they stand now. Before a counter-offer exists they may change them on the
 *    form, and their own record of edits says when (shared/proposalEdits.ts); `asNow` says the terms changed since.
 *  - OUR OFFERS: each revision of the counter-offer (shared/counterOffer.ts) and of each role's countered commitment
 *    and price (shared/roleCounterOffer.ts), with what each setting said before and after.
 *  - YOUR REPLIES: the counter-offer keeps one reply per setting, the latest, so a reply replaced by a later one is not
 *    on the trail. Replies saved together are one entry.
 *
 * WHO is "you" or "us". Never a person's name: the people who seat the role offer as the village, as everywhere the
 * applicant reads (offerForCandidate keeps no who). Amounts are the applicant's own and reach only the doors that
 * prove it is them (server/routes/applicationReview.ts). Nothing here is scored, compared or read by an AI.
 *
 * Pure and dependency-light: the server passes the labels and the values in words, so a price reads in the role's own
 * money and period.
 */
import { OFFER_KEYS, type CounterOffer, type OfferKey } from "./counterOffer";
import type { RoleOfferKey } from "./roleCounterOffer";

export type TrailWho = "you" | "us";
export type TrailChoice = "accept" | "talk";

/** One setting on one entry: what it said before and after (an offer), or the choice and note (a proposal or a reply). */
export interface TrailLine {
  label: string;
  from?: string | null;
  to?: string | null;
  choice?: TrailChoice;
  note?: string;
}

export interface TrailItem {
  at: string;
  who: TrailWho;
  kind: "proposed" | "offered" | "answered";
  lines: TrailLine[];
  /** On "proposed": their terms changed after sending, so the lines are the terms as they stand now. */
  asNow?: boolean;
}

export interface OfferTrail {
  /** Newest first. */
  items: TrailItem[];
  /** Settings we changed that they have not answered since: waiting on them. */
  onYou: string[];
  /** Settings they asked to talk about: waiting on us. */
  onUs: string[];
  /** We made an offer, and every setting in it is accepted. */
  agreed: boolean;
  /** Whether a counter-offer exists. */
  countered: boolean;
  /** Still waiting for its deciders: the only time the terms may still move. */
  open: boolean;
}

export interface TrailInput {
  sentAt: string;
  proposed: TrailLine[];
  asNow: boolean;
  co: CounterOffer | null;
  /** A setting's name, or a role's commitment or price by the role's name. */
  label: (key: OfferKey | RoleOfferKey, roleId: string | null) => string;
  /** A value as the applicant reads it: a commitment as a percent, a role's price in its own money and period. */
  value: (key: OfferKey | RoleOfferKey, roleId: string | null, raw: string | null) => string | null;
  /** Where each changed setting stands now, as the applicant's page has it. */
  states: ReadonlyArray<{ label: string; state: "accept" | "talk" | "waiting" }>;
  open: boolean;
}

const ORDER: Record<TrailItem["kind"], number> = { proposed: 0, offered: 1, answered: 2 };

/** A role reply's key, `roleId:kind`, split back. */
function roleKeyOf(k: string): { roleId: string; key: RoleOfferKey } | null {
  const i = k.lastIndexOf(":");
  if (i <= 0) return null;
  const key = k.slice(i + 1);
  return key === "commitment" || key === "price" ? { roleId: k.slice(0, i), key } : null;
}

export function offerTrailOf(p: TrailInput): OfferTrail {
  const items: TrailItem[] = [{ at: p.sentAt, who: "you", kind: "proposed", lines: p.proposed, ...(p.asNow ? { asNow: true } : {}) }];
  const co = p.co;
  for (const r of co?.revisions ?? []) {
    const lines = r.changes.map((c) => ({ label: p.label(c.key, null), from: p.value(c.key, null, c.from), to: p.value(c.key, null, c.to) }));
    if (lines.length) items.push({ at: r.at, who: "us", kind: "offered", lines });
  }
  for (const r of co?.roles?.revisions ?? []) {
    const lines = r.changes.map((c) => ({ label: p.label(c.key, c.roleId), from: p.value(c.key, c.roleId, c.from), to: p.value(c.key, c.roleId, c.to) }));
    if (lines.length) items.push({ at: r.at, who: "us", kind: "offered", lines });
  }
  // Replies saved together carry one time: one entry each.
  const answered = new Map<string, TrailLine[]>();
  const add = (at: string, line: TrailLine) => answered.set(at, [...(answered.get(at) ?? []), line]);
  for (const k of OFFER_KEYS) {
    const r = co?.replies[k];
    if (r) add(r.at, { label: p.label(k, null), choice: r.choice, note: r.note });
  }
  for (const [k, r] of Object.entries(co?.roles?.replies ?? {})) {
    const rk = roleKeyOf(k);
    if (rk) add(r.at, { label: p.label(rk.key, rk.roleId), choice: r.choice, note: r.note });
  }
  for (const [at, lines] of Array.from(answered)) items.push({ at, who: "you", kind: "answered", lines });
  // Newest first; at one time, the answer above the offer above the proposal.
  items.sort((a, b) => (a.at === b.at ? ORDER[b.kind] - ORDER[a.kind] : a.at < b.at ? 1 : -1));
  const onYou = p.states.filter((s) => s.state === "waiting").map((s) => s.label);
  const onUs = p.states.filter((s) => s.state === "talk").map((s) => s.label);
  const countered = !!co && items.some((i) => i.kind === "offered");
  return { items, onYou, onUs, agreed: countered && onYou.length === 0 && onUs.length === 0, countered, open: p.open };
}
