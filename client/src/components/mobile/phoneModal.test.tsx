// @vitest-environment jsdom
/**
 * A PHONE'S SHEET ON A DESK (phoneModal.ts): out of sight there, so it is no modal and the corner's button may stand. It
 * is the same sheet all the while: somebody who turns a tablet with it open keeps what they typed in it.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { i18n } from "@lingui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SeatSheet from "@/components/power/SeatSheet";

i18n.load("en", {});
i18n.activate("en");

let wide = false;
const listeners = new Set<() => void>();
const turn = (to: boolean) => act(() => { wide = to; listeners.forEach((l) => l()); });

beforeEach(() => {
  wide = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query === "not all and (min-width: 48rem)" && !wide; },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); listeners.clear(); });

describe("a sheet that a phone shows and a desk does not", () => {
  it("is a modal on a phone, is none on a desk, and keeps what was typed through every turn", async () => {
    render(<SeatSheet label="Water Keeper" onClose={() => undefined}><textarea aria-label="Why you" /></SeatSheet>);
    const sheet = screen.getByRole("dialog", { name: "Water Keeper" });
    const box = screen.getByLabelText("Why you") as HTMLTextAreaElement;
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    await userEvent.type(box, "I know every spring here");

    turn(true);
    expect(sheet.hasAttribute("aria-modal")).toBe(false);
    expect(screen.getByLabelText("Why you"), "the same box, still in the page").toBe(box);
    expect(box.value).toBe("I know every spring here");

    turn(false);
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(box.value).toBe("I know every spring here");
  });

  it("opened on a desk, says from its first moment that it is no modal", () => {
    wide = true;
    render(<SeatSheet label="Water Keeper" onClose={() => undefined}>words</SeatSheet>);
    expect(screen.getByRole("dialog", { name: "Water Keeper" }).hasAttribute("aria-modal")).toBe(false);
  });

  it("stops listening when it closes", () => {
    const { unmount } = render(<SeatSheet label="Water Keeper" onClose={() => undefined}>words</SeatSheet>);
    expect(listeners.size).toBe(1);
    unmount();
    expect(listeners.size).toBe(0);
  });
});
