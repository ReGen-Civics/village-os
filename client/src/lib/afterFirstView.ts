/**
 * WORK THE FIRST VIEW DOES NOT NEED WAITS FOR IT (page speed, 18 Dec 2026).
 *
 * The shell starts several things no first view draws with: the village's sounds, the
 * companions' corner, a visit counter. Started at boot, each one's script downloaded and
 * ran beside the page's own, on the one thread and the one connection the page was
 * waiting on. On a phone that was most of the time between the first paint and a page
 * that answered a tap.
 *
 * `afterFirstView` runs a task once the page has loaded, the page's own first screen is
 * drawn, and the browser says it is idle. The task still runs on every visit, a moment
 * later, and nothing a visitor reads waits for it. A browser with no idle callback
 * (Safari) waits a short moment after load.
 *
 * LOADED IS NOT DRAWN. The load event fires when the shell's own files are in; the page
 * a visitor asked for may still be fetching its chunk or its first answer, and the extras
 * then start in front of it after all (measured: one run in three). So the shell says it
 * is expecting a page (`expectFirstPage`, main.tsx) and the page says when it has drawn
 * (`firstPageDrawn`, components/EntranceGate.tsx). A page whose main picture is still on
 * its way holds a moment longer (`holdFirstView`, components/EntranceBackdrop.tsx). A hold
 * nobody releases is waited for `PAGE_DRAW_LIMIT_MS` and no longer.
 *
 * TWO KINDS OF LATER WORK. A page's own later pieces (a backdrop's video, a form's human
 * check) follow the first view: `afterFirstDraw`, `firstDrawDone`. The shell's extras
 * follow it too, except on a page that leads nowhere until its visitor acts
 * (`quietUntilTouched`): there they wait for the visitor's first touch, key or scroll.
 */

/** How long an idle task may be held back by a busy page before it runs anyway. */
export const IDLE_TIMEOUT_MS = 4000;
/** The wait after load where the browser has no idle callback. */
export const NO_IDLE_WAIT_MS = 300;
/** There, the wait between one extra and the next. */
export const NEXT_WAIT_MS = 50;

/** The longest the extras wait for a page, or a picture, that has not said it is drawn. */
export const PAGE_DRAW_LIMIT_MS = 5000;

let holds = 0;
const onReleased: Array<() => void> = [];

/**
 * Hold the extras back until something the first view is still waiting for is on the screen. Answers the release;
 * a hold nobody releases lets go by itself after `PAGE_DRAW_LIMIT_MS`. Taken after the first view is done, it
 * holds nothing.
 */
export function holdFirstView(win: Pick<Window, "setTimeout"> = window): () => void {
  let open = true;
  holds += 1;
  const release = () => {
    if (!open) return;
    open = false;
    holds -= 1;
    if (holds === 0) for (const go of onReleased.splice(0)) go();
  };
  win.setTimeout(release, PAGE_DRAW_LIMIT_MS);
  return release;
}

/**
 * A PAGE THAT LEADS NOWHERE UNTIL ITS VISITOR ACTS (page speed, 18 Dec 2026).
 *
 * The portal entrance is the whole page for a first visitor, and entering reloads it. Nothing the shell's extras
 * bring (the sounds, the touch light, the menu's pieces) is seen there before the visitor touches something, yet
 * they were some ninety files and a quarter of a megabyte on a first visit, most of them a phone's. On such a page
 * the extras wait for the visitor's first touch, key, focus or scroll, and then arrive one per idle moment as
 * always. The page's own later pieces do not wait (`afterFirstDraw`). Answers the release, for a page that leaves.
 *
 * `click` is in the list for a screen reader: its press can reach the page as a click alone, with no pointer, key or
 * focus before it (VoiceOver pressing a button in Safari).
 */
export const TOUCH_EVENTS = ["pointerdown", "keydown", "touchstart", "focusin", "click", "wheel", "scroll"] as const;
let quiet = 0;
const onTouched: Array<() => void> = [];

type TouchWindow = Pick<Window, "addEventListener" | "removeEventListener">;

export function quietUntilTouched(win: TouchWindow = window): () => void {
  let open = true;
  quiet += 1;
  const release = () => {
    if (!open) return;
    open = false;
    for (const e of TOUCH_EVENTS) win.removeEventListener(e, release, true);
    quiet -= 1;
    if (quiet === 0) for (const go of onTouched.splice(0)) go();
  };
  for (const e of TOUCH_EVENTS) win.addEventListener(e, release, { capture: true, passive: true });
  return release;
}

let pageHold: (() => void) | null = null;

/** The shell is about to draw a page: the extras wait for `firstPageDrawn`, or for the limit. Once per page load. */
export function expectFirstPage(win: Pick<Window, "setTimeout"> = window): void {
  pageHold ??= holdFirstView(win);
}

/** The page a visitor asked for is on the screen. Called on every page; only the first call matters. */
export function firstPageDrawn(): void {
  pageHold?.();
}

type PaintWindow = Pick<Window, "requestAnimationFrame" | "addEventListener" | "removeEventListener"> & {
  PerformanceObserver?: typeof PerformanceObserver;
};

/**
 * MOUNTED IS NOT PAINTED EITHER (page speed, 18 Dec 2026). A page that fades in is on the page and invisible for
 * its first frames (the sign-in card starts at opacity 0 and waits for the animation engine), so "two frames after
 * it mounted" let the extras start in front of the very words a visitor was waiting to see: measured on /login,
 * 124 requests ahead of the card. The browser itself reports when something inside the page's `<main>` has been
 * painted, as a largest-contentful-paint entry, and that is the moment taken. Two frames later `done` runs.
 *
 * A browser with no such report (Safari) keeps the two frames. A visitor who touches the page first ends the
 * reports, so a touch counts as drawn. Whatever happens, the page's hold lets go at `PAGE_DRAW_LIMIT_MS`.
 */
export function whenPagePainted(done: () => void, win: PaintWindow = window): void {
  const twoFrames = () => void win.requestAnimationFrame(() => win.requestAnimationFrame(done));
  const Observer = win.PerformanceObserver;
  if (typeof Observer !== "function" || !Observer.supportedEntryTypes?.includes("largest-contentful-paint")) return twoFrames();
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    for (const e of TOUCH_EVENTS) win.removeEventListener(e, finish, true);
    watching.disconnect();
    twoFrames();
  };
  const watching = new Observer((list) => {
    const inPage = (e: PerformanceEntry) => !!(e as PerformanceEntry & { element?: Element | null }).element?.closest("main");
    if (list.getEntries().some(inPage)) finish();
  });
  for (const e of TOUCH_EVENTS) win.addEventListener(e, finish, { capture: true, passive: true });
  watching.observe({ type: "largest-contentful-paint", buffered: true });
}

/** For tests: forget every hold, and that a page was expected. */
export function forgetFirstPage(): void {
  caughtUp = false;
  holds = 0;
  quiet = 0;
  pageHold = null;
  onReleased.length = 0;
  onTouched.length = 0;
}

type IdleWindow = Pick<Window, "addEventListener" | "setTimeout"> & {
  document: Pick<Document, "readyState">;
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => unknown;
};

/**
 * ONE EXTRA PER IDLE MOMENT. A dozen extras wait for the first view, and released together they started in one
 * task: a dozen imports, some fifty files asked for, on a phone a fifth of a second in which a tap went unanswered.
 * Each window keeps a line of them, and each idle moment takes one.
 */
const lines = new WeakMap<object, Array<() => void>>();

function whenIdle(win: IdleWindow, run: () => void): void {
  const line = lines.get(win);
  if (line) {
    line.push(run);
    return;
  }
  const waiting = [run];
  lines.set(win, waiting);
  const ask = (wait: number) => {
    if (typeof win.requestIdleCallback === "function") win.requestIdleCallback(next, { timeout: IDLE_TIMEOUT_MS });
    else win.setTimeout(next, wait);
  };
  function next() {
    waiting.shift()?.();
    if (waiting.length > 0) return ask(NEXT_WAIT_MS);
    if (lines.get(win) === waiting) lines.delete(win);
    if (win === pageWindow()) caughtUp = true;
  }
  ask(NO_IDLE_WAIT_MS);
}

function later(task: () => void, win: IdleWindow, own: boolean): void {
  const run = () => {
    try {
      task();
    } catch {
      /* A late extra that fails is a missing extra, never an error a visitor meets. */
    }
  };
  const idle = () => whenIdle(win, run);
  const whenTouched = () => {
    if (own || quiet === 0) idle();
    else onTouched.push(idle);
  };
  const whenDrawn = () => {
    if (holds === 0) whenTouched();
    else onReleased.push(whenTouched);
  };
  if (win.document.readyState === "complete") whenDrawn();
  else win.addEventListener("load", whenDrawn, { once: true });
}

/**
 * Run one of the shell's extras once, after the page has loaded and the main thread is idle, and on a quiet page
 * (`quietUntilTouched`) after its visitor's first touch. Never throws.
 */
export function afterFirstView(task: () => void, win: IdleWindow = window as unknown as IdleWindow): void {
  later(task, win, false);
}

/** Run a later piece of the page itself once, after the page has loaded and the main thread is idle. Never throws. */
export function afterFirstDraw(task: () => void, win: IdleWindow = window as unknown as IdleWindow): void {
  later(task, win, true);
}

/** Whether the page's own line of extras has emptied once: from then on nothing waits. */
let caughtUp = false;
const pageWindow = (): unknown => (typeof window === "undefined" ? undefined : window);

/**
 * A promise for the same moment, for a `lazy()` loader that should start after the first view. Each caller takes its
 * own place in the line. Once the page's line has emptied, every later caller goes straight on: a menu opened a
 * minute into a visit waits for nothing.
 */
export function firstViewDone(win?: IdleWindow): Promise<void> {
  if (win) return new Promise((resolve) => afterFirstView(resolve, win));
  if (caughtUp && quiet === 0) return Promise.resolve();
  return new Promise((resolve) => afterFirstView(resolve));
}

/** The same promise for a later piece of the page itself: it never waits for the visitor (`afterFirstDraw`). */
export function firstDrawDone(win?: IdleWindow): Promise<void> {
  if (win) return new Promise((resolve) => afterFirstDraw(resolve, win));
  if (caughtUp) return Promise.resolve();
  return new Promise((resolve) => afterFirstDraw(resolve));
}
