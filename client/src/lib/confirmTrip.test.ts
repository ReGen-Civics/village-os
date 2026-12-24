// @vitest-environment jsdom
/**
 * Arriving at the one thing left to press, on a page that is still filling: it is brought back each time the page grows, and
 * never once the reader has taken the page. In a browser, a role card drawn above it left a steward's button 1,400 px down.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arriveAt } from "./confirmTrip";

let high = 1000;
let button: HTMLButtonElement;
let top: number;
let goes: number;

beforeEach(() => {
  vi.useFakeTimers();
  high = 1000;
  top = 3000;
  goes = 0;
  Object.defineProperty(document.body, "scrollHeight", { configurable: true, get: () => high });
  button = document.body.appendChild(document.createElement("button"));
  button.getBoundingClientRect = () => ({ top, bottom: top + 44 }) as DOMRect;
  button.scrollIntoView = () => {
    goes++;
    top = 400;
  };
});
afterEach(() => {
  button.remove();
  Reflect.deleteProperty(document.body, "scrollHeight");
  vi.useRealTimers();
});
/** Something is drawn above it. */
const grow = () => {
  high += 1400;
  top += 1400;
};

describe("arriving at the one thing left to press", () => {
  it("brings it into view with the focus, and back again when the page grows above it", () => {
    const stop = arriveAt(() => button);
    vi.advanceTimersByTime(200);
    expect(document.activeElement).toBe(button);
    expect(top).toBe(400);
    grow();
    vi.advanceTimersByTime(200);
    expect(top).toBe(400);
    expect(goes).toBe(2);
    stop();
  });

  it("goes on until it is seen, in a column that stays put while the page scrolls", () => {
    let left = 7;
    button.scrollIntoView = () => {
      if (--left === 0) top = 400;
    };
    const stop = arriveAt(() => button);
    vi.advanceTimersByTime(200);
    expect(top).toBe(400);
    stop();
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])("lets go when the reader takes the page: %s", (input) => {
    arriveAt(() => button);
    vi.advanceTimersByTime(200);
    window.dispatchEvent(new Event(input));
    grow();
    vi.advanceTimersByTime(2000);
    expect(top).toBe(1800);
  });

  it("lets go by itself after ten seconds", () => {
    arriveAt(() => button);
    vi.advanceTimersByTime(10_500);
    grow();
    vi.advanceTimersByTime(2000);
    expect(top).toBe(1800);
  });

  it("moves nothing that is already in view", () => {
    top = 300;
    const stop = arriveAt(() => button);
    vi.advanceTimersByTime(200);
    expect(document.activeElement).toBe(button);
    expect(goes).toBe(0);
    stop();
  });
});
