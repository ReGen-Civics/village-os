// @vitest-environment jsdom
/**
 * The founders' list and a member's own line, as a person meets them: a line taken off can be put
 * back, the vote page puts your own line first, and somebody with no line sees nothing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContributionLine, FounderList } from "@shared/launchContributions";

const calls = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: calls.fetch, authToken: () => "" }));
vi.mock("@/components/form/MicInput", () => ({ default: () => null }));

import GivenBeforeLine from "@/components/profile/GivenBeforeLine";
import ContributionsPanel from "./ContributionsPanel";
import LaunchListOnVote from "./LaunchListOnVote";

const line = (over: Partial<ContributionLine>): ContributionLine => ({
  id: "1", userId: "u", name: "Ana", handle: "ana", tokenSlug: "credits", tokenName: "Credits", kind: "other",
  total: 40, given: 0, amount: 40, held: 0, reason: "Built the water line.", enteredBy: "Ren", changedBy: "", revision: 1,
  state: "before", why: null, waitingMoon: 0, waitingMint: 0, mine: false, founder: false, mintCanHelp: false,
  ...over,
});
const list = (lines: ContributionLine[]): FounderList => ({
  lines,
  revision: "r",
  summary: { totals: [{ tokenSlug: "credits", tokenName: "Credits", amount: 40, people: lines.length }], people: lines.length, founderLines: 0, none: false },
  shut: null,
  people: [],
  tokens: [{ slug: "credits", name: "Credits", decimals: 2 }],
});
const answer = (data: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => data });

afterEach(() => {
  cleanup();
  calls.fetch.mockReset();
});

describe("what people gave before the Game began, on screen", () => {
  it("puts back a line that was just taken off, as it was", async () => {
    let lines = [line({})];
    calls.fetch.mockImplementation((_url: string, init?: { method?: string }) => {
      if (init?.method === "DELETE") lines = [];
      return answer(init?.method && init.method !== "GET" ? {} : list(lines));
    });
    render(<ContributionsPanel onChanged={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Take off" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.fetch.mock.calls.some(([, i]) => i?.method === "POST")).toBe(true));
    const sent = calls.fetch.mock.calls.find(([, i]) => i?.method === "POST")!;
    expect(JSON.parse(sent[1].body)).toEqual({ userId: "u", tokenSlug: "credits", total: 40, given: 0, kind: "other", reason: "Built the water line." });
  });

  it("puts the reader's own line first on the vote page, then the other founders'", async () => {
    calls.fetch.mockImplementation(() => answer(list([line({ id: "a" }), line({ id: "b", name: "Ren", founder: true }), line({ id: "c", name: "Sol", mine: true, founder: true })])));
    render(<LaunchListOnVote />);
    await screen.findByText("Your line");
    expect([...document.querySelectorAll("[data-launch-line]")].map((n) => n.getAttribute("data-launch-line"))).toEqual(["c", "b", "a"]);
  });

  it("draws no list on the vote page for somebody the server refuses", async () => {
    calls.fetch.mockImplementation(() => answer({}, 403));
    const { container } = render(<LaunchListOnVote />);
    await waitFor(() => expect(calls.fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("shows a member their own line, and nothing to a member who has none", async () => {
    calls.fetch.mockImplementation((url: string) => answer(url.endsWith("/mine") ? { lines: [{ tokenSlug: "credits", tokenName: "Credits", amount: 40, reason: "Built the water line.", state: "before" }] } : { privacy: { showHearts: true } }));
    render(<GivenBeforeLine />);
    await screen.findByText("Built the water line.");
    expect(screen.getByText("When the launch vote carries, you receive this.")).toBeTruthy();
    cleanup();
    calls.fetch.mockImplementation(() => answer({ lines: [] }));
    const { container } = render(<GivenBeforeLine />);
    await waitFor(() => expect(calls.fetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
