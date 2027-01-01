// @vitest-environment jsdom
/**
 * THE OLD FEEDBACK TAB POINTS AT THE NEW BOARD (the live test of 1.4.47, 4 Dec 2026). An admin who chose the old admin
 * dashboard on this device found a new report under Today's "Fixes & features", and "Open it" went to the old Feedback
 * tab, its raw status ladder and none of the board. The old admin goes away on 12 Dec 2026, so the small honest thing:
 * the old tab now opens with one plain notice that the board lives in the Garden, and one button that goes there, the
 * way "Return to the garden" does (this person's device setting cleared), landing on The Fire's Fixes & features view.
 * A village whose garden is off has no board to point at, so there the notice is not drawn.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/AuthContext")>()),
  useOptionalAuth: () => ({ user: { id: "m-faye" } }),
}));

import { FeedbackAdminTab } from "./Admin";
import { GARDEN_CHOICE_EVENT, GARDEN_DIAL_KEPT, oldAdminChosen } from "@/components/admin/gardenMount/useGardenDial";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: [], relayOn: false }) })));
  window.history.replaceState(null, "", "/admin?tab=feedback");
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

const NOTICE = /The board for these now lives in the Garden/;

describe("the old Feedback tab's notice", () => {
  it("says where the board lives, and its one button returns this person to the garden on The Fire's Fixes & features", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    localStorage.setItem("admin.gardenOldAdmin:m-faye", "1");
    const told = vi.fn();
    window.addEventListener(GARDEN_CHOICE_EVENT, told);
    render(<FeedbackAdminTab password="pw" />);
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    // It sits at the top of the tab, before the tab's own heading.
    const notice = document.querySelector("[data-feedback-moved]")!;
    const heading = screen.getByRole("heading", { name: "Feedback" });
    expect(notice.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Open the board in the Garden" }));
    expect(window.location.pathname + window.location.search).toBe("/admin?place=fire&view=fixes");
    expect(oldAdminChosen("m-faye")).toBe(false);
    expect(told).toHaveBeenCalled();
    window.removeEventListener(GARDEN_CHOICE_EVENT, told);
  });

  it("is not drawn where the village's garden is off", () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "0");
    render(<FeedbackAdminTab password="pw" />);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
