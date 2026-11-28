// @vitest-environment jsdom
/**
 * AN OUTSIDE PAGE, BY PERSON (client/src/lib/inGarden.tsx).
 *
 * `/admin/review`, `/admin/role-progress` and `/admin/proposals` are opened today by people who are not admins (a
 * steward, a circle's lead). For each of them, for a signed-out reader, for a person who chose the old admin and on
 * a device that never saw the dial on, the wrapped page is the page itself: the garden's chunk is never asked for
 * and nothing is fetched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GARDEN_DIAL_KEPT } from "@/components/admin/gardenMount/useGardenDial";

const auth = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: auth.user, loading: false }) }));
const frameLoaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/admin/gardenOutside/OutsidePlace", () => {
  frameLoaded.count += 1;
  return { default: () => <p data-testid="page">in the garden</p> };
});

import { inGarden } from "./inGarden";
import { KEPT_DIAL, KEPT_OLD_ADMIN, triesGarden } from "@/components/admin/gardenOutside/OutsideDoor";
import { hasAdminAccess } from "@/lib/adminAccess";

/** The two questions together, as a person meets them: may they open Admin, then the door's own. */
const tries = (user: Parameters<typeof hasAdminAccess>[0]) => hasAdminAccess(user) && triesGarden();

function Page({ word }: { word: string }) {
  return <p data-testid="page">{word}</p>;
}
const Wrapped = inGarden(Page);

const PEOPLE = {
  admin: { id: 1, role: "admin" },
  founder: { id: 2, role: "founder" },
  "a power group with admin access": { id: 3, role: "member", adminAccess: true },
  "a steward": { id: 4, role: "member", adminAccess: false },
  "a circle's lead": { id: 5, role: "member" },
  "a guest": { id: 6, role: "guest" },
} as const;

beforeEach(() => {
  localStorage.clear();
  auth.user = null;
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("nothing may be fetched"); }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("inGarden", () => {
  it("keeps the dial where the garden's own reader keeps it", () => {
    expect(KEPT_DIAL).toBe(GARDEN_DIAL_KEPT);
    expect(KEPT_OLD_ADMIN).toBe("admin.gardenOld");
  });

  it("tries the garden only for a person who may open Admin, on a device not told the dial is off", () => {
    localStorage.setItem(KEPT_DIAL, "1");
    expect(tries(PEOPLE.admin)).toBe(true);
    expect(tries(PEOPLE.founder)).toBe(true);
    expect(tries(PEOPLE["a power group with admin access"])).toBe(true);
    expect(tries(PEOPLE["a steward"])).toBe(false);
    expect(tries(PEOPLE["a circle's lead"])).toBe(false);
    expect(tries(PEOPLE["a guest"])).toBe(false);
    expect(tries(null)).toBe(false);
    localStorage.setItem(KEPT_OLD_ADMIN, "1");
    expect(tries(PEOPLE.admin)).toBe(false);
    localStorage.removeItem(KEPT_OLD_ADMIN);
    localStorage.setItem(KEPT_DIAL, "0");
    expect(tries(PEOPLE.admin)).toBe(false);
    localStorage.removeItem(KEPT_DIAL);
    expect(tries(PEOPLE.admin)).toBe(true);
    expect(tries(PEOPLE["a steward"])).toBe(false);
  });

  for (const who of ["a steward", "a circle's lead", "a guest"] as const) {
    it(`draws the page itself for ${who}, with the dial on, and asks for nothing`, () => {
      localStorage.setItem(KEPT_DIAL, "1");
      auth.user = PEOPLE[who];
      render(<Wrapped word="today" />);
      expect(screen.getByTestId("page").textContent).toBe("today");
      expect(fetch).not.toHaveBeenCalled();
    });
  }

  it("draws the page itself for the signed-out reader", () => {
    localStorage.setItem(KEPT_DIAL, "1");
    render(<Wrapped word="today" />);
    expect(screen.getByTestId("page").textContent).toBe("today");
  });

  it("draws the page itself for an admin while the dial is off, and for one who chose the old admin", async () => {
    auth.user = PEOPLE.admin;
    localStorage.setItem(KEPT_DIAL, "0");
    render(<Wrapped word="today" />);
    expect((await screen.findByTestId("page")).textContent).toBe("today");
    cleanup();
    localStorage.setItem(KEPT_DIAL, "1");
    localStorage.setItem(KEPT_OLD_ADMIN, "1");
    render(<Wrapped word="today" />);
    expect((await screen.findByTestId("page")).textContent).toBe("today");
    expect(fetch).not.toHaveBeenCalled();
    expect(frameLoaded.count).toBe(0);
  });

  it("loads the place for an admin with the dial on", async () => {
    localStorage.setItem(KEPT_DIAL, "1");
    auth.user = PEOPLE.admin;
    render(<Wrapped word="today" />);
    expect((await screen.findByTestId("page")).textContent).toBe("in the garden");
    expect(frameLoaded.count).toBe(1);
  });
});
