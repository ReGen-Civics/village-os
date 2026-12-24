import { afterEach, describe, expect, it, vi } from "vitest";
import {
  afterFirstDraw,
  afterFirstView,
  expectFirstPage,
  firstDrawDone,
  firstPageDrawn,
  firstViewDone,
  forgetFirstPage,
  holdFirstView,
  IDLE_TIMEOUT_MS,
  NEXT_WAIT_MS,
  NO_IDLE_WAIT_MS,
  PAGE_DRAW_LIMIT_MS,
  quietUntilTouched,
  TOUCH_EVENTS,
  whenPagePainted,
} from "./afterFirstView";

afterEach(forgetFirstPage);

/** A window that records what was asked of it, so the order can be driven by hand. */
function fakeWindow(readyState: DocumentReadyState, idle = true) {
  const listeners: Array<() => void> = [];
  const idleCalls: Array<{ cb: () => void; timeout?: number }> = [];
  const timers: Array<{ cb: () => void; ms: number }> = [];
  const win = {
    document: { readyState },
    addEventListener: (name: string, cb: () => void) => {
      if (name === "load") listeners.push(cb);
    },
    setTimeout: (cb: () => void, ms: number) => {
      timers.push({ cb, ms });
      return 0;
    },
    ...(idle ? { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => idleCalls.push({ cb, timeout: opts?.timeout }) } : {}),
  };
  return { win: win as never, listeners, idleCalls, timers };
}

describe("afterFirstView", () => {
  it("waits for load, then for an idle moment", () => {
    const w = fakeWindow("loading");
    const task = vi.fn();
    afterFirstView(task, w.win);
    expect(task).not.toHaveBeenCalled();
    expect(w.idleCalls).toHaveLength(0);
    w.listeners[0]();
    expect(task).not.toHaveBeenCalled();
    expect(w.idleCalls[0].timeout).toBe(IDLE_TIMEOUT_MS);
    w.idleCalls[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("asks for idle at once on a page that has already loaded", () => {
    const w = fakeWindow("complete");
    const task = vi.fn();
    afterFirstView(task, w.win);
    expect(w.listeners).toHaveLength(0);
    w.idleCalls[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("falls back to a short wait where the browser has no idle callback", () => {
    const w = fakeWindow("complete", false);
    const task = vi.fn();
    afterFirstView(task, w.win);
    expect(w.timers[0].ms).toBe(NO_IDLE_WAIT_MS);
    w.timers[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("runs the task once however often the browser calls back, and swallows its failure", () => {
    const w = fakeWindow("complete");
    const task = vi.fn(() => {
      throw new Error("late extra");
    });
    afterFirstView(task, w.win);
    expect(() => {
      w.idleCalls[0].cb();
      w.idleCalls[0].cb();
    }).not.toThrow();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("firstViewDone resolves at the same moment", async () => {
    const w = fakeWindow("complete");
    let done = false;
    const p = firstViewDone(w.win).then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    w.idleCalls[0].cb();
    await p;
    expect(done).toBe(true);
  });
});

describe("loaded is not drawn", () => {
  it("waits for the page the shell is expecting, then for idle", () => {
    const w = fakeWindow("complete");
    const task = vi.fn();
    expectFirstPage(w.win);
    afterFirstView(task, w.win);
    expect(w.idleCalls).toHaveLength(0);
    firstPageDrawn();
    expect(task).not.toHaveBeenCalled();
    w.idleCalls[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("waits for a picture the first view is still fetching, after the page has drawn", () => {
    const w = fakeWindow("complete");
    const task = vi.fn();
    expectFirstPage(w.win);
    const pictureShown = holdFirstView(w.win);
    afterFirstView(task, w.win);
    firstPageDrawn();
    expect(w.idleCalls).toHaveLength(0);
    pictureShown();
    pictureShown();
    expect(w.idleCalls).toHaveLength(1);
  });

  it("lets go by itself when a page never says it has drawn", () => {
    const w = fakeWindow("complete");
    const task = vi.fn();
    expectFirstPage(w.win);
    afterFirstView(task, w.win);
    const limit = w.timers.find((t) => t.ms === PAGE_DRAW_LIMIT_MS)!;
    limit.cb();
    expect(w.idleCalls).toHaveLength(1);
    // The page saying so afterwards changes nothing.
    firstPageDrawn();
    expect(w.idleCalls).toHaveLength(1);
  });

  it("expects one page per load, and a page nobody expected holds nothing", () => {
    const w = fakeWindow("complete");
    firstPageDrawn();
    afterFirstView(vi.fn(), w.win);
    expect(w.idleCalls).toHaveLength(1);
    expectFirstPage(w.win);
    expectFirstPage(w.win);
    expect(w.timers.filter((t) => t.ms === PAGE_DRAW_LIMIT_MS)).toHaveLength(1);
  });
});

describe("one extra per idle moment", () => {
  it("runs the extras in the order they asked, one for each idle moment", () => {
    const w = fakeWindow("complete");
    const ran: string[] = [];
    afterFirstView(() => ran.push("sounds"), w.win);
    afterFirstView(() => ran.push("corner"), w.win);
    afterFirstView(() => ran.push("title"), w.win);
    expect(w.idleCalls).toHaveLength(1);
    w.idleCalls[0].cb();
    expect(ran).toEqual(["sounds"]);
    expect(w.idleCalls).toHaveLength(2);
    w.idleCalls[1].cb();
    w.idleCalls[2].cb();
    expect(ran).toEqual(["sounds", "corner", "title"]);
    expect(w.idleCalls).toHaveLength(3);
  });

  it("keeps a short wait between extras where the browser has no idle callback", () => {
    const w = fakeWindow("complete", false);
    const ran: number[] = [];
    afterFirstView(() => ran.push(1), w.win);
    afterFirstView(() => ran.push(2), w.win);
    expect(w.timers.map((t) => t.ms)).toEqual([NO_IDLE_WAIT_MS]);
    w.timers[0].cb();
    expect(w.timers.map((t) => t.ms)).toEqual([NO_IDLE_WAIT_MS, NEXT_WAIT_MS]);
    w.timers[1].cb();
    expect(ran).toEqual([1, 2]);
  });

  it("starts a new line for an extra that asks after the line has emptied", () => {
    const w = fakeWindow("complete");
    const first = vi.fn();
    const later = vi.fn();
    afterFirstView(first, w.win);
    w.idleCalls[0].cb();
    afterFirstView(later, w.win);
    expect(w.idleCalls).toHaveLength(2);
    w.idleCalls[1].cb();
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("a failing extra does not hold up the next", () => {
    const w = fakeWindow("complete");
    const next = vi.fn();
    afterFirstView(() => {
      throw new Error("late extra");
    }, w.win);
    afterFirstView(next, w.win);
    w.idleCalls[0].cb();
    w.idleCalls[1].cb();
    expect(next).toHaveBeenCalledTimes(1);
  });
});

/** A window whose touches are fired by hand. */
function touchWindow() {
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    addEventListener: (type: string, fn: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
    removeEventListener: (type: string, fn: () => void) => void listeners.get(type)?.delete(fn),
  };
  return {
    win: win as never,
    fire: (type: string) => Array.from(listeners.get(type) ?? []).forEach((fn) => fn()),
    listening: () => Array.from(listeners.values()).reduce((n, set) => n + set.size, 0),
  };
}

describe("a page that leads nowhere until its visitor acts", () => {
  for (const event of TOUCH_EVENTS) {
    it(`holds the shell's extras until the visitor's first ${event}`, () => {
      const w = fakeWindow("complete");
      const t = touchWindow();
      quietUntilTouched(t.win);
      const task = vi.fn();
      afterFirstView(task, w.win);
      // Loaded and drawn, and still nothing is asked of the browser.
      expect(w.idleCalls).toHaveLength(0);
      t.fire(event);
      expect(task).not.toHaveBeenCalled();
      w.idleCalls[0].cb();
      expect(task).toHaveBeenCalledTimes(1);
      expect(t.listening()).toBe(0);
    });
  }

  // Named, and not only in the loop above: the loop reads the list, so it would not miss a name that left it.
  it("lets go for a screen reader's press, which can reach the page as a click and nothing else", () => {
    const w = fakeWindow("complete");
    const t = touchWindow();
    quietUntilTouched(t.win);
    const task = vi.fn();
    afterFirstView(task, w.win);
    t.fire("click");
    w.idleCalls[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("does not hold the page's own later pieces", () => {
    const w = fakeWindow("complete");
    quietUntilTouched(touchWindow().win);
    const own = vi.fn();
    const extra = vi.fn();
    afterFirstView(extra, w.win);
    afterFirstDraw(own, w.win);
    expect(w.idleCalls).toHaveLength(1);
    w.idleCalls[0].cb();
    expect(own).toHaveBeenCalledTimes(1);
    expect(extra).not.toHaveBeenCalled();
  });

  it("still waits for the first view before either kind", () => {
    const w = fakeWindow("complete");
    const t = touchWindow();
    const release = holdFirstView(w.win);
    quietUntilTouched(t.win);
    const own = vi.fn();
    const extra = vi.fn();
    afterFirstDraw(own, w.win);
    afterFirstView(extra, w.win);
    t.fire("pointerdown");
    expect(w.idleCalls).toHaveLength(0);
    release();
    w.idleCalls[0].cb();
    w.idleCalls[1].cb();
    expect(own).toHaveBeenCalledTimes(1);
    expect(extra).toHaveBeenCalledTimes(1);
  });

  it("gives the extras one idle moment each once the visitor has touched", () => {
    const w = fakeWindow("complete");
    const t = touchWindow();
    quietUntilTouched(t.win);
    const ran: string[] = [];
    afterFirstView(() => ran.push("a"), w.win);
    afterFirstView(() => ran.push("b"), w.win);
    t.fire("keydown");
    w.idleCalls[0].cb();
    expect(ran).toEqual(["a"]);
    w.idleCalls[1].cb();
    expect(ran).toEqual(["a", "b"]);
  });

  it("lets the extras go when the page leaves untouched", () => {
    const w = fakeWindow("complete");
    const t = touchWindow();
    const leave = quietUntilTouched(t.win);
    const task = vi.fn();
    afterFirstView(task, w.win);
    leave();
    leave();
    expect(t.listening()).toBe(0);
    w.idleCalls[0].cb();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("holds nothing on a page that never asked for quiet", () => {
    const w = fakeWindow("complete");
    const task = vi.fn();
    afterFirstView(task, w.win);
    expect(w.idleCalls).toHaveLength(1);
  });

  it("firstDrawDone resolves on a quiet page and firstViewDone waits for the touch", async () => {
    const w = fakeWindow("complete");
    const t = touchWindow();
    quietUntilTouched(t.win);
    const seen: string[] = [];
    const view = firstViewDone(w.win).then(() => seen.push("view"));
    const draw = firstDrawDone(w.win).then(() => seen.push("draw"));
    w.idleCalls[0].cb();
    await draw;
    expect(seen).toEqual(["draw"]);
    t.fire("scroll");
    w.idleCalls[1].cb();
    await view;
    expect(seen).toEqual(["draw", "view"]);
  });
});

/** A window whose frames, touches and paint reports are driven by hand. */
function paintWindow(reports = true) {
  const frames: Array<() => void> = [];
  const t = touchWindow();
  let report: ((list: { getEntries: () => unknown[] }) => void) | null = null;
  let watching = false;
  class Observer {
    static supportedEntryTypes = ["largest-contentful-paint"];
    constructor(cb: (list: { getEntries: () => unknown[] }) => void) {
      report = cb;
    }
    observe() {
      watching = true;
    }
    disconnect() {
      watching = false;
    }
  }
  const win = { ...(t.win as object), requestAnimationFrame: (cb: () => void) => frames.push(cb), ...(reports ? { PerformanceObserver: Observer } : {}) };
  const inMain = { closest: (sel: string) => (sel === "main" ? {} : null) };
  const inHeader = { closest: () => null };
  return {
    win: win as never,
    fire: t.fire,
    listening: t.listening,
    watching: () => watching,
    painted: (...elements: unknown[]) => report?.({ getEntries: () => elements.map((element) => ({ element })) }),
    /** Run the frames asked for so far; answers how many ran. */
    frame: () => frames.splice(0).map((cb) => cb()).length,
    inMain,
    inHeader,
  };
}

describe("whenPagePainted", () => {
  it("waits for something inside the page's main to be painted, then two frames", () => {
    const w = paintWindow();
    const done = vi.fn();
    whenPagePainted(done, w.win);
    expect(w.frame()).toBe(0);
    // The header's wordmark is painted first: it is not the page.
    w.painted(w.inHeader);
    expect(w.frame()).toBe(0);
    w.painted(w.inHeader, w.inMain);
    expect(w.frame()).toBe(1);
    expect(done).not.toHaveBeenCalled();
    expect(w.frame()).toBe(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(w.watching()).toBe(false);
    expect(w.listening()).toBe(0);
  });

  it("is not fooled by an element that has already left the page", () => {
    const w = paintWindow();
    const done = vi.fn();
    whenPagePainted(done, w.win);
    w.painted(null);
    expect(w.frame()).toBe(0);
  });

  it("counts a visitor's touch as drawn, since the browser reports no paint after one", () => {
    const w = paintWindow();
    const done = vi.fn();
    whenPagePainted(done, w.win);
    w.fire("pointerdown");
    w.painted(w.inMain);
    w.frame();
    w.frame();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("keeps the two frames in a browser that reports no paints", () => {
    const w = paintWindow(false);
    const done = vi.fn();
    whenPagePainted(done, w.win);
    expect(w.listening()).toBe(0);
    w.frame();
    w.frame();
    expect(done).toHaveBeenCalledTimes(1);
  });
});
