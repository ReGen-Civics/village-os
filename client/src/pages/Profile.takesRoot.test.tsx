// @vitest-environment jsdom
/**
 * A ROLE LANDS ON THE PAGE IT STARTED ON (RT-7, 23 Dec 2026).
 *
 * A new holder aligns with the last agreement on their own profile, and the role starts with it. The headline read
 * itself again and said "Your role has taken root", and everything under it still said what it had read on arrival: "No
 * roles held yet", no count on the Roles tab, and no first fourteen days, so the gold button led nowhere until a reload.
 *
 * The page here is the real one, with the readers that decide whether the role is there. Children with a subject of
 * their own are stubbed the way Profile.myWork.test.tsx stubs them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";
import { visitorFacts, yourPathAll, type PathFacts as PathFactsIn } from "@shared/yourPath";
import { GAME_CONFIG } from "@shared/gameConfig";
import { PATH_LADDERS } from "@shared/pathLadders";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Wren Calder", handle: "wren", paths: ["steward"], membershipGranted: true }, token: "a-token", loading: false }),
  useIsAdmin: () => false,
}));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  authToken: () => "a-token",
  gameFetch: (url: string) => served(String(url)),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [] }),
  useModule: (id: string) => ({ id, lifecycle: "public" }),
  useModuleOn: () => false,
  moduleIsOn: () => false,
}));
vi.mock("@/components/profileDash/MyRoleCards", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), default: () => null }));
vi.mock("@/components/ProfileHero", () => ({ default: ({ stats }: { stats: ReactNode }) => <div data-plate="">{stats}</div> }));
vi.mock("@/components/ProfileJourney", () => ({ default: () => null }));
vi.mock("@/components/NeedCard", () => ({ default: () => null }));
vi.mock("@/components/profile/PowersMap", () => ({ default: () => null }));
vi.mock("@/components/profile/SurfacedBanner", () => ({ default: () => null }));
vi.mock("@/components/profile/NightMotes", () => ({ default: () => null }));
vi.mock("@/components/NotifyPrefsPanel", () => ({ default: () => null }));
vi.mock("@/components/YourAgentPanel", () => ({ default: () => null }));
vi.mock("@/components/ProfileSheet", () => ({ default: () => null }));
vi.mock("@/components/OnchainCard", () => ({ default: () => null }));
vi.mock("@/components/WalletCard", () => ({ default: () => null }));
vi.mock("@/components/pay/PayDoor", () => ({ default: () => null }));
vi.mock("@/components/profile/StandingRow", () => ({ default: () => null }));
vi.mock("@/components/profile/InvitePanel", () => ({ default: () => null }));
vi.mock("@/components/profile/TheVessel", () => ({ default: () => null }));
vi.mock("@/components/profile/MoonDock", () => ({ default: () => null, useVillageMoon: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import Profile from "./Profile";
import { TOKEN_KEY } from "@/lib/gameApi";
import { announceProfileChange } from "@/lib/profileRefresh";

const NOW = new Date("2026-12-23T18:00:00Z");
const DAY = "2026-12-23";
/** Whether the last agreement is aligned with; and the reads that hang or fail while a case says so. */
const village = { seated: false, down: false, held: null as Promise<void> | null };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function path() {
  const facts: PathFactsIn = {
    ...visitorFacts(NOW, "UTC"),
    person: { kind: "account", role: "user", founderPowerStands: false, proposals: [] },
    applications: village.seated ? [] : [{ id: "a1", roles: ["Water Keeper"], status: "adopted", steps: [{ step: "confidentiality", href: "/aligned" }], firstDay: null }],
    seatings: village.seated ? [{ roleId: "r1", role: "Water Keeper", startedOn: DAY, termEndsOn: "2027-01-07", warningOpen: false, lapsed: false, renewing: false }] : [],
    onboarding: village.seated ? { title: "Our first 14 days", dueOn: "2027-01-05", next: { title: "Meet the pump house", dueOn: "2026-12-25", day: 3 } } : null,
  };
  const all = yourPathAll(facts);
  return { ...all[0], today: DAY, also: all.slice(1), dates: {} };
}

const stageOf = (id: string) => GAME_CONFIG.stages.findIndex((s) => s.id === id);

function answer(url: string): Response {
  if (url.startsWith("/api/game/config")) return json({ stages: GAME_CONFIG.stages, paths: GAME_CONFIG.paths, ladder: { title: "Path of Growth" } });
  if (url.startsWith("/api/game/me"))
    return json({
      stage: { id: "guest", name: "Guest" }, stageIndex: 1, stages: [], quests: [], journeys: {}, membership: true, trainingComplete: false, consentedQuests: 0,
      gratitude: { balance: 0, decimals: 0, budget: { total: 0, spent: 0, remaining: 0, cycleId: "c", cap: 0, fullSends: 0 } },
      nextAction: null, lastAdvance: null, path: path(),
    });
  if (url.startsWith("/api/game/progression"))
    return json({ stageIndex: stageOf(village.seated ? "role-holder" : "member"), consentedQuests: 0, capabilityCatalogue: [], roles: [], signing: null });
  if (url.startsWith("/api/season-plans/mine"))
    return json({ season: null, window: null, plan: null, filed: null, applications: [], questsThisMoon: { done: 0 }, mayApply: false, heldSeats: village.seated ? [{ id: "r1", name: "Water Keeper", termEndsOn: "2027-01-07", lapsed: false }] : [] });
  if (url.startsWith("/api/paths/ladders")) {
    const rungs = PATH_LADDERS.steward.rungs.map((r, i) => ({ ...r, lit: village.seated && i < 2, fell: false, note: null, moon: null, ...(village.seated && i < 2 ? { on: DAY } : {}) }));
    return json({
      ladders: [{ pathId: "steward", rungs, position: village.seated ? 2 : 0, empty: village.seated ? null : PATH_LADDERS.steward.empty }],
      paths: { steward: { seats: village.seated ? [{ id: "s1", roleName: "Water Keeper", live: true, representsCircle: false, startedMoon: null, endedMoon: null, endedReason: null, startedOn: DAY, endsOn: "2027-01-07", endedOn: null }] : [] } },
    });
  }
  if (url.startsWith("/api/onboarding/me"))
    return json({
      paths: village.seated
        ? [{
            id: "p1", roleName: "Water Keeper", title: "Our first 14 days", openedOn: DAY, dueOn: "2027-01-05", day: 1, buddyName: "Fern", mine: true, openCount: 1, checkinsDue: [], checkins: [], mayFile: false,
            items: [{ key: "pump", title: "Meet the pump house", phase: "Week one", phaseFrom: 1, phaseTo: 7, dueDay: 3, doneAt: null, doneWhen: "You have the key", owner: "holder", mayTick: true }],
          }]
        : [],
    });
  if (url.startsWith("/api/profile/prefs")) return json({ sawSections: {} });
  return json({});
}

/** What the server says: now, or once a case lets the roles held go. */
async function served(url: string): Promise<Response> {
  if (village.down) return json({ error: "down" }, 500);
  if (village.held && url.startsWith("/api/season-plans/mine")) {
    const now = answer(url);
    await village.held;
    return now;
  }
  return answer(url);
}

beforeEach(() => {
  // The page's own address: the path's button is a link on this page only while the reader stands on it.
  window.history.replaceState(null, "", "/profile");
  localStorage.setItem(TOKEN_KEY, "a-token");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", vi.fn((url: unknown) => served(String(url))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  Object.assign(village, { seated: false, down: false, held: null });
});

const ROOTED = "Your role has taken root.";
const count = () => screen.getByRole("tab", { name: /^Roles/ }).textContent;

/** The profile open on the Road, as it stands before the last agreement. */
async function onTheRoad() {
  render(<Router><Profile /></Router>);
  fireEvent.click(await screen.findByRole("tab", { name: "Road" }));
  await screen.findByText(/No roles held yet/);
  await waitFor(() => expect(document.querySelector("[data-stage-now]")?.getAttribute("data-stage-now")).toBe("member"));
}

/** The last agreement is aligned with, and the role starts. */
const align = () => {
  village.seated = true;
  act(() => announceProfileChange());
};

describe("the moment a role starts, on the holder's own profile", () => {
  it("brings the role to the page that is open: the count, the seat, the stage and the fourteen days", async () => {
    await onTheRoad();
    expect(count()).toBe("Roles");
    expect(document.getElementById("onboarding")).toBeNull();
    align();

    await screen.findByText(ROOTED);
    // Everything the headline claims is on the same page, and nothing on it says otherwise.
    await waitFor(() => expect(count()).toBe("Roles1"));
    expect(document.querySelector("[data-plate]")?.textContent).toMatch(/1\s*roles? held/i);
    await waitFor(() => expect(screen.getByText("Held since 23 December 2026, until 7 January 2027")).toBeTruthy());
    expect(document.querySelector("[data-stage-now]")?.getAttribute("data-stage-now")).toBe("role-holder");
    expect(screen.queryByText(/No roles held yet/)).toBeNull();
    // What they hold is read before the long list of paths anybody may walk.
    const seat = document.querySelector("[data-seat-days]")!;
    expect(seat.compareDocumentPosition(document.getElementById("sheet-paths")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The gold button has somewhere to go.
    const act = document.querySelector("[data-next-act]") as HTMLAnchorElement;
    expect(act.textContent).toContain("Open our first days");
    await screen.findByText("Day 1 of 14");
    expect(document.querySelector(act.getAttribute("href")!)).not.toBeNull();
  });

  it("says the role has taken root only once the page holds the role too", async () => {
    await onTheRoad();
    let land: () => void = () => undefined;
    village.held = new Promise<void>((done) => { land = done; });
    align();
    // The path already knows: its button has moved on, and the roles held are still being read.
    await waitFor(() => expect(document.querySelector("[data-next-act]")?.textContent).toContain("Open our first days"));
    expect(screen.queryByText(ROOTED)).toBeNull();
    land();
    await screen.findByText(ROOTED);
    expect(count()).toBe("Roles1");
  });

  it("keeps what is on the page when a second read fails", async () => {
    await onTheRoad();
    align();
    await screen.findByText("Day 1 of 14");
    await screen.findByText(/Held since 23 December 2026/);
    village.down = true;
    act(() => announceProfileChange());
    await new Promise((done) => setTimeout(done, 30));
    expect(screen.getByText("Day 1 of 14")).toBeTruthy();
    expect(screen.getByText(/Held since 23 December 2026/)).toBeTruthy();
    expect(count()).toBe("Roles1");
    expect(document.querySelector("[data-stage-now]")?.getAttribute("data-stage-now")).toBe("role-holder");
    expect(screen.queryByText(/onboarding path did not load/)).toBeNull();
  });
});
