// @vitest-environment jsdom
/**
 * FIND ANYTHING'S FIRST PRESS: the dialog is a lazy chunk, and the letters typed while it is on its way start its
 * field instead of landing on the page. The chunk is held back here until the test lets it arrive, which is the
 * first press on a slow phone. Invented places only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

let arrive!: () => void;
const arrived = new Promise<void>((done) => (arrive = done));
vi.mock("./FindAnythingDialog", async (actual) => {
  await arrived;
  return actual();
});

import { FindAnything } from "./FindAnything";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any) =>
      String(url).endsWith("/api/work-with-us-config")
        ? { ok: true, status: 200, json: async () => ({ assistantName: "Sol" }) }
        : {
            ok: true,
            status: 200,
            json: async () => ({ people: false, guide: { name: "Sol", available: false }, entries: [{ id: "role:garden-lead", kind: "role", title: "Garden Lead", help: "Keeps the food forest growing.", path: "/roles/garden-lead" }] }),
          },
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Find anything's first press", () => {
  it("holds the letters typed while the dialog is on its way and starts the field with them", async () => {
    render(
      <>
        <input aria-label="Somewhere else" />
        <FindAnything />
      </>,
    );
    const elsewhere = screen.getByLabelText("Somewhere else") as HTMLInputElement;
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: "k", ctrlKey: true });
    // The chunk is not here yet: each letter is held, and the page's own field never sees it.
    for (const key of ["g", "a", "r"]) expect(fireEvent.keyDown(elsewhere, { key })).toBe(false);
    // A shortcut and a named key are never held: they stay the page's.
    expect(fireEvent.keyDown(elsewhere, { key: "c", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(elsewhere, { key: "Tab" })).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();

    arrive();
    const d = await screen.findByRole("dialog", { name: "Find anything" });
    const field = within(d).getByRole("combobox") as HTMLInputElement;
    await waitFor(() => expect(field).toHaveFocus());
    expect(field.value).toBe("gar");
    expect(field.selectionStart).toBe(3);
    expect(await within(d).findByText("Garden Lead")).toBeTruthy();
    // The field has the keys now: nothing is held for it any more.
    expect(fireEvent.keyDown(elsewhere, { key: "q" })).toBe(true);
  });
});
