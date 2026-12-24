import { describe, expect, it } from "vitest";
import { OFFER_LABELS } from "@shared/counterOffer";
import { expectKeyedMatches } from "@/i18n/wordTableTesting";
import { OFFER_NAMES, offerName } from "./offerNames";

describe("the names of the terms we offer, in the reader's language (23 Dec 2026)", () => {
  it("has every name the server serves, each through the catalog, and says any other as it came", () => {
    expectKeyedMatches(OFFER_NAMES);
    expect(Object.keys(OFFER_NAMES).sort()).toEqual(Object.values(OFFER_LABELS).sort());
    expect(offerName("Price for Village Cook")).toBe("Price for Village Cook");
  });
});
