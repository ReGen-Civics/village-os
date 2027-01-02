// @vitest-environment jsdom
/**
 * WHO HOLDS EACH BUILDING, READ ONCE AND HANDED TO THE MAP (usePlaceHolders.ts). The server decides who is named
 * (server/routes/gardenVitals.test.ts); here: every place gets its line, and a read that failed says nothing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import MemberGarden from "./MemberGarden";
import { holdersFrom } from "./usePlaceHolders";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

const HELD = { roles: [{ role: "Treasury", people: ["Rick"], byDefault: false }], byDefaultOnly: false };
const places = Object.fromEntries(GARDEN_PLACE_KEYS.map((p) => [p, HELD]));
const asked: string[] = [];
const serve = (holders: { ok: boolean; body: unknown }) => {
  asked.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/api/garden/holders")) { asked.push(String((init?.headers as Record<string, string>)?.Authorization)); return { ok: holders.ok, status: holders.ok ? 200 : 502, json: async () => holders.body }; }
    return { ok: false, status: 404, json: async () => ({}) };
  }));
};
const garden = () => render(<MemberGarden personKey="7" villageName="Fenmere" places={["fire"]} doors={{ fire: "/governance/work" }} onSignIn={() => {}} token="t" />);
const lines = () => Array.from(document.querySelectorAll(".gd-held"), (e) => e.textContent);

describe("a member's garden", () => {
  it("says who holds every building, the open and the closed, from one read as that member", async () => {
    serve({ ok: true, body: { places } });
    garden();
    await waitFor(() => expect(lines()).toHaveLength(GARDEN_PLACE_KEYS.length));
    expect(new Set(lines())).toEqual(new Set(["Held by Treasury (Rick)."]));
    expect(asked).toEqual(["Bearer t"]);
  });

  it("says nothing about holders when the read failed, and every place still stands", async () => {
    serve({ ok: false, body: { error: "unreadable" } });
    garden();
    await waitFor(() => expect(asked).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(lines()).toEqual([]);
    expect(document.querySelectorAll(".gd-place")).toHaveLength(GARDEN_PLACE_KEYS.length);
    expect(screen.queryByText(/Nobody holds/)).toBeNull();
  });
});

describe("holdersFrom", () => {
  it("keeps the places whose answer is a list of roles, and nothing it cannot read", () => {
    expect(holdersFrom({ places: { store: HELD, hall: { roles: "x" }, gate: null } })).toEqual({ store: HELD });
    for (const odd of [null, {}, { places: null }, [], "no"]) expect(holdersFrom(odd)).toBeNull();
  });
});
