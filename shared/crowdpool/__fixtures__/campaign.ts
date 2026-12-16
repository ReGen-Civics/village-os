/**
 * Neutral fixtures for the crowdpool contract's tests. Shapes only (constitution III.12): no village's name,
 * figure or currency, and every count below is made-up TEST DATA (clarify Q11). EUR is used because any ISO code
 * does; nothing here is a real campaign.
 *
 * By seats: a seat is 50,000.00; 40 seats; a cash target of 900,000.00; 5 years at most.
 * By lots: four categories at 50,000 / 120,000 / 250,000 / 100,000, with 3, 2, 1 and 2 lots, one of them priced on
 * its own at 60,000; a cash target of 300,000.00.
 */
import { defaultCampaignSettings, emptyValueTable, type CampaignSettings, type CashPart, type GoodsPart, type Offer, type OfferPart, type RolePart, type ValueTable } from "../model";

export const EUR = (whole: number): number => Math.round(whole * 100);

export function settings(over: Partial<CampaignSettings> = {}): CampaignSettings {
  return {
    ...defaultCampaignSettings(),
    mode: "seats",
    currency: "EUR",
    valuePerSeatMinor: EUR(50_000),
    maxYears: 5,
    targets: { valueMinor: null, cashMinor: EUR(900_000), seats: 40 },
    approvals: { recordedBy: "steward-1", recordedAt: "2027-01-01T00:00:00.000Z", approved: true, note: "Test approvals on record" },
    ...over,
  };
}

export function lotSettings(over: Partial<CampaignSettings> = {}): CampaignSettings {
  return settings({
    mode: "lots",
    valuePerSeatMinor: 0,
    categories: [
      { id: "cat-a", label: "Category A", minimumMinor: EUR(50_000) },
      { id: "cat-b", label: "Category B", minimumMinor: EUR(120_000) },
      { id: "cat-c", label: "Category C", minimumMinor: EUR(250_000) },
      { id: "cat-d", label: "Category D", minimumMinor: EUR(100_000) },
    ],
    lots: [
      { id: "a1", label: "A1", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "a2", label: "A2", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "a3", label: "A3", categoryId: "cat-a", minimumMinor: EUR(60_000), placeRef: "place-a3", source: "csv", confirmed: true },
      { id: "b1", label: "B1", categoryId: "cat-b", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "b2", label: "B2", categoryId: "cat-b", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "c1", label: "C1", categoryId: "cat-c", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "d1", label: "D1", categoryId: "cat-d", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
      { id: "d2", label: "D2", categoryId: "cat-d", minimumMinor: null, placeRef: null, source: "csv", confirmed: true },
    ],
    targets: { valueMinor: null, cashMinor: EUR(300_000), seats: 0 },
    ...over,
  });
}

export function table(over: Partial<ValueTable> = {}): ValueTable {
  return { ...emptyValueTable(), ...over };
}

/** A role at 3,000.00 a month, listed at 100%. At 50% over 5 years it is worth 90,000.00; at 100%, 180,000.00. */
export function role(over: Partial<RolePart> = {}): RolePart {
  return {
    id: "r1",
    kind: "role",
    roleId: "role-a",
    holderRef: "h1",
    commitmentPct: 50,
    years: 5,
    band: { amount: 3000, currency: "EUR", per: "month" },
    commitmentMin: null,
    ...over,
  };
}

export function cash(amountWhole: number, over: Partial<CashPart> = {}): CashPart {
  return { id: "c1", kind: "cash", amountMinor: EUR(amountWhole), years: 1, ...over };
}

export function goods(statedWhole: number, over: Partial<GoodsPart> = {}): GoodsPart {
  return { id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: EUR(statedWhole), years: 1, ...over };
}

export function offer(parts: OfferPart[], over: Partial<Offer> = {}): Offer {
  return { id: "o1", campaignId: "camp", seatKind: "person", holders: [{ ref: "h1", accountRef: "acct-h1" }], place: { kind: "seat" }, parts, state: "submitted", ...over };
}

export function lotOffer(parts: OfferPart[], categoryId: string, assignedLotId: string | null = null, over: Partial<Offer> = {}): Offer {
  return offer(parts, { place: { kind: "lot", categoryId, preferredLotIds: [], assignedLotId }, ...over });
}
