/**
 * WHO A PLACE OPENS TO, BESIDE ITS POWERS (Rye, 28 Nov 2026, relayed: a person who is not an admin but holds a place's
 * power may open /admin and see only their places; the first case is the welcoming role's people working the Gate's
 * "Coming in", whose desk read is theirs since #1983).
 *
 * A place named here opens, for a person without an admin sign-in, to whoever holds one of its `powers` or is one of the
 * people of its `role`, and its door is `door`: the place's own view, drawn inside /admin. Every route that view reads
 * keeps its own gate: this table opens a door on the map, never a read.
 *
 * Pure: no I/O.
 */
import type { AdminPlace } from "./adminTabs";

export interface PlaceOpening {
  /** Powers whose holders the place opens to. */
  powers: readonly string[];
  /** A role whose people the place opens to: "onboarding" is the village's welcoming role (`org.onboarding_role`). */
  role?: "onboarding";
  /** Where its door leads: the place's own view, inside /admin. */
  door: string;
}

export const PLACE_OPENS_TO: Partial<Record<AdminPlace, PlaceOpening>> = {
  gate: { powers: ["intake.moderate"], role: "onboarding", door: "/admin?place=gate&view=coming-in" },
};
