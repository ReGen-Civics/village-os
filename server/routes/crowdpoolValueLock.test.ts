/**
 * K32: the values a co-founder confirmed against are the deal. Held without a database: the route's rule
 * (`valueLockedAtConfirm`) over every offer state, and the clause the store appends to every value-setting update
 * (`VALUE_OPEN`), read against the contract's own confirmed tier. That the store's update then finds no row is held
 * by crowdpoolVillage.test.ts against a real schema.
 */
import { describe, expect, it } from "vitest";
import { OFFER_STATES, TIER_STATES, type OfferState } from "../../shared/crowdpool";
import { VALUE_OPEN } from "../repos/crowdpoolOffers";
import { valueLockedAtConfirm } from "./crowdpoolAdmin";

const confirmedTier = new Set<OfferState>(TIER_STATES.confirmed);

describe("K32: no value moves once the offer is confirmed", () => {
  it("locks every part of an offer in the confirmed tier, and nothing before it", () => {
    for (const state of OFFER_STATES) {
      expect(valueLockedAtConfirm(state, { addOn: undefined }), state).toBe(confirmedTier.has(state));
      expect(valueLockedAtConfirm(state, { addOn: "accepted" }), `${state}, an accepted add-on`).toBe(confirmedTier.has(state));
    }
  });

  it("leaves an add-on still waiting for its answer open, since it is valued on its own", () => {
    for (const state of OFFER_STATES) expect(valueLockedAtConfirm(state, { addOn: "pending" }), state).toBe(false);
  });

  it("the store's clause names exactly the confirmed tier and opens a waiting add-on", () => {
    const named = Array.from(VALUE_OPEN.matchAll(/'([a-z]+)'/g)).map((m) => m[1]).filter((w) => w !== "pending");
    expect(new Set(named)).toEqual(confirmedTier);
    expect(VALUE_OPEN).toContain("`add_on` = 'pending' OR NOT EXISTS");
  });
});
