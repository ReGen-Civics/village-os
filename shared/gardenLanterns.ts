/**
 * THE GARDEN'S LANTERNS: one function, so a place's lantern and the Fire's count can never disagree (28 Nov 2026).
 *
 * A lantern has two states and shows no number (Rye's ruling on the garden's look): lit exactly when something in
 * that place waits on this person, dark when nothing does. A read that failed is never shown as quiet: the place
 * says "What waits here is not known right now." Each place's own design decides WHAT waits there (the Gate's
 * applications and asks, the Greenhouse's passed changes and missing answers, the Tower's "Needs you"), in that
 * place's folder, and hands this file the result. The Fire's count reads the very same answers through `fireCount`.
 *
 * Pure: no I/O, no clock.
 */
import type { AdminPlace } from "./adminTabs";

/** What one place reports for one person: the things that wait on them there, by kind, or that its read failed. */
export type PlaceWaits = { known: true; waiting: readonly string[] } | { known: false };

export type LanternState = "lit" | "dark" | "unknown";

/** The one rule: lit when anything waits, dark when nothing does, unknown when the read failed. */
export function lanternOf(w: PlaceWaits | undefined): LanternState {
  if (!w || !w.known) return "unknown";
  return w.waiting.length > 0 ? "lit" : "dark";
}

/** Every place's lantern, for the grounds. A place nothing reports for is unknown, never quiet. */
export function lanterns(byPlace: Partial<Record<AdminPlace, PlaceWaits>>, places: readonly AdminPlace[]): Record<AdminPlace, LanternState> {
  const out = {} as Record<AdminPlace, LanternState>;
  for (const p of places) out[p] = lanternOf(byPlace[p]);
  return out;
}

/**
 * The Fire's count: how many things wait on this person across the places whose lanterns are lit, and which places
 * could not say. Read from the same answers as the lanterns, so a lit lantern always counts and a dark one never does.
 */
export function fireCount(byPlace: Partial<Record<AdminPlace, PlaceWaits>>, places: readonly AdminPlace[]): { waiting: number; lit: AdminPlace[]; unknown: AdminPlace[] } {
  const lit: AdminPlace[] = [];
  const unknown: AdminPlace[] = [];
  let waiting = 0;
  for (const p of places) {
    const w = byPlace[p];
    const s = lanternOf(w);
    if (s === "unknown") unknown.push(p);
    if (s === "lit" && w && w.known) {
      lit.push(p);
      waiting += w.waiting.length;
    }
  }
  return { waiting, lit, unknown };
}
