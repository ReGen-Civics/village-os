/**
 * What a part is worth, what a place asks, and the targets. Each block names its control in tasks.md (SPEC-C*),
 * run by controls.mjs in the program folder: the control breaks one guarded line and this test must turn red.
 */
import { describe, expect, it } from "vitest";
import { MOONS_PER_YEAR, WHOLE_OFFER, agreedValueCeiling, effectiveTargets, largestPlaceMinimumMinor, needsValuation, partValueCapMinor, heldValueMinor, subtotalsByHolder, lotMinimumMinor, offerValue, partCounts, partValue, placeMinimumMinor, placesFor, roleTakesFigure, roleValueMinor, rolePeriodValueMinor } from "./value";
import { PART_KINDS, isCountedKind } from "./model";
import { checkOffer } from "./checks";
import { minorDigits } from "../seatSettings";
import { EUR, cash, goods, lotSettings, offer, role, settings, table } from "./__fixtures__/campaign";

describe("a role's value comes from its card's band (R3) [SPEC-C1]", () => {
  it("prices the band at the commitment, per period, over the years", () => {
    // 3,000 a month at 50% is 1,500 a month; 12 months; 5 years.
    expect(rolePeriodValueMinor(role(), "EUR")).toBe(EUR(1_500));
    expect(roleValueMinor(role(), "EUR")).toBe(EUR(90_000));
  });

  it("counts a moon band by the moons in a year, floored once at the end", () => {
    const r = role({ band: { amount: 1000, currency: "EUR", per: "moon" }, commitmentPct: 100, years: 1 });
    expect(MOONS_PER_YEAR).toBeCloseTo(12.36853, 5);
    expect(roleValueMinor(r, "EUR")).toBe(1_236_853);
  });

  it("three years to two lowers the value by exactly a third (research REC-14)", () => {
    expect(roleValueMinor(role({ years: 2 }), "EUR")! * 3).toBe(roleValueMinor(role({ years: 3 }), "EUR")! * 2);
  });

  it("counts a yearly band once a year", () => {
    expect(roleValueMinor(role({ band: { amount: 40_000, currency: "EUR", per: "year" }, commitmentPct: 100, years: 2 }), "EUR")).toBe(EUR(80_000));
  });

  it("never converts a band in another currency: it waits for a steward's value", () => {
    const r = role({ band: { amount: 3000, currency: "USD", per: "month" } });
    expect(partValue(r, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ROLE_OTHER_CURRENCY" });
    // The person stated nothing the contract can read, so a steward's figure needs a second key from another
    // holder, and stays within the largest place minimum: one seat's 50,000 here (K10, K18).
    expect(partValue({ ...r, agreedValueMinor: EUR(40_000), agreedBy: "s1" }, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "NEEDS_SECOND_KEY" });
    expect(partValue({ ...r, agreedValueMinor: EUR(40_000), agreedBy: "s1", agreedSecondKeyBy: "s1" }, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "NEEDS_SECOND_KEY" });
    expect(partValue({ ...r, agreedValueMinor: EUR(40_000), agreedBy: "s1", agreedSecondKeyBy: "s2" }, settings(), table())).toEqual({ valueMinor: EUR(40_000), agreed: true });
    expect(partValue({ ...r, agreedValueMinor: EUR(70_000), agreedBy: "s1", agreedSecondKeyBy: "s2" }, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CEILING" });
  });

  it("a card with no price is unpriced, never zero", () => {
    expect(partValue(role({ band: null }), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ROLE_UNPRICED" });
  });
});

describe("the other kinds [SPEC-C2]", () => {
  it("cash counts at face, and an agreed value never overrides cash", () => {
    expect(partValue(cash(10_000), settings(), table())).toEqual({ valueMinor: EUR(10_000), agreed: true });
    expect(partValue({ ...cash(10_000), agreedValueMinor: EUR(1) }, settings(), table()).valueMinor).toBe(EUR(10_000));
    // A stray figure on cash is never read at all, so even a nonsense one leaves the cash as it is.
    expect(partValue({ ...cash(10_000), agreedValueMinor: -1 }, settings(), table())).toEqual({ valueMinor: EUR(10_000), agreed: true });
  });

  it("no part counts hours: time is a role, a commitment in percent (research section 0)", () => {
    expect(PART_KINDS as readonly string[]).not.toContain("time");
  });

  it("an appraised kind counts its stated value as not agreed until a steward agrees one", () => {
    expect(partValue(goods(30_000), settings(), table())).toEqual({ valueMinor: EUR(30_000), agreed: false });
    expect(partValue(goods(30_000, { agreedValueMinor: EUR(25_000) }), settings(), table())).toEqual({ valueMinor: EUR(25_000), agreed: true });
  });

  it("a negative or fractional amount is a bad amount, never a value", () => {
    expect(partValue(cash(-1), settings(), table()).reason).toBe("BAD_AMOUNT");
    expect(partValue({ ...cash(1), amountMinor: 10.5 }, settings(), table()).reason).toBe("BAD_AMOUNT");
  });
});

describe("an offer's value [SPEC-C3]", () => {
  it("adds every priced part, keeps cash as a subset of value, and lists what it could not price", () => {
    const v = offerValue(offer([role(), cash(20_000, { deliveredMinor: EUR(5_000) }), role({ id: "r2", band: null })]), settings(), table());
    expect(v.valueMinor).toBe(EUR(110_000));
    expect(v.cashMinor).toBe(EUR(20_000));
    expect(v.deliveredMinor).toBe(EUR(5_000));
    expect(v.deliveredCashMinor).toBe(EUR(5_000));
    expect(v.unpriced).toEqual([{ partId: "r2", reason: "ROLE_UNPRICED" }]);
  });

  it("names the appraised parts still at the offerer's own figure", () => {
    expect(offerValue(offer([role(), goods(1_000)]), settings(), table()).unagreed).toEqual(["g1"]);
  });

  it("an add-on counts once a steward accepts it, never while pending or declined (research REC-18)", () => {
    const parts = [role(), cash(1_000, { id: "p", addOn: "pending" }), cash(2_000, { id: "d", addOn: "declined" }), cash(4_000, { id: "a", addOn: "accepted" })];
    const v = offerValue(offer(parts), settings(), table());
    expect(v.cashMinor).toBe(EUR(4_000));
    expect(v.setAside).toEqual(["p", "d"]);
    expect(partCounts(cash(1))).toBe(true);
  });
});

describe("places: lots or seats (R9, R10, R14) [SPEC-C4]", () => {
  it("an offer takes one place, whoever makes it, or none", () => {
    expect(placesFor(offer([]))).toBe(1);
    expect(placesFor(offer([], { seatKind: "household", holders: [{ ref: "a" }, { ref: "b" }, { ref: "c" }] }))).toBe(1);
    expect(placesFor(offer([], { seatKind: "organisation", place: { kind: "none" } }))).toBe(0);
  });

  it("a lot priced on its own asks its own minimum; the rest ask their category's", () => {
    const s = lotSettings();
    expect(lotMinimumMinor(s.lots[2]!, s.categories)).toBe(EUR(60_000));
    expect(lotMinimumMinor(s.lots[0]!, s.categories)).toBe(EUR(50_000));
  });

  it("a lot place asks the assigned lot's minimum once assigned, its category's before", () => {
    const s = lotSettings();
    expect(placeMinimumMinor({ kind: "lot", categoryId: "cat-a", preferredLotIds: ["a3"], assignedLotId: null }, s)).toBe(EUR(50_000));
    expect(placeMinimumMinor({ kind: "lot", categoryId: "cat-a", preferredLotIds: [], assignedLotId: "a3" }, s)).toBe(EUR(60_000));
    expect(placeMinimumMinor({ kind: "lot", categoryId: "nope", preferredLotIds: [], assignedLotId: null }, s)).toBeNull();
  });

  it("a seat asks the value per seat; no place asks nothing (clarify Q15)", () => {
    expect(placeMinimumMinor({ kind: "seat" }, settings())).toBe(EUR(50_000));
    expect(placeMinimumMinor({ kind: "none" }, settings())).toBe(0);
  });
});

describe("the targets (clarify Q12) [SPEC-C4]", () => {
  it("by lots, a blank value target is the sum of the lots' minimums and the places are the lots", () => {
    // 50+50+60 + 120+120 + 250 + 100+100 = 850 thousand.
    expect(effectiveTargets(lotSettings())).toEqual({ valueMinor: EUR(850_000), cashMinor: EUR(300_000), places: 8 });
  });

  it("by seats, a blank value target is the seats times the value per seat", () => {
    expect(effectiveTargets(settings())).toEqual({ valueMinor: EUR(2_000_000), cashMinor: EUR(900_000), places: 40 });
  });

  it("a draft lot counts toward no target (R23)", () => {
    const s = lotSettings();
    s.lots = s.lots.map((l) => (l.id === "c1" ? { ...l, confirmed: false } : l));
    expect(effectiveTargets(s)).toEqual({ valueMinor: EUR(600_000), cashMinor: EUR(300_000), places: 7 });
  });

  it("a value target the steward wrote wins over the derived one", () => {
    expect(effectiveTargets(lotSettings({ targets: { valueMinor: EUR(1_000_000), cashMinor: EUR(300_000), seats: 0 } })).valueMinor).toBe(EUR(1_000_000));
  });
});

describe("village equity already held (R25)", () => {
  it("is valued at the village's rate and the token's own scale, passed in, floored", () => {
    // Earned Equity is whole units (decimals 0).
    expect(heldValueMinor(6_000, 0, "EUR", 1)).toBe(EUR(6_000));
    expect(heldValueMinor(6_000, 0, "EUR", 2)).toBe(EUR(3_000));
    expect(heldValueMinor(1, 0, "EUR", 3)).toBe(33);
    // A token at two decimals reads 6,000.00 as the same 6,000 tokens: the scale decides, never an assumption.
    expect(heldValueMinor(6_000_00, 2, "EUR", 1)).toBe(EUR(6_000));
    expect(heldValueMinor(6_000, 0, "EUR", null)).toBeNull();
    expect(heldValueMinor(6_000, 1.5, "EUR", 1)).toBeNull();
  });

  it("counts toward the minimum and never toward the offer's value in a tally", () => {
    const v = offerValue({ ...offer([role()]), heldUnits: [{ holderRef: "h1", units: 1_000, decimals: 0 }] }, settings(), table({ tokensPerUnit: 1 }));
    expect(v.valueMinor).toBe(EUR(90_000));
    expect(v.heldMinor).toBe(EUR(1_000));
    expect(offerValue({ ...offer([role()]), heldUnits: [{ holderRef: "h1", units: 1, decimals: 0 }] }, settings(), table()).heldUnpriced).toBe(true);
  });
});

describe("a household adds up by member (research REC-17, K19) [SPEC-C47, C129]", () => {
  it("puts each part under the member who brings it, and unnamed parts under the household, adding up to the offer", () => {
    const o = offer(
      [role({ id: "ra", holderRef: "a" }), cash(10_000, { id: "ca", holderRef: "a" }), cash(5_000, { id: "cw" }), goods(2_000, { id: "gb", holderRef: "b" })],
      { seatKind: "household", holders: [{ ref: "a" }, { ref: "b" }], heldUnits: [{ holderRef: "b", units: 1_000, decimals: 0 }] },
    );
    const sub = subtotalsByHolder(o, settings(), table({ tokensPerUnit: 1 }));
    expect(sub).toEqual({
      a: { valueMinor: EUR(100_000), countedMinor: EUR(100_000), awaitingMinor: 0, cashMinor: EUR(10_000), heldMinor: 0 },
      [WHOLE_OFFER]: { valueMinor: EUR(5_000), countedMinor: EUR(5_000), awaitingMinor: 0, cashMinor: EUR(5_000), heldMinor: 0 },
      // b's goods are stated and nobody has valued them yet: they count for the person, not the village (K19).
      b: { valueMinor: EUR(2_000), countedMinor: 0, awaitingMinor: EUR(2_000), cashMinor: 0, heldMinor: EUR(1_000) },
    });
    const v = offerValue(o, settings(), table());
    expect(Object.values(sub).reduce((n, x) => n + x.valueMinor, 0)).toBe(v.valueMinor);
    expect(Object.values(sub).reduce((n, x) => n + x.countedMinor, 0)).toBe(v.countedMinor);
    expect(Object.values(sub).reduce((n, x) => n + x.awaitingMinor, 0)).toBe(v.awaitingMinor);
  });
});

describe("a steward values down, never up, and nothing passes the cap (K10, K12, K18) [SPEC-C56 to C59]", () => {
  it("an agreed value at or below what the contract computes counts at once", () => {
    expect(partValue(role({ agreedValueMinor: EUR(80_000), agreedBy: "s1" }), settings(), table())).toEqual({ valueMinor: EUR(80_000), agreed: true });
  });

  it("above what the person stated, their own figure stands, second key or not (K18)", () => {
    const high = role({ agreedValueMinor: EUR(999_999), agreedBy: "s1" });
    expect(partValue(high, settings(), table()).valueMinor).toBe(EUR(90_000));
    expect(partValue({ ...high, agreedSecondKeyBy: "s2" }, settings(), table())).toEqual({ valueMinor: EUR(90_000), agreed: true });
  });

  it("no part is worth more than the cap, whoever states or agrees it", () => {
    expect(partValue(goods(100_000_001), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CAP" });
  });

  it("a holder listed twice counts once (K12)", () => {
    const twice = { ...offer([role()]), heldUnits: [{ holderRef: "h1", units: 30_000, decimals: 0 }, { holderRef: "h1", units: 30_000, decimals: 0 }] };
    expect(offerValue(twice, settings(), table({ tokensPerUnit: 1 })).heldMinor).toBe(EUR(30_000));
  });
});

describe("stewards value down, never up (K18) [SPEC-C87 to C91]", () => {
  it("the ceiling is what the person stated for the part", () => {
    expect(agreedValueCeiling(goods(10_000), settings())).toEqual({ ceilingMinor: EUR(10_000), needsSecondKey: false });
    expect(agreedValueCeiling(role(), settings())).toEqual({ ceilingMinor: EUR(90_000), needsSecondKey: false });
    expect(agreedValueCeiling(cash(100), settings())).toEqual({ ceilingMinor: null, needsSecondKey: false });
  });

  it("ADV's tractor: two stewards cannot set a 10,000 tractor to 999,999,999", () => {
    const tractor = goods(10_000, { agreedValueMinor: 999_999_999, agreedBy: "s1", agreedSecondKeyBy: "s2" });
    expect(partValue(tractor, settings(), table())).toEqual({ valueMinor: EUR(10_000), agreed: false });
    expect(partValue(goods(10_000, { agreedValueMinor: EUR(8_000), agreedBy: "s1" }), settings(), table())).toEqual({ valueMinor: EUR(8_000), agreed: true });
  });

  it("with nothing stated, the campaign's largest live place minimum, and a second key", () => {
    const usd = role({ band: { amount: 3000, currency: "USD", per: "month" } });
    // Lot C1's category asks 250,000, the most of any live lot; a draft lot asking more never counts.
    const draft = { id: "z9", label: "Z9", categoryId: "cat-c", minimumMinor: EUR(900_000), placeRef: null, source: "csv" as const, confirmed: false };
    const s = lotSettings({ lots: [...lotSettings().lots, draft] });
    expect(largestPlaceMinimumMinor(s)).toBe(EUR(250_000));
    expect(agreedValueCeiling(usd, s)).toEqual({ ceilingMinor: EUR(250_000), needsSecondKey: true });
    expect(agreedValueCeiling(usd, settings())).toEqual({ ceilingMinor: EUR(50_000), needsSecondKey: true });
    expect(partValue({ ...usd, agreedValueMinor: EUR(250_001), agreedBy: "s1", agreedSecondKeyBy: "s2" }, s, table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CEILING" });
    expect(partValue({ ...usd, agreedValueMinor: EUR(250_000), agreedBy: "s1", agreedSecondKeyBy: "s2" }, s, table())).toEqual({ valueMinor: EUR(250_000), agreed: true });
  });

  it("with no place minimum at all, nothing unstated can be agreed", () => {
    const usd = role({ band: { amount: 3000, currency: "USD", per: "month" } });
    expect(agreedValueCeiling(usd, settings({ valuePerSeatMinor: 0 }))).toEqual({ ceilingMinor: null, needsSecondKey: true });
  });

  it("goods with a bad stated amount stay a bad part, whatever a steward wrote", () => {
    const bad = goods(1, { statedValueMinor: -5, agreedValueMinor: EUR(100), agreedBy: "s1", agreedSecondKeyBy: "s2" });
    expect(agreedValueCeiling(bad, settings())).toEqual({ ceilingMinor: null, needsSecondKey: false });
    expect(partValue(bad, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "BAD_AMOUNT" });
  });
});

describe("a role with no listed pay is worth what its person proposes, until a steward agrees it (R55, v1.2.15) [SPEC-C224 to C229]", () => {
  const usdBand = { amount: 3000, currency: "USD", per: "month" as const };
  const unpaid = (over: Record<string, unknown> = {}) => role({ band: null, statedValueMinor: EUR(60_000), ...over });

  it("counts for the person's own Send, so an offer of a role alone reaches its place's minimum", () => {
    expect(partValue(unpaid(), settings(), table())).toEqual({ valueMinor: EUR(60_000), agreed: false });
    expect(partValue(unpaid({ band: usdBand }), settings(), table())).toEqual({ valueMinor: EUR(60_000), agreed: false });
    // The live test's finding: with no figure, the same offer is 50,000 short and can never be sent.
    expect(checkOffer(offer([unpaid({ statedValueMinor: null })]), settings(), table(), "2027-01-02").refusals.map((r) => r.code)).toEqual(["VALUE_BELOW_MINIMUM"]);
    expect(checkOffer(offer([unpaid()]), settings(), table(), "2027-01-02").ok).toBe(true);
  });

  it("waits for a steward, who agrees it at or under the figure with one key", () => {
    const o = offer([unpaid()]);
    expect(offerValue(o, settings(), table())).toMatchObject({ valueMinor: EUR(60_000), countedMinor: 0, awaitingMinor: EUR(60_000), unagreed: ["r1"], unpriced: [] });
    expect(needsValuation(o, settings(), table())).toEqual(["r1"]);
    expect(agreedValueCeiling(unpaid(), settings())).toEqual({ ceilingMinor: EUR(60_000), needsSecondKey: false });
    const agreed = unpaid({ agreedValueMinor: EUR(55_000), agreedBy: "s1" });
    expect(partValue(agreed, settings(), table())).toEqual({ valueMinor: EUR(55_000), agreed: true });
    expect(needsValuation(offer([agreed]), settings(), table())).toEqual([]);
    // Never up (K18): one cent more than the person's figure leaves that figure standing, unagreed.
    expect(partValue(unpaid({ agreedValueMinor: EUR(60_000) + 1, agreedBy: "s1", agreedSecondKeyBy: "s2" }), settings(), table())).toEqual({ valueMinor: EUR(60_000), agreed: false });
  });

  it("a band that prices the role always wins: nobody raises a listed role by proposing more", () => {
    const priced = role({ statedValueMinor: EUR(400_000) });
    expect(roleTakesFigure(priced, settings())).toBe(false);
    expect(partValue(priced, settings(), table())).toEqual({ valueMinor: EUR(90_000), agreed: true });
    expect(agreedValueCeiling(priced, settings()).ceilingMinor).toBe(EUR(90_000));
    expect(roleTakesFigure(unpaid(), settings())).toBe(true);
    expect(roleTakesFigure(role({ band: usdBand }), settings())).toBe(true);
  });

  it("no figure, or 0, is none: two stewards value the role, as before", () => {
    for (const statedValueMinor of [undefined, null, 0]) {
      expect(partValue(unpaid({ statedValueMinor }), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ROLE_UNPRICED" });
      expect(partValue(unpaid({ statedValueMinor, band: usdBand }), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ROLE_OTHER_CURRENCY" });
      expect(agreedValueCeiling(unpaid({ statedValueMinor }), settings())).toEqual({ ceilingMinor: EUR(50_000), needsSecondKey: true });
    }
  });

  it("a malformed figure is a bad part, and one over the cap on a part is refused (K20)", () => {
    for (const statedValueMinor of [-1, 1.5, Number.NaN]) expect(partValue(unpaid({ statedValueMinor }), settings(), table()).reason).toBe("BAD_AMOUNT");
    // Ten seats of 50,000 is the most one part is worth.
    expect(partValue(unpaid({ statedValueMinor: EUR(500_000) }), settings(), table()).valueMinor).toBe(EUR(500_000));
    expect(partValue(unpaid({ statedValueMinor: EUR(500_000) + 1 }), settings(), table()).reason).toBe("ABOVE_CAP");
  });
});

describe("what a person knows, and who they know, is never counted or lent (v1.2.15) [SPEC-C230]", () => {
  it("things have a count and a mode; know-how, connections, a role and cash have neither", () => {
    expect(PART_KINDS.filter(isCountedKind)).toEqual(["equipment", "land", "materials", "other"]);
  });
});

describe("a stated value counts for the person, an agreed value for the village (K19) [SPEC-C92, C93, C102]", () => {
  // Stated at 399,999.99, under K20's cap of ten seats (500,000) so it is priced, and nobody has valued it.
  const tractor = (over: Record<string, unknown> = {}) => goods(0, { statedValueMinor: 39_999_999, ...over });

  it("counts cash at face, a role at its value, and any other part only once a steward agrees it", () => {
    const v = offerValue(offer([role(), cash(5_000), tractor()]), settings(), table());
    expect(v.valueMinor).toBe(EUR(95_000) + 39_999_999);
    expect(v.countedMinor).toBe(EUR(95_000));
    expect(v.awaitingMinor).toBe(39_999_999);
    const agreed = offerValue(offer([role(), cash(5_000), tractor({ agreedValueMinor: EUR(10_000), agreedBy: "s1" })]), settings(), table());
    expect(agreed.countedMinor).toBe(EUR(105_000));
    expect(agreed.awaitingMinor).toBe(0);
  });

  it("lists every part awaiting valuation in the offer's order, and never a bad part", () => {
    const usd = role({ id: "r-usd", band: { amount: 3000, currency: "USD", per: "month" } });
    const bad = goods(1, { id: "g-bad", statedValueMinor: -5 });
    expect(needsValuation(offer([role(), tractor(), usd, bad, cash(1)]), settings(), table())).toEqual(["g1", "r-usd"]);
    expect(needsValuation(offer([role(), cash(1), tractor({ agreedValueMinor: EUR(1), agreedBy: "s1" })]), settings(), table())).toEqual([]);
  });
});

describe("the cap scales with the campaign, in any currency (K20) [SPEC-C104 to C106, C120]", () => {
  it("is ten times the largest live place minimum: ten seats here", () => {
    expect(partValueCapMinor(settings())).toBe(EUR(500_000));
    expect(partValue(goods(500_000), settings(), table()).valueMinor).toBe(EUR(500_000));
    expect(partValue(goods(500_001), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CAP" });
    expect(partValueCapMinor(lotSettings())).toBe(EUR(2_500_000));
  });

  it("an ordinary colón offer is never refused: CRC 150,000,000 under a CRC 100,000,000 seat", () => {
    const crc = (whole: number) => whole * 10 ** minorDigits("CRC");
    const s = settings({ currency: "CRC", valuePerSeatMinor: crc(100_000_000) });
    expect(partValueCapMinor(s)).toBe(crc(1_000_000_000));
    expect(partValue(cash(0, { amountMinor: crc(150_000_000) }), s, table()).valueMinor).toBe(crc(150_000_000));
  });

  it("a village may raise it, never lower it", () => {
    expect(partValueCapMinor(settings({ partValueCapWhole: 1_000_000 }))).toBe(EUR(1_000_000));
    expect(partValueCapMinor(settings({ partValueCapWhole: 100 }))).toBe(EUR(500_000));
    expect(partValueCapMinor(settings({ partValueCapWhole: Number.NaN }))).toBe(EUR(500_000));
  });

  it("with no live place yet the cap fails closed: a value is refused, never read as no cap", () => {
    const noSeat = settings({ valuePerSeatMinor: 0 });
    expect(partValueCapMinor(noSeat)).toBe(0);
    expect(partValue(goods(1), noSeat, table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CAP" });
    const noLiveLot = lotSettings({ lots: lotSettings().lots.map((l) => ({ ...l, confirmed: false })) });
    expect(partValueCapMinor(noLiveLot)).toBe(0);
    expect(partValue(cash(1), noLiveLot, table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CAP" });
  });
});
