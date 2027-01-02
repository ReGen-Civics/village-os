/**
 * R42 (X13, Rye: "New place in line"): an edited offer's place in line, by the contract's `commitAfterEdit`. Held
 * without a database over every branch; the route that stores the answer with the edit is held in
 * crowdpoolVillage.test.ts.
 */
import { describe, expect, it } from "vitest";
import { lotSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import type { OfferPlace } from "../../shared/crowdpool";
import { placeInLineAfterEdit } from "./crowdpoolVillage";

const settings = lotSettings(); // cat-a 50,000, cat-d 100,000, cat-b 120,000
const T0 = "2026-12-12T10:00:00.000Z";
const NOW = "2026-12-13T10:00:00.000Z";
const lot = (categoryId: string): OfferPlace => ({ kind: "lot", categoryId, preferredLotIds: [], assignedLotId: null });
const sent = (place: OfferPlace, state: "submitted" | "draft" = "submitted") => ({ committedAt: state === "draft" ? null : T0, offer: { state, place } });

describe("R42: an offer's place in line after an edit", () => {
  it("keeps the place within the same category, into a cheaper one, and when it leaves every category", () => {
    expect(placeInLineAfterEdit(sent(lot("cat-a")), lot("cat-a"), settings, true, NOW)).toBe(T0);
    expect(placeInLineAfterEdit(sent(lot("cat-b")), lot("cat-a"), settings, true, NOW)).toBe(T0);
    expect(placeInLineAfterEdit(sent(lot("cat-a")), { kind: "none" }, settings, true, NOW)).toBe(T0);
  });

  it("takes a new place from now in a dearer category, or entering one again", () => {
    expect(placeInLineAfterEdit(sent(lot("cat-a")), lot("cat-b"), settings, true, NOW)).toBe(NOW);
    expect(placeInLineAfterEdit(sent({ kind: "none" }), lot("cat-a"), settings, true, NOW)).toBe(NOW);
  });

  it("holds no place in a dearer category until the offer meets its minimum", () => {
    expect(placeInLineAfterEdit(sent(lot("cat-a")), lot("cat-b"), settings, false, NOW)).toBeNull();
  });

  it("leaves a draft alone: Send gives it its place", () => {
    expect(placeInLineAfterEdit(sent(lot("cat-a"), "draft"), lot("cat-b"), settings, true, NOW)).toBeUndefined();
  });
});
