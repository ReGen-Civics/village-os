// @vitest-environment jsdom
/**
 * THE CONFIRM LINK ON A WEAK CONNECTION (23 Dec 2026). Somebody wrote for twenty five minutes, on a phone, and opens the link
 * from their email. "That link didn't work" is said only when the server says so. A line that drops, an answer that never
 * comes, a busy server and a fault of ours say that the proposal is safe and offer to try again, and the page tries by
 * itself when the connection returns. What the server does with a second press is server/routes/openProposals.confirmLink.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { applicantSteps } from "@shared/applicantWords";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: null }), useAuth: () => ({ user: null, loading: false }) }));

import { ConfirmProposal, SentThreshold } from "./Thresholds";

const STATUS = "/application-status/op-0123456789abcdef0123?token=abc";
const CONFIRMED = { confirmed: true, message: OPEN_WORDS.confirmed, statusPath: STATUS, locale: "en", replyMoons: 1, steps: applicantSteps("en", 1) };
type Answer = () => Promise<Response>;
const says = (status: number, body: unknown): Answer => async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const dropped: Answer = async () => Promise.reject(new TypeError("Failed to fetch"));

/** Every press of the link, answered in this order; the last answer stands for any after it. */
let presses: string[] = [];
function serve(...answers: Answer[]) {
  presses = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (String(url) !== "/api/open-proposals/confirm") return Promise.resolve(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
      const answer = answers[Math.min(presses.length, answers.length - 1)];
      presses.push(JSON.parse(String(init?.body)).token);
      // As the browser does: a request given up rejects, whatever it was waiting for.
      return Promise.race([answer(), new Promise<Response>((_ok, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))))]);
    }),
  );
}
const open = (query = "?token=abc") => {
  window.history.pushState({}, "", `/propose-a-role/confirm${query}`);
  render(<ConfirmProposal />);
};
const online = (yes: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(yes);
const UNREAD = "We couldn't reach the village just now";
const tryAgain = () => fireEvent.click(document.querySelector("[data-try-again]") as HTMLElement);
/** Nothing on the screen may tell them the link is spent, or to write it all again. */
const nothingLost = () => {
  expect(document.body.textContent).not.toMatch(/didn't work|run out|already used|Make a proposal again|send your proposal again/i);
  expect(document.querySelector('a[href="/propose-a-role"]')).toBeNull();
};

beforeEach(() => void online(true));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.pushState({}, "", "/");
});

describe("no answer from the village", () => {
  it.each([
    ["the line drops", dropped],
    ["the server answers with a fault", says(500, { error: "Something broke." })],
    ["a gateway answers with a page of its own", (async () => new Response("<h1>Bad gateway</h1>", { status: 502, headers: { "content-type": "text/html" } })) as Answer],
    ["an answer comes that says nothing of a proposal", says(200, {})],
  ])("when %s, it says the proposal is safe and offers to try again, and the next try confirms it", async (_why, first) => {
    serve(first, says(200, CONFIRMED));
    open();
    const heading = await screen.findByRole("heading", { name: UNREAD });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText("Your proposal is safe. Try again in a moment. The link works for 48 hours after you sent your proposal.")).toBeTruthy();
    nothingLost();
    tryAgain();
    expect(await screen.findByRole("heading", { name: "Confirmed" })).toBeTruthy();
    expect(presses).toEqual(["abc", "abc"]);
  });

  it("an answer that never comes is given up after a while, and says the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve(() => new Promise<Response>(() => undefined));
    open();
    expect(screen.getByText("Confirming your proposal")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByRole("heading", { name: UNREAD })).toBeTruthy();
    nothingLost();
  });

  it("a busy server (429) says how long to wait, and that the proposal is safe", async () => {
    serve(says(429, { error: OPEN_WORDS.tooManyOpens, code: "apply.tooManyOpens" }));
    open();
    expect(await screen.findByRole("heading", { name: "Please try again a little later" })).toBeTruthy();
    expect(document.querySelector('[data-confirm-unread="crowded"]')?.textContent).toMatch(/^Your proposal is safe\. .*try again in about an hour\. The link works for 48 hours/);
    nothingLost();
  });

  it("offline, it says the page tries by itself, and it does, once, when the connection is back", async () => {
    online(false);
    serve(dropped, says(200, CONFIRMED));
    open();
    await screen.findByRole("heading", { name: UNREAD });
    expect(screen.getByText(/You are offline just now\. Keep this page open/)).toBeTruthy();
    online(true);
    act(() => void window.dispatchEvent(new Event("online")));
    act(() => void window.dispatchEvent(new Event("online")));
    expect(await screen.findByRole("heading", { name: "Confirmed" })).toBeTruthy();
    expect(presses).toHaveLength(2);
  });

  it("a press that fails again still shows as a try, and keeps the button under the finger", async () => {
    serve(dropped);
    open();
    await screen.findByRole("heading", { name: UNREAD });
    const button = document.querySelector("[data-try-again]") as HTMLButtonElement;
    button.focus();
    tryAgain();
    expect(await screen.findByRole("button", { name: "Trying again..." })).toBe(button);
    // Pressed twice, asked once.
    tryAgain();
    expect(await screen.findByRole("button", { name: "Try again" })).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(presses).toHaveLength(2);
  });

  it("the first answer was lost and the proposal is in: the next try says so, and leads to its page", async () => {
    serve(dropped, says(200, { confirmed: true, already: true, message: OPEN_WORDS.confirmed, statusPath: STATUS, locale: "en" }));
    open();
    await screen.findByRole("heading", { name: UNREAD });
    tryAgain();
    expect(await screen.findByRole("heading", { name: "Confirmed" })).toBeTruthy();
    expect(screen.getByText(/Your proposal is already with us/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Follow your proposal" }).getAttribute("href")).toBe(STATUS);
    // It may be days on: the page claims nothing about the step they are at, or when they hear.
    expect(document.querySelector("[data-dated-steps]")).toBeNull();
    expect(document.querySelector("[data-reply-promise]")).toBeNull();
  });
});

describe("the server says what became of it", () => {
  it("a link that ran out or was used says so, says what to do next, and asks nothing twice", async () => {
    serve(says(410, { error: OPEN_WORDS.confirmGone, code: "apply.confirmGone" }));
    open();
    expect(await screen.findByRole("heading", { name: "That link didn't work" })).toBeTruthy();
    expect(screen.getByText(OPEN_WORDS.confirmGone)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Make a proposal again" }).getAttribute("href")).toBe("/propose-a-role");
    // They may have opened it before: their page's link, sent to their own address again.
    expect(screen.getByRole("link", { name: "Send me my link again" }).getAttribute("href")).toBe("/application-status/again");
    act(() => void window.dispatchEvent(new Event("online")));
    expect(presses).toHaveLength(1);
  });

  it.each([
    ["withdrawn", OPEN_WORDS.confirmWithdrawn, "apply.confirmWithdrawn"],
    ["closed and cleared", OPEN_WORDS.confirmCleared, "apply.confirmCleared"],
  ])("a proposal that was %s: nothing to confirm, in its own words, and no page to lead to", async (_what, error, code) => {
    serve(says(410, { error, code }));
    open();
    expect(await screen.findByRole("heading", { name: "There is nothing to confirm" })).toBeTruthy();
    expect(screen.getByText(error)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Send me my link again" })).toBeNull();
  });

  it("a late link of a proposal we kept never asks for it to be sent again", async () => {
    serve(says(410, { error: OPEN_WORDS.confirmLate, code: "apply.confirmLate" }));
    open();
    expect(await screen.findByRole("heading", { name: "Your proposal is with us" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Make a proposal again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Send me my link again" })).toBeTruthy();
  });

  it("a link that did its work long ago says so, and leads to one thing: their link, sent to their own address again", async () => {
    serve(says(410, { error: OPEN_WORDS.confirmUsed, code: "apply.confirmUsed" }));
    open();
    expect(await screen.findByRole("heading", { name: "You confirmed this already" })).toBeTruthy();
    expect(document.body.textContent).toContain(OPEN_WORDS.confirmUsed);
    const doors = Array.from(document.querySelectorAll("[data-link-gone] a"));
    expect(doors.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Send me my link again", "/application-status/again"]]);
  });

  it("a bare address with no link in it asks the server nothing", async () => {
    serve(says(200, CONFIRMED));
    open("");
    expect(await screen.findByRole("heading", { name: "That link didn't work" })).toBeTruthy();
    expect(presses).toEqual([]);
  });
});

describe("the confirmed page says where they stand", () => {
  it("received is walked, our review is now, the rest wait; each name stands apart from its line", async () => {
    serve(says(200, CONFIRMED));
    open();
    await screen.findByRole("heading", { name: "Confirmed" });
    const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-dated-steps] > li"));
    expect(rows.map((li) => [li.dataset.stepAfter, li.dataset.pathState])).toEqual([["received", "done"], ["review", "now"], ["references", "later"], ["final_interview", "later"], ["agreement", "later"], ["start", "later"]]);
    expect(rows.map((li) => li.getAttribute("aria-current"))).toEqual([null, "step", null, null, null, null]);
    expect(within(rows[0]).getByText("Received")).toBeTruthy();
    expect(within(rows[0]).getByText("Your proposal has reached us.")).toBeTruthy();
    expect(rows[0].querySelector("svg")).toBeTruthy();
    expect(rows[1].querySelector("svg")).toBeNull();
    // The one act stands under when we reply and above the path, on top of nothing.
    const door = document.querySelector("[data-status-link]") as HTMLElement;
    expect(document.querySelector("[data-reply-promise]")!.compareDocumentPosition(door) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(door.compareDocumentPosition(rows[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(door.closest(".sticky")).toBeNull();
  });

  it("names the profile only when the server says it shows the proposal, and the email only when it went", async () => {
    serve(says(200, CONFIRMED));
    open();
    await screen.findByRole("heading", { name: "Confirmed" });
    expect(document.querySelector("[data-follow-in-profile]")).toBeNull();
    expect(screen.getByText(/We emailed you this link too/)).toBeTruthy();
    cleanup();
    serve(says(200, { ...CONFIRMED, inProfile: true, emailed: false }));
    open();
    await screen.findByRole("heading", { name: "Confirmed" });
    expect(within(document.querySelector("[data-follow-in-profile]") as HTMLElement).getByRole("link", { name: "Open your profile" }).getAttribute("href")).toBe("/visitor#applications");
    expect(screen.queryByText(/We emailed you this link too/)).toBeNull();
    expect(screen.getByText(/we couldn't email it to you/)).toBeTruthy();
  });
});

describe("check your email", () => {
  it("the way to a known inbox rides on its own ground, and fixing the address waits in its place below it", async () => {
    const to = "rowan@gmail.com";
    render(<SentThreshold sent={{ message: `Check ${to}.`, to, at: new Date("2026-12-23T18:00:00Z"), replyMoons: 1 }} roles={[]} onFixAddress={() => undefined} />);
    const bar = (await screen.findByRole("link", { name: "Open Gmail" })).closest(".sticky") as HTMLElement;
    // A ground of its own, so no word shows through it.
    expect(bar.className).toMatch(/\bbg-card\b/);
    expect(bar.className).toMatch(/\bborder\b/);
    const fix = screen.getByRole("button", { name: /Fix the address/ });
    expect(fix.closest(".sticky")).toBeNull();
    expect(bar.compareDocumentPosition(fix) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("an address whose inbox we do not know has nothing to pin, and nothing is", async () => {
    const to = "rowan@example.test";
    render(<SentThreshold sent={{ message: `Check ${to}.`, to, at: new Date("2026-12-23T18:00:00Z"), replyMoons: 1 }} roles={[]} onFixAddress={() => undefined} />);
    await screen.findByRole("heading", { name: "Check your email" });
    expect(document.querySelector(".sticky")).toBeNull();
  });

  it("a long address breaks inside its button and its sentence", async () => {
    const to = "maria.fernanda.de.los.angeles.rodriguez-villalobos@cooperativa-example.test";
    render(<SentThreshold sent={{ message: `Check ${to}.`, to, at: new Date("2026-12-23T18:00:00Z"), replyMoons: 1 }} roles={[]} onFixAddress={() => undefined} />);
    const button = await screen.findByRole("button", { name: `Not ${to}? Fix the address` });
    expect(button.className).toContain("max-w-full");
    const words = within(button).getByText(`Not ${to}? Fix the address`);
    expect(words.className).toContain("[overflow-wrap:anywhere]");
    expect(words.className).toContain("min-w-0");
    expect(screen.getByText(`Check ${to}.`).className).toContain("break-words");
    await waitFor(() => expect(document.querySelector("[data-follow-in-profile]")).toBeNull());
  });
});
