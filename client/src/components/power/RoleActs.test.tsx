// @vitest-environment jsdom
/**
 * THE ROLE CARD'S ACTS (the one org chart, the lead, 2 Dec 2026): each act shows only to a reader the server's gate
 * says may take it, a member with neither power sees nothing new, the 30-day term note is for the people who can act on
 * it, and an act writes with the chart's own sign-in and asks the chart to read again.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import RoleActs from "./RoleActs";
import { ChartHostContext, type ChartHost } from "./chartActs";
import type { PowerData, PowerSeat } from "./types";

vi.mock("./SeatSomebody", () => ({ SeatSomebody: (p: { members: unknown[] }) => <p data-testid="seat-somebody">{p.members.length} people</p> }));
vi.mock("./RolePowerGroupsEditor", () => ({ default: () => <p data-testid="power-groups">power groups</p> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOW = new Date("2026-12-02T00:00:00Z");
const SEAT: PowerSeat = {
  id: "water-keeper", name: "Water Keeper", description: "", circleId: "land", seats: 2, holderCount: 2, vacant: false,
  holders: [
    { userId: "luis", name: "Luis", termEndsAt: "2026-12-14", assignmentId: "as-1" },
    { userId: "mara", name: "Mara", termEndsAt: "2027-06-01", assignmentId: "as-2" },
  ],
};
const data = (viewer: Partial<PowerData["viewer"]>): PowerData => ({ viewer: { viewPeople: true, canContact: false, ...viewer } } as PowerData);
const host = (over: Partial<ChartHost> = {}): ChartHost => ({ authHeaders: () => ({ Authorization: "Bearer member" }), reload: vi.fn(), ...over });
const show = (viewer: Partial<PowerData["viewer"]>, h: ChartHost | null = host(), seat: PowerSeat = SEAT) =>
  render(
    <I18nProvider i18n={i18n}>
      <ChartHostContext.Provider value={h}><RoleActs seat={seat} data={data(viewer)} now={NOW} /></ChartHostContext.Provider>
    </I18nProvider>,
  );

describe("who sees the acts", () => {
  it("a member with neither power sees nothing new on the card", () => {
    const { container } = show({});
    expect(container.querySelector("[data-role-acts]")).toBeNull();
    cleanup();
    expect(show({ maySeat: false, mayAssignPower: false }).container.querySelector("[data-role-acts]")).toBeNull();
  });

  it("a seater sees terms and history, the seating control and an unseat per holding, and no power groups", () => {
    const { container } = show({ maySeat: true, seesRoster: true, seatCandidates: [{ id: "noa", name: "Noa" }] });
    expect(container.querySelector("[data-role-terms]")).not.toBeNull();
    expect(screen.getByTestId("seat-somebody").textContent).toBe("1 people");
    expect(screen.getByRole("button", { name: "Unseat Luis" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unseat Mara" })).toBeTruthy();
    expect(container.querySelector("[data-role-power-groups]")).toBeNull();
  });

  it("a seater who does not already read the roster gains no new read: no seating control, no unseat, no seating ids", () => {
    // No seating ids reach this reader, so the holders carry none.
    const seat = { ...SEAT, holders: SEAT.holders.map(({ assignmentId: _a, ...h }) => h) };
    const { container } = show({ maySeat: true, viewPeople: true }, host(), seat);
    expect(container.querySelector("[data-role-seat]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Unseat/ })).toBeNull();
    // What they already see on the map, the holders' terms, they still see.
    expect(container.querySelector("[data-role-terms]")).not.toBeNull();
    cleanup();
    // Without map.viewPeople they see no holder, so there is no terms list to draw either.
    expect(show({ maySeat: true, viewPeople: false }, host(), { ...seat, holders: [] }).container.querySelector("[data-role-acts]")).toBeNull();
  });

  it("a holder of power.assign sees the power groups and nothing of seating", async () => {
    const { container } = show({ mayAssignPower: true });
    expect(await screen.findByTestId("power-groups")).toBeTruthy();
    expect(container.querySelector("[data-role-terms]")).toBeNull();
    expect(container.querySelector("[data-role-seat]")).toBeNull();
  });

  it("draws nothing outside a chart, and nothing on an example role", () => {
    expect(show({ maySeat: true, mayAssignPower: true }, null).container.querySelector("[data-role-acts]")).toBeNull();
    cleanup();
    expect(show({ maySeat: true }, host(), { ...SEAT, isExample: true }).container.querySelector("[data-role-acts]")).toBeNull();
  });
});

describe("terms", () => {
  it("notes a term ending within 30 days, and only that one", () => {
    const { container } = show({ maySeat: true, seesRoster: true });
    const notes = Array.from(container.querySelectorAll("[data-role-term-soon]")).map((n) => n.textContent);
    expect(notes).toEqual(["Luis's term ends in 12 days."]);
  });
});

describe("ending a holding", () => {
  it("asks once more, then ends it with the chart's own sign-in and reads the chart again", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const h = host();
    show({ maySeat: true, seesRoster: true }, h);
    fireEvent.click(screen.getByRole("button", { name: "Unseat Luis" }));
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End Luis's holding" }));
    await waitFor(() => expect(h.reload).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith("/api/admin/org/seatings/as-1", expect.objectContaining({ method: "DELETE", headers: expect.objectContaining({ Authorization: "Bearer member" }) }));
  });

  it("keeps the holding when the reader steps back", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    show({ maySeat: true, seesRoster: true });
    fireEvent.click(screen.getByRole("button", { name: "Unseat Luis" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Unseat Luis" })).toBeTruthy();
  });
});

describe("the role's full page", () => {
  it("links to it wherever the chart names one, even for a reader with neither quick act", () => {
    show({}, host({ roleHref: (id) => `/admin?tab=org-chart&role=${id}` }));
    expect(screen.getByRole("link", { name: "Edit the whole role" }).getAttribute("href")).toBe("/admin?tab=org-chart&role=water-keeper");
  });

  it("has no link on the Map, which names no full page", () => {
    show({ maySeat: true });
    expect(screen.queryByRole("link", { name: "Edit the whole role" })).toBeNull();
  });
});
