// @vitest-environment jsdom
/** The gate at the end of each page beside Admin: who is sent into the garden, and who gets the page itself. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/memberReads", () => ({ optionalAuth: () => ({ user: { id: 7, role: "admin" } }) }));
import { gardenGate } from "./gardenGate";

const Gated = gardenGate(() => <p>the page itself</p>);
const open = () => {
  window.history.replaceState({}, "", "/governance/decisions/42");
  render(<Gated />);
  return [!!screen.queryByText("the page itself"), window.location.pathname];
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("gardenGate", () => {
  it("sends an admin into the garden, also on a device that was never told", () => {
    expect(open()).toEqual([false, "/admin"]);
  });

  it("draws the page itself where the village said off, and for a person on the old dashboard", () => {
    for (const [key, kept] of [["admin.gardenDial", "0"], ["admin.gardenOldAdmin:7", "1"]]) {
      localStorage.setItem(key, kept);
      expect(open(), key).toEqual([true, "/governance/decisions/42"]);
      cleanup();
      localStorage.clear();
    }
  });

  it("draws the page itself in a browser that keeps nothing, so nobody is sent back and forth", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(open()).toEqual([true, "/governance/decisions/42"]);
  });
});
