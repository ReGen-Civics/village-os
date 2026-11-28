// @vitest-environment jsdom
/**
 * D3 (the Gate's overseer, 28 Nov 2026): "Make a link to the full proposal" posted to `/api/open-proposals/...`, a
 * path nothing serves, with no token, so every press read "The link could not be made." The press now goes through
 * `gameFetch` (the member's token) to `fullProposalLinkPath`, the same helper the route's own test calls the server
 * with (server/routes/openProposalDecide.test.ts), so the page and the route cannot name different doors again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { fullProposalLinkPath } from "@shared/openProposalDecide";

let calls: Array<{ url: string; method: string }> = [];
vi.mock("@/lib/gameApi", () => ({
  gameFetch: async (url: string, init?: RequestInit) => {
    calls.push({ url, method: String(init?.method ?? "GET") });
    return new Response(JSON.stringify({ url: "https://village.example.test/propose-a-role/abc?role=r-1" }), { status: 200, headers: { "content-type": "application/json" } });
  },
}));

import { WayInNote } from "./WayInNote";

const ID = "op-0123456789abcdef0123";

beforeEach(() => {
  calls = [];
  // Anything that skips the token helper lands here and fails the test.
  vi.stubGlobal("fetch", async () => {
    throw new Error("a plain fetch carries no token");
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the way in: a conversation's link to the full proposal (D3)", () => {
  it("posts to the route the server serves, with the member's token, and shows the link to send", async () => {
    render(<WayInNote id={ID} conversation early={[]} mayInvite />);
    fireEvent.click(screen.getByRole("button", { name: "Make a link to the full proposal" }));
    expect((await screen.findByLabelText("The link to the full proposal") as HTMLInputElement).value).toBe("https://village.example.test/propose-a-role/abc?role=r-1");
    expect(calls).toEqual([{ url: `/api/governance/open-proposals/${ID}/full-proposal-link`, method: "POST" }]);
    expect(calls[0].url).toBe(fullProposalLinkPath(ID));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("CONTROL: a reader who may not invite gets no button", () => {
    render(<WayInNote id={ID} conversation early={[]} mayInvite={false} />);
    expect(screen.queryByRole("button", { name: "Make a link to the full proposal" })).toBeNull();
  });
});
