// @vitest-environment jsdom
/** A press that removes somebody's writing asks once more, and a second tap in the same place keeps it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RemoveKept } from "./RestoredNote";

afterEach(cleanup);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("asking twice", () => {
  it("does nothing on the first press, and puts the cursor on the answer that keeps it", async () => {
    const gone = vi.fn();
    render(<RemoveKept ask="Remove it" onYes={gone} />);
    expect(document.activeElement).toBe(document.body);
    press("Remove it");
    expect(gone).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("No, keep them"));
    // The question is still said, by the name of the pair.
    expect(screen.getByRole("group", { name: "Remove it" })).toBeTruthy();
    press("No, keep them");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Remove it"));
    expect(gone).not.toHaveBeenCalled();
  });

  it("removes on the second, and leaves the cursor to the page", async () => {
    const gone = vi.fn(() => document.getElementById("next")?.focus());
    render(<><input id="next" /><RemoveKept ask="Remove it" onYes={gone} /></>);
    press("Remove it");
    press("Yes, remove the words, files and photo");
    expect(gone).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove it" })).toBeTruthy());
    expect(document.activeElement?.id).toBe("next");
  });
});
