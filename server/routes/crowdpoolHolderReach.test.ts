/**
 * K33 (contract v1.2.12): Send refuses a holder nobody can reach. The server tells the contract whether an address is
 * on file for each holder (`contractHolderOf`), never the address itself, on the store's read and on the edit check
 * (`holdersAsKept`). Held without a database; the Send and edit routes are held in crowdpoolVillage.test.ts.
 */
import { describe, expect, it } from "vitest";
import { checkOffer } from "../../shared/crowdpool";
import { cash, offer, role, settings, table } from "../../shared/crowdpool/__fixtures__/campaign";
import { contractHolderOf, type StoredHolder } from "../repos/crowdpoolOffers";
import { holdersAsKept } from "./crowdpoolVillage";

const self: StoredHolder = { ref: "self", userId: "u-wren", name: "Wren", emailKey: "wren@example.test", verifiedAt: "2026-12-13T10:00:00.000Z" };
const named = (over: Partial<StoredHolder> = {}): StoredHolder => ({ ref: "h2", userId: null, name: "Partner", emailKey: "partner@example.test", verifiedAt: null, ...over });
const household = (holders: StoredHolder[]) =>
  offer([role({ holderRef: "self", commitmentPct: 20 }), cash(20_000)], { seatKind: "household", holders: holders.map(contractHolderOf) });
const codes = (holders: StoredHolder[]) => checkOffer(household(holders), settings(), table()).refusals.map((r) => [r.code, r.ref]);

describe("K33: whether an address is on file goes to the contract", () => {
  it("says an address is on file, and never carries it", () => {
    const h = contractHolderOf(named());
    expect(h).toEqual({ ref: "h2", accountRef: null, verifiedEmail: false, hasAddress: true });
    expect(JSON.stringify(h)).not.toContain("partner@example.test");
  });

  it("says plainly there is none when the holder has no address, so the contract can refuse", () => {
    for (const emailKey of [null, undefined, "", "   "]) expect(contractHolderOf(named({ emailKey })).hasAddress).toBe(false);
  });

  it("refuses Send for a holder with no account and no address, by ref, and only them", () => {
    expect(codes([self, named({ emailKey: null }), named({ ref: "h3" })])).toEqual([["HOLDER_UNREACHABLE", "h2"]]);
  });

  it("sends a holder reachable by an address on file, an account, or a confirmed address", () => {
    expect(codes([self, named()])).toEqual([]);
    expect(codes([self, named({ emailKey: null, userId: "u-ana" })])).toEqual([]);
    expect(codes([self, named({ emailKey: null, verifiedAt: "2026-12-13T10:00:00.000Z" })])).toEqual([]);
  });
});

describe("K33 on an edit: the edited holders as the contract reads them", () => {
  const stored = [self, named({ verifiedAt: "2026-12-13T10:00:00.000Z" })];

  it("refuses an edit that takes away the only address of a holder with no account", () => {
    const kept = holdersAsKept([self, named({ emailKey: null })], stored);
    expect(kept[1]).toMatchObject({ ref: "h2", hasAddress: false, verifiedEmail: false });
    const check = checkOffer(offer([role({ holderRef: "self", commitmentPct: 20 }), cash(20_000)], { seatKind: "household", holders: kept }), settings(), table());
    expect(check.refusals.map((r) => [r.code, r.ref])).toEqual([["HOLDER_UNREACHABLE", "h2"]]);
  });

  it("keeps a confirmation through an edit that keeps the address", () => {
    expect(holdersAsKept([self, named()], stored)[1]).toEqual({ ref: "h2", accountRef: null, verifiedEmail: true, hasAddress: true });
  });
});
