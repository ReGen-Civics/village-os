// @vitest-environment jsdom
/**
 * THE SEASON TAB SAYS WHAT AN EDIT TAKES WITH IT, BEFORE IT LANDS (the Admin Garden overseer's Greenhouse design, C3,
 * 28 Nov 2026).
 *
 *   Remove asked nothing: one press took a season, its dates, its focus and its goals off the list.
 *   Save could end seat terms without a word: a seat whose term ends with its season moves when the season's end
 *   moves (`restampSeatsToCalendar`), and a season ended before today ends the term at once. Only the holder heard,
 *   afterwards.
 *
 * Every date here is counted from today, so the test never turns into a date bomb.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { civilDateInstant } from "@shared/seatTerms";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SeasonTab } from "./Admin";

const TZ = "America/Costa_Rica";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const START = day(-30);
const END = day(60);

const doc = () => ({
  seasons: [
    { id: "s1", name: "Planting", theme: "", focus: "", startsOn: START, endsOn: END, goals: [{ text: "Beds dug", done: false }] },
    { id: "s2", name: "Harvest", theme: "", focus: "", startsOn: END, endsOn: day(150), goals: [] },
  ],
  cadence: "custom",
  timezone: TZ,
  timezoneAnswer: { at: "2026-11-01T00:00:00.000Z" },
  currentId: "s1",
  today: day(0),
  suggestion: { startsOn: day(150), endsOn: day(240) },
  seatsFollowing: [{ id: "rh1", roleName: "Gardener", seasonId: "s1", termEndsAt: civilDateInstant(END, TZ)!.toISOString() }],
});

const calls = () => (globalThis.fetch as any).mock.calls as any[][];

beforeEach(() => {
  window.history.replaceState({}, "", "/admin?tab=season");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => ({ ok: true, status: 200, json: async () => (init?.method === "PUT" ? { success: true } : doc()) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("removing a season", () => {
  it("asks first, says what goes, and that the seats ending with it keep their dates", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Planting");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    const ask = await screen.findByRole("alertdialog");
    expect(ask.textContent).toContain("Remove Planting?");
    expect(ask.textContent).toContain("Planting comes off the list with its dates, what it is for and its 1 goal.");
    expect(ask.textContent).toContain("The term of 1 role ends with it and keeps the date it has.");
    expect(ask.textContent).toContain("Nothing changes until you save, and Discard brings it back.");
    // Nothing has gone yet.
    expect(screen.getByDisplayValue("Planting")).toBeTruthy();
    fireEvent.click(within(ask).getByRole("button", { name: "Remove it" }));
    await waitFor(() => expect(screen.queryByDisplayValue("Planting")).toBeNull());
    expect(screen.getByDisplayValue("Harvest")).toBeTruthy();
    expect(calls().some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("names no goals for a season that has none, and no role term when none ends with it", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Harvest");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    const ask = await screen.findByRole("alertdialog");
    expect(ask.textContent).toContain("Harvest comes off the list with its dates and what it is for.");
    expect(ask.textContent).not.toMatch(/0 goals|The term of/);
  });

  it("keeps the season when the answer is Keep it", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Planting");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByDisplayValue("Planting")).toBeTruthy();
  });
});

describe("the seat terms a save would move", () => {
  const endBox = () => screen.getAllByDisplayValue(END).find((el) => (el as HTMLInputElement).type === "date" && el.closest("div.border")?.textContent?.includes("Remove"))!;

  it("says nothing while no season that a seat follows has moved", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Planting");
    expect(document.querySelector("[data-season-role-terms]")).toBeNull();
  });

  it("names the role whose term a sooner end would shorten, before Save", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Planting");
    fireEvent.change(endBox(), { target: { value: day(20) } });
    const line = await waitFor(() => {
      const el = document.querySelector("[data-season-role-terms]");
      if (!el) throw new Error("no line yet");
      return el as HTMLElement;
    });
    expect(line.textContent).toContain("Saving this moves the term of 1 role that ends with its season.");
    expect(line.textContent).toContain(`Gardener: the term ends on ${day(20)}, sooner than ${END}.`);
    expect(calls().some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("says a term ends at once when its season would end before today", async () => {
    render(<SeasonTab password="secret" />);
    await screen.findByDisplayValue("Planting");
    fireEvent.change(endBox(), { target: { value: day(-2) } });
    const line = await waitFor(() => {
      const el = document.querySelector("[data-season-role-terms]");
      if (!el) throw new Error("no line yet");
      return el as HTMLElement;
    });
    expect(line.querySelector('[data-term-move="ends-now"]')?.textContent).toBe(`Gardener: the term ends at once. It was due to end on ${END}.`);
  });
});

describe("a season written on while the save is on its way", () => {
  it("keeps the later words when the list is read again after the save", async () => {
    let stored: any = doc();
    let release = () => {};
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => {
      if (init?.method !== "PUT") return { ok: true, status: 200, json: async () => structuredClone(stored) };
      await new Promise<void>((r) => { release = r; });
      stored = { ...stored, ...JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    }));
    render(<SeasonTab password="secret" />);
    fireEvent.change(await screen.findByDisplayValue("Planting"), { target: { value: "Sowing" } });
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    fireEvent.change(screen.getByDisplayValue("Harvest"), { target: { value: "Gathering in" } });
    release();
    expect(await screen.findByText("The rest is saved.")).toBeTruthy();
    expect(screen.getByDisplayValue("Sowing")).toBeTruthy();
    expect(screen.getByDisplayValue("Gathering in")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("1 change not saved yet")).toBeTruthy());
  });
});
