// @vitest-environment jsdom
/**
 * A GARDENED PAGE, BY PERSON (every page in shared/gardenOutsidePages.ts ends with shared/gardenOutsideGate.ts).
 *
 * `/admin/review`, `/admin/role-progress` and `/admin/proposals` are opened today by people who are not admins (a
 * steward, a circle's lead). For each of them, for a guest and for the signed-out browser, the gardened page is the
 * page itself: the garden's door is never asked for and nothing is fetched. For a person who may open Admin, the
 * door decides: the page itself while the device knows the dial is off or this person chose the old admin, the
 * place otherwise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GARDEN_DIAL_KEPT, oldAdminKey } from "@/components/admin/gardenMount/useGardenDial";

const auth = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({
  useOptionalAuth: () => ({ user: auth.user, loading: false }),
  useAuth: () => ({ user: auth.user, loading: false }),
}));
const placeLoaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/admin/gardenOutside/OutsidePlace", () => {
  placeLoaded.count += 1;
  return { default: () => <p data-testid="page">in the garden</p> };
});
// A page gated exactly as every gardened page is (gateFixture.tsx, written from shared/gardenOutsideGate.ts).
import Gardened from "./gateFixture";
import { triesGarden } from "@/components/admin/gardenOutside/OutsideDoor";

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

describe("a gardened page", () => {
  for (const who of ["a steward", "a circle's lead", "a guest"] as const) {
    it(`is the page itself for ${who}, with the dial on, and asks for nothing`, async () => {
      localStorage.setItem(GARDEN_DIAL_KEPT, "1");
      auth.user = PEOPLE[who];
      render(<Gardened />);
      expect((await screen.findByTestId("page")).textContent).toBe("today");
      expect(fetch).not.toHaveBeenCalled();
      expect(placeLoaded.count).toBe(0);
    });
  }

  it("is the page itself for the signed-out browser", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    render(<Gardened />);
    expect((await screen.findByTestId("page")).textContent).toBe("today");
    expect(placeLoaded.count).toBe(0);
  });

  it("is the page itself for an admin whose device knows the dial is off, and for one who chose the old admin", async () => {
    auth.user = PEOPLE.admin;
    localStorage.setItem(GARDEN_DIAL_KEPT, "0");
    render(<Gardened />);
    expect((await screen.findByTestId("page")).textContent).toBe("today");
    cleanup();
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    localStorage.setItem(oldAdminKey("1"), "1");
    render(<Gardened />);
    expect((await screen.findByTestId("page")).textContent).toBe("today");
    expect(fetch).not.toHaveBeenCalled();
    expect(placeLoaded.count).toBe(0);
  });

  it("asks the door for each person who may open Admin, and only them", () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    expect(triesGarden("1")).toBe(true);
    localStorage.setItem(oldAdminKey("1"), "1");
    expect(triesGarden("1")).toBe(false);
    // One person's choice is theirs alone on a shared device.
    expect(triesGarden("2")).toBe(true);
    localStorage.removeItem(GARDEN_DIAL_KEPT);
    expect(triesGarden("2")).toBe(true);
    localStorage.setItem(GARDEN_DIAL_KEPT, "0");
    expect(triesGarden("2")).toBe(false);
  });

  for (const who of ["admin", "founder", "a power group with admin access"] as const) {
    it(`opens the place for ${who} with the dial on`, async () => {
      localStorage.setItem(GARDEN_DIAL_KEPT, "1");
      auth.user = PEOPLE[who];
      render(<Gardened />);
      expect((await screen.findByTestId("page")).textContent).toBe("in the garden");
    });
  }
});
