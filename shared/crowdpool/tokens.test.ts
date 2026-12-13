/**
 * Tokens on delivery, by route. Controls in tasks.md (SPEC-C21, C22).
 */
import { describe, expect, it } from "vitest";
import { EQUITY_LEDGER_TOKENS, CROWDPOOL_CASH_SOURCE, CROWDPOOL_ROLE_SOURCE, cashVoiceFor, CROWDPOOL_GOODS_SOURCE, DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, INVESTMENT_SOURCE, availableHeldUnits, deliveryKey, tokensWithCarry, displayedEquityUnits, engineMayPost, freeUnits, leaseLockRef, leaseUnitsForLot, lockAllows, lockedUnits, routeFor, tokenUnitsFor } from "./tokens";
import { INVESTMENT_EQUITY_SOURCE } from "../voiceFromMoney";
import { EARNED_EQUITY } from "../../server/lib/economy";
import { voiceSourceKind } from "../voiceFromMoney";
import { PART_KINDS } from "./model";

const ctx = { campaignId: "camp-1", moneyInBuilt: false, offerHasRole: true, cashTokensOn: false, cashVoicePct: 10 };
const partner = { ...ctx, offerHasRole: false };

describe("one village equity token, the source on the row (R18, ECON #2493; R31) [SPEC-C42]", () => {
  it("the one token is the server's Earned Equity slug, and the partner source is the investor path's own", () => {
    expect(EARNED_EQUITY_TOKEN).toBe(EARNED_EQUITY);
    expect(INVESTMENT_SOURCE).toBe(INVESTMENT_EQUITY_SOURCE);
  });

  it("nothing posts the Hypha mirror, Gratitude, Voice, or an invested-equity token that never exists", () => {
    for (const slug of ["equity", "gratitude", "village-voice", "voice", "invested-equity"]) expect(engineMayPost(slug)).toBe(false);
    expect(engineMayPost(EARNED_EQUITY_TOKEN)).toBe(true);
  });

  it("a role earns through the role system's own pay", () => {
    expect(routeFor("role", ctx)).toEqual({ kind: "role", token: "village-equity", ledgerToken: "earned-equity", source: "earned-work", ledgerSource: "crowdpool_role", via: "role-pay", holds: [] });
    expect(CROWDPOOL_ROLE_SOURCE).toBe("crowdpool_role");
  });

  it("a co-founder's cash and goods go through money_in as a contribution, never an investment (R31)", () => {
    expect(routeFor("cash", ctx)).toEqual({
      kind: "contribution", part: "cash", token: "village-equity", ledgerToken: "earned-equity", source: "cofounder-contribution",
      ledgerSource: CROWDPOOL_CASH_SOURCE, via: "money_in", moneyIn: { kind: "contribution", form: "cash" }, earmark: "campaign:camp-1", voicePct: 10,
      holds: ["money-in-unbuilt", "legal-ruling"],
    });
    for (const kind of ["equipment", "land", "materials"] as const) {
      expect(routeFor(kind, ctx)).toMatchObject({ kind: "contribution", part: "goods", ledgerSource: CROWDPOOL_GOODS_SOURCE, moneyIn: { kind: "contribution", form: "goods" }, voicePct: 0, holds: ["money-in-unbuilt"] });
    }
    expect(CROWDPOOL_CASH_SOURCE).toBe("crowdpool_cash");
    expect(CROWDPOOL_GOODS_SOURCE).toBe("crowdpool_goods");
  });

  it("cash waits on the village's legal switch (R35) and on money_in; both lift, and goods never wait on the switch", () => {
    expect(routeFor("cash", { ...ctx, moneyInBuilt: true })).toMatchObject({ holds: ["legal-ruling"] });
    expect(routeFor("cash", { ...ctx, moneyInBuilt: true, cashTokensOn: true })).toMatchObject({ holds: [] });
    expect(routeFor("land", { ...ctx, moneyInBuilt: true })).toMatchObject({ holds: [] });
  });

  it("a supporter with no role brings goods as an investment, in the same one token, and never cash (Q15, K7) [SPEC-C53]", () => {
    expect(routeFor("cash", partner)).toEqual({ ok: false, code: "CASH_NEEDS_ROLE" });
    expect(routeFor("land", partner)).toEqual({
      kind: "investment", part: "goods", token: "village-equity", ledgerToken: "earned-equity", source: "invested",
      ledgerSource: "investment", via: "money_in", moneyIn: { kind: "investment", form: "goods" }, earmark: "campaign:camp-1", voicePct: 0,
      holds: ["money-in-unbuilt"],
    });
    expect(routeFor("equipment", { ...partner, campaignId: " " })).toEqual({ ok: false, code: "NO_CAMPAIGN" });
  });

  it("knowledge, connections and other help earn on a confirmed delivery", () => {
    for (const kind of ["knowledge", "connections", "other"] as const) {
      for (const c of [ctx, partner]) {
        expect(routeFor(kind, c)).toEqual({ kind: "work", token: "village-equity", ledgerToken: "earned-equity", source: "earned-delivery", ledgerSource: DELIVERY_SOURCE, via: "crowdpool-delivery", holds: [] });
      }
    }
  });

  it("every kind has a route, and every route issues the one token", () => {
    for (const kind of PART_KINDS) expect(routeFor(kind, ctx)).toMatchObject({ ledgerToken: "earned-equity" });
    for (const kind of PART_KINDS.filter((k) => k !== "cash")) expect(routeFor(kind, partner)).toMatchObject({ ledgerToken: "earned-equity" });
  });

  it("no crowdpool ledger source earns Voice until a ruling names it (S3, R30; ECON: no Voice from money in yet)", () => {
    for (const source of [DELIVERY_SOURCE, CROWDPOOL_CASH_SOURCE, CROWDPOOL_GOODS_SOURCE]) expect(voiceSourceKind(source)).toBe("unclassified");
  });

  it("a lease's lock reference is the ledger's `lease:<id>` (R19)", () => {
    expect(leaseLockRef("L1")).toBe("lease:L1");
    expect(() => leaseLockRef("a:b")).toThrow();
  });
});

describe("how many (R13) [SPEC-C22]", () => {
  it("a blank rate issues nothing", () => {
    expect(tokenUnitsFor(1_000_00, 2, null, 2)).toBeNull();
    expect(tokenUnitsFor(1_000_00, 2, 0, 2)).toBeNull();
  });

  it("one token per whole unit, at the token's two decimals", () => {
    expect(tokenUnitsFor(1_000_00, 2, 1, 2)).toBe(1_000_00);
    expect(tokenUnitsFor(12_345, 2, 1, 2)).toBe(12_345);
    expect(tokenUnitsFor(12_345, 2, 1, 0)).toBe(123);
  });

  it("floors what the member receives", () => {
    expect(tokenUnitsFor(1, 2, 0.5, 2)).toBe(0);
    expect(tokenUnitsFor(3, 2, 0.5, 2)).toBe(1);
  });

  it("a lot's lease needs its minimum in whole units, rounded up, and nothing at a blank rate (clarify Q16)", () => {
    expect(leaseUnitsForLot(50_000_00, 2, 1)).toBe(50_000);
    expect(leaseUnitsForLot(50_000_50, 2, 1)).toBe(50_001);
    expect(leaseUnitsForLot(50_000_00, 2, null)).toBeNull();
  });
});

describe("the delivery key", () => {
  it("is one stable key per delivery record", () => {
    expect(deliveryKey("o1", "p1", "d1")).toBe("crowdpool:delivery:o1:p1:d1");
  });

  it("refuses ids with colons, and a key past the ledger's limit", () => {
    expect(() => deliveryKey("o:1", "p1", "d1")).toThrow();
    expect(() => deliveryKey("o".repeat(100), "p".repeat(100), "d1")).toThrow();
  });
});

describe("one village equity balance as members see it (R18) [SPEC-C36]", () => {
  it("counts the one equity ledger token, and nothing else", () => {
    expect(EQUITY_LEDGER_TOKENS).toEqual(["earned-equity"]);
    expect(displayedEquityUnits([
      { slug: "earned-equity", units: 150, decimals: 0 },
      { slug: "credits", units: 9_99, decimals: 2 },
    ], 0)).toEqual({ units: 150, decimals: 0 });
    expect(displayedEquityUnits([], 0)).toEqual({ units: 0, decimals: 0 });
  });

  it("refuses a scale other than the one it was handed", () => {
    expect(displayedEquityUnits([{ slug: "earned-equity", units: 1, decimals: 0 }], 2)).toBeNull();
  });
});

describe("a lease locks its units (R19) [SPEC-C37]", () => {
  // Earned Equity is whole units (decimals 0); the scale is always passed in.
  const leases = [{ lotId: "a1", units: 50_000, holds: true }, { lotId: "old", units: 10_000, holds: false }];

  it("locks the units of every lease that holds, and none of an ended one", () => {
    expect(lockedUnits(leases, 0)).toBe(50_000);
    expect(freeUnits(60_000, leases, 0)).toBe(10_000);
    expect(freeUnits(40_000, leases, 0)).toBe(0);
    expect(lockedUnits(leases, 2)).toBe(50_000_00);
  });

  it("refuses a claim, redemption, send or exit sweep that reaches into the lock, with a vote path", () => {
    for (const action of ["claim-to-hypha", "redeem", "send", "exit-sweep"] as const) {
      expect(lockAllows(action, 10_000, 60_000, leases, 0)).toEqual({ ok: true });
      expect(lockAllows(action, 10_001, 60_000, leases, 0)).toMatchObject({ ok: false, code: "UNITS_LOCKED_BY_LEASE", freeMinor: 10_000 });
    }
  });

  it("equity counted toward a new offer is what is free, less what another offer already counts (R25)", () => {
    expect(availableHeldUnits(60_000, leases, 4_000, 0)).toBe(6_000);
    expect(availableHeldUnits(60_000, leases, 20_000, 0)).toBe(0);
  });
});

describe("whole units, the remainder carried to the same person's next posting [SPEC-C45]", () => {
  // One token per whole unit of a two-decimal currency, into Earned Equity's whole units.
  it("floors to whole tokens and carries the cents", () => {
    expect(tokensWithCarry(1_234_56, 0, 2, 1, 0)).toEqual({ units: 1_234, carryOutMinor: 56 });
  });

  it("counts the carry on the next posting, so nothing is lost", () => {
    const first = tokensWithCarry(1_234_56, 0, 2, 1, 0)!;
    const second = tokensWithCarry(1_234_56, first.carryOutMinor, 2, 1, 0)!;
    expect(second).toEqual({ units: 1_235, carryOutMinor: 12 });
    // Two postings of 1,234.56 are 2,469.12 in all: 2,469 tokens, 12 cents carried.
    expect(first.units + second.units).toBe(2_469);
  });

  it("never issues more than the value, at any rate a village writes", () => {
    for (const rate of [1, 2, 10, 0.5, 0.01, 3]) {
      let carry = 0;
      let issued = 0;
      let paid = 0;
      for (const v of [1_99, 50_01, 333_33, 7, 1_000_00]) {
        const r = tokensWithCarry(v, carry, 2, rate, 0)!;
        issued += r.units;
        carry = r.carryOutMinor;
        paid += v;
        expect(carry).toBeGreaterThanOrEqual(0);
        expect(issued).toBeLessThanOrEqual(Math.floor((paid * rate) / 100 + 1e-9));
      }
    }
  });

  it("is exact at a whole rate or a whole reciprocal: the carry plus what was issued is all the value", () => {
    for (const rate of [1, 2, 0.5, 0.01]) {
      const r = tokensWithCarry(12_345, 0, 2, rate, 0)!;
      expect(Math.round((r.units * 100) / rate) + r.carryOutMinor).toBe(12_345);
    }
  });

  it("issues nothing while the rate is blank", () => {
    expect(tokensWithCarry(1_00, 0, 2, null, 0)).toBeNull();
  });
});

describe("cash earns Voice at the village's percent, goods none (R36) [SPEC-C49]", () => {
  it("Rye's own figure: 10,000 at 1 Voice per unit, at 10%, is 1,000 Voice", () => {
    expect(cashVoiceFor(10_000_00, 2, 1, 10)).toBe(1_000);
  });

  it("follows the village's percent, and earns nothing at 0 or for no cash", () => {
    expect(cashVoiceFor(10_000_00, 2, 1, 25)).toBe(2_500);
    expect(cashVoiceFor(10_000_00, 2, 1, 0)).toBe(0);
    expect(cashVoiceFor(0, 2, 1, 10)).toBe(0);
  });

  it("the route carries the percent for cash and 0 for goods", () => {
    expect(routeFor("cash", { ...ctx, cashVoicePct: 15 })).toMatchObject({ voicePct: 15 });
    expect(routeFor("equipment", { ...ctx, cashVoicePct: 15 })).toMatchObject({ voicePct: 0 });
  });
});
