// @vitest-environment jsdom
/**
 * M4 (go-live design pass): the shortcuts button covered hero words on the
 * founding team's pages on a phone. Those pages keep one act each, so the
 * button stays off them; everywhere else it is still there.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

const who = vi.hoisted(() => ({ user: null as { id: string; name: string } | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => who }));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ modules: [] }) }));
vi.mock("@/lib/brochure", () => ({ useStoryPageShown: () => () => true }));

import MobileFab, { isFoundingRoute } from "./MobileFab";

afterEach(cleanup);

function at(path: string) {
  const { hook } = memoryLocation({ path });
  return render(
    <Router hook={hook}>
      <MobileFab />
    </Router>,
  );
}

describe("the shortcuts button on the founding team's pages", () => {
  it.each(["/roles", "/steward", "/propose-a-role", "/propose-a-role/finance", "/application-status", "/application-status?id=4", "/role-applications/12"])(
    "stays off %s",
    (path) => {
      expect(isFoundingRoute(path)).toBe(true);
      at(path);
      expect(screen.queryByRole("button", { name: /shortcuts/i })).toBeNull();
      expect(screen.queryByRole("button", { name: "Open help" })).toBeNull();
      // The phone's right-hand corner keeps the same quiet (the fix desk, 4 Dec 2026).
      expect(screen.queryByRole("button", { name: "Fixes & features" })).toBeNull();
    },
  );

  it.each(["/", "/quests", "/profile", "/rolesx", "/resident"])("CONTROL: is still offered on %s", (path) => {
    expect(isFoundingRoute(path)).toBe(false);
    at(path);
    expect(screen.getByRole("button", { name: "Open help" })).toBeTruthy();
    // Fixes & features is a row of the corner's menu since 7 Dec 2026.
    expect(screen.getByRole("menuitem", { name: /Fixes & features/, hidden: true })).toBeTruthy();
  });
});

describe("the corner at a camp's door (30 Dec 2026)", () => {
  afterEach(() => {
    who.user = null;
  });
  const help = (path: string) => {
    cleanup();
    at(path);
    return screen.queryByRole("button", { name: "Open help" });
  };

  it("stays off the door for a guest with no account, and is there for a member and on every other page", () => {
    expect(help("/camp")).toBeNull();
    for (const path of ["/", "/camp/admin", "/campaigns"]) expect(help(path), path).toBeTruthy();
    who.user = { id: "u1", name: "Mara Stone" };
    for (const path of ["/camp", "/"]) expect(help(path), `${path}, signed in`).toBeTruthy();
  });
});
