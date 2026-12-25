// @vitest-environment jsdom
/**
 * THE SIDE PANEL SIZED BY HAND, AND AT FULL SIZE (Rye, 29 Nov 2026: "I should be able to size my agent bar over here by
 * dragging the side AND the (expand/contract arrows on the top right don't do anything right now except add a new
 * question, should make it full size and contract)").
 *
 * jsdom lays nothing out, so what is held here is the contract: the handle exists only where the caller keeps a width,
 * it is a vertical separator with its value, its keys and its double-press move the width the caller is told, the width
 * is clamped to 320 px and to the smaller of 60% of the window and what leaves the grounds their 880 px, and full size and a kept width reach the page as the attributes kit.css
 * reads. The measured widths at 1440, 1280 and 390 are a browser's to prove (scripts/check-garden-doors.mjs).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KIT_PANEL_MIN_PX, KIT_PULL_PX, KIT_ROOM_MIN_PX, KIT_WORK_MIN_PX, KitPage, clampPanelWidth } from "./KitPage";

afterEach(cleanup);

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, "kit.css"), "utf8");

const page = (extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
  <KitPage panel={<p>Find anything, then Scarlet</p>} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" {...extra}>
    <h1>The grounds</h1>
  </KitPage>
);

describe("clampPanelWidth", () => {
  it("holds a width between 320 px and 60% of the window", () => {
    expect(clampPanelWidth(100, 1440)).toBe(320);
    expect(clampPanelWidth(500, 1440)).toBe(500);
    expect(clampPanelWidth(5000, 1440)).toBe(864);
    expect(clampPanelWidth(5000, 1280)).toBe(768);
    // A window so narrow that 60% is under the floor keeps the floor.
    expect(clampPanelWidth(5000, 400)).toBe(KIT_PANEL_MIN_PX);
  });

  it("leaves the work the width the grounds need, where the page is known", () => {
    // A 1408 px page (1440 less its gutters): the work keeps 880 px and the 24 px gap, so the panel may reach 504.
    expect(clampPanelWidth(5000, 1440, 1408)).toBe(1408 - KIT_WORK_MIN_PX - 24);
    // At 1280 that leaves little more than the standard 340: the grounds' floor wins over the window's share.
    expect(clampPanelWidth(5000, 1280, 1248)).toBe(344);
    // A page too narrow for both keeps the panel's own floor.
    expect(clampPanelWidth(5000, 1000, 1000)).toBe(KIT_PANEL_MIN_PX);
  });

  it("gives the edge a real way to go in a room at 1280, where no map needs the width", () => {
    const widest = clampPanelWidth(5000, 1280, 1248, KIT_ROOM_MIN_PX);
    expect(widest).toBe(1248 - KIT_ROOM_MIN_PX - 24);
    expect(widest - KIT_PANEL_MIN_PX).toBeGreaterThan(200);
  });
});

describe("the panel's inner edge", () => {
  it("is drawn only where the caller keeps a width", () => {
    render(page());
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("is a vertical separator named for the panel and says its width", () => {
    render(page({ panelWidth: 400, onPanelWidthChange: () => {} }));
    const edge = screen.getByRole("separator", { name: "Resize Scarlet and Find anything" });
    expect(edge.getAttribute("aria-orientation")).toBe("vertical");
    expect(edge.getAttribute("aria-valuenow")).toBe("400");
    expect(edge.getAttribute("aria-valuemin")).toBe("320");
    expect(edge.getAttribute("aria-valuetext")).toBe("400 pixels wide");
    expect(edge.tabIndex).toBe(0);
  });

  it("moves with the keys: left widens, right narrows, Home and End go to the limits, Enter returns the standard width", () => {
    const told = vi.fn();
    render(page({ panelWidth: 400, onPanelWidthChange: told }));
    const edge = screen.getByRole("separator");
    fireEvent.keyDown(edge, { key: "ArrowLeft" });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    fireEvent.keyDown(edge, { key: "Home" });
    fireEvent.keyDown(edge, { key: "End" });
    fireEvent.keyDown(edge, { key: "Enter" });
    expect(told.mock.calls.map((c) => c[0])).toEqual([416, 384, 320, clampPanelWidth(Number.MAX_SAFE_INTEGER, window.innerWidth), null]);
  });

  it("returns the standard width on a double-press", () => {
    const told = vi.fn();
    render(page({ panelWidth: 500, onPanelWidthChange: told }));
    fireEvent.doubleClick(screen.getByRole("separator"));
    expect(told).toHaveBeenCalledWith(null);
  });

  it("follows a pointer drag and tells the caller once, on release", () => {
    const told = vi.fn();
    const { container } = render(page({ panelWidth: 400, onPanelWidthChange: told }));
    const edge = screen.getByRole("separator");
    fireEvent.pointerDown(edge, { button: 0, clientX: 600, pointerId: 1 });
    fireEvent.pointerMove(edge, { clientX: 500, pointerId: 1 });
    // While dragging, the page already draws the new width.
    expect((container.querySelector("[data-kit-page]") as HTMLElement).style.getPropertyValue("--kit-panel-w")).toBe("500px");
    expect(told).not.toHaveBeenCalled();
    fireEvent.pointerUp(edge, { clientX: 500, pointerId: 1 });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledWith(500);
  });

  it("asks for the whole area when it is pulled a good way past its widest, or End is pressed again there, and not before", () => {
    const told = vi.fn();
    const pulled = vi.fn();
    const widest = clampPanelWidth(Number.MAX_SAFE_INTEGER, window.innerWidth);
    render(page({ panelWidth: widest - 10, onPanelWidthChange: told, onPanelPulled: pulled }));
    const edge = screen.getByRole("separator");
    const pull = (by: number) => {
      fireEvent.pointerDown(edge, { button: 0, clientX: 900, pointerId: 1 });
      fireEvent.pointerMove(edge, { clientX: 900 - by, pointerId: 1 });
      fireEvent.pointerUp(edge, { clientX: 900 - by, pointerId: 1 });
    };
    pull(10 + KIT_PULL_PX);
    expect(pulled).not.toHaveBeenCalled();
    expect(told).toHaveBeenLastCalledWith(widest);
    pull(11 + KIT_PULL_PX);
    expect(pulled).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(1);
    // End first goes to the widest; there, it asks for the whole area.
    fireEvent.keyDown(edge, { key: "End" });
    expect(pulled).toHaveBeenCalledTimes(1);
    cleanup();
    render(page({ panelWidth: widest, onPanelWidthChange: told, onPanelPulled: pulled }));
    fireEvent.keyDown(screen.getByRole("separator"), { key: "End" });
    expect(pulled).toHaveBeenCalledTimes(2);
  });

  it("is not drawn while the panel is folded or at full size", () => {
    const { rerender } = render(page({ panelWidth: 400, onPanelWidthChange: () => {}, folded: true, onFoldChange: () => {} }));
    expect(screen.queryByRole("separator")).toBeNull();
    rerender(page({ panelWidth: 400, onPanelWidthChange: () => {}, panelFull: true }));
    expect(screen.queryByRole("separator")).toBeNull();
  });
});

describe("the width and full size reach kit.css", () => {
  it("puts a kept width on the page as --kit-panel-w, clamped to this window", () => {
    const { container } = render(page({ panelWidth: 99999, onPanelWidthChange: () => {} }));
    const root = container.querySelector("[data-kit-page]") as HTMLElement;
    expect(root.hasAttribute("data-panel-w")).toBe(true);
    expect(root.style.getPropertyValue("--kit-panel-w")).toBe(`${clampPanelWidth(99999, window.innerWidth)}px`);
  });

  it("marks full size, and drops the kept width while full", () => {
    const { container } = render(page({ panelWidth: 500, onPanelWidthChange: () => {}, panelFull: true }));
    const root = container.querySelector("[data-kit-page]") as HTMLElement;
    expect(root.hasAttribute("data-panel-full")).toBe(true);
    expect(root.hasAttribute("data-panel-w")).toBe(false);
  });

  it("has the rules: a kept width wins over both standard widths, full size takes the row and sets the work aside, no handle below 1280", () => {
    expect(css).toMatch(/\.kit-page\[data-panel-w\]:not\(\[data-folded\]\):not\(\[data-no-panel\]\) \{ grid-template-columns: minmax\(0, 1fr\) var\(--kit-panel-w\); \}/);
    expect(css).toMatch(/\.kit-page\[data-panel-full\]:not\(\[data-folded\]\):not\(\[data-no-panel\]\) \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(css).toMatch(/\.kit-page\[data-panel-full\] > \.kit-work \{ display: none; \}/);
    expect(css).toMatch(/\n\.kit-resize \{ display: none; \}/);
  });
});
