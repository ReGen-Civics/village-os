// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import UnfinishedDoor from "./UnfinishedDoor";
import { draftKey } from "./applyDraft";

afterEach(() => window.localStorage.clear());

const keep = (roleId: string, over: Record<string, unknown> = {}, link = "") =>
  window.localStorage.setItem(draftKey(roleId, link), JSON.stringify({ v: 1, savedAt: new Date().toISOString(), step: 2, reached: 2, why: "I grow food.", roleName: "Garden Steward", ...over }));

describe("the way back to an unsent proposal, from the pages around the form", () => {
  it("draws nothing in a browser that keeps none", () => {
    const { container } = render(<UnfinishedDoor />);
    expect(container.innerHTML).toBe("");
  });

  it("names the role and opens the form on it, a personal link included", async () => {
    keep("r-garden", {}, "abc 1");
    render(<UnfinishedDoor />);
    const door = await screen.findByRole("link", { name: /Continue: Garden Steward/ });
    expect(door.getAttribute("href")).toBe("/propose-a-role/abc%201?role=r-garden");
  });

  it("offers no role that was only looked at", async () => {
    keep("r-looked", { why: "" });
    const { container } = render(<UnfinishedDoor />);
    await waitFor(() => expect(container.querySelector("[data-unfinished-proposals]")).toBeNull());
  });
});
