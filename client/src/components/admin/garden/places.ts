/**
 * THE PLACES OF THE ADMIN GARDEN, as one typed table (Rye, 27 Nov 2026:
 * "the place names stand", and each person may rename them for themselves).
 * Twelve since the Sun Watchtower (the lead, 29 Nov 2026), after the Macaw Nest (Rye, 28 Nov 2026: "an animal
 * grounds the Macaw Nest in a large tree, since Scarlet lives there"). Count them by the list,
 * never by a typed number.
 *
 * Keyed by the union in shared/gardenArt.ts, so a place added there does not
 * compile until it has a name, a line and a spot on the land here.
 *
 * `name` is the platform's default. A village's own name, and then a person's
 * own, come before it (usePlaceNames in placeNames.tsx). `holds` is the one
 * line that says what the place is for; a caller's own line replaces it.
 *
 * `x` and `y` put the place on the land, in percent of the land's box: `x` is
 * the middle of the building, `y` its top. `w` is the building's width in
 * percent of the land's width. They follow the approved Grounds frame.
 *
 * `wide` is the same place on the wide map, the one that fills the work two
 * thirds beside the side panel (PASS-2): `x` in percent of the land's width,
 * and `row`, one of three rows that share the land's height. Each row is as
 * tall as its tallest painting plus one plaque and one quick row, so a row
 * that opens under a plaque always lands on empty ground (Grounds.tsx
 * `wideRows`, held by garden.layout.test.ts and scripts/check-garden-doors.mjs).
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps: precompileEnglish compiles the messages of a file that imports it
// (client/src/i18n/precompileEnglish.ts), and a type-only import is erased before it looks. Without this line the
// ten names and lines below reach the bundle uncompiled, and the first build that mounts the garden fails.
export { i18n as gardenPlacesRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { GARDEN_PLACE_KEYS, type GardenPlaceKey } from "@shared/gardenArt";

export { GARDEN_PLACE_KEYS, type GardenPlaceKey };

export interface GardenPlace {
  name: MessageDescriptor;
  holds: MessageDescriptor;
  /**
   * The plaque's word on the map, 16 characters or fewer, beside `holds` (the overseer, 28 Nov 2026: nothing on a
   * plaque is ever cut with dots). The plaque draws only this; `holds`, or the shell's own subtitle, is what the place
   * says aloud and what its own header shows.
   */
  short: MessageDescriptor;
  x: number;
  y: number;
  w: number;
  /** On the wide map: the middle of the building in percent of the land's width, and its row (0 top, 2 bottom), and its width where it differs from `w`. */
  wide: { x: number; row: 0 | 1 | 2; w?: number };
}

export const GARDEN_PLACES: Record<GardenPlaceKey, GardenPlace> = {
  fire: { name: msg({ message: "The Fire", context: "garden place" }), holds: msg({ message: "What needs you, and what was decided", context: "garden place, what it holds" }), short: msg({ message: "Today", context: "garden place, its plaque word" }), x: 50, y: 32, w: 26, wide: { x: 56, row: 1 } },
  hall: { name: msg({ message: "The Hall", context: "garden place" }), holds: msg({ message: "People, roles and powers", context: "garden place, what it holds" }), short: msg({ message: "People", context: "garden place, its plaque word" }), x: 16, y: 4, w: 18, wide: { x: 12.5, row: 0 } },
  gate: { name: msg({ message: "The Gate", context: "garden place" }), holds: msg({ message: "Everyone proposing to join or work with the village", context: "garden place, what it holds" }), short: msg({ message: "Coming in", context: "garden place, its plaque word" }), x: 13, y: 37, w: 14.5, wide: { x: 12.5, row: 1 } },
  library: { name: msg({ message: "The Library", context: "garden place" }), holds: msg({ message: "Words and agreements", context: "garden place, what it holds" }), short: msg({ message: "Words", context: "garden place, its plaque word" }), x: 50, y: 2, w: 14.5, wide: { x: 37.5, row: 0 } },
  greenhouse: { name: msg({ message: "The Greenhouse", context: "garden place" }), holds: msg({ message: "What the village runs", context: "garden place, what it holds" }), short: msg({ message: "What runs", context: "garden place, its plaque word" }), x: 84, y: 5, w: 16, wide: { x: 62.5, row: 0 } },
  store: { name: msg({ message: "The Store", context: "garden place" }), holds: msg({ message: "Money", context: "garden place, what it holds" }), short: msg({ message: "Money", context: "garden place, its plaque word" }), x: 86, y: 39, w: 16, wide: { x: 87.5, row: 0 } },
  tower: { name: msg({ message: "The Tower", context: "garden place" }), holds: msg({ message: "Messages", context: "garden place, what it holds" }), short: msg({ message: "Messages", context: "garden place, its plaque word" }), x: 70, y: 22, w: 7, wide: { x: 31, row: 1, w: 8 } },
  spring: { name: msg({ message: "The Spring", context: "garden place" }), holds: msg({ message: "Health", context: "garden place, what it holds" }), short: msg({ message: "Health", context: "garden place, its plaque word" }), x: 16, y: 66, w: 18, wide: { x: 12.5, row: 2 } },
  stage: { name: msg({ message: "The Stage", context: "garden place" }), holds: msg({ message: "The Village board", context: "garden place, what it holds" }), short: msg({ message: "Village board", context: "garden place, its plaque word" }), x: 84, y: 68, w: 18, wide: { x: 55.5, row: 2 } },
  ceiba: { name: msg({ message: "The Ceiba", context: "garden place" }), holds: msg({ message: "The road to launch", context: "garden place, what it holds" }), short: msg({ message: "Road to launch", context: "garden place, its plaque word" }), x: 50, y: 63, w: 20, wide: { x: 37, row: 2 } },
  // The Macaw Nest: Scarlet's tree, a little apart from the buildings, at the edge beside the side panel.
  nest: { name: msg({ message: "The Macaw Nest", context: "garden place" }), holds: msg({ message: "Agents: what they did, and who directed them", context: "garden place, what it holds" }), short: msg({ message: "Agents", context: "garden place, its plaque word" }), x: 70, y: 47, w: 11, wide: { x: 87.5, row: 1, w: 18 } },
  // The Sun Watchtower: the village's vitals, one look from the tower beside the Fire (the lead, 29 Nov 2026: "one of
  // the buildings like the Sun watchtower, and clicking on this goes to the place where all village vitals are found").
  watchtower: { name: msg({ message: "The Sun Watchtower", context: "garden place" }), holds: msg({ message: "The village's vitals", context: "garden place, what it holds" }), short: msg({ message: "Vitals", context: "garden place, its plaque word" }), x: 31, y: 21, w: 7, wide: { x: 75.5, row: 2, w: 8 } },
};

/** The longest name a person may give a place. */
export const PLACE_NAME_MAX = 40;

/** The longest plaque word a place may declare. */
export const PLACE_SHORT_MAX = 16;

/** A typed name tidied: trimmed, inner runs of space made one, cut to the longest allowed. Empty means "no name of my own". */
export function tidyPlaceName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, PLACE_NAME_MAX).trim();
}
