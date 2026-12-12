/**
 * Tokens on delivery, by route. Controls in tasks.md (SPEC-C21, C22).
 */
import { describe, expect, it } from "vitest";
import { DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, INVESTED_EQUITY_TOKEN, deliveryKey, engineMayPost, leaseUnitsForLot, routeFor, tokenUnitsFor } from "./tokens";
import { EARNED_EQUITY } from "../../server/lib/economy";
import { voiceSourceKind } from "../voiceFromMoney";
import { PART_KINDS } from "./model";

const ctx = { campaignId: "camp-1", cashTokensOn: false, moneyInBuilt: false };

describe("which token, by which route (C8 as corrected) [SPEC-C21]", () => {
  it("the engine's own token is the server's Earned Equity slug", () => {
    expect(EARNED_EQUITY_TOKEN).toBe(EARNED_EQUITY);
  });

  it("the engine never posts the Hypha mirror, Gratitude, Voice or invested equity", () => {
    for (const slug of ["equity", "gratitude", "village-voice", "voice", INVESTED_EQUITY_TOKEN]) expect(engineMayPost(slug)).toBe(false);
    expect(engineMayPost(EARNED_EQUITY_TOKEN)).toBe(true);
  });

  it("a role earns Earned Equity through the role system's own pay", () => {
    expect(routeFor("role", ctx)).toEqual({ kind: "role", token: "earned-equity", via: "role-pay", holds: [] });
  });

  it("cash routes to invested equity through money_in, held by the legal ruling (R5) and by money_in being unbuilt", () => {
    expect(routeFor("cash", ctx)).toEqual({ kind: "cash", token: "invested-equity", via: "money_in", earmark: "campaign:camp-1", holds: ["legal-ruling", "money-in-unbuilt"] });
    expect(routeFor("cash", { ...ctx, cashTokensOn: true, moneyInBuilt: true })).toMatchObject({ holds: [] });
  });

  it("a campaign's goods reuse the investor path's in-kind route (investor path R4)", () => {
    for (const kind of ["equipment", "land", "materials"] as const) {
      expect(routeFor(kind, ctx)).toEqual({
        kind: "goods",
        route: { token: "invested-equity", via: "money_in", channel: "other", earmark: "campaign:camp-1", equity: true, voice: true },
        holds: ["money-in-unbuilt"],
      });
    }
    expect(routeFor("equipment", { ...ctx, campaignId: " " })).toMatchObject({ ok: false, code: "INKIND_NO_CAMPAIGN" });
  });

  it("knowledge, connections and other help earn Earned Equity on a confirmed delivery", () => {
    for (const kind of ["knowledge", "connections", "other"] as const) {
      expect(routeFor(kind, ctx)).toEqual({ kind: "work", token: "earned-equity", via: "crowdpool-delivery", holds: [] });
    }
  });

  it("every kind has a route", () => {
    for (const kind of PART_KINDS) expect(routeFor(kind, ctx)).toBeTruthy();
  });

  it("the delivery source earns no Voice until a ruling names it (shared/voiceFromMoney.ts)", () => {
    expect(voiceSourceKind(DELIVERY_SOURCE)).toBe("unclassified");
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
