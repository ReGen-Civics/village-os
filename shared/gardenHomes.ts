/**
 * WHERE A PLACE'S VIEW LIVES NOW: the one table of views that changed place (6B of the Admin Garden, step 1).
 *
 * Rye, 29 Nov 2026: "The Fire and the Hall should be 1 thing (where the Fire weaves in everything that's in the Hall
 * right now". "The gate is just about outside applications (roles, investors, residents and anyone wanting to join or
 * sending in requests)". On 30 Nov, answering the inventory's Q6, investors go to the Gate and the Stage keeps a
 * pointer. On 30 Nov he changed where a member's own application or proposal goes: "Actually have all applications
 * and proposals be at the gate even if they're already a member. So leave it." So no row here may move an application
 * or proposal view off the Gate; the review views the Fire takes stay the Hall's review list, and a member's
 * application or proposal on it keeps lighting the Gate (shared/gardenLanternOf.ts: `application`, `open`).
 *
 * The rule the regroup builds by is "add first, alias second, never remove", so every address ever shared or sent keeps
 * landing. One row says that the view `from` now lives at `to`. A row turns on BY ITSELF on the day the place it names
 * declares that view in its own place.ts: until then the old address opens the old view exactly as it does today. So a
 * later step moves a view by declaring it in its new place, and this table is already the alias; nobody has to
 * remember to add one.
 *
 * Where the other kinds of thing live is already one table each, and they stay where they are:
 *   a kind of decision    shared/gardenLanternOf.ts (LANTERN_OF, keyed by the source union)
 *   an old Admin tab      shared/adminTabs.ts (ADMIN_TABS, `place`); its key never changes, so `?tab=` links all land
 *   a page beside Admin   shared/gardenOutsidePages.ts
 *   an admin act          shared/adminActs/<place>.ts (`place`; its id never changes)
 * A view is the only address whose place is IN the address (`/admin?place=<place>&view=<view>`), which is why it is the
 * only one that needs an alias.
 *
 * Pure data and one pure function: no React, no I/O. Admin imports it eagerly (through gardenMount/placeKit.ts), so it
 * stays small and imports nothing that carries code.
 */

/** A place's view as the address names it: `<place>:<view>`. */
export type ViewRef = `${string}:${string}`;

export interface ViewHome {
  /** The old address's place and view. */
  from: ViewRef;
  /** Where it lives once the regroup's step has landed. */
  to: ViewRef;
  /** The step of 6B that moves it, so a reader can find the pull request; "desk" for the approvals desk (option A, 8 Dec 2026). */
  step: 4 | 6 | "desk";
  /** Words the new address carries, when landing on the view alone is not enough (Held lands on the desk's connector group). */
  params?: Readonly<Record<string, string>>;
}

export const VIEW_HOMES: readonly ViewHome[] = [
  // Step 4: the Fire gains the Hall's review views as they are; the Hall's review addresses become aliases.
  { from: "hall:waiting", to: "fire:waiting", step: 4 },
  { from: "hall:decided", to: "fire:decided", step: 4 },
  { from: "hall:batches", to: "fire:batches", step: 4 },
  { from: "hall:approvals", to: "fire:approvals", step: 4 },
  { from: "hall:decisions", to: "fire:decisions", step: 4 },
  // The Held room retired into the approvals desk (the lead, 8 Dec 2026: "Go with your suggestions"): its two acts, let
  // through and clear, are pressed from the desk's "The connector's changes" group. Every old Held address lands on that
  // group (`focus`). These rows sit AFTER hall:approvals, so the desk's own former home stays hall:approvals (Night QA 2).
  { from: "hall:held", to: "fire:approvals", step: "desk", params: { focus: "group-connector" } },
  { from: "fire:held", to: "fire:approvals", step: "desk", params: { focus: "group-connector" } },
  // Step 6: the Gate widens to investors (Rye, 30 Nov, Q6). The Stage's own row points at it.
  { from: "stage:investors", to: "gate:investors", step: 6 },
  // Step 6, folded into the one Gate board (the lead, 30 Nov 2026): "The board" and "Coming in" become one place.
  { from: "gate:coming-in", to: "gate:board", step: 6 },
];

const split = (ref: ViewRef): { place: string; view: string } => {
  const at = ref.indexOf(":");
  return { place: ref.slice(0, at), view: ref.slice(at + 1) };
};

/**
 * Where `place`'s view `view` lives now. `declares(place, view)` says whether a place declares a view today: a row
 * whose new place does not declare it yet is not followed. A view that never moved comes back as it was asked.
 */
export function homeOfView(
  place: string,
  view: string,
  declares: (place: string, view: string) => boolean,
): { place: string; view: string; params?: Readonly<Record<string, string>> } {
  const row = VIEW_HOMES.find((r) => r.from === `${place}:${view}`);
  if (!row) return { place, view };
  const to = split(row.to);
  return declares(to.place, to.view) ? { ...to, ...(row.params ? { params: row.params } : {}) } : { place, view };
}

/** The old address a moved view was opened at before (the first row that names it), or null when none moved there. */
export function formerHomeOfView(place: string, view: string): { place: string; view: string } | null {
  const row = VIEW_HOMES.find((r) => r.to === `${place}:${view}`);
  return row ? split(row.from) : null;
}
