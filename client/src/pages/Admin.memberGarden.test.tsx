// @vitest-environment jsdom
/**
 * THE GARDEN FOR A MEMBER WITHOUT AN ADMIN SIGN-IN (Rye, 28 Nov 2026), held by person on `Admin()`.
 *
 *   "visually they can see the entire village, but maybe it'll only be lit up or have the lantern on if they're able to
 *    access that function ... the gate will still be there, but the gate light won't be on and they won't be able to
 *    click on it"; and of a person with no power: "They can see it as they can still do #6 and request to hold parts
 *    of it."
 *
 * A person on /admin with the village's garden on who holds a place's power (or is one of the welcoming role's people)
 * sees every place, the ones open to them as doors and every other one closed with "Ask to hold this". A member with no
 * power, and an agent account, have no garden (Rye, 28 Nov 2026, relayed). Their garden asks one thing of the server,
 * their own answer, and no admin route. With the garden off, or for a person below the member rung, /admin is today's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
let person: Record<string, unknown> | null = { id: 41, name: "Mara Vale", role: "member" };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: person, loading: false }),
  useOptionalAuth: () => ({ user: person, loading: false }),
}));
vi.mock("@/components/admin/AdminGate", () => ({ default: () => <div data-testid="gate" /> }));

import Admin from "./Admin";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";

const asked: string[] = [];
function serve(answer: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const u = String(url);
      asked.push(u);
      if (u.endsWith("/api/me/garden")) return { ok: true, status: 200, json: async () => answer };
      return { ok: true, status: 200, json: async () => ({}) };
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  person = { id: 41, name: "Mara Vale", role: "member" };
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
  window.history.replaceState({}, "", "/admin");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const placeEl = (key: string) => document.querySelector<HTMLElement>(`[data-place="${key}"]`);

describe("Admin(): a member without an admin sign-in, the garden on", () => {
  it("a treasurer sees every place, the Store and the Gate open as doors to their own pages, the rest closed", async () => {
    serve({ on: true, member: true, places: ["gate", "store"], doors: { gate: "/profile", store: "/governance/treasury#desks" } });
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-member-garden]")).toBeTruthy());
    expect(document.querySelectorAll("[data-place]").length).toBe(GARDEN_PLACE_KEYS.length);
    expect(placeEl("store")?.getAttribute("href")).toBe("/governance/treasury#desks");
    expect(placeEl("gate")?.getAttribute("href")).toBe("/profile");
    for (const closed of ["hall", "library", "greenhouse", "tower", "spring", "stage", "fire"]) {
      const el = placeEl(closed)!;
      expect(el.getAttribute("href"), closed).toBeNull();
      expect(el.className, closed).toContain("gd-closed");
    }
    expect(screen.getAllByRole("button", { name: /Ask to hold this/ }).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("gate")).toBeNull();
  });

  it("a member with no power has no garden: /admin is today's sign-in", async () => {
    serve({ on: true, member: true, places: [], doors: {} });
    render(<Admin />);
    expect(await screen.findByTestId("gate")).toBeTruthy();
    expect(document.querySelector("[data-member-garden]")).toBeNull();
  });

  it("an agent account (told it is not on the member rung) has no garden", async () => {
    serve({ on: true, member: false, places: [], doors: {} });
    render(<Admin />);
    expect(await screen.findByTestId("gate")).toBeTruthy();
    expect(document.querySelector("[data-member-garden]")).toBeNull();
  });

  it("one of the welcoming role's people sees the Gate open, and every other place closed", async () => {
    serve({ on: true, member: true, places: ["gate"], doors: { gate: "/admin?place=gate&view=coming-in" } });
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-member-garden]")).toBeTruthy());
    expect(document.querySelectorAll(".gd-closed").length).toBe(GARDEN_PLACE_KEYS.length - 1);
    expect(placeEl("gate")?.closest("a")?.getAttribute("href") ?? placeEl("gate")?.getAttribute("href")).toBe("/admin?place=gate&view=coming-in");
  });

  it("at the Gate's own address, the Gate's Coming in is drawn for them, and a place that is not theirs is not", async () => {
    serve({ on: true, member: true, places: ["gate"], doors: { gate: "/admin?place=gate&view=coming-in" } });
    window.history.replaceState({}, "", "/admin?place=gate&view=coming-in");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector('[data-member-place="gate"]')).toBeTruthy());
    cleanup();
    window.history.replaceState({}, "", "/admin?place=store&view=now");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-member-garden]")).toBeTruthy());
    expect(document.querySelector("[data-member-place]")).toBeNull();
  });

  it("P3-2: the Gate's other views (One application, from a row's Open) draw for them too, never the grounds", async () => {
    serve({ on: true, member: true, places: ["gate"], doors: { gate: "/admin?place=gate&view=coming-in" } });
    window.history.replaceState({}, "", "/admin?place=gate&view=application&id=a1");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector('[data-member-place="gate"]')).toBeTruthy());
    expect(document.querySelector("[data-member-garden] .gd-grounds")).toBeNull();
  });

  it("asks the server only its own answer: no admin route is read for a member's garden", async () => {
    serve({ on: true, member: true, places: ["store"], doors: { store: "/governance/treasury#desks" } });
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-member-garden]")).toBeTruthy());
    expect(asked.filter((u) => /\/api\/admin\b/.test(u))).toEqual([]);
    expect(asked.some((u) => u.endsWith("/api/me/garden"))).toBe(true);
  });

  it("the admin sign-in is one press from the band", async () => {
    serve({ on: true, member: true, places: ["gate"], doors: { gate: "/admin?place=gate&view=coming-in" } });
    render(<Admin />);
    (await screen.findByRole("button", { name: "Admin sign-in" })).click();
    expect(await screen.findByTestId("gate")).toBeTruthy();
  });
});

describe("Admin(): otherwise /admin is today's", () => {
  it("with the garden off, a member gets today's page", async () => {
    serve({ on: false, member: true, places: [], doors: {} });
    render(<Admin />);
    expect(await screen.findByTestId("gate")).toBeTruthy();
    expect(document.querySelector("[data-member-garden]")).toBeNull();
  });

  it("below the member rung, today's page", async () => {
    serve({ on: true, member: false, places: [], doors: {} });
    render(<Admin />);
    expect(await screen.findByTestId("gate")).toBeTruthy();
  });

  it("a person with admin access never asks: they go to the sign-in as today", async () => {
    person = { id: 1, name: "Rosa", role: "admin" };
    serve({ on: true, member: true, places: [], doors: {} });
    render(<Admin />);
    expect(await screen.findByTestId("gate")).toBeTruthy();
    expect(asked.some((u) => u.endsWith("/api/me/garden"))).toBe(false);
  });
});
