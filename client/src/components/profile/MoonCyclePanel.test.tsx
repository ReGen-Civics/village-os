// @vitest-environment jsdom
/**
 * The moon popover's dates, off GET /api/me/cycle: this moon, the reviews with a link straight into each moon in My
 * moon, the invoice's due day when there is one, and the season review window in the season's last week.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import type { MyCycleResponse } from "@shared/myCycle";

const gameFetch = vi.fn();
vi.mock("@/lib/gameApi", () => ({ authToken: () => "t", gameFetch: (...a: unknown[]) => gameFetch(...a) }));
vi.mock("@/i18n/i18n", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getFormattingLocale: () => "en-GB" }));

import MoonCyclePanel from "./MoonCyclePanel";

const moonRef = (cycleId: string, firstDay: string, lastDay: string) => ({
  cycleId, firstDay, lastDay, periodWords: `${firstDay} to ${lastDay}`, endOfMoonFriday: "2027-01-01", sendBy: "2027-01-04", halfwayDay: "2026-12-24", href: `/profile?moon=${cycleId}#my-moon`,
});
const CYCLE: MyCycleResponse = {
  today: "2026-12-08",
  moon: {
    ...moonRef("2026-12", "2026-12-08", "2027-01-06"),
    review: { status: null, statusWords: "Not started" },
    invoice: { dueOn: "2027-01-04", status: null, statusLine: null },
    next: moonRef("2027-01", "2027-01-07", "2027-02-05"),
  },
  past: [{ cycleId: "2026-11", periodWords: "9 Nov to 7 Dec", status: "waiting", statusWords: "Waiting for review", href: "/profile?moon=2026-11#my-moon" }],
  season: { name: "First Season", startsOn: "2026-09-21", endsOn: "2027-03-20", review: { opensOn: "2027-03-13", dueOn: "2027-03-20" }, upcoming: { name: "Second Season", startsOn: "2027-03-21", endsOn: null } },
};

afterEach(() => {
  cleanup();
  gameFetch.mockReset();
});

describe("the moon popover's dates", () => {
  it("draws this moon, the reviews with their doors, the invoice and the season review window", async () => {
    gameFetch.mockResolvedValue({ ok: true, status: 200, json: async () => CYCLE });
    render(<Router><MoonCyclePanel /></Router>);
    expect(await screen.findByText("Your review of this moon is due")).toBeTruthy();
    expect(gameFetch).toHaveBeenCalledWith("/api/me/cycle");
    expect(screen.getByText("Your invoice is due")).toBeTruthy();
    expect(screen.getByText("New moon: the next moon begins")).toBeTruthy();
    const doors = screen.getAllByRole("link", { name: "Open it" }).map((a) => a.getAttribute("href"));
    expect(doors).toEqual(["/profile?moon=2026-12#my-moon", "/profile?moon=2026-11#my-moon"]);
    expect(screen.getByText(/Your season review, due Sat 20 Mar/)).toBeTruthy();
    expect(screen.getByText("Second Season begins")).toBeTruthy();
  });

  it("names no review of this moon to somebody the next moon is the first to ask, only the day of theirs", async () => {
    gameFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...CYCLE, past: [], moon: { ...CYCLE.moon!, asks: false, invoice: null } }) });
    render(<Router><MoonCyclePanel /></Router>);
    expect(await screen.findByText("The next moon's review is due")).toBeTruthy();
    for (const words of ["Prepare your review", "Your review of this moon is due", "Open it"]) expect(screen.queryByText(words), words).toBeNull();
    // This moon's own days are everybody's.
    expect(screen.getByText("Last day of this moon")).toBeTruthy();
  });

  it("leaves the invoice out when no terms carry money, and the moon out when the review module is off", async () => {
    gameFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...CYCLE, moon: null, past: [] }) });
    render(<Router><MoonCyclePanel /></Router>);
    expect(await screen.findByText("Second Season begins")).toBeTruthy();
    expect(screen.queryByText("Your invoice is due")).toBeNull();
    expect(screen.queryByText("This moon")).toBeNull();
  });

  it("says a failed read failed in one line", async () => {
    gameFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<Router><MoonCyclePanel /></Router>);
    expect(await screen.findByText(/did not load/)).toBeTruthy();
  });
});
