// @vitest-environment jsdom
/**
 * /fixes, WHAT PEOPLE'S REPORTS CHANGED (docs/FIX_DESK_SPEC.md section 7d): the list in the judge's words, the count in
 * the singular and the plural, the names of only those who chose it, a careful fix's generic line, the empty state with
 * its button to the form, paging, and the sign-in card for a visitor.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const state = vi.hoisted(() => ({
  auth: { user: { id: "m-1", name: "Ora" } as Record<string, unknown> | null, loading: false },
  pages: [] as Array<{ status: number; body: unknown }>,
  urls: [] as string[],
  opened: 0,
}));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: async (url: string) => {
    state.urls.push(url);
    const next = state.pages.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { "Content-Type": "application/json" } });
  },
}));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/components/modules/ModuleGate", () => ({ SignInToSee: ({ name, behind }: { name: string; behind?: string }) => <div data-sign-in-card=""><h1>{name}</h1><p>{behind}</p></div> }));
vi.mock("@/lib/guideFeedback", () => ({ openGuideFeedback: () => void state.opened++ }));

import Fixes from "./Fixes";
import { SHOW_NAME_CHANGED } from "@shared/fixDeskChanges";

const LIVE = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
const fix = (over: Record<string, unknown>) => ({ id: "fb-1", kind: "bug", title: "The map shows its pins again", guarded: false, liveAt: LIVE, people: 1, names: [], ...over });

beforeEach(() => {
  state.auth = { user: { id: "m-1", name: "Ora" }, loading: false };
  state.pages = [];
  state.urls = [];
  state.opened = 0;
});
afterEach(() => cleanup());

describe("the page of fixes", () => {
  it("has a real heading, and lists each fix in the judge's words with its kind and a date in <time>", async () => {
    state.pages.push({ status: 200, body: { items: [fix({}), fix({ id: "fb-2", kind: "idea", title: "A calendar for the moon", people: 2 })], older: null } });
    render(<Fixes />);
    expect(screen.getByRole("heading", { level: 1, name: "What people's reports changed" })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "What people's reports changed" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole("heading", { level: 2, name: "The map shows its pins again" })).toBeInTheDocument();
    expect(within(items[0]).getByText("A fix")).toBeInTheDocument();
    expect(within(items[1]).getByText("A new feature")).toBeInTheDocument();
    const time = items[0].querySelector("time")!;
    expect(time.getAttribute("dateTime")).toBe(LIVE);
    expect(time.textContent).not.toBe("");
    expect(state.urls[0]).toBe("/api/feedback/changes");
  });

  it("says how many people reported it, in the singular and the plural", async () => {
    state.pages.push({ status: 200, body: { items: [fix({ people: 1 }), fix({ id: "fb-2", people: 7 })], older: null } });
    render(<Fixes />);
    expect(await screen.findByText("One person reported this")).toBeInTheDocument();
    expect(screen.getByText("7 people reported this")).toBeInTheDocument();
  });

  it("names only the people who chose it, and counts the rest", async () => {
    state.pages.push({
      status: 200,
      body: {
        items: [fix({ people: 5, names: ["Ana", "Ben"] }), fix({ id: "fb-2", people: 2, names: ["Cy"] }), fix({ id: "fb-3", people: 2, names: ["Dov", "Eli"] })],
        older: null,
      },
    });
    render(<Fixes />);
    expect(await screen.findByText("Reported by Ana, Ben and 3 others")).toBeInTheDocument();
    expect(screen.getByText("Reported by Cy and one other person")).toBeInTheDocument();
    expect(screen.getByText("Reported by Dov and Eli")).toBeInTheDocument();
  });

  it("a fix in a careful area shows the generic line and never a title, even if one were sent", async () => {
    state.pages.push({ status: 200, body: { items: [fix({ guarded: true, title: "Payout ledger double spend" })], older: null } });
    render(<Fixes />);
    expect(await screen.findByRole("heading", { level: 2, name: "A fix in a careful part of the village" })).toBeInTheDocument();
    expect(screen.getByText("It touched money, signing in or members' details, so how it worked stays private.")).toBeInTheDocument();
    expect(screen.queryByText(/Payout/)).toBeNull();
  });

  it("a fix with no words to show reads plainly", async () => {
    state.pages.push({ status: 200, body: { items: [fix({ title: null }), fix({ id: "fb-2", kind: "idea", title: null })], older: null } });
    render(<Fixes />);
    expect(await screen.findByRole("heading", { name: "A fix people asked for" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A feature people asked for" })).toBeInTheDocument();
  });

  it("nothing live yet: a plain, kind line and the button that opens the Fixes & features form", async () => {
    state.pages.push({ status: 200, body: { items: [], older: null } });
    const user = userEvent.setup();
    render(<Fixes />);
    expect(await screen.findByText("Nothing has gone live from people's reports yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tell us about a fix or a feature" }));
    expect(state.opened).toBe(1);
  });

  it("reads older fixes with the cursor and adds them below", async () => {
    state.pages.push({ status: 200, body: { items: [fix({})], older: "1700000000_fb-1" } });
    state.pages.push({ status: 200, body: { items: [fix({ id: "fb-0", title: "An older fix" })], older: null } });
    const user = userEvent.setup();
    render(<Fixes />);
    await user.click(await screen.findByRole("button", { name: "Show older fixes" }));
    expect(await screen.findByText("An older fix")).toBeInTheDocument();
    expect(state.urls[1]).toBe("/api/feedback/changes?older=1700000000_fb-1");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Show older fixes" })).toBeNull();
  });

  it("reads the list again when the name switch in Your reports saves, so the reader's own name appears without a reload", async () => {
    state.pages.push({ status: 200, body: { items: [fix({ people: 2 })], older: null } });
    state.pages.push({ status: 200, body: { items: [fix({ people: 2, names: ["Ora"] })], older: null } });
    render(<Fixes />);
    expect(await screen.findByText("2 people reported this")).toBeInTheDocument();
    window.dispatchEvent(new Event(SHOW_NAME_CHANGED));
    expect(await screen.findByText("Reported by Ora and one other person")).toBeInTheDocument();
    expect(state.urls).toEqual(["/api/feedback/changes", "/api/feedback/changes"]);
  });

  it("says plainly when the list does not load, with a way to try again", async () => {
    state.pages.push({ status: 500, body: {} });
    render(<Fixes />);
    expect(await screen.findByText("The fixes could not be read just now.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("a visitor gets the sign-in card and no read is made", async () => {
    state.auth = { user: null, loading: false };
    render(<Fixes />);
    expect(document.querySelector("[data-sign-in-card]")).not.toBeNull();
    expect(screen.getByText("Every fix and feature that went live because someone reported it.")).toBeInTheDocument();
    expect(state.urls).toEqual([]);
  });
});
