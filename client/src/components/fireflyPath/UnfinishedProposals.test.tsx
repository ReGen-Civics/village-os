// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { keepsAny } from "./draftKeyStart";
import UnfinishedProposals from "./UnfinishedProposals";
import { draftKey } from "./applyDraft";

afterEach(() => window.localStorage.clear());

const keep = (roleId: string, over: Record<string, unknown> = {}, link = "") =>
  window.localStorage.setItem(draftKey(roleId, link), JSON.stringify({ v: 1, savedAt: new Date().toISOString(), step: 2, reached: 2, why: "I grow food.", roleName: "Garden Steward", ...over }));

describe("the way back to an unsent proposal, from the pages around the form", () => {
  it("is asked for only in a browser that keeps one, and draws nothing where none is kept", () => {
    expect(keepsAny()).toBe(false);
    const { container } = render(<UnfinishedProposals />);
    expect(container.innerHTML).toBe("");
    keep("r-garden");
    expect(keepsAny()).toBe(true);
  });

  it("names the role and opens the form on it, a personal link included", async () => {
    keep("r-garden", {}, "abc 1");
    render(<UnfinishedProposals />);
    const door = await screen.findByRole("link", { name: /Continue: Garden Steward/ });
    // `early`, so a role that opens later opens on their words and not on its waitlist (ProposeARole.wayIn.test.tsx).
    expect(door.getAttribute("href")).toBe("/propose-a-role/abc%201?role=r-garden&early=1");
  });

  it("offers one whose role has no name here all the same", async () => {
    keep("r-garden", { roleName: undefined });
    render(<UnfinishedProposals />);
    expect((await screen.findByRole("link", { name: /Continue your proposal/ })).getAttribute("href")).toContain("role=r-garden");
  });

  it("takes one out of this browser on the second press, and says so where the cursor goes", async () => {
    keep("r-garden");
    render(<UnfinishedProposals />);
    fireEvent.click(await screen.findByRole("button", { name: "Not yours, or already sent? Remove it from this browser" }));
    expect(window.localStorage.getItem(draftKey("r-garden", ""))).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove the words, files and photo" }));
    expect(window.localStorage.getItem(draftKey("r-garden", ""))).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Removed from this browser."));
  });

  it("shows nobody what a signed-in person wrote: signed out, it says to sign in for it", async () => {
    window.localStorage.setItem(draftKey("r-garden", "", "ana@example.test"), JSON.stringify({ v: 1, savedAt: new Date().toISOString(), step: 2, reached: 2, why: "I grow food.", roleName: "Garden Steward" }));
    const { container } = render(<UnfinishedProposals />);
    expect(await screen.findByText("Did you write here while signed in? Sign in again, and your words come back.")).toBeTruthy();
    expect(container.textContent).not.toContain("Garden Steward");
  });

  it("offers no role that was only looked at", async () => {
    keep("r-looked", { why: "" });
    const { container } = render(<UnfinishedProposals />);
    await waitFor(() => expect(container.querySelector("[data-unfinished-proposals]")).toBeNull());
  });
});
