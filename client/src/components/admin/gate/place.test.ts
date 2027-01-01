import { describe, expect, it } from "vitest";
import { firstView, hasView, movedAddress, placeWhenOff, viewForTab, viewFromSearch, viewsOf } from "@/components/admin/gardenMount/placeKit";

describe("the Gate declares itself from its own folder", () => {
  it("is one place: the board is its one page (the lead, 30 Nov 2026), and none of the old rail's keys", () => {
    expect(viewsOf("gate").map((v) => v.key)).toEqual(["board"]);
    expect(firstView("gate")).toBe("board");
    expect(hasView("gate", "coming-in")).toBe(false);
    expect(hasView("gate", "players")).toBe(false);
  });

  it("keeps one application's path out of the row and the door, and opens it by its address", () => {
    expect(viewsOf("gate").some((v) => v.key === "application")).toBe(false);
    expect(viewsOf("gate", true).find((v) => v.key === "application")?.hidden).toBe(true);
    expect(hasView("gate", "application")).toBe(true);
    expect(firstView("gate")).toBe("board");
  });

  it("lands Coming in's old address on the board, and the bar is offered the new address", () => {
    expect(viewFromSearch("?place=gate&view=coming-in")).toEqual({ place: "gate", view: "board", params: {} });
    expect(movedAddress("?place=gate&view=coming-in")).toBe("/admin?place=gate&view=board");
    expect(movedAddress("?place=gate&view=board")).toBeNull();
    expect(placeWhenOff("gate", "board")).toBe("gate");
  });

  it("opens the board for a forms-desk link naming a kind it holds, and leaves every other forms-desk link on the desk (ruling 4 (b))", () => {
    expect(viewForTab("submissions", "?tab=submissions&type=contact")).toEqual({ place: "gate", view: "board", params: { type: "contact" } });
    expect(viewForTab("submissions", "?tab=submissions&type=investor-interest")).toEqual({ place: "gate", view: "board", params: { type: "investor-interest" } });
    // The full list, and the kinds the board does not hold (a raised hand, an email change, a steward offer), stay the Hall's.
    expect(viewForTab("submissions", "?tab=submissions")).toBeNull();
    for (const type of ["power-application", "comms-change", "steward", "prosperity", "work-with-us"]) expect(viewForTab("submissions", `?tab=submissions&type=${type}`)).toBeNull();
    // The board's own "Accept or decline on its page" asks for the desk by name, so it reaches the desk and never loops
    // back to the board (the rooms audit, 2 Dec 2026).
    expect(viewForTab("submissions", "?tab=submissions&type=investor-interest&desk=1")).toBeNull();
    expect(viewForTab("submissions", "?tab=submissions&type=membership-request&desk=1")).toBeNull();
  });

  it("takes no old tab over yet: every old Gate tab still opens as it did", () => {
    for (const tab of ["players", "game-roles", "handover", "org-chart", "portal-visitors", "governance-weights"]) expect(viewForTab(tab, "")).toBeNull();
  });
});
