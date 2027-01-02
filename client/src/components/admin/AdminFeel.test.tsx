// @vitest-environment jsdom
/**
 * "ON THIS DEVICE", at the foot of the Fire's home: where Admin opens, the tour and the small switches. Each is one press,
 * and the short tour can be seen again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FeelSettings, TourCard } from "./AdminFeel";
import { firstSearch } from "./adminFeelState";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/admin");
  vi.stubGlobal("scrollTo", vi.fn());
  window.scrollTo = globalThis.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("On this device", () => {
  it("opens Admin on the Fire once its box is ticked, and on the grounds again when it is not", () => {
    render(<FeelSettings garden />);
    const box = screen.getByRole("checkbox", { name: "Open on the Fire instead of the grounds" }) as HTMLInputElement;
    expect([box.checked, firstSearch()]).toEqual([false, ""]);
    fireEvent.click(box);
    expect([box.checked, firstSearch()]).toEqual([true, "?place=fire&view=today"]);
    fireEvent.click(box);
    expect([box.checked, firstSearch()]).toEqual([false, ""]);
  });

  it("shows the short tour again from its first step, even where the tour was switched off", () => {
    localStorage.setItem("admin.tourSeen", "1");
    localStorage.setItem("admin.feel.tour", "0");
    render(<><TourCard /><FeelSettings garden /></>);
    expect(screen.queryByRole("region", { name: "Tour" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Replay the short tour" }));
    expect(screen.getByRole("region", { name: "Tour" }).textContent).toContain("Step 1 of");
    expect(window.scrollTo).toHaveBeenCalled();
    expect((screen.getByRole("checkbox", { name: "Tour" }) as HTMLInputElement).checked).toBe(true);
  });

  it("holds no switch that hides pages: whoever holds Admin sees the whole map", () => {
    render(<FeelSettings garden />);
    expect(screen.queryByText(/everything/i)).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  });
});
