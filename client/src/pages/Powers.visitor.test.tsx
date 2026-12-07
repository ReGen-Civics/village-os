// @vitest-environment jsdom
/**
 * A VISITOR READS WHAT THE VILLAGE LOOKS AFTER (the lead, 24 Nov 2026: a public /powers, first names only).
 * Signed out, the page asks the server without a token and draws every power, the role holding it and the
 * holders' first names, which is all a row carries. The raised hands and the suggestion line stay with members.
 * Every name and role here is invented.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
const auth = vi.hoisted(() => ({ user: null as null | { id: string; name: string }, token: "" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => auth.token,
  useCatalyst: () => ({ aNameCap: "A catalyst" }),
}));

import Powers from "./Powers";

const ROWS = {
  families: [{ id: "care", title: "Care of the commons" }],
  guidance: {},
  powers: [
    {
      capability: "story.tell", title: "Tell the village's story", surface: "", consequence: "change the public pages",
      movable: true, family: "care", guidance: null,
      heldBy: { roleName: "Story Keeper", byBallot: true, movedAt: "2026-11-01", people: ["Wren"] },
      heldToday: [], stage: null, suggestionsGoTo: "holders",
    },
  ],
};

const asked: Array<{ url: string; init?: RequestInit }> = [];
function serve() {
  asked.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    const body = url === "/api/village/powers" ? ROWS : { hands: [] };
    return { ok: true, json: async () => body } as Response;
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.user = null;
  auth.token = "";
});

describe("the powers page", () => {
  it("draws every power, its role and the holders' first names for a visitor, with no token sent", async () => {
    serve();
    render(<Powers />);
    expect(await screen.findByText("Tell the village's story")).toBeTruthy();
    // A visitor reads the plain sentence (visitorHolderSentence), never "the admin panel".
    expect(screen.getByText("Story Keeper (Wren) looks after this.")).toBeTruthy();
    expect(screen.getByText("The village voted this one across.")).toBeTruthy();
    expect(screen.queryByText(/Sign in to see who looks after what/)).toBeNull();
    // Members' doors stay with members.
    expect(screen.queryByText(/A suggested change to this goes to/)).toBeNull();
    expect(asked.map((a) => a.url)).toEqual(["/api/village/powers"]);
    expect(asked[0].init).toBeUndefined();
  });

  it("CONTROL: a member still reads the suggestion line and asks with a token", async () => {
    auth.user = { id: "u1", name: "Wren Example" };
    auth.token = "tok";
    serve();
    render(<Powers />);
    expect(await screen.findByText("A suggested change to this goes to its holders to review.")).toBeTruthy();
    const read = asked.find((a) => a.url === "/api/village/powers");
    expect((read?.init?.headers as Record<string, string>)?.Authorization).toBe("Bearer tok");
  });
});

describe("the powers page is calm for a visitor (public launch, 24 Nov 2026)", () => {
  it("folds each theme shut for a visitor and opens it for a member", async () => {
    serve();
    const { container } = render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(container.querySelector("details")?.open).toBe(false);
    cleanup();
    auth.user = { id: "u1", name: "Wren Example" };
    auth.token = "tok";
    serve();
    const member = render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(member.container.querySelector("details")?.open).toBe(true);
  });

  it("keeps the handover mechanics and the admin panel's name off a visitor's page", async () => {
    serve();
    render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(screen.queryByText(/How a power moves/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/admin panel/i);
  });
});

/*
 * A FAILED READ IS SAID AS ONE (whole-app QA, 25 Nov 2026). The page used to set an empty list on a failed
 * read, so the reader met no powers and no sentence at all. It now says the page did not load and offers to
 * ask again, and never draws the list.
 */
describe("a powers list that could not be read", () => {
  it("says the page did not load, offers to try again, and draws no list", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as Response));
    render(<Powers />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("didn't load");
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    expect(screen.queryByTestId("powers-list")).toBeNull();
  });
});

/*
 * THE ADMIN PHONE PASS (7 Dec 2026): on a phone a member's families start shut but the first, the usual holder and
 * suggestion lines are said once above the list, and "How a power moves" comes first.
 */
const TWO = {
  families: [{ id: "care", title: "Care of the commons" }, { id: "land", title: "Land and map" }],
  guidance: { late: "Usually passed last." },
  powers: [
    { capability: "story.tell", title: "Tell the village's story", surface: "", consequence: "change the public pages", movable: true, family: "care", guidance: "late", heldBy: null, heldToday: [], stage: null, suggestionsGoTo: "vote" },
    { capability: "story.keep", title: "Keep the village's story", surface: "", consequence: "keep the public pages", movable: true, family: "care", guidance: "late", heldBy: null, heldToday: [], stage: null, suggestionsGoTo: "vote" },
    { capability: "map.draw", title: "Draw the map", surface: "", consequence: "draw the map", movable: false, family: "land", guidance: null, heldBy: null, heldToday: [], stage: null, suggestionsGoTo: "vote" },
  ],
};
function serveTwo() {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => (url === "/api/village/powers" ? TWO : { hands: [] }) }) as Response));
}
function screenWidth(px: number) {
  window.matchMedia = ((q: string) => {
    const max = /max-width:\s*(\d+)px/.exec(q);
    return { matches: max ? px <= Number(max[1]) : false, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

describe("the powers page on a phone (admin phone pass, 7 Dec 2026)", () => {
  afterEach(() => {
    // @ts-expect-error jsdom has no matchMedia; each test sets its own.
    delete window.matchMedia;
  });

  it("opens only the first family for a member on a phone", async () => {
    auth.user = { id: "u1", name: "Wren Example" };
    auth.token = "tok";
    screenWidth(390);
    serveTwo();
    const { container } = render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(Array.from(container.querySelectorAll("details")).map((d) => d.open)).toEqual([true, false]);
  });

  it("control: on a wide screen a member's families all start open", async () => {
    auth.user = { id: "u1", name: "Wren Example" };
    auth.token = "tok";
    screenWidth(1280);
    serveTwo();
    const { container } = render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(Array.from(container.querySelectorAll("details")).map((d) => d.open)).toEqual([true, true]);
  });

  it("control: a visitor's families stay shut on a phone too", async () => {
    screenWidth(390);
    serveTwo();
    const { container } = render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(Array.from(container.querySelectorAll("details")).map((d) => d.open)).toEqual([false, false]);
  });

  it("says the usual holder, the vote and a family's shared guidance once, and How a power moves first", async () => {
    auth.user = { id: "u1", name: "Wren Example" };
    auth.token = "tok";
    serveTwo();
    render(<Powers />);
    await screen.findByText("Tell the village's story");
    expect(screen.queryByText(/The admin panel looks after this one/)).toBeNull();
    expect(screen.queryByText(/A suggested change to this goes to/)).toBeNull();
    expect(screen.getAllByText("Usually passed last.")).toHaveLength(1);
    // A power that cannot move is not the usual, so its own card says so.
    expect(screen.getByText("This one stays with the admin panel for now.")).toBeTruthy();
    const moves = screen.getByTestId("how-a-power-moves");
    const list = screen.getByTestId("powers-list");
    expect(moves.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
