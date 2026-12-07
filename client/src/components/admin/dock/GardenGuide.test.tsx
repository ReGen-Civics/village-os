// @vitest-environment jsdom
/**
 * The guide's slot in the garden's side panel: while she is closed, a way back to her (mobile audit, 7 Dec 2026). On a
 * phone her close button sat just under the sheet's own close, and once pressed the side panel showed an empty box on
 * every later visit, because the choice is kept in the browser.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GuideSlot } from "./GardenGuide";
import { offerGuideSeat, resetGuideSeatForTests, setGuidePresent } from "./guideSeat";

afterEach(() => {
  cleanup();
  resetGuideSeatForTests();
});

describe("GuideSlot", () => {
  it("while she is closed, draws one press that opens her again, beside her empty slot", () => {
    const move = vi.fn();
    act(() => {
      setGuidePresent(true);
      offerGuideSeat("closed", move);
    });
    render(<GuideSlot />);
    fireEvent.click(screen.getByRole("button", { name: "Open the guide" }));
    expect(move).toHaveBeenCalledWith("docked");
    expect(document.querySelector("[data-guide-slot]")).not.toBeNull();
  });

  it("CONTROL: draws no such press while she is open, or while the village has her off", () => {
    act(() => {
      setGuidePresent(true);
      offerGuideSeat("docked", vi.fn());
    });
    const { unmount } = render(<GuideSlot />);
    expect(screen.queryByRole("button", { name: "Open the guide" })).toBeNull();
    unmount();
    act(() => {
      setGuidePresent(false);
      offerGuideSeat("closed", vi.fn());
    });
    render(<GuideSlot />);
    expect(screen.queryByRole("button", { name: "Open the guide" })).toBeNull();
  });
});
