/**
 * A PLACE'S ADDRESS (train 155, item 4): /admin?place=<key> with no view opens that place's first view, so a shared
 * link to a place works; a bare /admin names no place and stays on the grounds.
 */
import { describe, expect, it } from "vitest";
import { firstView, viewFromSearch } from "./placeKit";

describe("viewFromSearch", () => {
  it("a place named with no view opens its first view, keeping the address's other parameters", () => {
    const first = firstView("store");
    expect(first).toBeTruthy();
    expect(viewFromSearch("?place=store")).toEqual({ place: "store", view: first, params: {} });
    expect(viewFromSearch("?place=store&id=7")).toEqual({ place: "store", view: first, params: { id: "7" } });
  });

  it("a named view is that view", () => {
    expect(viewFromSearch("?place=store&view=record")).toEqual({ place: "store", view: "record", params: {} });
  });

  it("no place, an unknown place, or a view alone is no view: the grounds", () => {
    expect(viewFromSearch("")).toBeNull();
    expect(viewFromSearch("?view=now")).toBeNull();
    expect(viewFromSearch("?place=nowhere")).toBeNull();
    expect(viewFromSearch("?tab=ledger")).toBeNull();
  });
});
