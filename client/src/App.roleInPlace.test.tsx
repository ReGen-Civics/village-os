// @vitest-environment jsdom
/**
 * A role card opened on /roles shows its own address and stays the roles page (client/src/lib/roleInPlace.ts; Rye,
 * 11 Dec 2026). App.tsx's Router reads that one address as /roles: the page is not drawn again, the role's own page is
 * not drawn in its place, and the reader is not sent to the top. A link to the same address still opens the role's
 * own page.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const counts = vi.hoisted(() => ({ rolesMounts: 0 }));

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("./components/EntranceGate", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("./pages/Roles", () => ({
  default: function RolesPage() {
    useEffect(() => {
      counts.rolesMounts++;
    }, []);
    return <p data-testid="roles-page">roles</p>;
  },
}));
vi.mock("./pages/RoleShare", () => ({ default: () => <p data-testid="role-page">one role</p> }));

import { Router } from "./App";

let scrollTo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  counts.rolesMounts = 0;
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } })));
  scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  window.roleInPlace = undefined;
  window.history.replaceState(null, "", "/roles");
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  vi.unstubAllGlobals();
  window.roleInPlace = undefined;
});

describe("the router under a role card opened on /roles", () => {
  it("keeps the roles page drawn once, at the reader's place, while the address is the role's own page", async () => {
    render(<Router />);
    await screen.findByTestId("roles-page");
    const scrolled = scrollTo.mock.calls.length;
    act(() => {
      window.roleInPlace = "/roles/test-role";
      window.history.replaceState(null, "", "/roles/test-role");
    });
    expect(screen.getByTestId("roles-page")).toBeTruthy();
    expect(screen.queryByTestId("role-page")).toBeNull();
    act(() => {
      window.roleInPlace = undefined;
      window.history.replaceState(null, "", "/roles");
    });
    expect(screen.getByTestId("roles-page")).toBeTruthy();
    expect(counts.rolesMounts).toBe(1);
    expect(scrollTo.mock.calls.length).toBe(scrolled);
  });

  it("draws the role's own page for the same address when no card on /roles put it there", async () => {
    window.history.replaceState(null, "", "/roles/test-role");
    render(<Router />);
    expect(await screen.findByTestId("role-page")).toBeTruthy();
    expect(screen.queryByTestId("roles-page")).toBeNull();
  });
});
