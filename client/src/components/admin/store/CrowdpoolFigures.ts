/**
 * EVERY FIGURE THE CROWDPOOL ROOM DRAWS, COMPUTED BY THE CONTRACT (`shared/crowdpool/`), NEVER BY THE ROOM.
 *
 * The rule this file exists for (tasks.md ROOM-3): **every number in the room equals the member page's number for the
 * same moment, because both come from `tallyOf`.** The board read hands over the offers, the settings and the value
 * table; this file runs the contract's own functions on them and nothing else: `toTallyRow` and `tallyOf` for the
 * tallies, `acceptAll` for the button and its preview, `checkOffer` per offer, `lotConflicts` and `preferenceQueue`
 * for the board, `cashPerOpenPlace` and `needFill` for what is still needed, `waitlistOrder`, `confirmBy` and
 * `deliveryState` for the rest. No sum, share or count here is worked out a second way.
 *
 * Imported file by file from the contract (never its index), so the Store's chunk carries the tally and its checks and
 * none of the share document's signing code.
 *
 * PURE: no clock (the village's day comes in the read), no fetch.
 */
import type { CampaignSettings, Lot, Offer, OfferState } from "@shared/crowdpool/model";
import { checkOffer, settingsProblems, type OfferCheck, type SettingsProblem } from "@shared/crowdpool/checks";
import { confirmBy, deliveryState, type DeliveryState } from "@shared/crowdpool/states";
import {
  acceptAll,
  cashPerOpenPlace,
  lotConflicts,
  needFill,
  preferenceQueue,
  publicTally,
  tallyOf,
  toTallyRow,
  waitlistOrder,
  type AcceptAllVerdict,
  type NeedFill,
  type OpenPlaceCash,
  type PreferenceEntry,
  type PublicTally,
  type Tally,
  type TallyRow,
} from "@shared/crowdpool/tally";
import { effectiveTargets, lotMinimumMinor, type EffectiveTargets } from "@shared/crowdpool/value";
import type { BoardRead, DeliveryRow, OfferFacts } from "./CrowdpoolApi";

/**
 * The four tallies Rye named (R29 item 7: "4 tallies 2 public - offered and confirmed are public - and shortlisted and
 * delivered are private in admin (optional to set public)"), in the order the room draws them. The room draws each one
 * the contract's `Tally` carries, read off `tallyOf`'s own answer; a tally the vendored contract does not carry yet is
 * not drawn, and never worked out here.
 */
export const TALLY_KEYS = ["offered", "shortlisted", "confirmed", "delivered"] as const;
export type TallyKey = (typeof TALLY_KEYS)[number];

export interface TierFigure {
  key: TallyKey;
  offers: number;
  /** Lots or seats taken; null for a tally that counts no places (delivered). */
  places: number | null;
  valueMinor: number;
  cashMinor: number;
}

interface TierLike {
  offers: number;
  places?: number;
  valueMinor: number;
  cashMinor: number;
}

const isTierLike = (v: unknown): v is TierLike =>
  !!v && typeof v === "object" && typeof (v as TierLike).offers === "number" && typeof (v as TierLike).valueMinor === "number" && typeof (v as TierLike).cashMinor === "number";

/** The tallies `tallyOf` answered with, in the room's order. PURE. */
export function tiersOf(t: Tally): TierFigure[] {
  const bag = t as unknown as Partial<Record<TallyKey, unknown>>;
  const out: TierFigure[] = [];
  for (const key of TALLY_KEYS) {
    const v = bag[key];
    if (!isTierLike(v)) continue;
    out.push({ key, offers: v.offers, places: typeof v.places === "number" ? v.places : null, valueMinor: v.valueMinor, cashMinor: v.cashMinor });
  }
  return out;
}

/**
 * Which tallies the village shows in public, when the contract's settings carry the switch (R29 item 7). Null while
 * the vendored contract has no such field: the room then draws no switch and says what the member page shows from
 * `publicTally` alone. PURE.
 */
export function publicTalliesOf(settings: CampaignSettings): Partial<Record<TallyKey, boolean>> | null {
  const v = (settings as unknown as { publicTallies?: unknown }).publicTallies;
  if (!v || typeof v !== "object") return null;
  const out: Partial<Record<TallyKey, boolean>> = {};
  for (const k of TALLY_KEYS) {
    const on = (v as Record<string, unknown>)[k];
    if (typeof on === "boolean") out[k] = on;
  }
  return out;
}

/** The kinds whose delivery needs a second key from someone other than the recorder (research REC-38). */
export const SECOND_KEY_KINDS: readonly string[] = ["cash", "land"];

export interface DeliveryFigure {
  row: DeliveryRow;
  offerId: string;
  partKind: string | null;
  state: DeliveryState;
  /** Recorded by a steward and waiting for a second holder's key: cash and land only. */
  waitingSecondKey: boolean;
}

export interface LotFigure {
  lot: Lot;
  minimumMinor: number | null;
  /** Who holds it now: a confirmed offer, a shortlisted one (accepted counts as shortlisted), or nobody. */
  held: "confirmed" | "shortlisted" | "open";
  /** The offers wanting it, in the order `preferenceQueue` reads them. */
  queue: string[];
}

export interface BoardFigures {
  rows: TallyRow[];
  tally: Tally;
  tiers: TierFigure[];
  /** What a signed-out reader of the member page sees for the same moment. */
  shown: PublicTally;
  targets: EffectiveTargets;
  problems: SettingsProblem[];
  accept: AcceptAllVerdict;
  checks: Map<string, OfferCheck>;
  facts: Map<string, OfferFacts>;
  conflicts: Array<{ lotId: string; offerIds: string[] }>;
  lots: LotFigure[];
  /** Cash still needed per open place, read against each tier, so the steward sees both (R30's reading of S8). */
  cashOpen: { shortlisted: OpenPlaceCash; confirmed: OpenPlaceCash };
  needs: NeedFill[];
  /** Waitlisted offers, in the order a freed place is offered (R12). */
  waitlist: string[];
  /** When each accepted offer's window closes, ISO, by offer id; absent with no window. */
  confirmByOf: Map<string, string>;
  deliveries: DeliveryFigure[];
  chase: Record<ChaseKey, string[]>;
}

/** The saved filters (research REC-44). Offers for the first two, deliveries for the last two. */
export const CHASE_KEYS = ["answer", "person", "due", "behind"] as const;
export type ChaseKey = (typeof CHASE_KEYS)[number];

const LIVE: readonly OfferState[] = ["submitted", "shortlisted", "waitlisted"];

/** Every figure the room draws, from one board read. PURE. */
export function boardFigures(board: BoardRead): BoardFigures {
  const { settings, table, offers } = board;
  const rows = offers.map((o) => toTallyRow(o, settings, table));
  const tally = tallyOf(rows);
  const facts = new Map(board.facts.map((f) => [f.offerId, f] as const));
  const checks = new Map(offers.map((o) => [o.id, checkOffer(o, settings, table)] as const));

  const entriesFor = (lotId: string): PreferenceEntry[] =>
    offers.flatMap((o) => {
      if (o.place.kind !== "lot" || !LIVE.includes(o.state)) return [];
      const rank = o.place.preferredLotIds.indexOf(lotId);
      return rank < 0 ? [] : [{ offerId: o.id, rank: rank + 1, completedAt: facts.get(o.id)?.completedAt ?? null }];
    });
  const confirmedLots = new Set(tally.takenLots.confirmed);
  const shortlistedLots = new Set(tally.takenLots.shortlisted);
  const lots: LotFigure[] = settings.mode === "lots"
    ? settings.lots.map((lot) => ({
        lot,
        minimumMinor: lotMinimumMinor(lot, settings.categories),
        held: confirmedLots.has(lot.id) ? "confirmed" : shortlistedLots.has(lot.id) ? "shortlisted" : "open",
        queue: preferenceQueue(entriesFor(lot.id), settings.completionTieBreak),
      }))
    : [];

  const waitlist = waitlistOrder(
    offers
      .filter((o) => o.state === "waitlisted")
      .map((o) => {
        const f = facts.get(o.id);
        return { offerId: o.id, position: f?.waitlistPosition ?? Number.MAX_SAFE_INTEGER, waitlistedAt: f?.waitlistedAt ?? "" };
      }),
  );

  const confirmByOf = new Map<string, string>();
  for (const o of offers) {
    const at = facts.get(o.id)?.acceptedAt;
    if (o.state !== "accepted" || !at) continue;
    const by = confirmBy(new Date(at), settings.confirmWindowDays);
    if (by) confirmByOf.set(o.id, by.toISOString());
  }

  const kindOf = new Map<string, string>();
  for (const o of offers) for (const p of o.parts) kindOf.set(p.id, p.kind);
  const deliveries: DeliveryFigure[] = board.deliveries.map((row) => {
    const partKind = kindOf.get(row.partId) ?? null;
    const needsSecond = partKind !== null && SECOND_KEY_KINDS.includes(partKind);
    const waitingSecondKey = needsSecond && !!row.confirmedAt && !row.secondKeyBy;
    const confirmed = !!row.confirmedAt && (!needsSecond || !!row.secondKeyBy);
    // Recorded by a steward and waiting for the second key, it has arrived: it reads as delivered, never as due or behind.
    const state = deliveryState({ dueOn: row.dueOn, saidDelivered: !!row.saidAt || !!row.confirmedAt, confirmed, paused: !!row.pausedAt }, board.today, settings.behindAfterDays);
    return { row, offerId: row.offerId, partKind, state, waitingSecondKey };
  });

  return {
    rows,
    tally,
    tiers: tiersOf(tally),
    shown: publicTally(tally, settings),
    targets: effectiveTargets(settings),
    problems: settingsProblems(settings),
    accept: acceptAll(offers, settings, table, { commentWindowOpen: board.commentWindowOpen }),
    checks,
    facts,
    conflicts: lotConflicts(offers),
    lots,
    cashOpen: { shortlisted: cashPerOpenPlace(settings, tally, "shortlisted"), confirmed: cashPerOpenPlace(settings, tally, "confirmed") },
    needs: needFill(board.needs, offers, settings.publicBasis),
    waitlist,
    confirmByOf,
    deliveries,
    chase: {
      answer: offers.filter((o) => o.state === "submitted").map((o) => o.id),
      person: offers.filter((o) => o.state === "accepted").map((o) => o.id),
      due: deliveries.filter((d) => d.state === "due").map((d) => d.row.id),
      behind: deliveries.filter((d) => d.state === "behind").map((d) => d.row.id),
    },
  };
}

/** The offers a steward answers in the queue, oldest sent first. PURE. */
export function queueOf(offers: readonly Offer[], facts: ReadonlyMap<string, OfferFacts>): Offer[] {
  const sent = (o: Offer) => facts.get(o.id)?.sentAt ?? "";
  return offers.filter((o) => o.state !== "draft").sort((a, b) => sent(a).localeCompare(sent(b)) || a.id.localeCompare(b.id));
}

/**
 * The gap between a tier and its floor, in minor units, never below 0: what accept all still waits for (REC-43, "below
 * either floor the button is absent with the gap stated"). PURE.
 */
export function floorGap(have: number, floor: number): number {
  return Math.max(0, floor - have);
}
