/**
 * WHERE THE STORY SWITCHES STAND, read from the answer every page already reads (`GET /api/game/config`:
 * `brochurePages`, `brochureHidden`, `brochureOpen`), never from the admin-only read. So a holder of the story power
 * who is not an admin sees the state they may change (design STAGE.md, D6), and no gate is touched.
 *
 * Pure: the shared rule (shared/brochure.ts) decides what is served; this only reads the config into its shape.
 */
import { SWITCHABLE_PAGES, brochurePathServed, isMemberDoor, type BrochureState } from "@shared/brochure";

/** The switches in the config, or null while the config has not said (or says something that is not the switches). */
export function storyFrom(config: unknown): BrochureState | null {
  const c = config as { brochurePages?: unknown; brochureHidden?: unknown; brochureOpen?: unknown } | null;
  if (!c || typeof c.brochurePages !== "boolean") return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string") : []);
  return { enabled: c.brochurePages, hidden: list(c.brochureHidden), open: list(c.brochureOpen) };
}

/** The story pages with a switch of their own that a visitor can open now, in menu order. */
export function servedPages(state: BrochureState): string[] {
  return SWITCHABLE_PAGES.filter((p) => brochurePathServed(state, p));
}

/**
 * The story pages a visitor can open on their own: a member's door the village opened to visitors, still served while
 * the story pages as a whole are off (and kept when they are hidden). Empty when no page stands alone.
 */
export function shownOnTheirOwn(state: BrochureState): string[] {
  return SWITCHABLE_PAGES.filter((p) => isMemberDoor(p) && (state.open ?? []).includes(p) && brochurePathServed({ ...state, enabled: false }, p));
}
