// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { firstSearch, limitNav, opensOnTheFire, setOpensOnTheFire, showEverything, simpleNav, weekKey } from "./adminFeelState";
import type { NavGroup } from "./adminNavGroups";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/admin");
});

describe("where Admin opens on this device", () => {
  it("is the grounds until a person ticks the Fire, and the grounds again when they untick it", () => {
    expect([opensOnTheFire(), firstSearch()]).toEqual([false, ""]);
    setOpensOnTheFire(true);
    expect([opensOnTheFire(), firstSearch()]).toEqual([true, "?place=fire&view=today"]);
    setOpensOnTheFire(false);
    expect([opensOnTheFire(), firstSearch()]).toEqual([false, ""]);
    // Unticked, the device keeps nothing about it.
    expect(localStorage.length).toBe(0);
  });

  it("never moves an address that was asked for", () => {
    setOpensOnTheFire(true);
    for (const asked of ["?tab=players&circle=c1", "?place=store&view=now", "?tab=home"]) {
      window.history.replaceState({}, "", `/admin${asked}`);
      expect(firstSearch()).toBe(asked);
    }
  });
});

describe("on a device with the old dashboard", () => {
  it("never starts on a place of the garden's, which would take the person out of the dashboard they chose", () => {
    setOpensOnTheFire(true);
    for (const [key, kept] of [["admin.gardenOldAdmin:u1", "1"], ["admin.gardenDial", "0"]]) {
      localStorage.setItem(key, kept);
      expect(firstSearch(), key).toBe("");
      localStorage.removeItem(key);
    }
    localStorage.setItem("admin.gardenOldAdmin:u1", "0");
    expect(firstSearch()).toBe("?place=fire&view=today");
  });

  const groups = [
    { title: "Today", items: [{ key: "home", label: "Home", icon: null }] },
    { title: "Day to day", items: [{ key: "submissions", label: "Forms", icon: null }, { key: "players", label: "Players", icon: null }] },
  ] as unknown as NavGroup[];

  it("starts a steward on Today and Inbox, and an admin sees every tab", () => {
    expect(simpleNav("member")).toBe(true);
    expect(simpleNav("admin")).toBe(false);
    expect(limitNav(groups, true).flatMap((g) => g.items.map((i) => i.key))).toEqual(["home", "submissions"]);
    showEverything();
    expect(simpleNav("member")).toBe(false);
    expect(limitNav(groups, false)).toBe(groups);
  });
});

describe("the week's name", () => {
  it("names the week from Monday", () => {
    expect(weekKey(new Date(2026, 10, 4))).toBe("2026-11-02");
  });
});
