/**
 * K46: FLOW's one read of the TEST mark, and the lease a TEST campaign never takes. ENGINE's offer and campaign reads
 * are stood in for here, so the lease is asked with no database: a lease that went past the refusal would read the
 * person's balance and write through the pool, and both are watched.
 */
import type { Pool } from "mysql2/promise";
import { describe, expect, it, vi } from "vitest";

const { MARKED } = vi.hoisted(() => ({ MARKED: { test: true as boolean } }));

vi.mock("../repos/crowdpoolOffers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../repos/crowdpoolOffers")>()),
  offerById: async (_db: unknown, id: string) => ({
    offer: { id, campaignId: "camp-t", place: { kind: "lot", categoryId: "cat-a", assignedLotId: "lot-1" } },
    userId: "u-maker",
    holders: [],
  }),
  offerEvents: async () => [],
  appendOfferEvent: async () => undefined,
}));

vi.mock("../repos/crowdpool", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../repos/crowdpool")>()),
  campaignById: async (_db: unknown, id: string) => ({
    id,
    settings: { currency: "USD", categories: [{ id: "cat-a", label: "A", minimumMinor: 100_000 }], lots: [{ id: "lot-1", label: "A1", categoryId: "cat-a", minimumMinor: 100_000, placeRef: null }], ...(MARKED.test ? { test: true } : {}) },
    table: { tokensPerUnit: 1 },
  }),
}));

import { leaseForOffer } from "./crowdpoolLots";
import { TEST_CAMPAIGN, TEST_REFUSAL, campaignIsTest } from "./crowdpoolTestMark";

describe("K46: which campaign is a test", () => {
  it("only a mark of exactly true on the campaign's settings is a test (the contract's rule); anything else is an ordinary campaign", () => {
    expect(campaignIsTest({ settings: { test: true } })).toBe(true);
    // ENGINE merges its mark into the settings on every read, so a mark anywhere else is none.
    for (const c of [null, undefined, "x", 1, {}, { settings: null }, { settings: {} }, { settings: { test: false } }, { settings: { test: "true" } }, { settings: { test: 1 } }, { settings: { test: null } }, { test: true, settings: {} }, { test: "yes" }]) {
      expect(campaignIsTest(c), JSON.stringify(c)).toBe(false);
    }
  });
});

describe("K46 c: a TEST campaign takes no lease", () => {
  const watched = () => {
    const pool = { query: vi.fn(async () => [[], []]), getConnection: vi.fn() } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
    const lockUnits = vi.fn(async () => ({ ok: true }));
    const balanceOf = vi.fn(async () => 1_000_000);
    const deps = { ledger: { lockUnits, releaseUnits: vi.fn(async () => ({ ok: true })) }, balanceOf, earnedEquityDecimals: () => 0, account: (u: string) => `m:${u}`, token: "earned-equity", now: () => new Date("2027-02-10T15:00:00Z") };
    return { pool, lockUnits, balanceOf, deps: deps as any };
  };

  it("refuses before any balance is read, any lease recorded or any unit locked, whoever asks", async () => {
    MARKED.test = true;
    for (const userId of [null, "u-maker"]) {
      const w = watched();
      const r = await leaseForOffer(w.pool, { offerId: "of-t", userId, recordedBy: "u-steward" }, w.deps);
      expect(r).toEqual({ ok: false, code: TEST_CAMPAIGN, message: TEST_REFUSAL });
      expect(w.balanceOf).not.toHaveBeenCalled();
      expect(w.lockUnits).not.toHaveBeenCalled();
      expect(w.pool.query).not.toHaveBeenCalled();
    }
  });

  it("the control: the same offer on an ordinary campaign goes on to read the person's units", async () => {
    MARKED.test = false;
    const w = watched();
    await leaseForOffer(w.pool, { offerId: "of-t", recordedBy: "u-steward" }, w.deps).catch(() => null);
    expect(w.balanceOf).toHaveBeenCalled();
    MARKED.test = true;
  });
});
