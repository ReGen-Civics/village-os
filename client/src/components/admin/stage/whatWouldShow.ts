/**
 * WHAT A SWITCH WOULD SHOW OR HIDE, before it is pressed (design STAGE.md 2.5 and 5.2).
 *
 * Pure: given where the switches stand now and a change, the addresses served after it and not before, and the other
 * way round, by the shared rule (`brochurePathServed`, shared/brochure.ts). The ask lists exactly this.
 *
 * WHY THE CHANGE IS APPLIED HERE AND NOT BY `applyBrochurePatch`. The server's own function, imported into this admin
 * chunk, made the shared chunk every visitor loads carry it and export it: the front door's first view grew by 0.2 KB
 * over its budget for a function no visitor runs. So `applied` below does the same small thing, and
 * whatWouldShow.test.ts holds it equal to `applyBrochurePatch` over hundreds of states and changes, so the two cannot
 * drift apart without a red test.
 */
import { SWITCHABLE_PAGES, brochurePathServed, isMemberDoor, type BrochurePatch, type BrochureState } from "@shared/brochure";

/** Every story page, the board's own address with them (shared/brochure.ts BROCHURE_PATHS, in its order). */
const STORY_PATHS: readonly string[] = [...SWITCHABLE_PAGES, "/project-history"];

export interface WhatWouldShow {
  /** Story pages a visitor cannot open now and could open after, in menu order. */
  appear: string[];
  /** Story pages a visitor can open now and could not open after, in menu order. */
  disappear: string[];
  /** The front door changes: "home" when the home page takes the welcome page's place, "welcome" the other way. */
  frontDoor: "home" | "welcome" | null;
  /** The switches after the change, as the server will store them. */
  after: BrochureState;
}

/** The switches after a change: pages the change does not name keep their state (the server's applyBrochurePatch). */
export function applied(now: BrochureState, patch: BrochurePatch): BrochureState {
  const hidden = new Set<string>(now.hidden);
  for (const [path, show] of Object.entries(patch.pages ?? {})) {
    if (show === true) hidden.delete(path);
    else if (show === false) hidden.add(path);
  }
  const open = new Set<string>(now.open ?? []);
  for (const [path, on] of Object.entries(patch.open ?? {})) {
    if (on === true) open.add(path);
    else if (on === false) open.delete(path);
  }
  const opened = STORY_PATHS.filter((p) => open.has(p) && isMemberDoor(p));
  return {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : now.enabled,
    hidden: SWITCHABLE_PAGES.filter((p) => hidden.has(p)),
    ...(opened.length ? { open: opened } : {}),
  };
}

export function whatWouldShow(now: BrochureState, patch: BrochurePatch): WhatWouldShow {
  const after = applied(now, patch);
  const appear: string[] = [];
  const disappear: string[] = [];
  for (const path of STORY_PATHS) {
    const before = brochurePathServed(now, path);
    const then = brochurePathServed(after, path);
    if (then && !before) appear.push(path);
    if (before && !then) disappear.push(path);
  }
  const frontDoor = after.enabled === now.enabled ? null : after.enabled ? "home" : "welcome";
  return { appear, disappear, frontDoor, after };
}
