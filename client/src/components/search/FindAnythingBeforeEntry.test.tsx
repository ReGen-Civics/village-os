// @vitest-environment jsdom
/**
 * SEARCH BEFORE ENTRY (the visitor audit, 27 Dec 2026). A visitor who has not passed the portal entrance is refused
 * the search index (401 `entrance_required`, server/lib/entrance.ts). The dialog says so in plain words; it used to
 * say the search could not load, which read as a fault. A real failure still says it could not load.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FindAnything } from "./FindAnything";
import { INDEX_URL, forgetFindIndex } from "./FindAnythingDialog";

let indexAnswer: { status: number; body: unknown };

beforeEach(() => {
  forgetFindIndex();
  window.history.replaceState({}, "", "/");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      if (String(url).endsWith(INDEX_URL)) return { ok: indexAnswer.status < 400, status: indexAnswer.status, json: async () => indexAnswer.body };
      return { ok: true, status: 200, json: async () => ({}) };
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async () => {
  render(<FindAnything />);
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  return screen.findByRole("dialog", { name: "Find anything" });
};

describe("Find anything, before the portal entrance", () => {
  it("says to enter first when the entrance refuses the index, and never that search could not load", async () => {
    indexAnswer = { status: 401, body: { error: "entrance_required", message: "Enter the portal first: a name and an email address are all it asks." } };
    const d = await open();
    await waitFor(() => expect(within(d).getByText("Enter first, then search.")).toBeTruthy());
    expect(within(d).queryByText(/Search could not load/)).toBeNull();
  });

  it("still says search could not load when the index fails for any other reason", async () => {
    for (const answer of [{ status: 500, body: { error: "unavailable" } }, { status: 401, body: { error: "auth_required" } }]) {
      indexAnswer = answer;
      forgetFindIndex();
      const d = await open();
      await waitFor(() => expect(within(d).getByText("Search could not load just now. The menu still has every page.")).toBeTruthy());
      expect(within(d).queryByText("Enter first, then search.")).toBeNull();
      cleanup();
    }
  });
});
