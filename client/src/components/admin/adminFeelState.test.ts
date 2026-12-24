// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { firstSearch, opensOnTheFire, setOpensOnTheFire, weekKey } from "./adminFeelState";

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

describe("the week's name", () => {
  it("names the week from Monday", () => {
    expect(weekKey(new Date(2026, 10, 4))).toBe("2026-11-02");
  });
});
