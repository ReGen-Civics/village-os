/**
 * WHAT A PART IS WORTH, WHAT A PLACE ASKS, AND THE TARGETS. One copy for every lane.
 *
 * A part's value, in order:
 *   1. a steward's agreed value, when one is written (it wins for every kind, cash aside);
 *   2. the kind's own basis (`VALUE_BASIS`, model.ts): cash at face; a role from its card's band at the offered
 *      commitment over the offered years (R3, "setting the pay for roles");
 *   3. for an appraised kind, and for a role its card does not price (R55), the offerer's stated value until a steward
 *      agrees one.
 * village equity a holder already has counts toward the offer's MINIMUM only (R25; `heldMinor`), never toward its value in a
 * tally: it is standing the person brings, and the campaign's totals count what is newly pooled.
 * A part that cannot be priced values at null and carries a reason. Totals count it as 0 and list it, so a
 * missing figure is visible and never a silent zero.
 *
 * A ROLE'S VALUE reuses the role system's own arithmetic, never a second copy: `ceilingAt` (the band at a
 * commitment, shared/commitmentRange.ts) per period, times the periods in a year, times the years. A band in
 * another currency than the campaign's is not converted here (II.27 flags an unconvertible currency and never
 * blocks): the person proposes a figure for the role, as for a card with no price at all (R55, v1.2.15), and it waits
 * for a steward's agreed value. With no figure either, the role is unpriced.
 *
 * Pure: no clock, no database.
 */
import { ceilingAt } from "../commitmentRange";
import { minorDigits } from "./digits";
import { rateFraction } from "./tokens";
import { PART_CAP_MULTIPLE, type TokenRate, type CampaignSettings, type HeldTokens, type Lot, type LotCategory, type Offer, type OfferPart, type OfferPlace, type PartWorkedRule, type RolePart, type ValueTable } from "./model";

/** Synodic months in a year: the village's moons (shared/lunar.ts SYNODIC_MONTH_DAYS = 29.53058867). */
export const MOONS_PER_YEAR = 365.25 / 29.53058867;

/** Periods a role band's `per` holds in one year. */
export const PERIODS_PER_YEAR = { month: 12, moon: MOONS_PER_YEAR, year: 1 } as const;

export type UnpricedReason = "ROLE_UNPRICED" | "ROLE_OTHER_CURRENCY" | "BAD_AMOUNT" | "ABOVE_CAP" | "NEEDS_SECOND_KEY" | "ABOVE_CEILING";

/** What a part's value reads from the campaign: its currency, and its place minimums for K18's ceiling. */
export type ValueSettings = Pick<CampaignSettings, "currency" | "mode" | "valuePerSeatMinor" | "categories" | "lots" | "partValueCapWhole">;

export interface PartValue {
  /** Minor units, or null when the part cannot be priced yet. */
  valueMinor: number | null;
  /** Whether a steward wrote the figure. A stated value is not agreed. */
  agreed: boolean;
  reason?: UnpricedReason;
}

const isWhole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const isPositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/**
 * One period of a role at the offered commitment, in the CAMPAIGN's minor units: what one delivered moon or
 * month is worth. The engine values a delivered period with this same figure, so delivered value and offered
 * value never drift. Null when the band is missing or in another currency.
 */
export function rolePeriodValueMinor(part: Pick<RolePart, "band" | "commitmentPct">, currency: string): number | null {
  const band = part.band;
  if (!band || !isPositive(band.amount)) return null;
  if (!currency || band.currency.toUpperCase() !== currency.toUpperCase()) return null;
  const perPeriodWhole = ceilingAt(band.amount, part.commitmentPct);
  if (perPeriodWhole <= 0) return null;
  return perPeriodWhole * 10 ** minorDigits(currency);
}

/** A role over its years, in minor units, floored once at the end. */
export function roleValueMinor(part: Pick<RolePart, "band" | "commitmentPct" | "years">, currency: string): number | null {
  const period = rolePeriodValueMinor(part, currency);
  if (period === null || !part.band) return null;
  if (!isPositive(part.years)) return null;
  return Math.floor(period * PERIODS_PER_YEAR[part.band.per] * part.years + 1e-7);
}

/**
 * K20: the cap on one part, in the campaign's minor units: ten times the largest live place minimum (by seats, the
 * value per seat), so it scales with the campaign in any currency and needs no exchange rate. A village may raise it
 * (`partValueCapWhole`), never lower it below the formula. With no place minimum at all, nothing can be priced (0).
 */
export function partValueCapMinor(settings: ValueSettings): number {
  const largest = largestPlaceMinimumMinor(settings);
  if (largest === null) return 0;
  const formula = largest * PART_CAP_MULTIPLE;
  const raise = settings.partValueCapWhole;
  const raised = typeof raise === "number" && Number.isFinite(raise) && raise > 0 ? Math.floor(raise) * 10 ** minorDigits(settings.currency) : 0;
  return Math.max(formula, raised);
}

/**
 * R55: whether a role is worth what its person proposes, because its card's band cannot price it: no band, a band that
 * comes to nothing at this commitment, or a band in another currency than the campaign's. False once the band prices it.
 */
export function roleTakesFigure(part: Pick<RolePart, "band" | "commitmentPct" | "years">, settings: Pick<CampaignSettings, "currency">): boolean {
  return roleValueMinor(part, settings.currency) === null;
}

/**
 * What the contract itself computes for a part, before any steward's figure: a role's band value, or the person's own
 * figure where no band prices it (R55); goods' stated value.
 */
function computedValue(part: OfferPart, settings: Pick<CampaignSettings, "currency">): PartValue {
  switch (part.kind) {
    case "cash":
      return isWhole(part.amountMinor) ? { valueMinor: part.amountMinor, agreed: true } : { valueMinor: null, agreed: false, reason: "BAD_AMOUNT" };
    case "role": {
      const v = roleValueMinor(part, settings.currency);
      if (v !== null) return { valueMinor: v, agreed: true };
      const figure = part.statedValueMinor ?? 0;
      if (!isWhole(figure)) return { valueMinor: null, agreed: false, reason: "BAD_AMOUNT" };
      if (figure > 0) return { valueMinor: figure, agreed: false };
      const otherCurrency = part.band && settings.currency && part.band.currency.toUpperCase() !== settings.currency.toUpperCase();
      return { valueMinor: null, agreed: false, reason: otherCurrency ? "ROLE_OTHER_CURRENCY" : "ROLE_UNPRICED" };
    }
    default:
      return isWhole(part.statedValueMinor) ? { valueMinor: part.statedValueMinor, agreed: false } : { valueMinor: null, agreed: false, reason: "BAD_AMOUNT" };
  }
}

/**
 * Whether a steward's agreed value carries a valid second key (K10): another holder than the one who agreed it.
 */
export function hasSecondKey(part: Pick<OfferPart, "agreedBy" | "agreedSecondKeyBy">): boolean {
  const by = part.agreedBy ?? null;
  const second = part.agreedSecondKeyBy ?? null;
  return typeof second === "string" && second.trim() !== "" && second !== by;
}

/**
 * The largest minimum one place asks: by lots, the largest live lot's own minimum (or its category's); by seats,
 * the value per seat. Null when there is none, so nothing unstated can be agreed (fails closed).
 */
export function largestPlaceMinimumMinor(settings: Pick<CampaignSettings, "mode" | "valuePerSeatMinor" | "categories" | "lots">): number | null {
  const mins = settings.mode === "lots" ? liveLots(settings).map((l) => lotMinimumMinor(l, settings.categories)) : [settings.valuePerSeatMinor];
  const largest = mins.reduce<number>((top, m) => (isWhole(m) && m > top ? m : top), 0);
  return largest > 0 ? largest : null;
}

export interface ValueCeiling {
  /** The most a steward may agree for this part, in the campaign's minor units. Null: nothing may be agreed. */
  ceilingMinor: number | null;
  /** Whether an agreed value also needs a second key from another holder: only for a role with no price and no figure. */
  needsSecondKey: boolean;
}

/**
 * K18, stewards value down, never up. The one function every surface asks before a steward's figure is written or
 * counted. The ceiling is what the person stated for the part: a role's band at their commitment over their years,
 * goods' or help's stated value, or their own figure for a role its card does not price (R55). To go higher, the
 * person edits their own offer. Where a role has neither (a band in another currency, S10, or a card with no price,
 * and no figure proposed), the ceiling is the campaign's largest place minimum and the figure needs a second key.
 * Cash is never agreed, and goods with no valid stated value are a bad part.
 */
export function agreedValueCeiling(part: OfferPart, settings: ValueSettings): ValueCeiling {
  if (part.kind === "cash") return { ceilingMinor: null, needsSecondKey: false };
  const stated = computedValue(part, settings).valueMinor;
  if (stated !== null) return { ceilingMinor: stated, needsSecondKey: false };
  if (part.kind !== "role") return { ceilingMinor: null, needsSecondKey: false };
  return { ceilingMinor: largestPlaceMinimumMinor(settings), needsSecondKey: true };
}

/**
 * A part's value. A steward's agreed value counts within `agreedValueCeiling`, with a second key from another
 * holder where the person stated nothing; otherwise the person's own figure stands, and with none the part stays
 * unpriced (K18). A bad stated amount stays a bad part whatever a steward wrote. Nothing passes the platform cap (K10).
 */
export function partValue(part: OfferPart, settings: ValueSettings, table: ValueTable): PartValue {
  const computed = computedValue(part, settings);
  if (computed.reason === "BAD_AMOUNT") return computed;
  let result = computed;
  if (part.kind !== "cash" && part.agreedValueMinor !== null && part.agreedValueMinor !== undefined) {
    if (!isWhole(part.agreedValueMinor)) return { valueMinor: null, agreed: false, reason: "BAD_AMOUNT" };
    const ceiling = agreedValueCeiling(part, settings);
    const withinCeiling = ceiling.ceilingMinor !== null && part.agreedValueMinor <= ceiling.ceilingMinor;
    const keyed = !ceiling.needsSecondKey || hasSecondKey(part);
    if (withinCeiling && keyed) result = { valueMinor: part.agreedValueMinor, agreed: true };
    else if (computed.valueMinor === null) result = { valueMinor: null, agreed: false, reason: withinCeiling ? "NEEDS_SECOND_KEY" : "ABOVE_CEILING" };
  }
  if (result.valueMinor !== null && result.valueMinor > partValueCapMinor(settings)) return { valueMinor: null, agreed: false, reason: "ABOVE_CAP" };
  return result;
}

/** One entry per holder (K12): a holder listed twice counts once, the first entry. */
export function heldByHolder(offer: Pick<Offer, "heldUnits">): HeldTokens[] {
  const seen = new Set<string>();
  const out: HeldTokens[] = [];
  for (const h of offer.heldUnits ?? []) {
    if (seen.has(h.holderRef)) continue;
    seen.add(h.holderRef);
    out.push(h);
  }
  return out;
}

export interface OfferValue {
  /** Every priced part as stated, minor units: what the person's own Send check reads (K19). */
  valueMinor: number;
  /**
   * What counts for the village (K19): cash at face, a role at the contract's value, every other part only at a
   * steward's agreed value, and nothing while it awaits valuation. Floors, `acceptAll`, the tallies, the public
   * figures, `canPlace` and the shortlist read this, never `valueMinor`. A subset of `valueMinor`.
   */
  countedMinor: number;
  /** The stated value of parts still awaiting a steward's valuation, minor units: `valueMinor` less `countedMinor`. */
  awaitingMinor: number;
  /** The cash parts alone, minor units. A subset of `valueMinor`: never add the two. */
  cashMinor: number;
  /** Delivered so far across every part, minor units. */
  deliveredMinor: number;
  /** Delivered cash, minor units. A subset of `deliveredMinor`. */
  deliveredCashMinor: number;
  /** Parts that could not be priced, with the reason. */
  unpriced: Array<{ partId: string; reason: UnpricedReason }>;
  /** Parts still at the offerer's own figure: appraised ones, and a role its card does not price (R55). */
  unagreed: string[];
  /** Add-ons still waiting for a steward's answer, or declined: counted toward nothing. */
  setAside: string[];
  /**
   * village equity already held, valued at the village's rate (R25), minor units. It counts toward the offer's minimum and
   * nowhere else: never in `valueMinor`, so never in a tally. 0 when nothing is held or the rate is blank.
   */
  heldMinor: number;
  /** True when village equity is held and the rate is blank, so it cannot be valued yet. */
  heldUnpriced: boolean;
}

/**
 * Held village equity in the campaign's minor units: units at the token's own decimals (passed in, from the registry; never
 * assumed), divided by the tokens per whole unit of currency, floored. Null when the rate is blank (R13): nothing
 * is valued until the village writes it. Null too for a scale that is not a whole number of decimals.
 */
export function heldValueMinor(units: number, tokenDecimals: number, currency: string, tokensPerUnit: TokenRate | null): number | null {
  const r = rateFraction(tokensPerUnit);
  if (r === null) return null;
  if (!Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 18) return null;
  if (!isWhole(units) || units === 0) return 0;
  // Exact at any rate (v1.2.4): units at the rate's exact fraction, floored once.
  const minor = (BigInt(units) * r.den * BigInt("1" + "0".repeat(minorDigits(currency)))) / (r.num * BigInt("1" + "0".repeat(tokenDecimals)));
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
}

/** Whether a part counts: every core part, and an add-on once a steward accepted it (research REC-18). */
export function partCounts(part: OfferPart): boolean {
  return part.addOn === undefined || part.addOn === "accepted";
}

/**
 * K63: what the part worked of an unfinished role period counts for on this place when its person leaves: always kept on a
 * lot (a home), else as the campaign says, and kept while it says nothing. How much it is: `partWorked`, leaving.ts.
 */
export function partWorkedRule(place: Pick<OfferPlace, "kind">, settings: Pick<CampaignSettings, "partWorked">): PartWorkedRule {
  return place.kind !== "lot" && settings.partWorked === "lost" ? "lost" : "kept";
}

export function offerValue(offer: Pick<Offer, "parts" | "heldUnits">, settings: ValueSettings, table: ValueTable): OfferValue {
  const out: OfferValue = { valueMinor: 0, countedMinor: 0, awaitingMinor: 0, cashMinor: 0, deliveredMinor: 0, deliveredCashMinor: 0, unpriced: [], unagreed: [], setAside: [], heldMinor: 0, heldUnpriced: false };
  for (const h of heldByHolder(offer)) {
    const v = heldValueMinor(h.units, h.decimals, settings.currency, table.tokensPerUnit);
    if (v === null) out.heldUnpriced = out.heldUnpriced || (isWhole(h.units) && h.units > 0);
    else out.heldMinor += v;
  }
  for (const part of offer.parts) {
    if (!partCounts(part)) {
      out.setAside.push(part.id);
      continue;
    }
    const v = partValue(part, settings, table);
    if (v.valueMinor === null) out.unpriced.push({ partId: part.id, reason: v.reason ?? "BAD_AMOUNT" });
    else {
      out.valueMinor += v.valueMinor;
      if (part.kind === "cash") out.cashMinor += v.valueMinor;
      // K19: a stated value counts for the person alone; the village counts it once a steward has agreed it.
      if (v.agreed) out.countedMinor += v.valueMinor;
      else out.awaitingMinor += v.valueMinor;
      if (!v.agreed) out.unagreed.push(part.id);
    }
    const delivered = isWhole(part.deliveredMinor) ? part.deliveredMinor : 0;
    out.deliveredMinor += delivered;
    if (part.kind === "cash") out.deliveredCashMinor += delivered;
  }
  return out;
}

/** The key a part without a named holder is added up under: the household's own, as a whole. */
export const WHOLE_OFFER = "whole-offer" as const;

/** One holder's share of an offer. `countedMinor` is what every village-facing figure reads (K19). */
export interface HolderSubtotal {
  /** As the person stated it: their own builder's figure. */
  valueMinor: number;
  /** What counts for the village: agreed values only (K19). The room and every public or steward figure read this. */
  countedMinor: number;
  /** Stated value still awaiting a steward's valuation: `valueMinor` less `countedMinor`. */
  awaitingMinor: number;
  cashMinor: number;
  heldMinor: number;
}

/**
 * Value and cash per holder, so a household's page and the room add it up the same way (research REC-17): each
 * part under the member who brings it (a role always has one), and parts with no named holder under
 * `WHOLE_OFFER`. The subtotals add up to `offerValue`'s totals, stated, counted and awaiting alike; village equity
 * already held sits under its holder, apart.
 */
export function subtotalsByHolder(offer: Pick<Offer, "parts" | "heldUnits">, settings: ValueSettings, table: ValueTable): Record<string, HolderSubtotal> {
  const out: Record<string, HolderSubtotal> = {};
  const at = (key: string) => {
    if (!out[key]) out[key] = { valueMinor: 0, countedMinor: 0, awaitingMinor: 0, cashMinor: 0, heldMinor: 0 };
    return out[key]!;
  };
  for (const part of offer.parts) {
    if (!partCounts(part)) continue;
    const pv = partValue(part, settings, table);
    const v = pv.valueMinor;
    if (v === null) continue;
    const key = part.holderRef || WHOLE_OFFER;
    at(key).valueMinor += v;
    // K19: a stated value counts for the person alone until a steward agrees it.
    if (pv.agreed) at(key).countedMinor += v;
    else at(key).awaitingMinor += v;
    if (part.kind === "cash") at(key).cashMinor += v;
  }
  for (const h of heldByHolder(offer)) {
    const v = heldValueMinor(h.units, h.decimals, settings.currency, table.tokensPerUnit);
    if (v !== null) at(h.holderRef).heldMinor += v;
  }
  return out;
}

// ── Places: lots and seats (R9, R10, R14) ───────────────────────────────────

/**
 * Places an offer takes: one lot or seat, or none (clarify Q15). Whoever offers, a person, a household or an
 * organisation, takes one place at most; a household meets its place's minimum as a whole (R9).
 */
export function placesFor(offer: Pick<Offer, "place">): 0 | 1 {
  return offer.place.kind === "none" ? 0 : 1;
}

/** The lots a campaign runs on: those a steward confirmed (R23). A draft lot takes no offer and counts for nothing. */
export function liveLots(settings: Pick<CampaignSettings, "lots">): Lot[] {
  return settings.lots.filter((l) => l.confirmed === true);
}

/** A lot's own minimum, else its category's. Null when the lot or its category is unknown. */
export function lotMinimumMinor(lot: Lot, categories: readonly LotCategory[]): number | null {
  if (lot.minimumMinor !== null && lot.minimumMinor !== undefined) return lot.minimumMinor;
  const cat = categories.find((c) => c.id === lot.categoryId);
  return cat ? cat.minimumMinor : null;
}

/**
 * The least value an offer's place asks. A lot asks the assigned lot's minimum once a steward assigned one, and
 * its category's until then. A seat asks the value per seat. No place asks nothing (clarify Q15). Null when the
 * place names a lot or category the campaign does not have.
 */
export function placeMinimumMinor(place: OfferPlace, settings: Pick<CampaignSettings, "valuePerSeatMinor" | "categories" | "lots">): number | null {
  if (place.kind === "none") return 0;
  if (place.kind === "seat") return settings.valuePerSeatMinor;
  if (place.assignedLotId) {
    const lot = liveLots(settings).find((l) => l.id === place.assignedLotId);
    return lot ? lotMinimumMinor(lot, settings.categories) : null;
  }
  const cat = settings.categories.find((c) => c.id === place.categoryId);
  return cat ? cat.minimumMinor : null;
}

export interface EffectiveTargets {
  valueMinor: number;
  cashMinor: number;
  /** Lots counted, or the seat target. */
  places: number;
}

/**
 * The targets as the campaign runs on them. By lots, the places are the lots and a blank value target is the sum
 * of their minimums (clarify Q12). By seats, a blank value target is the seats times the value per seat.
 */
export function effectiveTargets(settings: Pick<CampaignSettings, "mode" | "valuePerSeatMinor" | "categories" | "lots" | "targets">): EffectiveTargets {
  if (settings.mode === "lots") {
    const lots = liveLots(settings);
    let sum = 0;
    for (const lot of lots) sum += lotMinimumMinor(lot, settings.categories) ?? 0;
    return { valueMinor: settings.targets.valueMinor ?? sum, cashMinor: settings.targets.cashMinor, places: lots.length };
  }
  const seats = settings.targets.seats;
  return { valueMinor: settings.targets.valueMinor ?? seats * settings.valuePerSeatMinor, cashMinor: settings.targets.cashMinor, places: seats };
}

/** Reasons a part is unpriced that a steward's valuation answers (K19). A bad amount or the cap is a refusal instead. */
const AWAITS_VALUATION: readonly UnpricedReason[] = ["ROLE_UNPRICED", "ROLE_OTHER_CURRENCY", "NEEDS_SECOND_KEY", "ABOVE_CEILING"];

/**
 * K19: the parts of an offer still awaiting a steward's valuation, in the offer's order: goods, help and a role at the
 * person's own stated figure (R55), and a role with no price and no figure. Shortlisting refuses while any remain; the member page shows each as "awaiting valuation".
 */
export function needsValuation(offer: Pick<Offer, "parts" | "heldUnits">, settings: ValueSettings, table: ValueTable): string[] {
  const v = offerValue(offer, settings, table);
  const waiting = new Set<string>(v.unagreed);
  for (const u of v.unpriced) if (AWAITS_VALUATION.includes(u.reason)) waiting.add(u.partId);
  return offer.parts.filter((p) => waiting.has(p.id)).map((p) => p.id);
}
