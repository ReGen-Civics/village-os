import { describe, expect, it } from "vitest";
import { firstView, hasView, viewForTab, viewsOf } from "@/components/admin/gardenMount/placeKit";

describe("the Gate declares itself from its own folder", () => {
  it("is a place with Coming in as its first and only page, and none of the old rail's keys", () => {
    expect(viewsOf("gate").map((v) => v.key)).toEqual(["coming-in"]);
    expect(firstView("gate")).toBe("coming-in");
    expect(hasView("gate", "coming-in")).toBe(true);
    expect(hasView("gate", "players")).toBe(false);
  });

  it("keeps one application's path out of the row and the door, and opens it by its address", () => {
    expect(viewsOf("gate").some((v) => v.key === "application")).toBe(false);
    expect(viewsOf("gate", true).find((v) => v.key === "application")?.hidden).toBe(true);
    expect(hasView("gate", "application")).toBe(true);
    expect(firstView("gate")).toBe("coming-in");
  });

  it("takes the pages beside Admin as a hidden view the shell draws", () => {
    expect(viewsOf("gate").some((v) => v.key === "page")).toBe(false);
    expect(viewsOf("gate", true).find((v) => v.key === "page")?.hidden).toBe(true);
    expect(hasView("gate", "page")).toBe(true);
  });

  it("takes no old tab over yet: every old Gate tab still opens as it did", () => {
    for (const tab of ["players", "game-roles", "handover", "org-chart", "portal-visitors", "governance-weights"]) expect(viewForTab(tab, "")).toBeNull();
  });
});
