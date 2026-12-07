/**
 * THE PRESS, READ IN THE SHELL (the fix desk, spec 4.2): the raw readings of the page, taken synchronously in the
 * click or paste handler, before anything draws over the page. This half ships with every page, so it does nothing
 * but read: the checking, bounding and scrubbing that turn these readings into the report's context happen in the
 * lazy chunk (fixDeskContext.ts, `buildReportContext`), before anything is shown or sent.
 *
 * The trail of the last five pathnames is kept here, fed where the root notes a page change (FixDeskRoot). It holds
 * pathnames only, in memory, and is scrubbed when a report is built.
 */
import { currentBundle, recentErrors } from "@/lib/crashReport";

/** What the page reports at the press, unchecked. Never sent as it is. */
export interface CaptureEnv {
  pathname: string;
  search: string;
  w: number;
  h: number;
  dpr: number;
  touch: boolean;
  theme: string | undefined;
  locale: string;
  ua: string;
  bundle: string;
  scrollY: number;
  errors: readonly { message: string; at: number }[];
  trail: readonly string[];
  now: Date;
}

/** How many slots each ring keeps. */
export const RING = 5;
const trail: string[] = [];

/** The router noted a page change: keep the last five pathnames (never a query or a fragment), a repeat counted once. */
export function notePage(path: string): void {
  const p = path.split(/[?#]/)[0] || "/";
  if (trail[trail.length - 1] === p) return;
  trail.push(p);
  if (trail.length > RING) trail.shift();
}

/** Test seam: forget the trail. */
export function resetTrailForTests(): void {
  trail.length = 0;
}

/** Read the page as it stands now. Call it in the handler of the press, before anything opens. */
export function captureNow(): CaptureEnv {
  let touch = false;
  try {
    touch = !!window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints ?? 0) > 0;
  } catch {
    /* no media queries: a mouse, as far as anyone can tell */
  }
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    touch,
    theme: document.documentElement.dataset.mode,
    locale: document.documentElement.lang || navigator.language || "",
    ua: navigator.userAgent,
    bundle: currentBundle(),
    scrollY: window.scrollY,
    errors: recentErrors(),
    trail: [...trail],
    now: new Date(),
  };
}

/*
 * THE PRESS OUTLIVES THE PANEL THAT ANSWERS IT. The footer's button reads the page here (guideFeedback.ts) and the
 * form, which loads a moment later in whichever host opens it, takes the reading on its first render. Held for one
 * page only.
 */
let held: CaptureEnv | null = null;

export function holdCapture(c: CaptureEnv): void {
  held = c;
}

/** The reading held for this page, once; null when nothing was held here. */
export function takeCapture(pathname: string = typeof window !== "undefined" ? window.location.pathname : "/"): CaptureEnv | null {
  const c = held;
  held = null;
  return c && c.pathname === pathname ? c : null;
}
