// @vitest-environment jsdom
/**
 * NO LINE OVER NOTHING ON A ROLE'S OWN PAGE (23 Dec 2026). Below the card each part of the role's record opens with a
 * line across the page, and a reader with no history to see and no needs tagged saw the lines alone. Held here: for a
 * visitor, a member and an admin, while the parts are still being read and once they have answered, a line stands only
 * over words or a control; and the parts that do speak keep theirs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";

const who = vi.hoisted(() => ({ user: null as null | Record<string, unknown>, vendorOn: false }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: who.user, token: null, loading: false }), useIsAdmin: () => who.user?.role === "admin" }));
vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<typeof import("@/lib/gameApi")>()), authToken: vi.fn(() => (who.user ? "token" : null)) }));
vi.mock("@/modules/ModuleProvider", async (orig) => ({ ...(await orig<typeof import("@/modules/ModuleProvider")>()), useModuleOn: (id: string) => id === "saberra" && who.vendorOn }));

import SeatVendorFacts from "@/components/power/SeatVendorFacts";
import RoleShare from "./RoleShare";

const MEMBER = { id: "u1", name: "Test Person", role: "member" };
const ADMIN = { id: "u2", name: "Test Admin", role: "admin", adminAccess: true };
const NEED = { id: "t1", needKey: "food", needLabel: "Food", weight: "primary", needActive: true };
/** What each read of the record answers: a body, a refusal (null), or nothing yet ("wait"). */
let answers: Record<"history" | "needs" | "tensions" | "scope", unknown>;

beforeEach(() => {
  who.user = null;
  who.vendorOn = false;
  answers = { history: null, needs: null, tensions: null, scope: null };
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: unknown) => {
      const u = String(url);
      const reply = (body: unknown, status = 200) => Promise.resolve({ ok: status < 300, status, json: async () => body });
      const part = (a: unknown) => (a === "wait" ? new Promise(() => undefined) : a === null ? reply({}, 403) : reply(a));
      if (u === "/api/org") return reply({ people: { visible: true, membersOnly: false, signedIn: !!who.user }, circles: [{ id: "c1", name: "Anchor Circle", isAnchor: true }], roles: [{ id: "garden", name: "Garden Steward", aim: "Grow food.", circleId: "c1", state: "open", archetypes: [], card: {} }] });
      if (u === "/api/org/founding-team") return reply({ on: false, roleIds: [], sections: {}, villagePay: null, showPayRanges: false });
      if (u.endsWith("/history")) return part(answers.history);
      if (u === "/api/needs/scope") return part(answers.scope);
      if (u.endsWith("/needs")) return part(answers.needs);
      if (u.includes("tension")) return part(answers.tensions);
      return reply({}, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function record(): Promise<HTMLElement> {
  window.history.replaceState(null, "", "/roles/garden-steward");
  render(
    <Router>
      <RoleShare />
    </Router>,
  );
  const el = await waitFor(() => document.querySelector<HTMLElement>("[data-role-page-record]") ?? Promise.reject(new Error("no record yet")), { timeout: 10_000 });
  await new Promise((r) => setTimeout(r, 40)); // every part has answered, or will not
  return el;
}

/** The lines drawn with nothing under them. An empty part the stylesheet takes away (`empty:hidden`) draws none. */
const bare = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>(".border-t")).filter((l) => !l.textContent?.trim() && !l.querySelector("button, a, input, select") && !(l.childNodes.length === 0 && l.classList.contains("empty:hidden")));
/** The lines a reader sees. */
const drawn = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>(".border-t")).filter((l) => l.childNodes.length > 0);

describe("the role's record, below its card", () => {
  it("a visitor: a line over the one part that speaks to them, and no other", async () => {
    const el = await record();
    expect(bare(el)).toEqual([]);
    expect(drawn(el).map((l) => l.textContent)).toEqual(["Sign in to see who has held this role before."]);
  });

  it.each([
    ["refused", null, null],
    ["still being read", null, "wait"],
    ["with nothing tagged", null, { needs: [] }],
    ["with only a need the village has let go", null, { needs: [{ ...NEED, needActive: false }] }],
  ])("a member, the needs %s: no line", async (_name, history, needs) => {
    who.user = MEMBER;
    answers = { ...answers, history, needs };
    const el = await record();
    expect(bare(el)).toEqual([]);
    expect(drawn(el)).toHaveLength(0);
  });

  it("a member with a history, a need and a tension to raise: each keeps its line", async () => {
    who.user = MEMBER;
    answers = { ...answers, history: [], needs: { needs: [NEED] }, tensions: { mayRaise: true } };
    const el = await record();
    expect(bare(el)).toEqual([]);
    expect(drawn(el)).toHaveLength(3);
    expect(screen.getByText("Food")).toBeTruthy();
  });

  it("an admin: the needs keep their line, for the picker under it", async () => {
    who.user = ADMIN;
    answers = { ...answers, needs: { needs: [] }, scope: { scope: [{ needKey: "food", label: "Food", active: true }] } };
    const el = await record();
    expect(bare(el)).toEqual([]);
    expect(drawn(el)).toHaveLength(1);
    expect(drawn(el)[0].querySelector("button, input, select")).toBeTruthy();
  });

  it.each([["is still being read", "wait"], ["could not be read", null]])("an admin while the picker's own list %s: no line", async (_name, scope) => {
    who.user = ADMIN;
    answers = { ...answers, needs: { needs: [] }, scope };
    const el = await record();
    expect(bare(el)).toEqual([]);
    expect(drawn(el)).toHaveLength(0);
  });
});

describe("what a connected service holds", () => {
  it("draws nothing at all for a record with no field to read, so the line above it goes too", async () => {
    who.vendorOn = true;
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ facts: [{ vendorRecordId: "r1", fields: { Circle: "", "Last Audit Date": "2026-01-01" }, sourceUrl: null, updatedAt: 0 }] }) })));
    const { container } = render(<SeatVendorFacts entityKind="org_role" entityId="garden" serviceName="The service" />);
    fireEvent.click(screen.getByRole("button"));
    await new Promise((r) => setTimeout(r, 40)); // past the wait, when it draws nothing either
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(container.childNodes).toHaveLength(0);
  });
});
