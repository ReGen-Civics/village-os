// @vitest-environment jsdom
/**
 * A PAGE UNDER /admin/ OPENS ONCE (gardenGate.ts): it waits for who is asking, then an admin gets it inside the garden and
 * everybody else gets the page itself. A page anywhere else is drawn at once, as it always was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const who = vi.hoisted(() => ({ auth: { user: null as null | Record<string, unknown>, loading: false } }));
vi.mock("@/lib/memberReads", () => ({ optionalAuth: () => who.auth }));

import { gardenGate } from "./gardenGate";

let drawn = 0;
const Page = gardenGate(() => { drawn += 1; return <p>the page</p>; });
const at = (path: string) => window.history.replaceState({}, "", path);

beforeEach(() => { drawn = 0; who.auth = { user: null, loading: false }; });
afterEach(() => { cleanup(); at("/"); });

describe("a page beside Admin", () => {
  it("under /admin/, is not drawn while the sign-in is on its way, and then opens inside the garden for an admin", () => {
    at("/admin/review?kind=claim");
    who.auth = { user: null, loading: true };
    const { rerender } = render(<Page />);
    expect(drawn).toBe(0);
    who.auth = { user: { role: "admin" }, loading: false };
    rerender(<Page />);
    expect(drawn).toBe(0);
    expect(`${window.location.pathname}${window.location.search}`).toBe(`/admin?tab=outside&page=${encodeURIComponent("/admin/review?kind=claim")}`);
  });

  it("and is the page itself, once, for anybody else", () => {
    at("/admin/role-progress");
    who.auth = { user: null, loading: true };
    const { rerender } = render(<Page />);
    who.auth = { user: { role: "member" }, loading: false };
    rerender(<Page />);
    expect(screen.getByText("the page")).toBeTruthy();
    expect(window.location.pathname).toBe("/admin/role-progress");
  });

  it("CONTROL: a member's page is drawn at once, whoever is still on their way in", () => {
    at("/governance/decisions/42");
    who.auth = { user: null, loading: true };
    render(<Page />);
    expect(screen.getByText("the page")).toBeTruthy();
  });
});
