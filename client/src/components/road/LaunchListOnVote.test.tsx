// @vitest-environment jsdom
/**
 * What a founder reads on the launch vote's own page, and a member on their own profile: the reader's own
 * line first, what is true at each stage of the vote, and nothing at all for somebody it is not for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContributionLine, FounderList } from "@shared/launchContributions";

const calls = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: calls.fetch, authToken: () => "" }));

import GivenBeforeLine from "@/components/profile/GivenBeforeLine";
import LaunchListOnVote from "./LaunchListOnVote";
import { listInTheQuestion } from "./launchListWords";

const line = (over: Partial<ContributionLine>): ContributionLine => ({
  id: "1", userId: "u", name: "Ana", handle: "ana", tokenSlug: "credits", tokenName: "Credits", kind: "other",
  total: 40, given: 0, amount: 40, held: 0, reason: "Built the water line.", enteredBy: "Ren", changedBy: "", revision: 1,
  state: "before", why: null, waitingMoon: 0, waitingMint: 0, mine: false, founder: false, mintCanHelp: false,
  ...over,
});
const listOf = (lines: ContributionLine[], shut: FounderList["shut"], none = false, namedIn: string[] = []): FounderList => ({
  lines,
  revision: "r",
  summary: {
    totals: lines.length ? [{ tokenSlug: "credits", tokenName: "Credits", amount: lines.reduce((n, l) => n + l.amount, 0), people: lines.length }] : [],
    people: lines.length,
    none,
  },
  shut,
  namedIn,
  people: [],
  tokens: [],
});
const answer = (data: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => data });
const says = () => document.querySelector("[data-launch-list-says]")?.textContent ?? "";

afterEach(() => {
  cleanup();
  calls.fetch.mockReset();
});

describe("the list on the launch vote's own page", () => {
  it("puts the reader's own line first, then the other founders', and offers the way down past a long list", async () => {
    const lines = [line({ id: "a" }), line({ id: "b", name: "Ren", founder: true }), line({ id: "c", name: "Sol", mine: true, founder: true }), line({ id: "d" }), line({ id: "e" }), line({ id: "f" })];
    calls.fetch.mockImplementation(() => answer(listOf(lines, { code: "open", ballotId: "bal" })));
    render(<LaunchListOnVote ballotId="bal" status="open" />);
    await waitFor(() => expect(document.querySelector("[data-launch-line]")).toBeTruthy());
    expect(Array.from(document.querySelectorAll("[data-launch-line]")).map((n) => n.getAttribute("data-launch-line"))).toEqual(["c", "b", "a", "d", "e", "f"]);
    expect(Array.from(document.querySelectorAll("[data-whose]")).map((n) => n.textContent)).toEqual(["Your line", "A founder"]);
    expect(says()).toBe(
      "Each line is sent when this vote carries, and what is sent cannot be taken back. In the launch vote, everyone who can vote in this village sees each person's name and what they receive. Only that person and the founding members can read why.",
    );
    // Nothing on the page may still speak of an amount somebody could work out: every one of them stands in the document.
    expect(document.querySelectorAll("[data-launch-list-know] li")).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/work out|Only founding members see/);
    expect(screen.getByRole("link", { name: "Go to your answer" }).getAttribute("href")).toBe("#your-answer");
  });

  it("reads the list again when the vote carries under the page, and counts what has arrived", async () => {
    let list = listOf([line({ id: "a" }), line({ id: "b" })], { code: "open", ballotId: "bal" });
    calls.fetch.mockImplementation(() => answer(list));
    const { rerender } = render(<LaunchListOnVote ballotId="bal" status="open" />);
    await waitFor(() => expect(says()).toMatch(/^Each line is sent when this vote carries/));
    list = listOf([line({ id: "mine", mine: true, state: "sent" }), line({ id: "a", state: "sent" }), line({ id: "b", state: "held", why: "left" })], { code: "carried", ballotId: "bal" });
    rerender(<LaunchListOnVote ballotId="bal" status="passed" />);
    await waitFor(() => expect(says()).toMatch(/^Every line must read Sent\. 2 of 3 do\./));
    // The one that needs somebody stands before every line that does not, the reader's own included.
    expect(Array.from(document.querySelectorAll("[data-launch-line]")).map((n) => n.getAttribute("data-launch-line"))).toEqual(["b", "mine", "a"]);
    expect(document.querySelector('[data-launch-line="b"]')!.textContent).toMatch(/Could not be sent: they had left the village\./);
    // What a founder is told to watch for while the vote is open is over with it.
    expect(document.querySelector("[data-launch-list-know]")).toBeNull();
    list = listOf([line({ id: "a", state: "sent" })], { code: "carried", ballotId: "bal" });
    rerender(<LaunchListOnVote ballotId="bal" status="superseded" />);
    await waitFor(() => expect(says()).toMatch(/^The one line on the list has been sent\./));
  });

  it("never says of a vote that missed, or of an older one, that its lines are sent when it carries", async () => {
    calls.fetch.mockImplementation(() => answer(listOf([line({})], null)));
    const { unmount, container } = render(<LaunchListOnVote ballotId="bal" status="failed" />);
    await screen.findByText(/This vote did not start the Game, so nothing on the list of what people gave before was sent\./);
    expect(screen.getByRole("link", { name: "Open the list" }).getAttribute("href")).toBe("/admin/road/honour");
    expect(container.textContent).not.toMatch(/when this vote carries/);
    unmount();
    // A later vote took the list and carried it: the older vote's page says nothing about it.
    calls.fetch.mockImplementation(() => answer(listOf([line({ state: "sent" })], { code: "carried", ballotId: "later" })));
    const older = render(<LaunchListOnVote ballotId="bal" status="failed" />);
    await waitFor(() => expect(calls.fetch).toHaveBeenCalledTimes(2));
    expect(older.container.textContent).toBe("");
  });

  it("says of a vote that ended without carrying that its document still names who was listed, and only where it does", async () => {
    const still = "This vote's document still shows who was listed and for how much.";
    const drawn = async (list: FounderList, status: string) => {
      calls.fetch.mockReset();
      calls.fetch.mockImplementation(() => answer(list));
      const { container, unmount } = render(<LaunchListOnVote ballotId="bal" status={status} />);
      await waitFor(() => expect(calls.fetch).toHaveBeenCalled());
      await Promise.resolve();
      const text = container.textContent ?? "";
      unmount();
      return text;
    };
    for (const status of ["failed", "no_quorum", "withdrawn"]) expect(await drawn(listOf([line({})], null, false, ["bal"]), status), status).toContain(still);
    // Everybody has been taken off since: the document has not changed.
    expect(await drawn(listOf([], null, false, ["bal"]), "failed")).toContain(still);
    // This vote's document named nobody, whatever another's did.
    expect(await drawn(listOf([line({})], null, false, ["another"]), "failed")).toMatch(/The list is open again for the next vote\.(?!.*still shows)/);
    expect(await drawn(listOf([], null, false, ["another"]), "failed")).toBe("");
    expect(await drawn(listOf([line({})], { code: "open", ballotId: "bal" }, false, ["bal"]), "open")).not.toContain(still);
  });

  it("says that a passed vote has not taken effect while it waits", async () => {
    calls.fetch.mockImplementation(() => answer(listOf([line({})], { code: "landing", ballotId: "bal" })));
    render(<LaunchListOnVote ballotId="bal" status="passed" />);
    await waitFor(() => expect(says()).toMatch(/^This vote has passed and has not taken effect yet\. Each line is sent when it does\./));
  });

  it("draws nothing for somebody the server refuses, and says it when the list could not be read", async () => {
    calls.fetch.mockImplementation(() => answer({}, 403));
    const { container, unmount } = render(<LaunchListOnVote ballotId="bal" status="open" />);
    await waitFor(() => expect(calls.fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
    unmount();
    calls.fetch.mockImplementation(() => answer({}, 500));
    render(<LaunchListOnVote ballotId="bal" status="open" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be read/);
  });
});

describe("the question asked before the vote opens", () => {
  it("says what the list sends and to how many, as it stands at the press", async () => {
    calls.fetch.mockImplementation(() => answer(listOf([line({ amount: 12500 }), line({ amount: 0.5 })], null)));
    expect(await listInTheQuestion()).toBe("When it carries, the list of what people gave before is sent to 2 people: 12,500.5 Credits. What is sent cannot be taken back. Once it opens, everyone who can vote sees each person's name and what they receive.");
  });

  it("says that an unanswered list sends nothing, and nothing where a founder answered that nobody gave", async () => {
    calls.fetch.mockImplementation(() => answer(listOf([], null)));
    expect(await listInTheQuestion()).toBe("Nobody is on the list of what people gave before, so this vote sends nothing for it.");
    calls.fetch.mockImplementation(() => answer(listOf([], null, true)));
    expect(await listInTheQuestion()).toBe("");
  });

  it("says so when the list could not be read, and nothing to somebody who may not read it", async () => {
    calls.fetch.mockImplementation(() => Promise.reject(new Error("offline")));
    expect(await listInTheQuestion()).toMatch(/could not be read, so this question cannot say what it sends/);
    calls.fetch.mockImplementation(() => answer({}, 403));
    expect(await listInTheQuestion()).toBe("");
  });
});

describe("a member's own line on their own profile", () => {
  const mine = { tokenSlug: "credits", tokenName: "Credits", amount: 1250, reason: "Built the water line." };

  it("shows their line and what comes next, with the switch that hides their balance beside it", async () => {
    calls.fetch.mockImplementation((url: string, init?: { method?: string }) =>
      url.endsWith("/mine") ? answer({ lines: [{ ...mine, state: "before" }] }) : init?.method === "PUT" ? answer({}) : answer({ privacy: { showHearts: true } }),
    );
    render(<GivenBeforeLine />);
    expect(await screen.findByText("1,250 Credits")).toBeTruthy();
    expect(screen.getByText("When the launch vote carries, you receive this.")).toBeTruthy();
    const box = (await screen.findByLabelText("Other members can see my balances and standing on my profile")) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(false));
    expect(JSON.parse(calls.fetch.mock.calls.find(([, i]) => i?.method === "PUT")![1].body)).toEqual({ showHearts: false });
  });

  it("leaves the switch where it was, and says so, when it did not save", async () => {
    calls.fetch.mockImplementation((url: string, init?: { method?: string }) =>
      url.endsWith("/mine") ? answer({ lines: [{ ...mine, state: "sent" }] }) : init?.method === "PUT" ? answer({}, 500) : answer({ privacy: { showHearts: true } }),
    );
    render(<GivenBeforeLine />);
    const box = (await screen.findByLabelText("Other members can see my balances and standing on my profile")) as HTMLInputElement;
    fireEvent.click(box);
    expect((await screen.findByRole("alert")).textContent).toBe("That did not save. Try again.");
    expect(box.checked).toBe(true);
  });

  it("says who sees their name and what they receive, and who can read why, before the vote and long after it", async () => {
    for (const state of ["before", "sending", "sent", "held"] as const) {
      calls.fetch.mockImplementation((url: string) => (url.endsWith("/mine") ? answer({ lines: [{ ...mine, state }] }) : answer({ privacy: { showHearts: true } })));
      const { unmount } = render(<GivenBeforeLine />);
      expect(await screen.findByText("In the launch vote, everyone who can vote in this village sees your name and what you receive. Only you and the founding members can read why."), state).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/Until then/);
      unmount();
    }
  });

  it("shows nothing to a member who has no line", async () => {
    calls.fetch.mockImplementation(() => answer({ lines: [] }));
    const { container } = render(<GivenBeforeLine />);
    await waitFor(() => expect(calls.fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
    expect(calls.fetch).toHaveBeenCalledTimes(1);
  });
});
