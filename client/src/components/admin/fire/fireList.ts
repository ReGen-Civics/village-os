/**
 * THE FIRE'S LIST, from the one result (design/FIRE.md 2.3 and 2.4; the overseer, 28 Nov 2026: "The Fire's list reads
 * the one shared result; it must never disagree with a plaque").
 *
 * One read of the review list (`GET /api/admin/review/inbox`) gives two things, and both come from that same answer:
 *   - the plaques' result, `gardenNeeds(lanternsFrom(body))` (gardenMount/needs.ts), which lights each place;
 *   - the rows, the answer's own `items`, already in the list's one order (blocked first, then what lapses soonest,
 *     then the oldest; shared/reviewInbox.ts `orderInbox`, applied by the server).
 * Each row is placed by the same table the plaques read (`lightsOf`), so a row stands under a place exactly when that
 * place's plaque is lit by it. `agrees` says whether that held for this answer; the view draws it as a data attribute
 * so a browser test can read it, and a unit test holds it for every kind.
 *
 * Three parts, never mixed:
 *   needs         what waits on this person's press and lights a plaque: the Next card is its first row
 *   blocked       what cannot be decided as the village stands and needs a hand first. It still waits on the
 *                 person, so it lights its place (the Fire's 5b, `blockedBySource`), and the Fire lists it apart
 *   applications  listed in the order they arrived, and never counted (shared/reviewInbox.ts LISTED_NOT_COUNTED).
 *                 One waiting on the person lights its place by its kind's name alone (`listedSources`)
 *
 * Every row of the three lights its place, and any row at all lights the Fire, whose door opens the whole list (5a,
 * FIRE.md Q1). So the Fire's own plaque agrees when it is lit exactly when the list holds a row, and every other
 * plaque when it is lit exactly when a row stands under it.
 *
 * Nothing here ranks, scores or reorders: rows keep the server's order. Pure: no React, no I/O.
 */
import type { InboxItem } from "@shared/reviewInbox";
import type { InboxSource } from "@shared/reviewInboxSources";
import { GARDEN_PLACE_KEYS, type GardenPlaceKey } from "@shared/gardenArt";
import { gardenNeeds, lightsOf, type GardenNeeds } from "@/components/admin/gardenMount/needs";
import type { Lanterns } from "@/components/admin/gardenMount/useLanterns";
import type { InboxAnswer } from "@/components/reviewInbox/useReviewInbox";
import { fireDoorOf } from "./fireDoorOf";

/** Listed and never counted: the review list's own rule (shared/reviewInbox.ts LISTED_NOT_COUNTED, held equal by a test). */
export const LISTED_APART: readonly InboxSource[] = ["application", "open"];

export interface FireRow {
  item: InboxItem;
  /** The place this row belongs to: the one place (other than the Fire) whose plaque its kind lights. */
  place: GardenPlaceKey;
  /** Where it opens, one press (fireDoorOf.ts). */
  door: string;
}

export type FireList =
  | { phase: "loading" }
  | { phase: "failed" }
  | {
      phase: "ready";
      needs: FireRow[];
      next: FireRow | null;
      blocked: FireRow[];
      applications: FireRow[];
      /**
       * The places lit by their own rows: the sentence counts these (places, never people). The Fire is among them
       * only for its own kinds, never for being lit on every other place's behalf.
       */
      lit: GardenPlaceKey[];
      /** Queues that did not answer, and the places they belong to: never said as quiet. */
      unknownSources: InboxSource[];
      unknownPlaces: GardenPlaceKey[];
      counts: InboxAnswer["counts"];
      /** Every plaque and the list say the same thing for this answer. */
      agrees: boolean;
      needsResult: GardenNeeds;
    };

/** The one place a kind of waiting thing belongs to: the plaque its kind lights (the Fire's own kinds light the Fire). */
export function placeOfSource(source: InboxSource): GardenPlaceKey {
  return GARDEN_PLACE_KEYS.find((place) => lightsOf(place).includes(source)) ?? "hall";
}

export function fireList(lanterns: Lanterns, answer: InboxAnswer | null): FireList {
  if (lanterns.phase === "loading") return { phase: "loading" };
  if (lanterns.phase === "failed" || !answer) return { phase: "failed" };
  const result = gardenNeeds(lanterns);
  const row = (item: InboxItem): FireRow => ({ item, place: placeOfSource(item.source), door: fireDoorOf(item) });
  const applications = answer.items.filter((i) => LISTED_APART.includes(i.source)).map(row);
  const blocked = answer.items.filter((i) => !LISTED_APART.includes(i.source) && i.blocked).map(row);
  const needs = answer.items.filter((i) => !LISTED_APART.includes(i.source) && !i.blocked).map(row);
  const lit = GARDEN_PLACE_KEYS.filter((p) => result.fire.lit.includes(p));
  const unknownSources = [...answer.counts.unknown];
  const unknownPlaces = GARDEN_PLACE_KEYS.filter((p) => unknownSources.some((s) => placeOfSource(s) === p));
  // An application that cannot apply yet, or one this reader may only see, lights nothing (the server's `listedSources`
  // leaves both out: QA P4-1).
  const rowPlaces = new Set([...needs, ...blocked, ...applications.filter((r) => !r.item.blocked && r.item.touchesPerson)].map((r) => r.place));
  const agrees = GARDEN_PLACE_KEYS.every((p) => (result.lantern[p] === "lit") === (p === "fire" ? rowPlaces.size > 0 : rowPlaces.has(p)));
  return { phase: "ready", needs, next: needs[0] ?? null, blocked, applications, lit, unknownSources, unknownPlaces, counts: answer.counts, agrees, needsResult: result };
}
