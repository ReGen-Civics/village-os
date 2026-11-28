// @vitest-environment jsdom
/**
 * THE PAGE SKELETON (PASS-2, 28 Nov 2026): work two thirds and the side panel one third from 1280, one column below
 * with the panel as a sheet rising from a bar at the foot. The panel is a slot, drawn once.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { KitPage } from "./index";

afterEach(cleanup);

const page = (extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
  <KitPage panel={<p>Find anything, then Scarlet</p>} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" {...extra}>
    <h1>The Store</h1>
  </KitPage>
);

describe("KitPage", () => {
  it("lays the work at two thirds and the panel at one third from 1280", () => {
    const { container } = render(page());
    const grid = container.querySelector("[data-kit-page]")!;
    expect(grid.className).toContain("xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
    expect(grid.className).toContain("grid-cols-1");
    expect(screen.getByRole("heading", { name: "The Store" })).toBeTruthy();
  });

  it("draws the side panel's slot once, whatever the width", () => {
    render(page());
    expect(screen.getAllByText("Find anything, then Scarlet")).toHaveLength(1);
    expect(screen.getByRole("complementary", { name: "Scarlet and Find anything" })).toBeTruthy();
  });

  it("raises the panel as a sheet from the bar, and Escape lowers it with focus back on the bar", () => {
    const { container } = render(page({ dock: <button type="button">Save the price</button> }));
    const panel = container.querySelector("[data-kit-panel]")!;
    expect(panel.className).toContain("max-xl:invisible");
    const bar = screen.getByRole("button", { name: "Ask Scarlet or find anything" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: "Save the price" })).toBeTruthy();
    fireEvent.click(bar);
    expect(panel.hasAttribute("data-open")).toBe(true);
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.className).not.toContain("max-xl:invisible");
    expect(document.activeElement?.textContent).toContain("Close Scarlet and Find anything");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(panel.hasAttribute("data-open")).toBe(false);
    expect(document.activeElement).toBe(bar);
  });

  it("folds to a thin strip with one press, and the caller keeps it", () => {
    const onFoldChange = vi.fn();
    const { container, rerender } = render(page({ onFoldChange }));
    fireEvent.click(screen.getByRole("button", { name: "Fold Scarlet and Find anything away" }));
    expect(onFoldChange).toHaveBeenCalledWith(true);
    rerender(page({ onFoldChange, folded: true }));
    expect(container.querySelector("[data-kit-page]")!.className).toContain("xl:grid-cols-[minmax(0,1fr)_3rem]");
    expect(screen.getByRole("button", { name: "Open Scarlet and Find anything" })).toBeTruthy();
  });

  it("cannot fold where the caller keeps no memory of it", () => {
    render(page());
    expect(screen.queryByRole("button", { name: /Fold/ })).toBeNull();
  });

  it("puts a rail beside the reading column where the place has one", () => {
    const { container } = render(page({ rail: <nav aria-label="Ways in">Ways in</nav> }));
    expect(container.querySelector("[data-kit-rail]")).not.toBeNull();
    expect(container.querySelector("[data-kit-work]")!.className).toContain("lg:grid-cols-[14rem_minmax(0,1fr)]");
  });

  it("moves only where motion is welcome", () => {
    const { container } = render(page());
    const moving = Array.from(container.querySelectorAll("[class]"))
      .flatMap((el) => el.getAttribute("class")!.split(/\s+/))
      .filter((c) => /(^|:)(transition|animate|duration)/.test(c));
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) expect(c).toMatch(/motion-safe:/);
  });
});
