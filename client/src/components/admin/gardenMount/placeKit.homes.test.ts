/**
 * 6B STEP 1: OLD ADDRESSES KEEP LANDING once a view changes place (shared/gardenHomes.ts).
 *
 * This file draws the garden as it will stand after steps 4 and 6: the Fire declaring the Hall's review views, and the
 * Gate declaring Investors, while the Hall and the Stage still declare theirs. Every old address must open the new home,
 * the address bar must be offered the new address, and with the garden off the old page must still be where it lands.
 * placeKit.homesToday.test.ts holds the garden as it is on main: no alias is followed yet.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../fire/place.ts", () => ({
  PLACE: {
    // Held is not one of the Fire's views (the lead, 8 Dec 2026): it retired into the approvals desk.
    views: ["today", "waiting", "decided", "batches", "approvals", "decisions"].map((key) => ({ key, label: key })),
    first: "today",
  },
}));
vi.mock("../gate/place.ts", () => ({
  PLACE: { views: ["board", "coming-in", "investors"].map((key) => ({ key, label: key })), first: "board" },
}));

const kit = await import("./placeKit");

describe("a view that moved opens where it lives now", () => {
  it("every Hall review address opens the Fire's view of the same name, keeping its words", () => {
    for (const view of ["waiting", "decided", "batches", "approvals", "decisions"]) {
      expect(kit.viewFromSearch(`?place=hall&view=${view}&find=B-71`)).toEqual({ place: "fire", view, params: { find: "B-71" } });
    }
    // Held opens the approvals desk, where its suggestions are let through or cleared now.
    expect(kit.viewFromSearch("?place=hall&view=held&find=B-71")).toEqual({ place: "fire", view: "approvals", params: { focus: "group-connector", find: "B-71" } });
    expect(kit.viewFromSearch("?place=fire&view=held")).toEqual({ place: "fire", view: "approvals", params: { focus: "group-connector" } });
  });

  it("the Hall's hidden page view did not move: it stays the Hall's", () => {
    expect(kit.viewFromSearch("?place=hall&view=page&page=%2Fpowers")).toEqual({ place: "hall", view: "page", params: { page: "/powers" } });
  });

  it("the Stage's Investors opens the Gate's Investors", () => {
    expect(kit.viewFromSearch("?place=stage&view=investors")).toEqual({ place: "gate", view: "investors", params: {} });
    expect(kit.viewFromSearch("?place=stage&view=board")).toEqual({ place: "stage", view: "board", params: {} });
  });

  it("the old review page lands on the Fire, carrying the list's view and words", () => {
    expect(kit.hallFromReview("")).toBe("/admin?place=fire&view=waiting");
    expect(kit.hallFromReview("?tags=form,invite&find=B-71&view=decided")).toBe("/admin?place=fire&view=decided&find=B-71&tags=form,invite");
  });

  it("offers the bar the new address for an old one, and nothing for an address that is already home", () => {
    expect(kit.movedAddress("?place=hall&view=decided&kind=claim")).toBe("/admin?place=fire&view=decided&kind=claim");
    expect(kit.movedAddress("?place=hall&view=held&kind=claim")).toBe("/admin?place=fire&view=approvals&focus=group-connector&kind=claim");
    expect(kit.movedAddress("?place=fire&view=held")).toBe("/admin?place=fire&view=approvals&focus=group-connector");
    expect(kit.movedAddress("?place=stage&view=investors")).toBe("/admin?place=gate&view=investors");
    expect(kit.movedAddress("?place=fire&view=decided")).toBeNull();
    expect(kit.movedAddress("?place=gate")).toBeNull();
    expect(kit.movedAddress("?tab=players")).toBeNull();
  });

  it("with the garden off, a moved view lands where its old home sent it", () => {
    expect(kit.viewWhenOff("fire", "decided", { find: "B-71" })).toBe("/admin/review?view=decided&find=B-71");
    expect(kit.viewWhenOff("fire", "today")).toBeNull();
    expect(kit.placeWhenOff("gate", "investors")).toBe("stage");
    expect(kit.placeWhenOff("gate", "board")).toBe("gate");
  });
});
