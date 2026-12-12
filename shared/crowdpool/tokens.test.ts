/**
 * Tokens on delivery, by route. Controls in tasks.md (SPEC-C21, C22).
 */
import { describe, expect, it } from "vitest";
import { AMORA_LEDGER_TOKENS, CONTRIBUTION_SOURCE, DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, INVESTED_EQUITY_TOKEN, availableHeldUnits, deliveryKey, tokensWithCarry, displayedAmoraUnits, engineMayPost, freeUnits, leaseUnitsForLot, lockAllows, lockedUnits, routeFor, tokenUnitsFor } from "./tokens";
import { EARNED_EQUITY } from "../../server/lib/economy";
import { voiceSourceKind } from "../voiceFromMoney";
import { PART_KINDS } from "./model";

const ctx = { campaignId: "camp-1", moneyInBuilt: false, offerHasRole: true };
const partner = { ...ctx, offerHasRole: false };

describe("which token, by which route (C8 as corrected; R18, R31) [SPEC-C21]", () => {
  it("the engine's own token is the server's Earned Equity slug", () => {
    expect(EARNED_EQUITY_TOKEN).toBe(EARNED_EQUITY);
  });

  it("the engine never posts the Hypha mirror, Gratitude, Voice or invested equity", () => {
    for (const slug of ["equity", "gratitude", "village-voice", "voice", INVESTED_EQUITY_TOKEN]) expect(engineMayPost(slug)).toBe(false);
    expect(engineMayPost(EARNED_EQUITY_TOKEN)).toBe(true);
  });

  it("a role earns Earned Equity through the role system's own pay", () => {
    expect(routeFor("role", ctx)).toEqual({ kind: "role", token: "amora", ledgerToken: "earned-equity", source: "earned-work", via: "role-pay", holds: [] });
  });

  it("a co-founder's cash is a contribution, never an investment, and nothing holds it once it arrives (R31, R33)", () => {
    expect(routeFor("cash", ctx)).toEqual({
      kind: "contribution", part: "cash", token: "amora", ledgerToken: "earned-equity", source: "cofounder-contribution",
      ledgerSource: CONTRIBUTION_SOURCE, via: "crowdpool-delivery", signOff: true, holds: [],
    });
  });

  it("a co-founder's goods are a contribution too, with a second key for land (R31, REC-38)", () => {
    expect(routeFor("equipment", ctx)).toEqual({
      kind: "contribution", part: "goods", token: "amora", ledgerToken: "earned-equity", source: "cofounder-contribution",
      ledgerSource: CONTRIBUTION_SOURCE, via: "crowdpool-delivery", signOff: false, holds: [],
    });
    expect(routeFor("land", ctx)).toMatchObject({ kind: "contribution", signOff: true });
    expect(routeFor("materials", ctx)).toMatchObject({ kind: "contribution", source: "cofounder-contribution" });
  });

  it("only a partner with no role routes as an investment, reusing the investor path (Q15, investor path R4)", () => {
    expect(routeFor("cash", partner)).toEqual({ kind: "investment-cash", token: "amora", ledgerToken: "invested-equity", source: "invested", via: "money_in", earmark: "campaign:camp-1", holds: ["money-in-unbuilt"] });
    expect(routeFor("cash", { ...partner, moneyInBuilt: true })).toMatchObject({ holds: [] });
    for (const kind of ["equipment", "land", "materials"] as const) {
      expect(routeFor(kind, partner)).toEqual({
        kind: "investment-goods",
        token: "amora",
        ledgerToken: "invested-equity",
        source: "invested",
        route: { token: "invested-equity", via: "money_in", channel: "other", earmark: "campaign:camp-1", equity: true, voice: true },
        holds: ["money-in-unbuilt"],
      });
    }
    expect(routeFor("equipment", { ...partner, campaignId: " " })).toMatchObject({ ok: false, code: "INKIND_NO_CAMPAIGN" });
  });

  it("knowledge, connections and other help earn Earned Equity on a confirmed delivery", () => {
    for (const kind of ["knowledge", "connections", "other"] as const) {
      for (const c of [ctx, partner]) {
        expect(routeFor(kind, c)).toEqual({ kind: "work", token: "amora", ledgerToken: "earned-equity", source: "earned-delivery", ledgerSource: DELIVERY_SOURCE, via: "crowdpool-delivery", holds: [] });
      }
    }
  });

  it("every kind has a route, and every route mints the one Amora (R18)", () => {
    for (const kind of PART_KINDS) for (const c of [ctx, partner]) expect(routeFor(kind, c)).toMatchObject({ token: "amora" });
  });

  it("neither crowdpool ledger source earns Voice until a ruling names it (S3, R30)", () => {
    expect(voiceSourceKind(DELIVERY_SOURCE)).toBe("unclassified");
    expect(voiceSourceKind(CONTRIBUTION_SOURCE)).toBe("unclassified");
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

describe("one Amora as members see it (R18) [SPEC-C36]", () => {
  it("adds the Amora ledger tokens into one balance, and nothing else", () => {
    expect(AMORA_LEDGER_TOKENS).toEqual(["earned-equity", "invested-equity"]);
    expect(displayedAmoraUnits([
      { slug: "earned-equity", units: 150, decimals: 0 },
      { slug: "invested-equity", units: 225, decimals: 0 },
      { slug: "credits", units: 9_99, decimals: 2 },
    ], 0)).toEqual({ units: 375, decimals: 0 });
    expect(displayedAmoraUnits([], 0)).toEqual({ units: 0, decimals: 0 });
  });

  it("never adds two scales", () => {
    expect(displayedAmoraUnits([{ slug: "earned-equity", units: 1, decimals: 0 }, { slug: "invested-equity", units: 1, decimals: 2 }], 0)).toBeNull();
    expect(displayedAmoraUnits([{ slug: "earned-equity", units: 1, decimals: 0 }], 2)).toBeNull();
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

  it("Amora counted toward a new offer is what is free, less what another offer already counts (R25)", () => {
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
