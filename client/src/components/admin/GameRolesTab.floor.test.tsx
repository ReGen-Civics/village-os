// @vitest-environment jsdom
/**
 * Power groups shows who holds a group below its stage floor (shared/stageFloor.ts, read through the roster). A read:
 * the holder's chip says so, its title says why, and no act is added or changed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "admin-1" } }) }));
vi.mock("@/lib/gameApi", async (original) => ({
  ...(await original<typeof import("@/lib/gameApi")>()),
  useGameConfig: () => ({ stages: [{ id: "guest", name: "Guest" }, { id: "member", name: "Member" }] }),
}));

import GameRolesTab from "./GameRolesTab";

const ROLES = [
  {
    id: "treasury", name: "Treasury", minStage: "member", capabilities: ["cash.pay"],
    holders: [{ userId: "low", name: "Low" }, { userId: "seated", name: "Seat" }, { userId: "even", name: "Even" }],
  },
];
const PLAYERS = [
  { id: "low", name: "Low Rung", stageComputed: "guest", belowFloor: [{ roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "guest", viaOrgRoleId: null }] },
  { id: "seated", name: "Seat Holder", stageComputed: "guest", belowFloor: [{ roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "guest", viaOrgRoleId: "seat-keeper" }] },
  { id: "even", name: "Even Rung", stageComputed: "member", belowFloor: [] },
];

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).endsWith("/roles")) return new Response(JSON.stringify(ROLES), { status: 200 });
      if (String(url).includes("/admin/players")) return new Response(JSON.stringify(PLAYERS), { status: 200 });
      return new Response(JSON.stringify({ powers: [], roles: [] }), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Power groups: the stage floor, as a read", () => {
  it("marks a holder below the floor, directly or through a seat, and says why", async () => {
    const { container } = render(<GameRolesTab password="tok" />);
    await waitFor(() => expect(container.querySelectorAll("[data-below-floor]")).toHaveLength(2));
    const chips = Array.from(container.querySelectorAll("[data-below-floor]")) as HTMLElement[];
    expect(chips[0].textContent).toContain("Low Rung");
    expect(chips[0].textContent).toContain("below the floor");
    expect(chips[0].title).toBe("At Guest, below this group's Member floor. Nothing changes by itself: a person decides.");
    expect(chips[1].title).toContain("holding it through an org chart role");
  });

  it("control: a holder at the floor is drawn as before", async () => {
    const { container, findAllByText } = render(<GameRolesTab password="tok" />);
    // The name is on the holder's chip and in "what each person can do"; neither is marked.
    const even = await findAllByText("Even Rung", { exact: false });
    for (const el of even) expect(el.closest("[data-below-floor]")).toBeNull();
    expect(container.textContent).toContain("Even Rung");
  });
});
