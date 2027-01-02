/**
 * HOW FAR UP FROM THE WINDOW'S FOOT its bars reach, in px, so what floats there stands clear of them: the member's tab bar,
 * the old admin's phone bar, and the garden's foot, which stands on the tab bar and grows with what it holds. Read from the
 * boxes on the page, 0 when none is drawn.
 */
export const FOOT_BARS = "[data-admin-bottom-bar], [data-kit-foot], [data-mobile-tabbar]";

export function footReach(doc: Document = document, innerHeight: number = window.innerHeight): number {
  let reach = 0;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(FOOT_BARS))) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top < innerHeight) reach = Math.max(reach, Math.round(innerHeight - r.top));
  }
  return reach;
}
