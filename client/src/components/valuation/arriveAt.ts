/**
 * TAKING A PERSON TO A PLACE ON THE SCREEN, inside whatever scrolls it (the coordinator's review of #1916).
 *
 * `scrollIntoView` moved the window and left a scrolling panel where it was: on the review page the detail pane is
 * sticky with its own scrollbar, so her figure and the button that accepts it stayed below the pane's edge, lights and
 * all. This scrolls each scrolling box the place sits in, innermost first, then the window, measured against the
 * visual viewport so a phone's keyboard counts as covering what it covers.
 *
 * `keep` is a field the person is typing in. Where the place and that field fit on the screen together both are
 * shown; where they do not, the field stays and as much of the place as fits is shown below it. The person's cursor
 * is never scrolled out of sight.
 */

/** How long a person typing the effort pauses before the control shows them her figure and the button. */
export const ARRIVE_AFTER_PAUSE_MS = 1200;

export interface Span {
  top: number;
  bottom: number;
}

/** Space left clear at each edge, so what is shown does not sit flush against a sticky header or the keyboard. */
const EDGE = 16;

/**
 * How far to scroll one view (positive is down) so `target` shows in it, with `keep` where both fit. Nothing moves
 * when everything asked for is already in view.
 */
export function scrollDelta(view: Span, target: Span, keep: Span | null = null): number {
  const top = view.top + EDGE;
  const bottom = view.bottom - EDGE;
  const want = keep ? { top: Math.min(keep.top, target.top), bottom: Math.max(keep.bottom, target.bottom) } : target;
  if (want.bottom - want.top <= bottom - top) {
    if (want.top < top) return want.top - top;
    if (want.bottom > bottom) return want.bottom - bottom;
    return 0;
  }
  // Too tall for the view. The field being typed in stays; the place shows from its side of the field.
  if (keep) return target.top >= keep.top ? keep.top - top : keep.bottom - bottom;
  return target.top - top;
}

const spanOf = (r: { top: number; bottom: number }): Span => ({ top: r.top, bottom: r.bottom });
const moved = (s: Span, by: number): Span => ({ top: s.top - by, bottom: s.bottom - by });
/** What of `s` shows through `view`; a span wholly outside it keeps its edge nearest the view. */
const seenThrough = (s: Span, view: Span): Span => {
  const top = Math.min(Math.max(s.top, view.top), view.bottom);
  const bottom = Math.max(Math.min(s.bottom, view.bottom), view.top);
  return { top, bottom: Math.max(top, bottom) };
};

/** The boxes that scroll `el` vertically, innermost first, the document's own scroller left to the window. */
export function scrollersOf(el: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  const root = el.ownerDocument.scrollingElement ?? el.ownerDocument.documentElement;
  for (let n = el.parentElement; n && n !== root && n !== el.ownerDocument.body; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === "auto" || y === "scroll" || y === "overlay") && n.scrollHeight > n.clientHeight) out.push(n);
  }
  return out;
}

/**
 * The window's view less the bars fixed across its top and bottom (the site's header, a phone's tab bar): a field
 * under the header is not in view however the window is scrolled. A bar is wide, short, pinned at an edge, and holds
 * neither the place nor the field.
 */
export function windowView(win: Window, holds: readonly Element[]): Span {
  const vv = win.visualViewport;
  const view = vv ? { top: vv.offsetTop, bottom: vv.offsetTop + vv.height } : { top: 0, bottom: win.innerHeight };
  let { top, bottom } = view;
  const width = vv?.width ?? win.innerWidth;
  for (const bar of Array.from(win.document.querySelectorAll<HTMLElement>("body *"))) {
    if (holds.some((h) => bar.contains(h))) continue;
    const position = win.getComputedStyle(bar).position;
    if (position !== "fixed" && position !== "sticky") continue;
    const r = bar.getBoundingClientRect();
    if (r.width < width * 0.6 || r.height === 0 || r.height > (view.bottom - view.top) * 0.4) continue;
    if (r.top <= view.top + 1 && r.bottom > top) top = r.bottom;
    else if (r.bottom >= view.bottom - 1 && r.top < bottom) bottom = r.top;
  }
  return { top, bottom };
}

export function arriveAt(target: Element, opts: { keep?: Element | null; smooth?: boolean } = {}): void {
  const behavior: ScrollBehavior = opts.smooth ? "smooth" : "auto";
  const keepEl = opts.keep ?? null;
  let place = spanOf(target.getBoundingClientRect());
  let keep = keepEl ? spanOf(keepEl.getBoundingClientRect()) : null;
  for (const box of scrollersOf(target)) {
    const view = spanOf(box.getBoundingClientRect());
    const keepHere = keep && keepEl && box.contains(keepEl) ? keep : null;
    const wanted = scrollDelta(view, place, keepHere);
    const by = Math.max(-box.scrollTop, Math.min(wanted, box.scrollHeight - box.clientHeight - box.scrollTop));
    if (by !== 0) box.scrollBy({ top: by, behavior });
    // Seen from outside, the place is what shows through this box once it has scrolled.
    place = seenThrough(moved(place, by), view);
    if (keep && keepHere) keep = seenThrough(moved(keep, by), view);
  }
  const win = target.ownerDocument.defaultView;
  if (!win) return;
  const by = scrollDelta(windowView(win, keepEl ? [target, keepEl] : [target]), place, keep);
  if (by !== 0 && typeof win.scrollBy === "function") win.scrollBy({ top: by, behavior });
}
