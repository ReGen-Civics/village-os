// @vitest-environment jsdom
/**
 * Taking a person to her figure and the button that accepts it, inside whatever scrolls them (the coordinator's
 * review of #1916). Measured on the review page: at 1280 the detail pane is sticky with its own scrollbar, its edge at
 * 810, her figure at 871 and the button at 1183, and scrolling the window left both under the pane's edge. At 390 the
 * field being typed in jumped 418px above the top.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { arriveAt, scrollDelta, windowView } from "./arriveAt";

const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
const at = <T extends Element>(el: T, top: number, bottom: number): T => {
  el.getBoundingClientRect = () => rect(top, bottom);
  return el;
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  delete (window as { visualViewport?: unknown }).visualViewport;
});

describe("how far one view scrolls", () => {
  it("MOVES NOTHING when what is asked for already shows", () => {
    expect(scrollDelta({ top: 0, bottom: 800 }, { top: 300, bottom: 500 })).toBe(0);
  });

  it("BRINGS A PLACE BELOW THE EDGE UP just far enough, clear of the edge", () => {
    expect(scrollDelta({ top: 0, bottom: 810 }, { top: 871, bottom: 1183 })).toBe(1183 - (810 - 16));
  });

  it("SHOWS THE FIELD BEING TYPED IN WITH THE PLACE, where both fit", () => {
    const by = scrollDelta({ top: 0, bottom: 800 }, { top: 700, bottom: 1000 }, { top: 500, bottom: 544 });
    expect(500 - by).toBeGreaterThanOrEqual(16);
    expect(1000 - by).toBeLessThanOrEqual(800 - 16);
  });

  it("NEVER SCROLLS THE FIELD BEING TYPED IN OUT OF SIGHT, where both do not fit: it stays, the place shows below it", () => {
    const by = scrollDelta({ top: 0, bottom: 400 }, { top: 380, bottom: 700 }, { top: 300, bottom: 344 });
    expect(300 - by).toBe(16);
  });
});

describe("taking a person there", () => {
  it("SCROLLS THE PANE THE PLACE SITS IN, and leaves the window where it is when the pane already shows", () => {
    const pane = document.createElement("div");
    pane.style.overflowY = "auto";
    Object.defineProperty(pane, "scrollHeight", { value: 2000 });
    Object.defineProperty(pane, "clientHeight", { value: 810 });
    pane.scrollBy = vi.fn() as never;
    const place = document.createElement("div");
    pane.appendChild(place);
    document.body.appendChild(pane);
    at(pane, 0, 810);
    at(place, 871, 1183);
    const win = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

    arriveAt(place, { smooth: true });

    expect(pane.scrollBy).toHaveBeenCalledWith({ top: 1183 - (810 - 16), behavior: "smooth" });
    expect(win).not.toHaveBeenCalled();
  });

  it("COUNTS THE BARS FIXED ACROSS THE TOP AND BOTTOM as covering what they cover, and never the pane the place sits in", () => {
    const bar = (position: string, top: number, bottom: number, width = 390) => {
      const el = document.createElement("div");
      el.style.position = position;
      el.getBoundingClientRect = () => ({ ...rect(top, bottom), width });
      document.body.appendChild(el);
      return el;
    };
    Object.defineProperty(window, "visualViewport", { value: { offsetTop: 0, height: 844, width: 390 }, configurable: true });
    bar("sticky", 0, 96);
    bar("fixed", 778, 844);
    // A narrow badge pinned to a corner covers nothing worth counting.
    bar("fixed", 0, 200, 60);
    const pane = bar("sticky", 0, 844);
    const place = document.createElement("div");
    pane.appendChild(place);
    expect(windowView(window, [place])).toEqual({ top: 96, bottom: 778 });
  });

  it("ON A PHONE, MEASURES WHAT THE KEYBOARD LEAVES and keeps the field being typed in on the screen", () => {
    const field = at(document.createElement("input"), 300, 344);
    const place = at(document.createElement("div"), 380, 700);
    document.body.append(field, place);
    // The keyboard is up: 400px of the screen shows.
    Object.defineProperty(window, "visualViewport", { value: { offsetTop: 0, height: 400 }, configurable: true });
    const win = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

    arriveAt(place, { keep: field, smooth: false });

    expect(win).toHaveBeenCalledWith({ top: 300 - 16, behavior: "auto" });
  });
});
