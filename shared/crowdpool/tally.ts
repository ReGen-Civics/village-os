/**
 * THE TALLY: shortlisted, confirmed and delivered, for value and for cash; places taken (lots by category, or
 * seats); what each need lacks; the cash still needed per open lot or seat (R2, C6); and whether "accept all
 * shortlisted offers" may open (R4, R11, C7).
 *
 * THREE NUMBERS, NEVER SUMMED (C6). The tiers nest, so adding them counts one offer two or three times. Nothing
 * in this file returns a sum across tiers, and `tally.test.ts` holds that.
 *
 * CASH IS A SUBSET OF VALUE. A tier's `cashMinor` is already inside its `valueMinor`; never add the two (the
 * hub's own double count of a financial pledge, its CROWDPOOL_HUB_CONTRACT.md section 4, is the mistake this
 * avoids).
 *
 * CASH PER OPEN PLACE. By seats, the cash still needed over the open seats. By lots at different prices, each open
 * lot's fair share of the cash still needed, in proportion to its minimum: cash still needed times this lot's
 * minimum, over the sum of the open lots' minimums (C6 as rewritten after R9). Rounded up, so it never understates.
 *
 * THE PUBLIC VIEW HOLDS A FLOOR. Below `publicFloor` offers in a tier, the tier's count shows and its totals do
 * not, and the public cash figures are worked from the cash target alone, so one co-founder's figures can never
 * be read off a total (R15, "never amounts against names", made safe for small campaigns).
 *
 * Pure: no clock, no database.
 */
import type { CampaignNeed, CampaignSettings, Offer, OfferState, PublicBasis, ValueTable } from "./model";
import { checkOffer, type RefusalCode } from "./checks";
import { inTier, type Tier } from "./states";
import { effectiveTargets, lotMinimumMinor, offerValue, partCounts, placesFor } from "./value";

/** One offer as the tally needs it. `toTallyRow` builds it, so every lane derives it the same way. */
export interface TallyRow {
  id: string;
  state: OfferState;
  places: 0 | 1;
  /** By lots: the category the offer named, and the lot a steward assigned, if any. */
  categoryId: string | null;
  lotId: string | null;
  valueMinor: number;
  cashMinor: number;
  deliveredMinor: number;
  deliveredCashMinor: number;
}

export function toTallyRow(offer: Offer, settings: CampaignSettings, table: ValueTable): TallyRow {
  const v = offerValue(offer, settings, table);
  const lot = offer.place.kind === "lot" ? offer.place : null;
  return {
    id: offer.id,
    state: offer.state,
    places: placesFor(offer),
    categoryId: lot ? lot.categoryId : null,
    lotId: lot ? lot.assignedLotId : null,
    valueMinor: v.valueMinor,
    cashMinor: v.cashMinor,
    deliveredMinor: v.deliveredMinor,
    deliveredCashMinor: v.deliveredCashMinor,
  };
}

export interface TierTotals {
  offers: number;
  /** Lots or seats taken by offers in this tier. */
  places: number;
  /** By lots: places taken per category id (assigned or not). Empty by seats. */
  placesByCategory: Record<string, number>;
  valueMinor: number;
  cashMinor: number;
}

export interface DeliveredTotals {
  /** Offers with anything delivered. */
  offers: number;
  valueMinor: number;
  cashMinor: number;
}

export interface Tally {
  shortlisted: TierTotals;
  confirmed: TierTotals;
  delivered: DeliveredTotals;
  /** Accepted places waiting for the person to confirm (research REC-39). Inside shortlisted, outside confirmed. */
  waitingOnPerson: number;
  /** Lots assigned to offers in each tier, so a lot is never counted open while someone holds it. */
  takenLots: { shortlisted: string[]; confirmed: string[] };
}

const emptyTier = (): TierTotals => ({ offers: 0, places: 0, placesByCategory: {}, valueMinor: 0, cashMinor: 0 });

function tierTotals(rows: readonly TallyRow[], tier: Tier): TierTotals {
  const out = emptyTier();
  for (const r of rows) {
    if (!inTier(r.state, tier)) continue;
    out.offers += 1;
    out.places += r.places;
    if (r.places === 1 && r.categoryId) out.placesByCategory[r.categoryId] = (out.placesByCategory[r.categoryId] ?? 0) + 1;
    out.valueMinor += r.valueMinor;
    out.cashMinor += r.cashMinor;
  }
  return out;
}

export function tallyOf(rows: readonly TallyRow[]): Tally {
  const delivered: DeliveredTotals = { offers: 0, valueMinor: 0, cashMinor: 0 };
  for (const r of rows) {
    if (r.deliveredMinor <= 0 && r.deliveredCashMinor <= 0) continue;
    delivered.offers += 1;
    delivered.valueMinor += r.deliveredMinor;
    delivered.cashMinor += r.deliveredCashMinor;
  }
  const taken = (tier: Tier) => Array.from(new Set(rows.filter((r) => r.lotId && inTier(r.state, tier)).map((r) => r.lotId as string))).sort();
  return {
    shortlisted: tierTotals(rows, "shortlisted"),
    confirmed: tierTotals(rows, "confirmed"),
    delivered,
    waitingOnPerson: rows.filter((r) => r.state === "accepted").length,
    takenLots: { shortlisted: taken("shortlisted"), confirmed: taken("confirmed") },
  };
}

/**
 * The tally reconciles (research REC-39): shortlisted holds at least what confirmed holds, in offers, places, value
 * and cash, and cash never exceeds value in a tier. Delivered is a separate fact and is not compared. A false here
 * is a defect in whatever built the rows, never a state to show.
 */
export function tallyReconciles(t: Tally): boolean {
  const s = t.shortlisted;
  const c = t.confirmed;
  return s.offers >= c.offers && s.places >= c.places && s.valueMinor >= c.valueMinor && s.cashMinor >= c.cashMinor
    && s.cashMinor <= s.valueMinor && c.cashMinor <= c.valueMinor && t.delivered.cashMinor <= t.delivered.valueMinor
    && t.waitingOnPerson <= s.offers - c.offers;
}

// ── Cash per open place (R2, C6) ────────────────────────────────────────────

export interface OpenPlaceCash {
  openPlaces: number;
  /** Cash target less the basis tier's cash, never below 0. */
  cashStillNeededMinor: number;
  /** By seats: the same share for every open seat. By lots: null, read `perLot`. Null too when nothing is open. */
  perSeatMinor: number | null;
  /** By lots: each open lot's share, in proportion to its minimum. Empty by seats. */
  perLot: Array<{ lotId: string; categoryId: string; minimumMinor: number; shareMinor: number }>;
}

/**
 * The cash still needed per open place, against the tier the village chose (default shortlisted). By lots, a lot
 * is open while no offer in the basis tier holds it.
 */
export function cashPerOpenPlace(settings: CampaignSettings, tally: Tally, basis: PublicBasis): OpenPlaceCash {
  const targets = effectiveTargets(settings);
  const cashStillNeededMinor = Math.max(0, targets.cashMinor - tally[basis].cashMinor);
  if (settings.mode === "seats") {
    const openPlaces = Math.max(0, targets.places - tally[basis].places);
    return { openPlaces, cashStillNeededMinor, perSeatMinor: openPlaces > 0 ? Math.ceil(cashStillNeededMinor / openPlaces) : null, perLot: [] };
  }
  const taken = new Set(tally.takenLots[basis]);
  const open = settings.lots
    .filter((l) => !taken.has(l.id))
    .map((l) => ({ lotId: l.id, categoryId: l.categoryId, minimumMinor: lotMinimumMinor(l, settings.categories) ?? 0 }));
  const sum = open.reduce((a, l) => a + l.minimumMinor, 0);
  const perLot = open.map((l) => ({ ...l, shareMinor: sum > 0 ? Math.ceil((cashStillNeededMinor * l.minimumMinor) / sum) : 0 }));
  return { openPlaces: open.length, cashStillNeededMinor, perSeatMinor: null, perLot };
}

// ── Needs ───────────────────────────────────────────────────────────────────

export interface NeedFill {
  needId: string;
  wanted: number;
  shortlisted: number;
  confirmed: number;
  delivered: number;
  /** Wanted less the basis tier, never below 0. */
  lacking: number;
}

/**
 * How far each need is met, computed and never typed (research REC-12). A role part counts one place in the role;
 * cash counts its minor units; goods count their quantity. Delivered counts a part once it has any delivery. Parts answering no
 * listed need count toward the totals and toward no need.
 */
export function needFill(needs: readonly CampaignNeed[], offers: readonly Offer[], basis: PublicBasis): NeedFill[] {
  const byNeed = new Map<string, NeedFill>();
  for (const n of needs) byNeed.set(n.id, { needId: n.id, wanted: n.wanted, shortlisted: 0, confirmed: 0, delivered: 0, lacking: 0 });
  for (const o of offers) {
    for (const p of o.parts) {
      if (!p.needId || !partCounts(p)) continue;
      const fill = byNeed.get(p.needId);
      if (!fill) continue;
      const qty = p.kind === "role" ? 1 : p.kind === "cash" ? p.amountMinor : p.quantity;
      if (!(Number.isFinite(qty) && qty > 0)) continue;
      if (inTier(o.state, "shortlisted")) fill.shortlisted += qty;
      if (inTier(o.state, "confirmed")) fill.confirmed += qty;
      if ((p.deliveredMinor ?? 0) > 0) fill.delivered += qty;
    }
  }
  const out = Array.from(byNeed.values());
  for (const f of out) f.lacking = Math.max(0, f.wanted - f[basis]);
  return out;
}

// ── Accept all (R4, R11, C7) ────────────────────────────────────────────────

export type AcceptAllCode =
  | "NOTHING_SHORTLISTED"
  | "VALUE_FLOOR_NOT_MET"
  | "CASH_FLOOR_NOT_MET"
  | "SHORTLISTED_OFFER_REFUSED"
  | "LOT_UNASSIGNED"
  | "LOT_TWICE"
  | "SETTINGS_INCOMPLETE"
  | "COMMENT_WINDOW_OPEN";

export interface AcceptAllVerdict {
  ok: boolean;
  codes: AcceptAllCode[];
  /** The floors used: the village's own, or the targets (R11). */
  floors: { valueMinor: number; cashMinor: number };
  /** Offers currently in state `shortlisted`: the ones "accept all" emails. */
  toAccept: string[];
  /** Shortlisted offers that fail their own checks, with the codes, so the room can show why. */
  refused: Array<{ offerId: string; codes: RefusalCode[] }>;
  /** By lots: shortlisted offers still waiting for a lot, and lots held by two offers at once. */
  unassigned: string[];
  doubled: string[];
  /** The confirmed tier as it would stand if every emailed person confirmed. */
  ifAllConfirm: { offers: number; places: number; valueMinor: number; cashMinor: number };
}

/**
 * Whether "accept all shortlisted offers" may open, and its preview. It opens when shortlisted value reaches the
 * value floor and shortlisted cash the cash floor, each the target unless the village set it lower (R11); at
 * least one offer waits in state `shortlisted`; every one of them passes `checkOffer`; and, by lots, every one
 * holds its own lot (clarify Q13: the steward assigns lots when shortlisting).
 */
export function acceptAll(offers: readonly Offer[], settings: CampaignSettings, table: ValueTable, opts: { commentWindowOpen?: boolean } = {}): AcceptAllVerdict {
  const rows = offers.map((o) => toTallyRow(o, settings, table));
  const tally = tallyOf(rows);
  const targets = effectiveTargets(settings);
  const floors = {
    valueMinor: settings.acceptFloors.valueMinor ?? targets.valueMinor,
    cashMinor: settings.acceptFloors.cashMinor ?? targets.cashMinor,
  };
  const waiting = offers.filter((o) => o.state === "shortlisted");
  const refused: AcceptAllVerdict["refused"] = [];
  for (const o of waiting) {
    const c = checkOffer(o, settings, table);
    if (!c.ok) refused.push({ offerId: o.id, codes: c.refusals.map((r) => r.code) });
  }
  const unassigned = settings.mode === "lots" ? waiting.filter((o) => o.place.kind === "lot" && !o.place.assignedLotId).map((o) => o.id) : [];
  const holders = new Map<string, number>();
  for (const r of rows) if (r.lotId && inTier(r.state, "shortlisted")) holders.set(r.lotId, (holders.get(r.lotId) ?? 0) + 1);
  const doubled = Array.from(holders.entries()).filter(([, n]) => n > 1).map(([id]) => id).sort();

  const codes: AcceptAllCode[] = [];
  if (refused.some((r) => r.codes.includes("SETTINGS_INCOMPLETE"))) codes.push("SETTINGS_INCOMPLETE");
  if (waiting.length === 0) codes.push("NOTHING_SHORTLISTED");
  if (tally.shortlisted.valueMinor < floors.valueMinor) codes.push("VALUE_FLOOR_NOT_MET");
  if (tally.shortlisted.cashMinor < floors.cashMinor) codes.push("CASH_FLOOR_NOT_MET");
  if (refused.length > 0) codes.push("SHORTLISTED_OFFER_REFUSED");
  if (unassigned.length > 0) codes.push("LOT_UNASSIGNED");
  if (doubled.length > 0) codes.push("LOT_TWICE");
  if (opts.commentWindowOpen === true) codes.push("COMMENT_WINDOW_OPEN");

  const ifAllConfirm = { offers: tally.confirmed.offers, places: tally.confirmed.places, valueMinor: tally.confirmed.valueMinor, cashMinor: tally.confirmed.cashMinor };
  for (const r of rows) {
    if (r.state !== "shortlisted" && r.state !== "accepted") continue;
    ifAllConfirm.offers += 1;
    ifAllConfirm.places += r.places;
    ifAllConfirm.valueMinor += r.valueMinor;
    ifAllConfirm.cashMinor += r.cashMinor;
  }
  return { ok: codes.length === 0, codes, floors, toAccept: waiting.map((o) => o.id), refused, unassigned, doubled, ifAllConfirm };
}

// ── Lot preferences (research REC-16, REC-43; clarify Q13, Q26) ─────────────

/** Lots that two or more live offers rank first: the conflicts the shortlist board shows. */
export function lotConflicts(offers: readonly Offer[]): Array<{ lotId: string; offerIds: string[] }> {
  const firsts = new Map<string, string[]>();
  for (const o of offers) {
    if (o.place.kind !== "lot" || !["submitted", "shortlisted", "waitlisted"].includes(o.state)) continue;
    const first = o.place.preferredLotIds[0];
    if (!first) continue;
    firsts.set(first, [...(firsts.get(first) ?? []), o.id]);
  }
  return Array.from(firsts.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([lotId, offerIds]) => ({ lotId, offerIds: offerIds.sort() }))
    .sort((a, b) => a.lotId.localeCompare(b.lotId));
}

export interface PreferenceEntry {
  offerId: string;
  /** 1 for a first choice, up to `PREFERRED_LOTS_MAX`. */
  rank: number;
  /** When the offer first met its minimum, ISO, or null. */
  completedAt: string | null;
}

/**
 * The offers wanting one lot, in the order the published rule reads them before the steward's own criteria: by
 * rank, then (when the village keeps the tie-break, clarify Q26) by the date the offer became complete. Never by
 * arrival alone (clarify Q13). The steward assigns; this order is what the board shows beside the lot.
 */
export function preferenceQueue(entries: readonly PreferenceEntry[], completionTieBreak: boolean): string[] {
  return [...entries]
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (completionTieBreak) {
        if (a.completedAt && b.completedAt && a.completedAt !== b.completedAt) return a.completedAt.localeCompare(b.completedAt);
        if (a.completedAt && !b.completedAt) return -1;
        if (!a.completedAt && b.completedAt) return 1;
      }
      return a.offerId.localeCompare(b.offerId);
    })
    .map((e) => e.offerId);
}

// ── The waitlist ────────────────────────────────────────────────────────────

export interface WaitlistEntry {
  offerId: string;
  /** The position the steward set; lower comes first. */
  position: number;
  /** When it was waitlisted, ISO; breaks a tie in position. */
  waitlistedAt: string;
}

/** The waitlist in the order freed places are offered (R12: "then the place goes to the waitlist in order"). */
export function waitlistOrder(entries: readonly WaitlistEntry[]): string[] {
  return [...entries]
    .sort((a, b) => a.position - b.position || a.waitlistedAt.localeCompare(b.waitlistedAt) || a.offerId.localeCompare(b.offerId))
    .map((e) => e.offerId);
}

// ── What the public sees ────────────────────────────────────────────────────

export interface PublicTier {
  offers: number;
  places: number;
  placesByCategory: Record<string, number>;
  /** Null below the floor. */
  valueMinor: number | null;
  cashMinor: number | null;
}

export interface PublicTally {
  shortlisted: PublicTier;
  confirmed: PublicTier;
  delivered: { offers: number; valueMinor: number | null; cashMinor: number | null };
  /** Accepted places waiting for the person to confirm: a count, shown always. */
  waitingOnPerson: number;
  floor: number;
}

export function floorOf(settings: Pick<CampaignSettings, "publicFloor">): number {
  return Math.max(1, Math.floor(Number.isFinite(settings.publicFloor) ? settings.publicFloor : 3));
}

/** The tally as anyone may see it: counts and places always, totals only from `publicFloor` offers up. */
export function publicTally(tally: Tally, settings: Pick<CampaignSettings, "publicFloor">): PublicTally {
  const floor = floorOf(settings);
  const tier = (t: TierTotals): PublicTier => ({
    offers: t.offers,
    places: t.places,
    placesByCategory: { ...t.placesByCategory },
    valueMinor: t.offers >= floor ? t.valueMinor : null,
    cashMinor: t.offers >= floor ? t.cashMinor : null,
  });
  const d = tally.delivered;
  return {
    shortlisted: tier(tally.shortlisted),
    confirmed: tier(tally.confirmed),
    delivered: d.offers >= floor ? { offers: d.offers, valueMinor: d.valueMinor, cashMinor: d.cashMinor } : { offers: d.offers, valueMinor: null, cashMinor: null },
    waitingOnPerson: tally.waitingOnPerson,
    floor,
  };
}

/**
 * The cash per open place for the public. Below the floor the basis tier's cash is left out, so the figures are
 * worked from the cash target alone and nobody's cash can be worked back out of them. Which places are taken is
 * public either way.
 */
export function publicCashPerOpenPlace(settings: CampaignSettings, tally: Tally): OpenPlaceCash {
  const basis = settings.publicBasis;
  if (tally[basis].offers >= floorOf(settings)) return cashPerOpenPlace(settings, tally, basis);
  return cashPerOpenPlace(settings, { ...tally, [basis]: { ...tally[basis], cashMinor: 0 } }, basis);
}
