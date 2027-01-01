/**
 * 6B STEP 1, AS THE GARDEN STANDS: the home table (shared/gardenHomes.ts) is sound against the places' real
 * declarations, and until a later step declares a view in its new place, every address opens exactly what it did.
 */
import { describe, expect, it } from "vitest";
import { VIEW_HOMES, formerHomeOfView, homeOfView } from "@shared/gardenHomes";
import { PLACE_KEYS, hasView, hallFromReview, movedAddress, placeWhenOff, viewFromSearch, viewWhenOff } from "./placeKit";
import type { GardenPlaceKey } from "@shared/gardenArt";

const parts = (ref: string) => ref.split(":") as [GardenPlaceKey, string];

describe("the home table", () => {
  it("names only places the garden has, and view keys an address can carry", () => {
    for (const r of VIEW_HOMES) {
      for (const ref of [r.from, r.to]) {
        const [place, view] = parts(ref);
        expect(PLACE_KEYS, ref).toContain(place);
        expect(view, ref).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
      }
    }
  });

  it("each old address has one home, and no home is itself moved again (no chains, no loops)", () => {
    const froms = VIEW_HOMES.map((r) => r.from);
    expect(new Set(froms).size).toBe(froms.length);
    for (const r of VIEW_HOMES) {
      expect(froms, `${r.to} is moved again`).not.toContain(r.to);
      expect(r.from).not.toBe(r.to);
    }
  });

  it("every row lands somewhere real today: its old view or its new one is declared, so no address opens nothing", () => {
    for (const r of VIEW_HOMES) {
      const [fp, fv] = parts(r.from);
      const [tp, tv] = parts(r.to);
      expect(hasView(fp, fv) || hasView(tp, tv), `${r.from} -> ${r.to}`).toBe(true);
    }
  });

  it("a row is followed only once its new place declares the view", () => {
    expect(homeOfView("hall", "held", () => false)).toEqual({ place: "hall", view: "held" });
    // Held's row leads to the approvals desk (the lead, 8 Dec 2026), and is followed once the Fire declares the desk.
    expect(homeOfView("hall", "held", (p, v) => p === "fire" && v === "held")).toEqual({ place: "hall", view: "held" });
    expect(homeOfView("hall", "held", (p, v) => p === "fire" && v === "approvals")).toEqual({ place: "fire", view: "approvals", params: { focus: "group-connector" } });
    // The desk's former home is the Hall's Approvals, never Held, whose rows sit after it (Night QA 2).
    expect(formerHomeOfView("fire", "approvals")).toEqual({ place: "hall", view: "approvals" });
    expect(homeOfView("library", "words", () => true)).toEqual({ place: "library", view: "words" });
  });
});

describe("every address opens what it did, while no row is followed", () => {
  it("a row whose new place does not declare the view yet is not followed", () => {
    for (const r of VIEW_HOMES) {
      const [fp, fv] = parts(r.from);
      const [tp, tv] = parts(r.to);
      if (hasView(tp, tv)) continue;
      expect(viewFromSearch(`?place=${fp}&view=${fv}`), r.from).toEqual({ place: fp, view: fv, params: {} });
      expect(movedAddress(`?place=${fp}&view=${fv}`), r.from).toBeNull();
      expect(placeWhenOff(fp, fv)).toBe(fp);
    }
  });

  it("the review list's address and the Hall's page with the garden off are as before", () => {
    if (hasView("fire", "waiting")) return; // step 4 has landed; placeKit.homes.test.ts holds the new answer
    expect(hallFromReview("?view=held")).toBe("/admin?place=hall&view=held");
    expect(viewWhenOff("hall", "held")).toBe("/admin/review?view=held");
  });
});
