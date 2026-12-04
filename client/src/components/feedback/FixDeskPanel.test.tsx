// @vitest-environment jsdom
/**
 * THE FIX DESK'S PANEL: it opens on what the root was asked for (the form with a pasted picture and the context
 * captured at the press, or a report's card), says it takes pictures so the root leaves pastes in it alone, closes on
 * Escape, and clears `#report-<id>` when a card goes back to the list.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/hooks/useGuideName", () => ({ useGuideName: () => ({ name: "Ceiba" }) }));
vi.mock("@/lib/gameApi", () => ({
  authToken: () => null,
  gameFetch: async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) }),
}));
vi.mock("./GuideFeedback", () => ({
  default: (p: { guide: string; shot?: File | null; context?: { path: string } }) => (
    <p data-testid="form">
      {p.guide} {p.shot?.name} {p.context?.path}
    </p>
  ),
}));

import FixDeskPanel from "./FixDeskPanel";
import { captureNow, type CaptureEnv } from "./fixDeskCapture";

const reading = (): CaptureEnv => {
  window.history.replaceState(null, "", "/quests?secret=1");
  return captureNow();
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("the fix desk's panel", () => {
  it("opens on the form with the pasted picture and the captured context, and takes pictures of its own", () => {
    render(<FixDeskPanel open={{ start: "form", shot: new File(["x"], "pasted.png"), capture: reading() }} onClose={() => {}} />);
    expect(screen.getByTestId("form").textContent).toContain("Ceiba pasted.png /quests");
    expect(document.querySelector("[data-takes-pictures]")).not.toBeNull();
    expect(screen.getByRole("dialog", { name: "Fixes & features" })).toBeInTheDocument();
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<FixDeskPanel open={{ start: "form", shot: null, capture: reading() }} onClose={onClose} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("opens a report's card at its id, and going back to the list clears the hash", async () => {
    window.history.replaceState(null, "", "/quests#report-zz");
    render(<FixDeskPanel open={{ start: "reports", report: "zz" }} onClose={() => {}} />);
    expect(await screen.findByText("This report is not one of yours, or it is no longer here.")).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "Your reports" }).click());
    expect(window.location.hash).toBe("");
    expect(await screen.findByRole("heading", { name: "Your reports (0)" })).toBeInTheDocument();
  });
});
