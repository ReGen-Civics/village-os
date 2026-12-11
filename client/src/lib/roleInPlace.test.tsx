// @vitest-environment jsdom
/**
 * A role card opened on /roles shows its own address and keeps the page (client/src/lib/roleInPlace.ts), and each
 * founding card copies that address (Rye, 11 Dec 2026: "yes add copy link").
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FoundingTeam, { type FoundingRole } from "@/components/roleCard/FoundingTeam";
import ScrollToTop from "@/components/ScrollToTop";
import { leaveRoleInPlace, showRoleInPlace } from "./roleInPlace";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => () => null }));

const SECTIONS = { idealBackground: [], qualities: [], aiSupport: "", aiCompanion: "", paid: false, payShape: [], payNote: "", payCeiling: null, paySplitNote: "" };
const ROLES: FoundingRole[] = [
  { seat: { id: "a", name: "Role A", state: "open", archetypes: [], card: { track: "volunteer" } }, circleName: "Test Circle", sections: { ...SECTIONS }, path: "/roles/role-a" },
  { seat: { id: "b", name: "Role B", state: "open", archetypes: [], card: { track: "volunteer" } }, circleName: "Test Circle", sections: { ...SECTIONS }, path: "/roles/role-b" },
];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const here = () => `${window.location.pathname}${window.location.search}`;
const openCard = (id: string) => fireEvent.click(document.querySelector(`[data-founding-role="${id}"]`) as HTMLElement);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => json({}, 404)));
  window.history.replaceState(null, "", "/roles");
});
afterEach(() => {
  cleanup();
  leaveRoleInPlace();
  vi.unstubAllGlobals();
});

describe("the address a role card opened on /roles shows", () => {
  it("is the role's own page while it is open, and /roles with its query again once it closes", () => {
    window.history.replaceState(null, "", "/roles?view=sheet");
    showRoleInPlace("/roles/role-a");
    expect(here()).toBe("/roles/role-a");
    expect(window.roleInPlace).toBe("/roles/role-a");
    showRoleInPlace("/roles/role-b");
    expect(here()).toBe("/roles/role-b");
    showRoleInPlace(null);
    expect(here()).toBe("/roles?view=sheet");
    expect(window.roleInPlace).toBeUndefined();
  });

  it("is never touched on another page: the steward page draws the same team", () => {
    window.history.replaceState(null, "", "/steward");
    showRoleInPlace("/roles/role-a");
    expect(here()).toBe("/steward");
    expect(window.roleInPlace).toBeUndefined();
  });

  it("goes back to /roles when the cards go while the reader stays, and stays put after a link away", () => {
    showRoleInPlace("/roles/role-a");
    leaveRoleInPlace();
    expect(here()).toBe("/roles");
    showRoleInPlace("/roles/role-a");
    window.history.pushState(null, "", "/quests");
    leaveRoleInPlace();
    expect(here()).toBe("/quests");
    expect(window.roleInPlace).toBeUndefined();
  });
});

describe("a founding card on /roles", () => {
  it("puts its own address in the bar when it opens, the next one's when another opens, and /roles when it closes", () => {
    render(<FoundingTeam roles={ROLES} />);
    openCard("a");
    expect(here()).toBe("/roles/role-a");
    openCard("b");
    expect(here()).toBe("/roles/role-b");
    openCard("b");
    expect(here()).toBe("/roles");
  });

  it("gives /roles back when the team goes with a card open", () => {
    const { unmount } = render(<FoundingTeam roles={ROLES} />);
    openCard("a");
    unmount();
    expect(here()).toBe("/roles");
    expect(window.roleInPlace).toBeUndefined();
  });

  it("offers Copy link on every card, which copies the role's own page and says so", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<FoundingTeam roles={ROLES} />);
    const copy = await screen.findByRole("button", { name: "Copy link to Role A" });
    expect(await screen.findByRole("button", { name: "Copy link to Role B" })).toBeTruthy();
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(new URL("/roles/role-a", window.location.origin).toString()));
    expect(await screen.findByText("Link to Role A copied.")).toBeTruthy();
    // Copying is not opening: the address bar stays on /roles.
    expect(here()).toBe("/roles");
  });
});

describe("the page under a card opened in place", () => {
  it("keeps its scroll: no jump to the top when the address becomes the role's own page", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(<ScrollToTop />);
    const arrived = scrollTo.mock.calls.length;
    act(() => showRoleInPlace("/roles/role-a"));
    act(() => showRoleInPlace(null));
    expect(scrollTo.mock.calls.length).toBe(arrived);
    // A real move to another page still lands at its top.
    act(() => window.history.pushState(null, "", "/quests"));
    expect(scrollTo.mock.calls.length).toBe(arrived + 1);
    scrollTo.mockRestore();
  });
});
