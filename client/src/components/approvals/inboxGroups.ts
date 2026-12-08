/**
 * THE APPROVALS DESK'S SHAPE (the lead, 8 Dec 2026: option A, "one desk, folded by kind"). Pure: which group a card
 * sits in, what state it is in, and what a filter keeps. Nothing here decides who may approve; the route does, as the
 * person pressing.
 *
 *   groups   one per kind of thing, in a fixed order, so a person learns where to look
 *   states   ready (Approve works as it stands), fix (it cannot be approved as it is: blocked, its words moved, or a
 *            draft with no change in it), soon (inside two days of lapsing; a ready card can also be soon)
 *   ticks    approving several together stays inside one group, so one press never mixes kinds
 */

export const GROUP_KEYS = ["roles", "settings", "seatings", "map", "other"] as const;
export type GroupKey = (typeof GROUP_KEYS)[number];

/** Each kind the inbox carries, by the group it sits in. A kind this file does not know sits in "other", never nowhere. */
const GROUP_OF: Readonly<Record<string, GroupKey>> = {
  role_change: "roles",
  setting: "settings",
  listing: "settings",
  page_copy: "settings",
  seating: "seatings",
  map_publish: "map",
};

export const groupOf = (kind: string): GroupKey => GROUP_OF[kind] ?? "other";

export const FILTERS = ["all", "ready", "fix", "soon"] as const;
export type Filter = (typeof FILTERS)[number];

/** What a card's state is read from: the fields the inbox's read sends. */
export interface DeskCard {
  id: string;
  kind: string;
  expiresAt: string | null;
  changes?: number;
  moved?: boolean;
  blocked?: string | null;
}

export const SOON_MS = 2 * 86_400_000;

const isDraft = (c: DeskCard) => c.id.startsWith("draft:");

/** It cannot be approved as it stands: publishing would refuse it, its page words moved, or it is a draft with no change. */
export const needsFix = (c: DeskCard): boolean => !!c.blocked || !!c.moved || (isDraft(c) && (c.changes ?? 0) === 0);

/** Inside two days of lapsing. A draft never lapses. */
export const lapsesSoon = (c: DeskCard, now: number): boolean => {
  const at = c.expiresAt ? Date.parse(c.expiresAt) : Number.NaN;
  return Number.isFinite(at) && at - now < SOON_MS;
};

/** Whether a filter keeps this card. */
export function keeps(filter: Filter, c: DeskCard, now: number): boolean {
  if (filter === "ready") return !needsFix(c);
  if (filter === "fix") return needsFix(c);
  if (filter === "soon") return lapsesSoon(c, now);
  return true;
}

/** How many cards each filter would keep, for the chips. */
export function filterCounts(cards: readonly DeskCard[], now: number): Record<Filter, number> {
  const out = { all: 0, ready: 0, fix: 0, soon: 0 } as Record<Filter, number>;
  for (const c of cards) for (const f of FILTERS) if (keeps(f, c, now)) out[f] += 1;
  return out;
}

/** The cards in their groups, fixed order, empty groups left out. Order inside a group is the order given. */
export function grouped<T extends DeskCard>(cards: readonly T[]): Array<{ key: GroupKey; cards: T[] }> {
  const by = new Map<GroupKey, T[]>();
  for (const c of cards) {
    const k = groupOf(c.kind);
    by.set(k, [...(by.get(k) ?? []), c]);
  }
  return GROUP_KEYS.filter((k) => by.has(k)).map((k) => ({ key: k, cards: by.get(k)! }));
}

/** Whether a card may be ticked to approve with others: it could be approved alone. */
export const tickable = (c: DeskCard): boolean => !needsFix(c);
