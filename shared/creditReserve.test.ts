import { describe, expect, it } from "vitest";
import { reserveCoverage, reserveEntryRefusal, signedReserveAmount } from "./creditReserve";

const ask = (over: Partial<Parameters<typeof reserveEntryRefusal>[0]> = {}) =>
  reserveEntryRefusal({ kind: "deposit", amountMinor: 50000, currency: "CRC", reserveCurrency: "CRC", reference: "BN-1", ...over });

describe("the reserve's record (0466)", () => {
  it("takes a deposit, withdrawal or interest as a positive amount with a reference", () => {
    expect(ask()).toBeNull();
    expect(ask({ kind: "withdrawal" })).toBeNull();
    expect(ask({ kind: "interest" })).toBeNull();
    expect(ask({ amountMinor: -5 })).toMatch(/positive/);
    expect(ask({ reference: " " })).toMatch(/reference/);
  });

  it("takes a correction with its own sign and no reference, never zero", () => {
    expect(ask({ kind: "correction", amountMinor: -300, reference: "" })).toBeNull();
    expect(ask({ kind: "correction", amountMinor: 0 })).toBe("How much?");
  });

  it("is kept in the peg's currency, and refuses a kind it does not know", () => {
    expect(ask({ currency: "usd" })).toMatch(/kept in CRC/);
    expect(ask({ reserveCurrency: "" })).toMatch(/not said what one credit is worth/);
    expect(ask({ kind: "gift" })).toMatch(/deposit, a withdrawal/);
    expect(ask({ amountMinor: 1.5 })).toBe("How much?");
  });

  it("subtracts a withdrawal and keeps a correction's sign", () => {
    expect(signedReserveAmount("withdrawal", 700)).toBe(-700);
    expect(signedReserveAmount("deposit", 700)).toBe(700);
    expect(signedReserveAmount("correction", -40)).toBe(-40);
  });

  it("sets the reserve against what it backs, rounding the need up", () => {
    // 500 colones a credit, two decimal places: 50000 minor per credit.
    expect(reserveCoverage({ reserveMinor: 5_000_000, backedCredits: 100, pegMinor: 50000 })).toEqual({ neededMinor: 5_000_000, coverageBps: 10000, shortfallMinor: 0 });
    expect(reserveCoverage({ reserveMinor: 2_500_000, backedCredits: 100, pegMinor: 50000 })).toEqual({ neededMinor: 5_000_000, coverageBps: 5000, shortfallMinor: 2_500_000 });
    expect(reserveCoverage({ reserveMinor: 0, backedCredits: 0.00001, pegMinor: 50000 }).neededMinor).toBe(1);
    expect(reserveCoverage({ reserveMinor: 900, backedCredits: 0, pegMinor: 50000 })).toEqual({ neededMinor: 0, coverageBps: null, shortfallMinor: 0 });
  });
});
