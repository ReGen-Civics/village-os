// @vitest-environment jsdom
/**
 * WHEN THE HUMAN CHECK IS FETCHED (pages/Entrance.tsx, `whenCheckNeeded`): at the visitor's first touch, key or
 * focus, or when the form is near the screen and the first view is drawn, whichever is first. Never twice, and
 * never after the form has gone.
 */
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

import { whenCheckNeeded } from "./Entrance";

type Seen = (entries: Array<{ isIntersecting: boolean }>) => void;

function fakeWindow(withObserver = true) {
  const listeners = new Map<string, Set<() => void>>();
  let seen: Seen | null = null;
  let watching = false;
  class Observer {
    constructor(cb: Seen) {
      seen = cb;
    }
    observe() {
      watching = true;
    }
    disconnect() {
      watching = false;
    }
  }
  const win = {
    addEventListener: (type: string, fn: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
    removeEventListener: (type: string, fn: () => void) => void listeners.get(type)?.delete(fn),
    ...(withObserver ? { IntersectionObserver: Observer } : {}),
  } as unknown as Window & { IntersectionObserver?: typeof IntersectionObserver };
  return {
    win,
    fire: (type: string) => listeners.get(type)?.forEach((fn) => fn()),
    listening: () => Array.from(listeners.values()).reduce((n, s) => n + s.size, 0),
    comeNear: (isIntersecting = true) => seen?.([{ isIntersecting }]),
    watching: () => watching,
  };
}

/** A promise the test settles by hand, standing in for "the first view is drawn". */
function drawnLater() {
  let draw!: () => void;
  const p = new Promise<void>((r) => (draw = r));
  return { drawn: () => p, draw };
}

const el = document.createElement("div");
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

describe("whenCheckNeeded", () => {
  for (const event of ["pointerdown", "keydown", "focusin", "touchstart", "click"]) {
    it(`starts at the visitor's first ${event}, before the first view is drawn`, () => {
      const w = fakeWindow();
      const start = vi.fn();
      whenCheckNeeded(el, start, w.win, drawnLater().drawn);
      expect(start).not.toHaveBeenCalled();
      w.fire(event);
      expect(start).toHaveBeenCalledTimes(1);
      // Started: nothing is left listening or watching.
      expect(w.listening()).toBe(0);
      expect(w.watching()).toBe(false);
    });
  }

  it("waits for the first view when the form is near the screen, then starts", async () => {
    const w = fakeWindow();
    const start = vi.fn();
    const later = drawnLater();
    whenCheckNeeded(el, start, w.win, later.drawn);
    w.comeNear();
    await settle();
    expect(start).not.toHaveBeenCalled();
    later.draw();
    await settle();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("does not start for a form that is nowhere near the screen", async () => {
    const w = fakeWindow();
    const start = vi.fn();
    whenCheckNeeded(el, start, w.win, () => Promise.resolve());
    w.comeNear(false);
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(w.watching()).toBe(true);
  });

  it("starts once when a touch and the drawn page both ask", async () => {
    const w = fakeWindow();
    const start = vi.fn();
    const later = drawnLater();
    whenCheckNeeded(el, start, w.win, later.drawn);
    w.comeNear();
    w.fire("pointerdown");
    later.draw();
    await settle();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("never starts after the form has gone", async () => {
    const w = fakeWindow();
    const start = vi.fn();
    const later = drawnLater();
    const stop = whenCheckNeeded(el, start, w.win, later.drawn);
    w.comeNear();
    stop();
    later.draw();
    w.fire("keydown");
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(w.listening()).toBe(0);
    expect(w.watching()).toBe(false);
  });

  it("starts at once in a browser that cannot watch the form", () => {
    const w = fakeWindow(false);
    const start = vi.fn();
    whenCheckNeeded(el, start, w.win, drawnLater().drawn);
    expect(start).toHaveBeenCalledTimes(1);
    expect(w.listening()).toBe(0);
  });
});
