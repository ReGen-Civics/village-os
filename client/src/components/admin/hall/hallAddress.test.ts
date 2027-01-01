import { describe, expect, it } from "vitest";
import { PLACE } from "./place";
import { PLACE as FIRE } from "../fire/place";
import { askedView, firstView, hallFromReview, movedAddress, viewFromSearch, viewWhenOff } from "@/components/admin/gardenMount/placeKit";

const REVIEW_VIEWS = ["waiting", "decided", "batches", "approvals", "decisions"];
/** The Held room retired into the approvals desk (the lead, 8 Dec 2026): every Held address lands on the desk. */
const DESK = "approvals";

describe("the Hall's addresses, once the Fire holds the review views (6B step 4)", () => {
  it("carries the review list's view and words into the Fire's view of the same name, and nothing else", () => {
    expect(hallFromReview("")).toBe("/admin?place=fire&view=waiting");
    expect(hallFromReview("?view=held")).toBe(`/admin?place=fire&view=${DESK}&focus=group-connector`);
    expect(hallFromReview("?view=batches")).toBe("/admin?place=fire&view=batches");
    expect(hallFromReview("?kind=claim&utm=x")).toBe("/admin?place=fire&view=waiting&kind=claim");
    expect(hallFromReview("?tags=form,invite&find=B-71&view=decided")).toBe("/admin?place=fire&view=decided&find=B-71&tags=form,invite");
    expect(hallFromReview("?view=nonsense")).toBe("/admin?place=fire&view=waiting");
  });

  it("every old Hall review address, and a bare /admin?place=hall, opens the Fire's view; the bar is offered the new one", () => {
    for (const v of REVIEW_VIEWS) {
      expect(viewFromSearch(`?place=hall&view=${v}&find=B-71`)).toEqual({ place: "fire", view: v, params: { find: "B-71" } });
      expect(movedAddress(`?place=hall&view=${v}`)).toBe(`/admin?place=fire&view=${v}`);
    }
    expect(viewFromSearch("?place=hall")).toEqual({ place: "fire", view: "waiting", params: {} });
    // Held, from the Hall or from the Fire, opens the desk, carrying its words.
    // ...on its connector group (`focus`), which is where Held's acts are pressed now (Night QA 2).
    expect(viewFromSearch("?place=hall&view=held&find=B-71")).toEqual({ place: "fire", view: DESK, params: { focus: "group-connector", find: "B-71" } });
    expect(viewFromSearch("?place=fire&view=held")).toEqual({ place: "fire", view: DESK, params: { focus: "group-connector" } });
    expect(movedAddress("?place=hall&view=held")).toBe(`/admin?place=fire&view=${DESK}&focus=group-connector`);
    expect(movedAddress("?place=fire&view=held")).toBe(`/admin?place=fire&view=${DESK}&focus=group-connector`);
  });

  it("the Fire declares Fixes & features and the five review views beside Today (Held retired into the desk), which stays its door, and a hidden page view for the decision pages", () => {
    expect(FIRE.views?.map((v) => v.key)).toEqual(["today", "fixes", ...REVIEW_VIEWS, "page"]);
    expect(FIRE.views?.find((v) => v.key === "page")?.hidden).toBe(true);
    expect(firstView("fire")).toBe("today");
  });

  it("the Hall keeps them hidden, so a holder who cannot open the Fire still reaches them where they were", () => {
    expect(PLACE.views?.filter((v) => !v.hidden)).toEqual([]);
    for (const v of [...REVIEW_VIEWS, "held"]) expect(PLACE.views?.find((x) => x.key === v)?.hidden, v).toBe(true);
    expect(PLACE.views?.find((v) => v.key === "page")?.hidden).toBe(true);
    expect(askedView("?place=hall&view=held&find=B-71")).toEqual({ place: "hall", view: "held", params: { find: "B-71" } });
    expect(askedView("?place=hall")).toEqual({ place: "hall", view: "waiting", params: {} });
    expect(askedView("?place=fire&view=nonsense")).toBeNull();
  });

  it("with the garden off, every review view still lands on the review list's own page", () => {
    expect(viewWhenOff("fire", "waiting", { kind: "claim" })).toBe("/admin/review?view=waiting&kind=claim");
    // The Hall's old Held address still reaches the review list, which sends it on to the desk (AdminReview, HELD_ON_THE_DESK).
    expect(viewWhenOff("hall", "held")).toBe("/admin/review?view=held");
    // The Fire no longer declares Held, so with the garden off it has no address of its own.
    expect(viewWhenOff("fire", "held")).toBeNull();
    // The desk's own former home is still the Hall's Approvals, never Held: the Held rows sit after it (Night QA 2).
    expect(viewWhenOff("fire", "approvals")).toBe("/admin/review?view=approvals");
  });
});
