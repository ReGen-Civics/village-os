/**
 * WHAT LANDS UNDER THE ADMIN'S HEADER. It is sticky, and as tall as its width and its words make it: 90 px on a wide screen,
 * 235 at 1280 while a launch runs. The garden's own fixed height for it hid the act a press had landed on (the walk of
 * 23 Dec 2026). The Gate measures it, as the Greenhouse's search does, and hangs its landings and the kanban's names
 * right under it (`--kit-sticky-top`, gate.css). Where it cannot be measured, the garden's height stands.
 *
 * Put on the Gate's own page as its `ref`; React runs what it returns when that page goes.
 */

/** The header's id (AdminHelperHost.tsx `ADMIN_HEADER_ID`, held equal by underHeader.test.ts: that file is far too large to carry here). */
export const HEADER_ID = "admin-header";

export function underHeader(page: HTMLElement | null): (() => void) | undefined {
  const header = document.getElementById(HEADER_ID);
  if (!page || !header) return undefined;
  const set = () => page.style.setProperty("--kit-sticky-top", `${Math.floor(header.getBoundingClientRect().height)}px`);
  set();
  if (typeof ResizeObserver === "undefined") return undefined;
  const watch = new ResizeObserver(set);
  watch.observe(header);
  return () => watch.disconnect();
}
