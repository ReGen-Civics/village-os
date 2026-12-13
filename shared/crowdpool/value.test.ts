/**
 * What a part is worth, what a place asks, and the targets. Each block names its control in tasks.md (SPEC-C*),
 * run by controls.mjs in the program folder: the control breaks one guarded line and this test must turn red.
 */
import { describe, expect, it } from "vitest";
import { MOONS_PER_YEAR, WHOLE_OFFER, effectiveTargets, heldValueMinor, subtotalsByHolder, lotMinimumMinor, offerValue, partCounts, partValue, placeMinimumMinor, placesFor, roleValueMinor, rolePeriodValueMinor } from "./value";
import { PART_KINDS } from "./model";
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
    // The contract computes nothing for it, so a steward's figure needs a second key from another holder (K10).
    expect(partValue({ ...r, agreedValueMinor: EUR(70_000), agreedBy: "s1" }, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "NEEDS_SECOND_KEY" });
    expect(partValue({ ...r, agreedValueMinor: EUR(70_000), agreedBy: "s1", agreedSecondKeyBy: "s2" }, settings(), table())).toEqual({ valueMinor: EUR(70_000), agreed: true });
  });

  it("a card with no price is unpriced, never zero", () => {
    expect(partValue(role({ band: null }), settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ROLE_UNPRICED" });
  });
});

describe("the other kinds [SPEC-C2]", () => {
  it("cash counts at face, and an agreed value never overrides cash", () => {
    expect(partValue(cash(10_000), settings(), table())).toEqual({ valueMinor: EUR(10_000), agreed: true });
    expect(partValue({ ...cash(10_000), agreedValueMinor: EUR(1) }, settings(), table()).valueMinor).toBe(EUR(10_000));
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

describe("a household adds up by member (research REC-17) [SPEC-C47]", () => {
  it("puts each part under the member who brings it, and unnamed parts under the household, adding up to the offer", () => {
    const o = offer(
      [role({ id: "ra", holderRef: "a" }), cash(10_000, { id: "ca", holderRef: "a" }), cash(5_000, { id: "cw" }), goods(2_000, { id: "gb", holderRef: "b" })],
      { seatKind: "household", holders: [{ ref: "a" }, { ref: "b" }], heldUnits: [{ holderRef: "b", units: 1_000, decimals: 0 }] },
    );
    const sub = subtotalsByHolder(o, settings(), table({ tokensPerUnit: 1 }));
    expect(sub).toEqual({
      a: { valueMinor: EUR(100_000), cashMinor: EUR(10_000), heldMinor: 0 },
      [WHOLE_OFFER]: { valueMinor: EUR(5_000), cashMinor: EUR(5_000), heldMinor: 0 },
      b: { valueMinor: EUR(2_000), cashMinor: 0, heldMinor: EUR(1_000) },
    });
    const total = Object.values(sub).reduce((n, x) => n + x.valueMinor, 0);
    expect(total).toBe(offerValue(o, settings(), table()).valueMinor);
  });
});

describe("a steward's figure above the computed one needs a second key, and nothing passes the cap (K10, K12) [SPEC-C56 to C59]", () => {
  it("an agreed value at or below what the contract computes counts at once", () => {
    expect(partValue(role({ agreedValueMinor: EUR(80_000), agreedBy: "s1" }), settings(), table())).toEqual({ valueMinor: EUR(80_000), agreed: true });
  });

  it("above it, the computed figure stands until another holder gives the second key", () => {
    const high = role({ agreedValueMinor: EUR(999_999), agreedBy: "s1" });
    expect(partValue(high, settings(), table()).valueMinor).toBe(EUR(90_000));
    expect(partValue({ ...high, agreedSecondKeyBy: "s1" }, settings(), table()).valueMinor).toBe(EUR(90_000));
    expect(partValue({ ...high, agreedSecondKeyBy: "s2" }, settings(), table()).valueMinor).toBe(EUR(999_999));
  });

  it("no part is worth more than the platform's cap, whoever agreed it", () => {
    const huge = goods(1, { agreedValueMinor: EUR(100_000_001), agreedBy: "s1", agreedSecondKeyBy: "s2" });
    expect(partValue(huge, settings(), table())).toEqual({ valueMinor: null, agreed: false, reason: "ABOVE_CAP" });
  });

  it("a holder listed twice counts once (K12)", () => {
    const twice = { ...offer([role()]), heldUnits: [{ holderRef: "h1", units: 30_000, decimals: 0 }, { holderRef: "h1", units: 30_000, decimals: 0 }] };
    expect(offerValue(twice, settings(), table({ tokensPerUnit: 1 })).heldMinor).toBe(EUR(30_000));
  });
});
