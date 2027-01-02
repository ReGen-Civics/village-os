/**
 * Tokens on delivery, by route. Controls in tasks.md (SPEC-C21, C22).
 */
import { describe, expect, it } from "vitest";
import { PAST_SAFE_INTEGER, EQUITY_LEDGER_TOKENS, CROWDPOOL_CASH_SOURCE, CROWDPOOL_ROLE_SOURCE, cashVoiceFor, CROWDPOOL_GOODS_SOURCE, DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, INVESTMENT_SOURCE, availableHeldUnits, deliveryKey, EMPTY_CARRY, carryRateKey, tokensWithCarry, displayedEquityUnits, engineMayPost, freeUnits, leaseLockRef, leaseUnitsForLot, lockAllows, lockedUnits, routeFor, tokenUnitsFor } from "./tokens";
import { INVESTMENT_EQUITY_SOURCE } from "../voiceFromMoney";
import { EARNED_EQUITY } from "../../server/lib/economy";
import { voiceSourceKind } from "../voiceFromMoney";
import { PART_KINDS, type TokenRate } from "./model";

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

describe("whole units: each posting issues the floor of all paid so far, less what was issued [SPEC-C45, C55]", () => {
  // One token per whole unit of a two-decimal currency, into Earned Equity's whole units.
  it("floors to whole tokens and keeps the running totals", () => {
    expect(tokensWithCarry(1_234_56, EMPTY_CARRY, 2, 1, 0)).toEqual({ units: 1_234, carry: { paidMinor: 1_234_56, issuedUnits: 1_234 } });
  });

  it("counts what the first posting left on the next, so nothing is lost", () => {
    const first = tokensWithCarry(1_234_56, EMPTY_CARRY, 2, 1, 0)!;
    const second = tokensWithCarry(1_234_56, first.carry, 2, 1, 0)!;
    // Two postings of 1,234.56 are 2,469.12 in all: 2,469 tokens.
    expect(second).toEqual({ units: 1_235, carry: { paidMinor: 2_469_12, issuedUnits: 2_469 } });
  });

  it("is exact at any rate: one hundred postings of 0.34 at 3 per unit issue 102, never 100 (ADV finding 1)", () => {
    let carry = EMPTY_CARRY;
    let issued = 0;
    for (let i = 0; i < 100; i += 1) {
      const r = tokensWithCarry(34, carry, 2, 3, 0)!;
      issued += r.units;
      carry = r.carry;
    }
    expect(issued).toBe(102);
    expect(carry).toEqual({ paidMinor: 34_00, issuedUnits: 102 });
  });

  it("always holds exactly the floor of the total, at every rate a village writes", () => {
    for (const rate of [1, 2, 3, 7, 10, 0.5, 0.3, 0.01, 1.25, 0.333]) {
      let carry = EMPTY_CARRY;
      let issued = 0;
      let paid = 0;
      for (const v of [1_99, 50_01, 333_33, 7, 1_000_00, 34, 34, 34]) {
        const r = tokensWithCarry(v, carry, 2, rate, 0)!;
        expect(r.units).toBeGreaterThanOrEqual(0);
        issued += r.units;
        carry = r.carry;
        paid += v;
        // Integer arithmetic on the rate's billionths: the same floor the contract promises.
        const exact = Number((BigInt(paid) * BigInt(Math.round(rate * 1e9))) / BigInt("100000000000"));
        expect(issued).toBe(exact);
        expect(carry).toEqual({ paidMinor: paid, issuedUnits: issued });
      }
    }
  });

  it("issues nothing while the rate is blank, and refuses a scale it cannot hold", () => {
    expect(tokensWithCarry(1_00, EMPTY_CARRY, 2, null, 0)).toBeNull();
    expect(tokensWithCarry(1_00, EMPTY_CARRY, 2, 0, 0)).toBeNull();
    expect(tokensWithCarry(1_00, EMPTY_CARRY, 2.5, 1, 0)).toBeNull();
  });

  it("a nonsense value posts nothing and leaves the totals as they were", () => {
    const carry = { paidMinor: 1_00, issuedUnits: 1 };
    expect(tokensWithCarry(-5_00, carry, 2, 1, 0)).toEqual({ units: 0, carry });
    expect(tokensWithCarry(Number.NaN, carry, 2, 1, 0)).toEqual({ units: 0, carry });
  });

  it("tokenUnitsFor is the same exact floor for one posting", () => {
    expect(tokenUnitsFor(34_00, 2, 3, 0)).toBe(102);
    expect(tokenUnitsFor(10, 2, 0.3, 0)).toBe(0);
    expect(tokenUnitsFor(1_00, 2, 0.3, 2)).toBe(30);
  });
});

describe("the lease lock fails closed (K12) [SPEC-C69, C70]", () => {
  const leases = [{ lotId: "a1", units: 100.5, holds: true }];

  it("refuses an action it does not know, even for free units", () => {
    expect(lockAllows("withdraw" as never, 1, 60_000, leases, 0)).toMatchObject({ ok: false, code: "UNKNOWN_ACTION" });
    expect(lockAllows("send", 1, 60_000, leases, 0)).toEqual({ ok: true });
  });

  it("rounds a lease's units up before it locks, and refuses a nonsense amount", () => {
    expect(lockedUnits(leases, 0)).toBe(101);
    expect(lockAllows("send", Number.NaN, 60_000, leases, 0)).toMatchObject({ ok: false, code: "UNITS_LOCKED_BY_LEASE" });
    expect(lockAllows("send", -1, 60_000, leases, 0)).toMatchObject({ ok: false, code: "UNITS_LOCKED_BY_LEASE" });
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

describe("a carry belongs to one rate (ADV finding 1) [SPEC-C83]", () => {
  it("keys the carry row by the rate's exact reduced fraction, the one the posting computes with", () => {
    expect(carryRateKey(3)).toBe("3/1");
    expect(carryRateKey(0.333)).toBe("333/1000");
    expect(carryRateKey(16.06)).toBe("803/50");
    expect(carryRateKey({ numerator: 2, denominator: 6 })).toBe("1/3");
    expect(carryRateKey({ numerator: 1, denominator: 3 })).not.toBe(carryRateKey(0.333));
  });

  it("has no key while the rate is blank or nonsense", () => {
    const nonsense = [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, { numerator: 0, denominator: 3 }, { numerator: 2, denominator: 0 }, { numerator: 1.5, denominator: 3 }];
    for (const r of nonsense) expect(carryRateKey(r as TokenRate | null)).toBeNull();
  });
});

describe("every rate a village can set issues exactly the floor of the total, never one more or one less (v1.2.4) [SPEC-C121, C127]", () => {
  // A typed decimal is exact as typed; a rate no decimal can hold is set as a fraction.
  const rates: Array<{ rate: TokenRate; num: number; den: number }> = [
    { rate: 16.06, num: 1606, den: 100 },
    { rate: 16.08, num: 1608, den: 100 },
    { rate: 0.3, num: 3, den: 10 },
    { rate: 0.125, num: 125, den: 1000 },
    { rate: 1.25, num: 125, den: 100 },
    { rate: { numerator: 2, denominator: 3 }, num: 2, den: 3 },
    { rate: { numerator: 1, denominator: 7 }, num: 1, den: 7 },
    { rate: { numerator: 5, denominator: 7 }, num: 5, den: 7 },
  ];

  it("over twelve postings each of 0.34, 3, 7 and 100, in whole tokens and at two decimals", () => {
    for (const { rate, num, den } of rates) {
      for (const posting of [34, 3_00, 7_00, 100_00]) {
        for (const decimals of [0, 2]) {
          let carry = EMPTY_CARRY;
          let issued = 0;
          for (let i = 1; i <= 12; i += 1) {
            const r = tokensWithCarry(posting, carry, 2, rate, decimals)!;
            issued += r.units;
            carry = r.carry;
            const exact = Number((BigInt(posting * i) * BigInt(num) * BigInt(10 ** decimals)) / (BigInt(den) * BigInt(100)));
            expect(issued).toBe(exact);
          }
        }
      }
    }
  });

  it("5/7 at $7 issues 5 each time: 5, 10, 15 and so on to 60", () => {
    let carry = EMPTY_CARRY;
    const totals: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const r = tokensWithCarry(7_00, carry, 2, { numerator: 5, denominator: 7 }, 0)!;
      carry = r.carry;
      totals.push(carry.issuedUnits);
    }
    expect(totals).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
  });

  it("every two-decimal rate from 0.01 to 999.99 is exact: $100 at k/100 issues k", () => {
    const off: number[] = [];
    for (let k = 1; k <= 99_999; k += 1) if (tokenUnitsFor(100_00, 2, k / 100, 0) !== k) off.push(k);
    // The count, never the whole list: a 99,999-entry diff would drown the run (and once killed the controls' runner).
    expect(off.length, `first misread: ${off.slice(0, 5).join(", ")}`).toBe(0);
  });

  it("ADV's cases issue the exact count", () => {
    expect(tokenUnitsFor(100_00, 2, 16.06, 0)).toBe(1_606);
    expect(tokenUnitsFor(50_00, 2, 16.08, 0)).toBe(804);
    expect(tokenUnitsFor(25_00, 2, 32.12, 0)).toBe(803);
  });

  it("a repeating rate typed as a decimal is exact as typed, never above the fraction it stands for", () => {
    const paid = 15_000_000_000;
    for (const [num, den] of [[2, 3], [1, 7], [5, 7]] as const) {
      const exactFraction = Number((BigInt(paid) * BigInt(num)) / BigInt(den));
      expect(tokenUnitsFor(paid, 2, num / den, 2)!).toBeLessThanOrEqual(exactFraction);
      expect(tokenUnitsFor(paid, 2, { numerator: num, denominator: den }, 2)).toBe(exactFraction);
    }
  });

  it("reads exponent forms exactly", () => {
    expect(carryRateKey(1.5e-7)).toBe("3/20000000");
    expect(carryRateKey(1e-10)).toBe("1/10000000000");
    expect(carryRateKey(1e21)).toBe("1000000000000000000000/1");
  });

  it("a lease's units are rounded up exactly, at a fraction too", () => {
    expect(leaseUnitsForLot(70_00, 2, { numerator: 5, denominator: 7 })).toBe(50);
    expect(leaseUnitsForLot(70_01, 2, { numerator: 5, denominator: 7 })).toBe(51);
    expect(leaseUnitsForLot(100_00, 2, 16.06)).toBe(1_606);
  });
});

describe("ECON's money-in oracle, pinned: twelve postings, cumulative units (v1.2.4, v1.2.5) [SPEC-C45, C121, C127]", () => {
  // From lane ECON: cumulative units = floor(cumulative value x the exact rate), in BigInt, independent of any carry
  // code; a two-digit currency, a 0-decimal token, the same value posted twelve times. "number" is the rate passed as
  // a JS number, read as typed (its shortest decimal); "fraction" is { numerator, denominator }.
  const run = (posting: number, rate: TokenRate): number[] => {
    let carry = EMPTY_CARRY;
    const totals: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      carry = tokensWithCarry(posting, carry, 2, rate, 0)!.carry;
      totals.push(carry.issuedUnits);
    }
    return totals;
  };
  const twoThirds = { numerator: 2, denominator: 3 };
  const oneSeventh = { numerator: 1, denominator: 7 };
  const fiveSevenths = { numerator: 5, denominator: 7 };
  const cases: Array<[string, number, TokenRate, number[]]> = [
    ["2/3 number, 0.34", 34, 2 / 3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]],
    ["2/3 fraction, 0.34", 34, twoThirds, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]],
    ["2/3 number, 3", 3_00, 2 / 3, [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23]],
    ["2/3 fraction, 3", 3_00, twoThirds, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]],
    ["2/3 number, 7", 7_00, 2 / 3, [4, 9, 13, 18, 23, 27, 32, 37, 41, 46, 51, 55]],
    ["2/3 fraction, 7", 7_00, twoThirds, [4, 9, 14, 18, 23, 28, 32, 37, 42, 46, 51, 56]],
    ["2/3 number, 100", 100_00, 2 / 3, [66, 133, 199, 266, 333, 399, 466, 533, 599, 666, 733, 799]],
    ["2/3 fraction, 100", 100_00, twoThirds, [66, 133, 200, 266, 333, 400, 466, 533, 600, 666, 733, 800]],
    ["1/7 number, 0.34", 34, 1 / 7, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    ["1/7 fraction, 0.34", 34, oneSeventh, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    ["1/7 number, 3", 3_00, 1 / 7, [0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5]],
    ["1/7 fraction, 3", 3_00, oneSeventh, [0, 0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5]],
    ["1/7 number, 7", 7_00, 1 / 7, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
    ["1/7 fraction, 7", 7_00, oneSeventh, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
    ["1/7 number, 100", 100_00, 1 / 7, [14, 28, 42, 57, 71, 85, 99, 114, 128, 142, 157, 171]],
    ["1/7 fraction, 100", 100_00, oneSeventh, [14, 28, 42, 57, 71, 85, 100, 114, 128, 142, 157, 171]],
    ["5/7 number, 0.34", 34, 5 / 7, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]],
    ["5/7 fraction, 0.34", 34, fiveSevenths, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]],
    ["5/7 number, 3", 3_00, 5 / 7, [2, 4, 6, 8, 10, 12, 15, 17, 19, 21, 23, 25]],
    ["5/7 fraction, 3", 3_00, fiveSevenths, [2, 4, 6, 8, 10, 12, 15, 17, 19, 21, 23, 25]],
    ["5/7 number, 7", 7_00, 5 / 7, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]],
    ["5/7 fraction, 7", 7_00, fiveSevenths, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]],
    ["5/7 number, 100", 100_00, 5 / 7, [71, 142, 214, 285, 357, 428, 500, 571, 642, 714, 785, 857]],
    ["5/7 fraction, 100", 100_00, fiveSevenths, [71, 142, 214, 285, 357, 428, 500, 571, 642, 714, 785, 857]],
    ["16.06, 0.34", 34, 16.06, [5, 10, 16, 21, 27, 32, 38, 43, 49, 54, 60, 65]],
    ["16.06, 3", 3_00, 16.06, [48, 96, 144, 192, 240, 289, 337, 385, 433, 481, 529, 578]],
    ["16.06, 7", 7_00, 16.06, [112, 224, 337, 449, 562, 674, 786, 899, 1011, 1124, 1236, 1349]],
    ["16.06, 100", 100_00, 16.06, [1606, 3212, 4818, 6424, 8030, 9636, 11242, 12848, 14454, 16060, 17666, 19272]],
    ["16.08, 0.34", 34, 16.08, [5, 10, 16, 21, 27, 32, 38, 43, 49, 54, 60, 65]],
    ["16.08, 3", 3_00, 16.08, [48, 96, 144, 192, 241, 289, 337, 385, 434, 482, 530, 578]],
    ["16.08, 7", 7_00, 16.08, [112, 225, 337, 450, 562, 675, 787, 900, 1013, 1125, 1238, 1350]],
    ["16.08, 100", 100_00, 16.08, [1608, 3216, 4824, 6432, 8040, 9648, 11256, 12864, 14472, 16080, 17688, 19296]],
  ];

  it.each(cases)("%s", (_name, posting, rate, expected) => {
    expect(run(posting, rate)).toEqual(expected);
  });

  it("whole rates: 0.34 posted one hundred times issues 102 at 3 and 238 at 7", () => {
    for (const [rate, total] of [[3, 102], [7, 238]] as const) {
      let carry = EMPTY_CARRY;
      for (let i = 0; i < 100; i += 1) carry = tokensWithCarry(34, carry, 2, rate, 0)!.carry;
      expect(carry.issuedUnits).toBe(total);
    }
  });

  it("a repeating rate typed as a number is read as typed: $3.00 at 2/3 issues 1 as a number, 2 as a fraction", () => {
    // 0.6666666666666666 is just below two thirds, so a village that means two thirds sets the fraction.
    expect(tokensWithCarry(3_00, EMPTY_CARRY, 2, 2 / 3, 0)!.units).toBe(1);
    expect(tokensWithCarry(3_00, EMPTY_CARRY, 2, twoThirds, 0)!.units).toBe(2);
  });
});

describe("past a safe integer, a conversion says so, never a bare null (v1.2.5) [SPEC-C133, C134]", () => {
  it("issues nothing, leaves the carry as it was, and gives the reason", () => {
    // 100,000,000,000.00 at 1,000 per unit and six token decimals: 10^20 minor units, past 2^53.
    const carry = { paidMinor: 5_00, issuedUnits: 5_000_000_000 };
    expect(tokensWithCarry(10_000_000_000_000, carry, 2, 1_000, 6)).toEqual({ units: 0, carry, refused: PAST_SAFE_INTEGER });
    expect(tokenUnitsFor(10_000_000_000_000, 2, 1_000, 6)).toBe(PAST_SAFE_INTEGER);
    expect(tokenUnitsFor(1_000_000_000_000_000, 0, 1e7, 0)).toBe(PAST_SAFE_INTEGER);
  });

  it("a blank rate is still null, and a normal posting carries no reason", () => {
    expect(tokensWithCarry(1_00, EMPTY_CARRY, 2, null, 0)).toBeNull();
    expect(tokensWithCarry(1_00, EMPTY_CARRY, 2, 1, 0)).toEqual({ units: 1, carry: { paidMinor: 1_00, issuedUnits: 1 } });
  });
});
