// @vitest-environment jsdom
/**
 * The quest log (B+, 8 Dec 2026; it was Follow-ups, one list): the three reads drawn as three parts, the first ask
 * of you drawn large with Done and Not mine, a tick that closes a row in one call, a failed read said aloud, plain
 * words and two doors when nothing waits, and this week in a drawer on the card's edge.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const gameFetch = vi.fn();
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => gameFetch(...a) }));
const announce = vi.fn();
vi.mock("@/lib/profileRefresh", () => ({ announceProfileChange: () => announce(), onProfileRefresh: () => () => {} }));
vi.mock("@/components/profile/TasksWaitingCard", () => ({ readerToday: () => "2026-11-25" }));

import FollowUps from "./FollowUps";

const reply = (status: number, body: unknown) => Promise.resolve({ ok: status < 300, status, json: async () => body });
const BOARD = {
  holding: [{ entryId: 7, sessionTitle: "Anchor circle", text: "Send the minutes", status: "open", dueOn: "2026-11-25", canAnswer: true, inSessionNow: false, seat: null }],
  seatsHold: [],
  circleBack: [],
  finished: [],
  earlierCount: 0,
  today: "2026-11-25",
};
const ASKS = {
  waitingOnYou: [{ id: "a1", link: "/docs/x", why: "Read the draft", dueOn: null, blocking: false, status: "open", otherName: "Juno", tier: "whenever" }],
  yourAsks: [{ id: "y1", link: "/docs/y", why: "Check the budget", dueOn: null, blocking: false, status: "open", otherName: "Kai", tier: "whenever" }],
};
const RAISED = { asks: [{ id: "r1", role: "Treasurer", circle: null, text: "Clarify the float", status: "open", raisedOn: "2026-11-01", place: null }] };

let routes: Record<string, () => Promise<unknown>>;
beforeEach(() => {
  gameFetch.mockReset();
  announce.mockReset();
  routes = {
    "/api/sessions/tasks/mine": () => reply(200, BOARD),
    "/api/asks": () => reply(200, ASKS),
    "/api/role-tensions/raised": () => reply(200, RAISED),
  };
  gameFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") return reply(200, {});
    const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
    return hit ? hit[1]() : reply(404, {});
  });
});
afterEach(() => cleanup());

const groupKeys = (g: string) => Array.from(document.querySelectorAll(`[data-follow-group="${g}"] [data-follow-row]`)).map((li) => li.textContent ?? "");

describe("FollowUps", () => {
  it("draws what is asked of you, your tasks and what you wait on as three parts, and counts only what is yours", async () => {
    render(<FollowUps sessionsOn />);
    expect(await screen.findByRole("heading", { name: "2 things wait on you" })).toBeTruthy();
    expect(groupKeys("asked").join()).toContain("Read the draft");
    expect(groupKeys("asked").join()).toContain("From Juno");
    expect(groupKeys("tasks").join()).toContain("Send the minutes");
    expect(groupKeys("waiting").join()).toContain("Waiting on Kai");
    expect(groupKeys("waiting").join()).toContain("With Treasurer");
    // The first ask of you is drawn large, with its three doors.
    const featured = document.querySelector("[data-follow-featured]") as HTMLElement;
    expect(featured.textContent).toContain("Read the draft");
    expect(screen.getByRole("link", { name: /Open it/ }).getAttribute("href")).toBe("/docs/x");
  });

  /** Halfway down the rail, the companions in the corner of a laptop's first screen stood on its words (X-CO-10). The walk measures it. */
  it("starts the week's words at the top of their rail", async () => {
    render(<FollowUps sessionsOn week={{ count: 2, next: null, body: null }} />);
    await screen.findByRole("heading", { level: 2 });
    expect(document.querySelector("[data-week-tab]")!.className).not.toMatch(/justify-(center|end|between)/);
  });

  it("says nothing ELSE waits where the page names their next step above it, or it would deny that step", async () => {
    routes["/api/sessions/tasks/mine"] = () => reply(200, { ...BOARD, holding: [] });
    routes["/api/asks"] = () => reply(200, { waitingOnYou: [], yourAsks: [] });
    render(<FollowUps sessionsOn stepAbove />);
    expect(await screen.findByRole("heading", { name: "Nothing else waits on you" })).toBeTruthy();
    cleanup();
    render(<FollowUps sessionsOn />);
    expect(await screen.findByRole("heading", { name: "Nothing waits on you" })).toBeTruthy();
  });

  it("never says nothing waits while an agreement waits to be aligned with: it counts it, and leads there", async () => {
    const terms = (over: object) => ({ textId: "t1", version: 1, title: "Terms for Garden Steward", href: "/role-applications/sa-1", you: { aligned: false, mayAlign: true }, ...over });
    routes["/api/sessions/tasks/mine"] = () => reply(200, { ...BOARD, holding: [] });
    routes["/api/asks"] = () => reply(200, { waitingOnYou: [], yourAsks: [] });
    routes["/api/profile/alignments"] = () => reply(200, { alignments: [terms({}), terms({ textId: "t2", title: "Done already", you: { aligned: true, mayAlign: false } })] });
    render(<FollowUps sessionsOn />);
    expect(await screen.findByRole("heading", { name: "One thing waits on you" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Align with Terms for Garden Steward/ }).getAttribute("href")).toBe("/role-applications/sa-1");
    expect(screen.queryByText(/Done already/)).toBeNull();
    // CONTROL: with nothing left to align with, the log says so again.
    cleanup();
    routes["/api/profile/alignments"] = () => reply(200, { alignments: [] });
    render(<FollowUps sessionsOn />);
    expect(await screen.findByRole("heading", { name: "Nothing waits on you" })).toBeTruthy();
    expect(document.querySelector('[data-follow-group="align"]')).toBeNull();
  });

  it("ticks a task done in one call and tells the profile", async () => {
    render(<FollowUps sessionsOn />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done: Send the minutes" }));
    await waitFor(() => expect(gameFetch).toHaveBeenCalledWith("/api/sessions/tasks/7/done", expect.objectContaining({ method: "POST" })));
    await waitFor(() => expect(announce).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Mark done: Send the minutes" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("closes the featured ask through the ask's own done, or hands it back with Not mine", async () => {
    render(<FollowUps sessionsOn />);
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await waitFor(() => expect(gameFetch).toHaveBeenCalledWith("/api/asks/a1/done", expect.objectContaining({ method: "POST" })));
    cleanup();
    render(<FollowUps sessionsOn />);
    fireEvent.click(await screen.findByRole("button", { name: "Not mine" }));
    await waitFor(() => expect(gameFetch).toHaveBeenCalledWith("/api/asks/a1/not-mine", expect.objectContaining({ method: "POST" })));
  });

  it("does not ask the board when Live Sessions is off", async () => {
    render(<FollowUps sessionsOn={false} />);
    await screen.findByRole("heading", { name: "One thing waits on you" });
    expect(gameFetch.mock.calls.some(([u]) => String(u).startsWith("/api/sessions/tasks"))).toBe(false);
  });

  it("says a failed read failed, with a retry, and keeps the rows it has", async () => {
    routes["/api/asks"] = () => reply(500, {});
    render(<FollowUps sessionsOn />);
    expect((await screen.findByRole("alert")).textContent).toContain("Some of your follow-ups did not load");
    expect(groupKeys("tasks").join()).toContain("Send the minutes");
    routes["/api/asks"] = () => reply(200, ASKS);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(groupKeys("asked").join()).toContain("Read the draft");
  });

  it("says plainly when nothing waits, with the doors to add a task and to ask someone", async () => {
    routes = { "/api/asks": () => reply(200, { waitingOnYou: [], yourAsks: [] }) };
    render(<FollowUps sessionsOn />);
    expect(await screen.findByRole("heading", { name: "Nothing waits on you" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add a task" }).getAttribute("href")).toBe("#my-tasks");
    expect(screen.getByRole("link", { name: "Ask someone" }).getAttribute("href")).toBe("#waiting");
  });

  it("opens this week from the card's edge, and from a link to #my-week", async () => {
    const week = { count: 2, next: "Thu 10: Anchor circle", body: <p>The week itself</p> };
    render(<FollowUps sessionsOn week={week} />);
    await screen.findByRole("heading", { name: "2 things wait on you" });
    const drawer = document.querySelector("[data-week-drawer]") as HTMLElement;
    expect(drawer.hidden).toBe(true);
    // The phone's bar names the next thing this week.
    expect(screen.getByRole("button", { name: /Thu 10: Anchor circle/ })).toBeTruthy();
    fireEvent.click(document.querySelector("[data-week-tab]") as HTMLElement);
    expect(drawer.hidden).toBe(false);
    expect(drawer.textContent).toContain("The week itself");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(drawer.hidden).toBe(true);
    window.location.hash = "#my-week";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await waitFor(() => expect(drawer.hidden).toBe(false));
    window.location.hash = "";
  });
});
