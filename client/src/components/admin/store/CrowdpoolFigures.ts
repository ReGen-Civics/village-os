/**
 * EVERY FIGURE THE CROWDPOOL ROOM DRAWS, COMPUTED BY THE CONTRACT (`shared/crowdpool/`), NEVER BY THE ROOM.
 *
 * The rule this file exists for (tasks.md ROOM-3): **every number in the room equals the member page's number for the
 * same moment, because both come from `tallyOf`.** The room puts the campaign and the board together into one read
 * (`roomReadOf`, CrowdpoolApi.ts) and runs the contract's own functions on it and nothing else: `toTallyRow` and
 * `tallyOf` for the four tallies (R29 item 7), `publicTally` for what the member page shows, `acceptAll` for the button,
 * its preview and the lots first come would give (R27), `checkOffer` per offer, `lotConflicts` and `preferenceQueue`
 * for the board, `cashPerOpenPlace` and `needFill` for what is still needed, `offersOpen` for the approvals step
 * (R33), `waitlistOrder`, `confirmBy` and `deliveryState` for the rest. No sum, share or count here is worked out a
 * second way.
 *
 * Imported file by file from the contract (never its index), so the Store's chunk carries the tally and its checks.
 *
 * PURE: no clock (the village's day comes in the read), no fetch.
 */
import { TALLY_TIERS, type CampaignSettings, type Lot, type Offer, type OfferState, type TallyTier } from "@shared/crowdpool/model";
import { checkOffer, settingsProblems, type OfferCheck, type SettingsProblem } from "@shared/crowdpool/checks";
import { confirmBy, deliveryState, offersOpen, type DeliveryState, type OpenVerdict } from "@shared/crowdpool/states";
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
import { GOODS_KINDS } from "@shared/crowdpool/tokens";
import { effectiveTargets, lotMinimumMinor, offerValue, type EffectiveTargets, type OfferValue } from "@shared/crowdpool/value";
import type { BoardRead, DeliveryRow, OfferFacts } from "./CrowdpoolApi";

export type TallyKey = TallyTier;

export interface TierFigure {
  key: TallyKey;
  offers: number;
  /** Lots or places taken; null for a tally that counts no places (delivered). */
  places: number | null;
  /** What counts (K19): cash, roles at the contract's value, every other part at its agreed value. */
  valueMinor: number;
  /** Stated value still awaiting a steward's valuation (K19), admin only; never added to `valueMinor`. */
  awaitingMinor: number;
  cashMinor: number;
  /** Whether the village shows this tally in public (R29 item 7). */
  public: boolean;
}

/** The four tallies (R29 item 7: offered and confirmed public by default), in order, read off `tallyOf`. PURE. */
export function tiersOf(t: Tally, settings: Pick<CampaignSettings, "publicTallies">): TierFigure[] {
  return TALLY_TIERS.map((key) => {
    const pub = settings.publicTallies?.[key] === true;
    if (key === "delivered") return { key, offers: t.delivered.offers, places: null, valueMinor: t.delivered.valueMinor, awaitingMinor: 0, cashMinor: t.delivered.cashMinor, public: pub };
    const v = t[key];
    // K19: `valueMinor` is what counts (agreed); `awaitingMinor` is stated value still awaiting a steward, admin only.
    return { key, offers: v.offers, places: v.places, valueMinor: v.valueMinor, awaitingMinor: v.awaitingMinor, cashMinor: v.cashMinor, public: pub };
  });
}

/** The kinds whose delivery takes a second key from someone other than the recorder: cash and goods, through money in (REC-38, ECON's sign-off). */
export const SECOND_KEY_KINDS: readonly string[] = ["cash", ...GOODS_KINDS];

export interface DeliveryFigure {
  row: DeliveryRow;
  offerId: string;
  partKind: string;
  state: DeliveryState;
  /** Recorded by a steward and waiting for a second holder's key. */
  waitingSecondKey: boolean;
}

export interface LotFigure {
  lot: Lot;
  minimumMinor: number | null;
  /** A drafted lot (CSV or the founder's agent) takes no offer until a steward confirms it (R23). */
  draft: boolean;
  /** Who holds it now: a confirmed offer, a shortlisted one (accepted counts as shortlisted), or nobody. */
  held: "confirmed" | "shortlisted" | "open";
  /** The offers wanting it, in the order `preferenceQueue` reads them for the village's assignment rule. */
  queue: string[];
}

export interface BoardFigures {
  rows: TallyRow[];
  tally: Tally;
  tiers: TierFigure[];
  /** What a reader of the member page sees for the same moment. */
  shown: PublicTally;
  targets: EffectiveTargets;
  problems: SettingsProblem[];
  /** Whether offers may open: the approvals step (R33) and the close date. */
  open: OpenVerdict;
  accept: AcceptAllVerdict;
  checks: Map<string, OfferCheck>;
  values: Map<string, OfferValue>;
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
  /** Null while FLOW's deliveries are not served. */
  deliveries: DeliveryFigure[] | null;
  chase: Record<ChaseKey, string[]>;
}

/** The saved filters (research REC-44). Offers for the first two, deliveries for the last two. */
export const CHASE_KEYS = ["answer", "person", "due", "behind"] as const;
export type ChaseKey = (typeof CHASE_KEYS)[number];

const LIVE: readonly OfferState[] = ["submitted", "shortlisted", "waitlisted"];

/** Every figure the room draws, from one read. PURE. */
export function boardFigures(board: BoardRead): BoardFigures {
  const { settings, table, offers } = board;
  const rows = offers.map((o) => toTallyRow(o, settings, table));
  const tally = tallyOf(rows);
  const facts = new Map(board.facts.map((f) => [f.offerId, f] as const));
  // v1.2.2: every due date is read against the village's own today (S14, K12), as ENGINE and the member page read it.
  const checks = new Map(offers.map((o) => [o.id, checkOffer(o, settings, table, board.today)] as const));
  const values = new Map(offers.map((o) => [o.id, offerValue(o, settings, table)] as const));

  const entriesFor = (lotId: string): PreferenceEntry[] =>
    offers.flatMap((o) => {
      if (o.place.kind !== "lot" || !LIVE.includes(o.state)) return [];
      const rank = o.place.preferredLotIds.indexOf(lotId);
      return rank < 0 ? [] : [{ offerId: o.id, rank: rank + 1, committedAt: o.committedAt ?? facts.get(o.id)?.committedAt ?? null }];
    });
  const confirmedLots = new Set(tally.takenLots.confirmed);
  const shortlistedLots = new Set(tally.takenLots.shortlisted);
  const lots: LotFigure[] = settings.mode === "lots"
    ? settings.lots.map((lot) => ({
        lot,
        minimumMinor: lotMinimumMinor(lot, settings.categories),
        draft: lot.confirmed !== true,
        held: confirmedLots.has(lot.id) ? "confirmed" : shortlistedLots.has(lot.id) ? "shortlisted" : "open",
        queue: lot.confirmed === true ? preferenceQueue(entriesFor(lot.id), settings.lotAssignment) : [],
      }))
    : [];

  const waitlist = waitlistOrder(
    offers
      .filter((o) => o.state === "waitlisted")
      .map((o) => {
        const f = facts.get(o.id);
        return { offerId: o.id, position: f?.waitlistPosition ?? Number.MAX_SAFE_INTEGER, waitlistedAt: f?.committedAt ?? "" };
      }),
  );

  const confirmByOf = new Map<string, string>();
  for (const o of offers) {
    const at = facts.get(o.id)?.acceptedAt;
    if (o.state !== "accepted" || !at) continue;
    const by = confirmBy(new Date(at), settings.confirmWindowDays);
    if (by) confirmByOf.set(o.id, by.toISOString());
  }

  // K63 (J4): what somebody who left had not confirmed ended with their offer. It is never due, behind or chased.
  const left = new Set(offers.filter((o) => o.state === "withdrawn").map((o) => o.id));
  const deliveries: DeliveryFigure[] | null = board.deliveries === null
    ? null
    : board.deliveries.map((row) => {
        const needsSecond = SECOND_KEY_KINDS.includes(row.kind);
        // FLOW's first key confirms (it arrived, and it counts); cash and goods then wait for money in's sign-off.
        const waitingSecondKey = needsSecond && !!row.recordedBy && !row.secondKeyBy;
        const state = deliveryState({ dueOn: row.dueOn, saidDelivered: row.saidDelivered, confirmed: row.confirmed, paused: row.paused, issueHeld: row.held, offerLeft: left.has(row.offerId) }, board.today, settings.behindAfterDays);
        return { row, offerId: row.offerId, partKind: row.kind, state, waitingSecondKey };
      });

  return {
    rows,
    tally,
    tiers: tiersOf(tally, settings),
    shown: publicTally(tally, settings),
    targets: effectiveTargets(settings),
    problems: settingsProblems(settings),
    open: offersOpen(settings, board.today),
    accept: acceptAll(offers, settings, table, { commentWindowOpen: board.commentWindowOpen, asOf: board.today }),
    checks,
    values,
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
      due: (deliveries ?? []).filter((d) => d.state === "due").map((d) => d.row.id),
      behind: (deliveries ?? []).filter((d) => d.state === "behind").map((d) => d.row.id),
    },
  };
}

/** The offers a steward answers in the queue, earliest committed first, then by id. PURE. */
export function queueOf(offers: readonly Offer[], facts: ReadonlyMap<string, OfferFacts>): Offer[] {
  const at = (o: Offer) => o.committedAt ?? facts.get(o.id)?.committedAt ?? "￿";
  return offers.filter((o) => o.state !== "draft").sort((a, b) => at(a).localeCompare(at(b)) || a.id.localeCompare(b.id));
}

/**
 * The gap between a tier and its floor, in minor units, never below 0: what accept all still waits for (REC-43, "below
 * either floor the button is absent with the gap stated"). PURE.
 */
export function floorGap(have: number, floor: number): number {
  return Math.max(0, floor - have);
}
