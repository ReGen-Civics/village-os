// @vitest-environment jsdom
/**
 * WHEN THE FIRST DAYS READ THEMSELVES AGAIN. A role can start while its holder has this page open, with the last
 * agreement they align with, and a step marked done moves what the rest of the page names as next.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OnboardingPath from "./OnboardingPath";
import { announceProfileChange, onProfileRefresh } from "@/lib/profileRefresh";

const step = (key: string, dueDay: number, doneAt: string | null = null) => ({
  key, kind: "plain", title: `Step ${key}`, owner: "holder", ownerName: "", dueDay, doneWhen: "Done", source: "village",
  phase: "Our first 14 days", phaseFrom: 1, phaseTo: 14, doneAt, mayTick: true,
});
const pathOf = (items: unknown[]) => ({
  id: "p1", roleName: "Gardener", title: "Our first 14 days", openedOn: "2026-12-23", dueOn: "2027-01-05", day: 1, mine: true, buddyName: "Fern", openCount: items.length,
  checkinsDue: [], checkins: [], mayFile: false, items,
});

/** The server as it stands: the paths it serves, or a status it refuses with. */
let server: { paths: unknown[]; status: number };
const answer = (paths: unknown[], status = 200) => {
  server = { paths, status };
};
function serve(paths: unknown[]) {
  answer(paths);
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") answer([pathOf([step("one", 1, "2026-12-23T18:00:00Z"), step("two", 3)])]);
    return new Response(JSON.stringify({ ok: true, paths: server.paths }), { status: server.status });
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the first fourteen days, on a page already open", () => {
  it("arrive with the role that starts there, and tell the page which day it is", async () => {
    serve([]);
    const onDay = vi.fn();
    render(<OnboardingPath onDay={onDay} />);
    await waitFor(() => expect(onDay).toHaveBeenLastCalledWith(null));
    expect(document.getElementById("onboarding")).toBeNull();
    answer([pathOf([step("one", 1)])]);
    act(() => announceProfileChange());
    await screen.findByText("Day 1 of 14");
    expect(document.getElementById("onboarding")).not.toBeNull();
    expect(onDay).toHaveBeenLastCalledWith(1);
  });

  it("stay where they are when the second read is refused", async () => {
    serve([pathOf([step("one", 1)])]);
    const onDay = vi.fn();
    render(<OnboardingPath onDay={onDay} />);
    await screen.findByText("Day 1 of 14");
    answer([], 500);
    act(() => announceProfileChange());
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.getByText("Day 1 of 14")).toBeTruthy();
    expect(onDay).toHaveBeenLastCalledWith(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("hand the page the line that names their buddy, and nothing while nobody is named", async () => {
    serve([pathOf([step("one", 1)])]);
    const onBuddy = vi.fn();
    render(<OnboardingPath onBuddy={onBuddy} />);
    await waitFor(() => expect(onBuddy).toHaveBeenLastCalledWith("Your buddy is Fern."));
    cleanup();
    onBuddy.mockClear();
    serve([{ ...pathOf([step("one", 1)]), buddyName: "" }]);
    render(<OnboardingPath onBuddy={onBuddy} />);
    await screen.findByText("Day 1 of 14");
    expect(onBuddy).toHaveBeenLastCalledWith("");
  });

  it("tell the rest of the page when a step is done, so nothing goes on naming it as next", async () => {
    serve([pathOf([step("one", 1), step("two", 3)])]);
    render(<OnboardingPath />);
    const told = vi.fn();
    const off = onProfileRefresh(told);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "Mark done" }));
      await waitFor(() => expect(told).toHaveBeenCalledTimes(1));
      expect(document.querySelector("[data-next-step]")?.getAttribute("data-next-step")).toBe("two");
    } finally {
      off();
    }
  });
});
