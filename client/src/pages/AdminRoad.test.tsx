// @vitest-environment jsdom
/**
 * A LINK TO ONE STONE OF THE ROAD KEEPS THE STONE THROUGH A SIGN-IN (23 Dec 2026). Signed out, a person goes on to the
 * stone's own address, where Admin asks them to sign in and then draws it. Only somebody signed in without Admin goes to
 * the launch page made for everybody.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { Route, Switch } from "wouter";

const who = vi.hoisted(() => ({ auth: { user: null as null | Record<string, unknown>, loading: false } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => who.auth, useOptionalAuth: () => who.auth }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: unknown }) => <>{children as never}</> }));

import AdminRoad from "./AdminRoad";

const here = () => `${window.location.pathname}${window.location.search}`;
async function lands(user: null | Record<string, unknown>, address: string) {
  who.auth = { user, loading: false };
  window.history.replaceState({}, "", address);
  render(<Switch><Route path="/admin/road" component={AdminRoad} /><Route path="/admin/road/:stone" component={AdminRoad} /></Switch>);
  await waitFor(() => expect(here()).not.toBe(address));
  const at = here();
  cleanup();
  return at;
}

afterEach(cleanup);

describe("/admin/road/<stone>", () => {
  it("signed out: on to the stone, as an admin goes", async () => {
    const admin = await lands({ id: 1, role: "admin" }, "/admin/road/money?item=issuance-cap");
    expect(admin).toBe("/admin?place=ceiba&view=money&item=issuance-cap");
    expect(await lands(null, "/admin/road/money?item=issuance-cap")).toBe(admin);
  });

  it("signed in without Admin: the launch page", async () => {
    expect(await lands({ id: 2, role: "member" }, "/admin/road/money")).toMatch(/^\/journey-to-launch/);
  });

  it("held through a power, it is the stone too", async () => {
    expect(await lands({ id: 3, role: "member", adminAccess: true }, "/admin/road/money")).toBe("/admin?place=ceiba&view=money");
  });
});
