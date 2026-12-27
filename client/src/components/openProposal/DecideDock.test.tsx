// @vitest-environment jsdom
/**
 * The steward's decision floats within thumb reach on a phone while its card is
 * still further down, rests in the card once reached, never floats on a desktop,
 * and gives the bottom of the screen to the save bar while changes wait.
 * The row is always the SAME buttons: floating never copies them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import DecideDock from "./DecideDock";
import { resetUnsavedForTests, setUnsaved } from "@/lib/unsavedChanges";

type Fire = (entry: { isIntersecting: boolean; top: number }) => void;
let fire: Fire = () => {};

function stubScreen(phone: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: phone && q.includes("max-width"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  class IO {
    cb: (e: unknown[]) => void;
    constructor(cb: (e: unknown[]) => void) {
      this.cb = cb;
      fire = ({ isIntersecting, top }) => this.cb([{ isIntersecting, boundingClientRect: { top } }]);
    }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", IO);
}

const dock = () => document.querySelector("[data-decide-dock]")?.getAttribute("data-decide-dock");

function draw() {
  render(
    <DecideDock label="For the village" note="Something waits">
      <button type="button">Accept the proposal</button>
    </DecideDock>,
  );
}

describe("DecideDock", () => {
  beforeEach(() => resetUnsavedForTests());
  afterEach(() => {
    cleanup();
    resetUnsavedForTests();
    vi.unstubAllGlobals();
  });

  it("floats the one row above the bottom of a phone while the card is below, and rests once reached", () => {
    stubScreen(true);
    draw();
    act(() => fire({ isIntersecting: false, top: 5000 }));
    expect(dock()).toBe("floating");
    expect(screen.getByRole("region", { name: "For the village" })).toBeTruthy();
    expect(screen.getByText("Something waits")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Accept the proposal" })).toHaveLength(1);

    act(() => fire({ isIntersecting: true, top: 600 }));
    expect(dock()).toBe("resting");
    expect(screen.queryByRole("region", { name: "For the village" })).toBeNull();
  });

  it("tells its row when it floats, for a thumb's width of words, and stands clear of the garden's foot (23 Dec 2026)", () => {
    stubScreen(true);
    const foot = document.createElement("div");
    foot.setAttribute("data-kit-foot", "");
    foot.getBoundingClientRect = () => ({ height: 120, top: window.innerHeight - 184, bottom: window.innerHeight - 64 }) as DOMRect;
    document.body.appendChild(foot);
    try {
      render(<DecideDock label="Our review">{(floating) => <button type="button">{floating ? "Invite" : "Invite to the conversations"}</button>}</DecideDock>);
      expect(screen.getByRole("button", { name: "Invite to the conversations" })).toBeTruthy();
      act(() => fire({ isIntersecting: false, top: 5000 }));
      expect(screen.getByRole("button", { name: "Invite" })).toBeTruthy();
      expect(screen.getByRole("region", { name: "Our review" }).style.bottom).toBe("184px");
      // Flush on it: any space under the card shows a slice of the page going by.
      expect(screen.getByRole("region", { name: "Our review" }).className).not.toMatch(/(^| )(p|pb|py|mb|my)-/);
    } finally {
      foot.remove();
    }
  });

  it("does not float once the card has been scrolled past", () => {
    stubScreen(true);
    draw();
    act(() => fire({ isIntersecting: false, top: -400 }));
    expect(dock()).toBe("resting");
  });

  it("never floats on a desktop", () => {
    stubScreen(false);
    draw();
    act(() => fire({ isIntersecting: false, top: 5000 }));
    expect(dock()).toBe("resting");
  });

  it("rests while changes wait to be saved, so the save bar has the bottom of the screen", () => {
    stubScreen(true);
    draw();
    act(() => fire({ isIntersecting: false, top: 5000 }));
    expect(dock()).toBe("floating");
    act(() => setUnsaved("terms", 1));
    expect(dock()).toBe("resting");
    act(() => setUnsaved("terms", 0));
    expect(dock()).toBe("floating");
  });
});
