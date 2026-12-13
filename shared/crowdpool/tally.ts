/**
 * THE TALLY: offered, shortlisted, confirmed and delivered, for value and for cash; places taken (lots by
 * category, or seats); what each need lacks; the cash still needed per open lot or seat (R2, C6); lots given out
 * first come, first served (R27, R29 item 2); and whether "accept all shortlisted offers" may open (R4, R11, C7).
 *
 * FOUR NUMBERS, NEVER SUMMED (R29 item 7, superseding C6's three). The tiers nest, so adding them counts one offer
 * several times. Nothing in this file returns a sum across tiers, and `tally.test.ts` holds that. Offered and
 * confirmed are public by default; shortlisted and delivered show in admin only unless the village makes each
 * public (`publicTallies`).
 *
 * CASH IS A SUBSET OF VALUE. A tier's `cashMinor` is already inside its `valueMinor`; never add the two (the
 * hub's own double count of a financial pledge, its CROWDPOOL_HUB_CONTRACT.md section 4, is the mistake this
 * avoids). village equity a person already holds is in neither (R25 counts it toward their own minimum alone).
 *
 * CASH PER OPEN PLACE. By seats, the cash still needed over the open seats. By lots at different prices, each open
 * lot's fair share of the cash still needed, in proportion to its minimum: cash still needed times this lot's
 * minimum, over the sum of the open lots' minimums (C6 as rewritten after R9). Rounded up, so it never understates.
 *
 * THE PUBLIC VIEW HOLDS A FLOOR. Below `publicFloor` offers in a public tier, the tier's count shows and its totals
 * do not, and the public cash figures are worked from the cash target alone, so one co-founder's figures can never
 * be read off a total (R15, "never amounts against names", made safe for small campaigns).
 *
 * Pure: no clock, no database.
 */
import { PLATFORM_PUBLIC_FLOOR, PUBLIC_ROUNDING_MIN_WHOLE, type CampaignNeed, type CampaignSettings, type Offer, type OfferState, type PublicBasis, type TallyTier, type ValueTable } from "./model";
import { minorDigits } from "../seatSettings";
import { checkOffer, shortlistCheck, type RefusalCode } from "./checks";
import { approvalsValid, inTier, instantOrder, type Tier } from "./states";
import { effectiveTargets, liveLots, lotMinimumMinor, offerValue, partCounts, placesFor } from "./value";

/** One offer as the tally needs it. `toTallyRow` builds it, so every lane derives it the same way. */
export interface TallyRow {
  id: string;
  state: OfferState;
  places: 0 | 1;
  /** By lots: the category the offer named, and the lot assigned to it, if any. */
  categoryId: string | null;
  lotId: string | null;
  /** The counted value (K19): agreed values only. */
  valueMinor: number;
  /** Stated value still awaiting a steward's valuation (K19): admin only, never added to `valueMinor`. */
  awaitingMinor: number;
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
    valueMinor: v.countedMinor,
    awaitingMinor: v.awaitingMinor,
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
  /** Agreed values only (K19): what the floors, accept all and the public figures read. */
  valueMinor: number;
  /** Stated value still awaiting valuation (K19). Admin only: never public, never added to `valueMinor`. */
  awaitingMinor: number;
  cashMinor: number;
}

export interface DeliveredTotals {
  /** Offers with anything delivered. */
  offers: number;
  valueMinor: number;
  cashMinor: number;
}

export interface Tally {
  offered: TierTotals;
  shortlisted: TierTotals;
  confirmed: TierTotals;
  delivered: DeliveredTotals;
  /** Accepted places waiting for the person to confirm (research REC-39). Inside shortlisted, outside confirmed. */
  waitingOnPerson: number;
  /** Lots assigned to offers in each tier, so a lot is never counted open while someone holds it. */
  takenLots: { shortlisted: string[]; confirmed: string[] };
}

const emptyTier = (): TierTotals => ({ offers: 0, places: 0, placesByCategory: {}, valueMinor: 0, awaitingMinor: 0, cashMinor: 0 });

function tierTotals(rows: readonly TallyRow[], tier: Tier): TierTotals {
  const out = emptyTier();
  for (const r of rows) {
    if (!inTier(r.state, tier)) continue;
    out.offers += 1;
    out.places += r.places;
    if (r.places === 1 && r.categoryId) out.placesByCategory[r.categoryId] = (out.placesByCategory[r.categoryId] ?? 0) + 1;
    out.valueMinor += r.valueMinor;
    out.awaitingMinor += r.awaitingMinor;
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
    offered: tierTotals(rows, "offered"),
    shortlisted: tierTotals(rows, "shortlisted"),
    confirmed: tierTotals(rows, "confirmed"),
    delivered,
    waitingOnPerson: rows.filter((r) => r.state === "accepted").length,
    takenLots: { shortlisted: taken("shortlisted"), confirmed: taken("confirmed") },
  };
}

/**
 * The tally reconciles (research REC-39): each tier holds at least what the next holds, in offers, places, value
 * and cash, and cash never exceeds value in a tier. Delivered is a separate fact and is not compared. A false here
 * is a defect in whatever built the rows, never a state to show.
 */
export function tallyReconciles(t: Tally): boolean {
  const nests = (a: TierTotals, b: TierTotals) => a.offers >= b.offers && a.places >= b.places && a.valueMinor >= b.valueMinor && a.cashMinor >= b.cashMinor;
  const cashInside = (a: { valueMinor: number; cashMinor: number }) => a.cashMinor <= a.valueMinor;
  return nests(t.offered, t.shortlisted) && nests(t.shortlisted, t.confirmed)
    && cashInside(t.offered) && cashInside(t.shortlisted) && cashInside(t.confirmed) && cashInside(t.delivered)
    && t.waitingOnPerson <= t.shortlisted.offers - t.confirmed.offers;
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
 * The cash still needed per open place, against a tier. By lots, a lot is open while no offer in the basis tier
 * holds it; only confirmed lots count (R23).
 */
export function cashPerOpenPlace(settings: CampaignSettings, tally: Tally, basis: PublicBasis): OpenPlaceCash {
  const targets = effectiveTargets(settings);
  const cashStillNeededMinor = Math.max(0, targets.cashMinor - tally[basis].cashMinor);
  if (settings.mode === "seats") {
    const openPlaces = Math.max(0, targets.places - tally[basis].places);
    return { openPlaces, cashStillNeededMinor, perSeatMinor: openPlaces > 0 ? Math.ceil(cashStillNeededMinor / openPlaces) : null, perLot: [] };
  }
  const taken = new Set(tally.takenLots[basis]);
  const open = liveLots(settings)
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
  offered: number;
  shortlisted: number;
  confirmed: number;
  delivered: number;
  /** Wanted less the basis tier, never below 0. */
  lacking: number;
}

/**
 * How far each need is met, computed and never typed (research REC-12). A role part counts one place in the role;
 * cash counts its minor units; goods count their quantity. Delivered counts a part once it has any delivery. Parts
 * answering no listed need count toward the totals and toward no need.
 */
export function needFill(needs: readonly CampaignNeed[], offers: readonly Offer[], basis: PublicBasis): NeedFill[] {
  const byNeed = new Map<string, NeedFill>();
  for (const n of needs) byNeed.set(n.id, { needId: n.id, wanted: n.wanted, offered: 0, shortlisted: 0, confirmed: 0, delivered: 0, lacking: 0 });
  for (const o of offers) {
    for (const p of o.parts) {
      if (!p.needId || !partCounts(p)) continue;
      const fill = byNeed.get(p.needId);
      if (!fill) continue;
      const qty = p.kind === "role" ? 1 : p.kind === "cash" ? p.amountMinor : p.quantity;
      if (!(Number.isFinite(qty) && qty > 0)) continue;
      if (inTier(o.state, "offered")) fill.offered += qty;
      if (inTier(o.state, "shortlisted")) fill.shortlisted += qty;
      if (inTier(o.state, "confirmed")) fill.confirmed += qty;
      if ((p.deliveredMinor ?? 0) > 0) fill.delivered += qty;
    }
  }
  const out = Array.from(byNeed.values());
  for (const f of out) f.lacking = Math.max(0, f.wanted - f[basis]);
  return out;
}

// ── Lots: first come, first served (R27, R29 item 2) ────────────────────────

export interface LotCandidate {
  offerId: string;
  categoryId: string;
  /** Ranked, first choice first. */
  preferredLotIds: readonly string[];
  /** When the offer was first sent passing its checks; null sorts last. */
  committedAt: string | null;
  /** What it brings toward a minimum: its value plus village equity already held (R25). A lot it cannot reach is skipped. */
  reachMinor: number;
}

export interface LotAssignmentPlan {
  /** Each candidate given a lot, with the rank of the preference it got. */
  assigned: Array<{ offerId: string; lotId: string; rank: number }>;
  /** Candidates none of whose ranked lots was free and within reach: a steward assigns these, or waitlists them. */
  unassigned: string[];
}

/** Earlier commitment first; an offer that never committed comes after every one that did. 0 when equal. */
/** Earlier commitment first, compared as instants (K12, ADV finding 7); one that never committed comes last. */
function commitOrder(a: string | null, b: string | null): number {
  return instantOrder(a, b);
}

/**
 * The first-come plan: the earliest offer to commit gets its highest-ranked lot that is still free, confirmed, in
 * its category and within its reach; then the next, and so on. `takenLotIds` are lots already held (by an offer a
 * lot was assigned to, or by the investor path). Never by a lot it cannot reach: a lot whose minimum is above
 * what the offer brings is passed over, since giving it would refuse the offer at its own lot.
 */
export function assignLotsFirstCome(candidates: readonly LotCandidate[], settings: CampaignSettings, takenLotIds: readonly string[]): LotAssignmentPlan {
  const lots = new Map(liveLots(settings).map((l) => [l.id, l]));
  const taken = new Set(takenLotIds);
  const plan: LotAssignmentPlan = { assigned: [], unassigned: [] };
  const order = [...candidates].sort((a, b) => commitOrder(a.committedAt, b.committedAt) || a.offerId.localeCompare(b.offerId));
  for (const c of order) {
    let lotId: string | null = null;
    let rank = 0;
    for (let i = 0; i < c.preferredLotIds.length && lotId === null; i++) {
      const id = c.preferredLotIds[i]!;
      const lot = lots.get(id);
      if (!lot || lot.categoryId !== c.categoryId || taken.has(id)) continue;
      const min = lotMinimumMinor(lot, settings.categories);
      if (min === null || c.reachMinor < min) continue;
      lotId = id;
      rank = i + 1;
    }
    if (lotId === null) plan.unassigned.push(c.offerId);
    else {
      taken.add(lotId);
      plan.assigned.push({ offerId: c.offerId, lotId, rank });
    }
  }
  return plan;
}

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
  /** When the offer was first sent passing its checks, ISO, or null. */
  committedAt: string | null;
}

/**
 * The offers wanting one lot, in the order the board shows beside it. First come (the default, R27 and R29 item
 * 2): by when each committed, then rank. By a steward's criteria: by rank, then first come as the tie-break (R27:
 * "Tie breakers are first come first served"). An offer's place in line is the moment it was first sent passing
 * its checks (`Offer.committedAt`); one that never committed comes last.
 */
export function preferenceQueue(entries: readonly PreferenceEntry[], mode: CampaignSettings["lotAssignment"]): string[] {
  return [...entries]
    .sort((a, b) => {
      if (mode === "steward" && a.rank !== b.rank) return a.rank - b.rank;
      return commitOrder(a.committedAt, b.committedAt) || a.rank - b.rank || a.offerId.localeCompare(b.offerId);
    })
    .map((e) => e.offerId);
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
  | "APPROVALS_MISSING"
  | "COMMENT_WINDOW_OPEN";

export interface AcceptAllVerdict {
  ok: boolean;
  codes: AcceptAllCode[];
  /** The floors used: the village's own, or the targets (R11). */
  floors: { valueMinor: number; cashMinor: number };
  /** Offers currently in state `shortlisted`: the ones "accept all" emails. */
  toAccept: string[];
  /** Shortlisted offers that fail their own checks (at the lot they would get), so the room can show why. */
  refused: Array<{ offerId: string; codes: RefusalCode[] }>;
  /** By lots: the lots the press would give, first come (R27), each with the preference rank it meets. */
  plannedLots: Array<{ offerId: string; lotId: string; rank: number }>;
  /** By lots: shortlisted offers that would get no lot, and lots held by two offers at once. */
  unassigned: string[];
  doubled: string[];
  /** The confirmed tier as it would stand if every emailed person confirmed. */
  ifAllConfirm: { offers: number; places: number; valueMinor: number; cashMinor: number };
}

/**
 * Whether "accept all shortlisted offers" may open, and its preview. It opens when shortlisted value reaches the
 * value floor and shortlisted cash the cash floor, each the target unless the village set it lower (R11); at
 * least one offer waits in state `shortlisted`; by lots, every one of them holds a lot (a steward's, or the
 * first-come plan's, R27); and every one passes `checkOffer` at that lot.
 */
export function acceptAll(
  offers: readonly Offer[],
  settings: CampaignSettings,
  table: ValueTable,
  opts: { commentWindowOpen?: boolean; takenElsewhere?: readonly string[]; asOf?: string } = {},
): AcceptAllVerdict {
  const rows = offers.map((o) => toTallyRow(o, settings, table));
  const tally = tallyOf(rows);
  const targets = effectiveTargets(settings);
  const floors = {
    valueMinor: settings.acceptFloors.valueMinor ?? targets.valueMinor,
    cashMinor: settings.acceptFloors.cashMinor ?? targets.cashMinor,
  };
  const waiting = offers.filter((o) => o.state === "shortlisted");

  // Lots: what each waiting offer would hold after the press.
  let plannedLots: AcceptAllVerdict["plannedLots"] = [];
  let unassigned: string[] = [];
  const withLots = new Map<string, Offer>(waiting.map((o) => [o.id, o]));
  if (settings.mode === "lots") {
    const held = rows.filter((r) => r.lotId && inTier(r.state, "shortlisted")).map((r) => r.lotId as string);
    const open = waiting.filter((o) => o.place.kind === "lot" && !o.place.assignedLotId);
    if (settings.lotAssignment === "first-come") {
      const candidates: LotCandidate[] = open.map((o) => {
        const v = offerValue(o, settings, table);
        const place = o.place as Extract<Offer["place"], { kind: "lot" }>;
        return { offerId: o.id, categoryId: place.categoryId, preferredLotIds: place.preferredLotIds, committedAt: o.committedAt ?? null, reachMinor: v.countedMinor + v.heldMinor };
      });
      const plan = assignLotsFirstCome(candidates, settings, [...held, ...(opts.takenElsewhere ?? [])]);
      plannedLots = plan.assigned;
      unassigned = plan.unassigned;
      for (const a of plan.assigned) {
        const o = withLots.get(a.offerId);
        if (o && o.place.kind === "lot") withLots.set(o.id, { ...o, place: { ...o.place, assignedLotId: a.lotId } });
      }
    } else {
      unassigned = open.map((o) => o.id);
    }
  }

  const refused: AcceptAllVerdict["refused"] = [];
  for (const o of Array.from(withLots.values())) {
    const c = checkOffer(o, settings, table, opts.asOf);
    const codesFor: RefusalCode[] = c.refusals.map((r) => r.code);
    // K19: what the person stated got them in the door; what a steward agreed is what is accepted.
    const s = shortlistCheck(o, settings, table);
    if (!s.ok) codesFor.push(s.code);
    if (codesFor.length > 0) refused.push({ offerId: o.id, codes: codesFor });
  }
  const holders = new Map<string, number>();
  for (const r of rows) if (r.lotId && inTier(r.state, "shortlisted")) holders.set(r.lotId, (holders.get(r.lotId) ?? 0) + 1);
  for (const a of plannedLots) holders.set(a.lotId, (holders.get(a.lotId) ?? 0) + 1);
  const doubled = Array.from(holders.entries()).filter(([, n]) => n > 1).map(([id]) => id).sort();

  const codes: AcceptAllCode[] = [];
  if (refused.some((r) => r.codes.includes("SETTINGS_INCOMPLETE"))) codes.push("SETTINGS_INCOMPLETE");
  // The same explicit record that opens offers (K12): an account, a time, approved: true, a visible note.
  if (!approvalsValid(settings.approvals)) codes.push("APPROVALS_MISSING");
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
  return { ok: codes.length === 0, codes, floors, toAccept: waiting.map((o) => o.id), refused, plannedLots, unassigned, doubled, ifAllConfirm };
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
    .sort((a, b) => a.position - b.position || instantOrder(a.waitlistedAt, b.waitlistedAt) || a.offerId.localeCompare(b.offerId))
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

/** A tally the village keeps in admin reads as null in public (R29 item 7). */
export interface PublicTally {
  offered: PublicTier | null;
  shortlisted: PublicTier | null;
  confirmed: PublicTier | null;
  delivered: { offers: number; valueMinor: number | null; cashMinor: number | null } | null;
  /** Accepted places waiting for the person to confirm. A count, public only when shortlisted is. */
  waitingOnPerson: number | null;
  floor: number;
}

/** The public floor: the village's, never below the platform's 3 (K11, S7). */
export function floorOf(settings: Pick<CampaignSettings, "publicFloor">): number {
  return Math.max(PLATFORM_PUBLIC_FLOOR, Math.floor(Number.isFinite(settings.publicFloor) ? settings.publicFloor : PLATFORM_PUBLIC_FLOOR));
}

/** The public rounding step in the campaign's minor units: the village's, never below $10,000's worth (K11). */
export function publicStepMinor(settings: Pick<CampaignSettings, "publicRoundingWhole" | "currency">): number {
  const whole = Number.isFinite(settings.publicRoundingWhole) ? Math.max(PUBLIC_ROUNDING_MIN_WHOLE, Math.floor(settings.publicRoundingWhole)) : PUBLIC_ROUNDING_MIN_WHOLE;
  return whole * 10 ** minorDigits(settings.currency);
}

/** A money figure rounded DOWN to the public step (K11). */
export function roundDownToStep(minor: number, stepMinor: number): number {
  if (!Number.isFinite(minor) || minor <= 0 || !(stepMinor > 0)) return 0;
  return Math.floor(minor / stepMinor) * stepMinor;
}

/** Whether a tally is public. Anything the village has not made public is admin only. */
export function isPublicTally(settings: Pick<CampaignSettings, "publicTallies">, tier: TallyTier): boolean {
  return settings.publicTallies?.[tier] === true;
}

/** The tally as anyone may see it: the public tallies only; counts and places always, totals from the floor up. */
/**
 * The tally as anyone may see it (R29 item 7, K11): the public tallies only; counts and places exact; money figures
 * from the floor up, rounded DOWN to the public step, so a before-and-after reading never gives one offer's value.
 * The server serves it from one daily snapshot (ENGINE); admin reads `tallyOf` exact and live.
 */
export function publicTally(tally: Tally, settings: Pick<CampaignSettings, "publicFloor" | "publicTallies" | "publicRoundingWhole" | "currency">): PublicTally {
  const floor = floorOf(settings);
  const step = publicStepMinor(settings);
  const money = (n: number) => roundDownToStep(n, step);
  const tier = (key: "offered" | "shortlisted" | "confirmed"): PublicTier | null => {
    if (!isPublicTally(settings, key)) return null;
    const t = tally[key];
    return {
      offers: t.offers,
      places: t.places,
      placesByCategory: { ...t.placesByCategory },
      valueMinor: t.offers >= floor ? money(t.valueMinor) : null,
      cashMinor: t.offers >= floor ? money(t.cashMinor) : null,
    };
  };
  const d = tally.delivered;
  return {
    offered: tier("offered"),
    shortlisted: tier("shortlisted"),
    confirmed: tier("confirmed"),
    delivered: !isPublicTally(settings, "delivered")
      ? null
      : d.offers >= floor
        ? { offers: d.offers, valueMinor: money(d.valueMinor), cashMinor: money(d.cashMinor) }
        : { offers: d.offers, valueMinor: null, cashMinor: null },
    waitingOnPerson: isPublicTally(settings, "shortlisted") ? tally.waitingOnPerson : null,
    floor,
  };
}

/**
 * The cash per open place for the public. It reads the village's basis when that tally is public, else confirmed
 * when that one is. Below the floor, or with neither public, the tier's cash is left out, so the figures are worked
 * from the cash target alone and nobody's cash, nor a private tally, can be worked back out of them. Places held at
 * a private tier never show as taken.
 */
export function publicCashPerOpenPlace(settings: CampaignSettings, tally: Tally): OpenPlaceCash {
  const basis: PublicBasis | null = isPublicTally(settings, settings.publicBasis) ? settings.publicBasis : isPublicTally(settings, "confirmed") ? "confirmed" : null;
  // Worked from the basis cash rounded DOWN to the public step (K11), so the cash still needed moves only in steps.
  if (basis && tally[basis].offers >= floorOf(settings)) {
    const rounded: Tally = { ...tally, [basis]: { ...tally[basis], cashMinor: roundDownToStep(tally[basis].cashMinor, publicStepMinor(settings)) } };
    return cashPerOpenPlace(settings, rounded, basis);
  }
  const b: PublicBasis = basis ?? "confirmed";
  const blanked: Tally = {
    ...tally,
    [b]: { ...tally[b], cashMinor: 0, places: basis ? tally[b].places : 0 },
    takenLots: { ...tally.takenLots, [b]: basis ? tally.takenLots[b] : [] },
  };
  return cashPerOpenPlace(settings, blanked, b);
}
