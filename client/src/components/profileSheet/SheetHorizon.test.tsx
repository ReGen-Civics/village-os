// @vitest-environment jsdom
/**
 * THE HORIZON KEEPS ITS COUNTS TO ITSELF IN SOMEBODY'S FIRST DAYS (RT-18, 23 Dec 2026). Four day counts ran at once on a
 * new holder's page: day 61 of 121, 15 of 29, 1 of 16 and 1 of 14. The one that is theirs is the last.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/profile/MoonDock", () => ({
  MOON_OPEN_EVENT: "open-moon",
  useVillageMoon: () => ({ lunar: { name: "December Moon", cycleNumber: 1, phase: 0.5, phaseName: "Waxing Gibbous", day: 15, length: 29 }, moonOneCycle: null, hemisphere: "north" }),
}));

import SheetHorizon from "./SheetHorizon";

const SEASON = { name: "Season of Roots", day: 61, of: 121 };
afterEach(cleanup);

describe("the horizon", () => {
  it("names the moon and the season in somebody's first days, and counts neither", () => {
    render(<SheetHorizon season={SEASON} firstDays />);
    const said = document.querySelector("[data-sheet-horizon]")?.textContent ?? "";
    expect(said).toContain("December Moon");
    expect(said).toContain("Season of Roots");
    expect(said).not.toMatch(/\d/);
  });

  it("counts both for everybody else", () => {
    render(<SheetHorizon season={SEASON} />);
    expect(screen.getByText("Day 61 of 121")).toBeTruthy();
    expect(screen.getByText("The next moon begins in 15 days")).toBeTruthy();
  });
});
