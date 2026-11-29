/**
 * WHAT NEEDS THIS PERSON, PLACE BY PLACE: the one result the lanterns, the Fire's list and the guide's greeting read, so
 * they can never disagree (the overseer, 28 Nov 2026: the Hall measured "9 waiting" on its plaque against "10
 * decisions waiting on you" in the list).
 *
 * Built from the review list's own read (useLanterns.ts: the one count, split by kind as `bySource`) and handed to the
 * frame lane's one lantern rule (shared/gardenLanterns.ts `lanterns`, `fireCount`). Each place's lantern is lit by the
 * kinds of decision its own place.ts names (`lights`), or else by the kinds the platform's table puts there
 * (shared/gardenLanternOf.ts). A read that failed leaves every place unknown, never quiet.
 *
 * A place whose reason is not a review-list kind adds a server count beside these: the Tower's `towerWaits` (a broken
 * connection, a failed test, failed letters, a spam report, delivery reports off).
 */
import { GARDEN_PLACE_KEYS, type GardenPlaceKey } from "@shared/gardenArt";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import { fireCount, lanterns, type LanternState, type PlaceWaits } from "@shared/gardenLanterns";
import type { InboxSource } from "@shared/reviewInboxSources";
import { PLACE_META } from "./placeKit";
import type { Lanterns } from "./useLanterns";

/** One thing that lights a place: a kind of decision on the review list, or one type of form (`form:<type>`). */
export type PlaceLight = InboxSource | `form:${string}`;

/** The kinds of decision that light a place: its own place.ts `lights`, or the platform's table. */
export function lightsOf(place: GardenPlaceKey): readonly PlaceLight[] {
  const own = PLACE_META[place]?.lights;
  if (own) return own;
  return (Object.keys(LANTERN_OF) as InboxSource[]).filter((s) => LANTERN_OF[s] === place);
}

/**
 * The whole review-list kinds that light a place, for a reader keyed by `InboxSource` (the Hall's own count): a
 * `form:<type>` a place names is left out, since its forms are counted inside "form" already.
 */
export function wholeLightsOf(place: GardenPlaceKey): readonly InboxSource[] {
  return lightsOf(place).filter((s): s is InboxSource => !s.startsWith("form:"));
}

/** The form types (`form:<type>`) that places other than this one light for themselves. */
function claimedFormTypes(place: GardenPlaceKey): string[] {
  const out: string[] = [];
  for (const other of GARDEN_PLACE_KEYS) {
    if (other === place) continue;
    for (const s of PLACE_META[other]?.lights ?? []) if (s.startsWith("form:")) out.push(s);
  }
  return out;
}

/** Each place's waits, from one read: one entry per decision waiting, by its kind. */
export function placeWaits(read: Lanterns): Record<GardenPlaceKey, PlaceWaits> {
  const out = {} as Record<GardenPlaceKey, PlaceWaits>;
  for (const place of GARDEN_PLACE_KEYS) {
    if (read.phase !== "ready") {
      out[place] = { known: false };
      continue;
    }
    // Older servers: one with no split at all puts the whole count at the Hall; one with the split by place but not
    // by kind lights each place by that split.
    const byKind = Object.keys(read.bySource).length > 0;
    if (!read.split || (!byKind && read.decisions > 0)) {
      const n = read.split ? read.byPlace[place] ?? 0 : place === "hall" ? read.decisions : 0;
      out[place] = { known: true, waiting: Array.from({ length: n }, () => "decision") };
      continue;
    }
    const waiting: string[] = [];
    for (const source of lightsOf(place)) {
      // Every form, less the types another place lights for itself, so no form is counted at two places.
      const claimed = source === "form" ? claimedFormTypes(place).reduce((n, t) => n + (read.bySource[t] ?? 0), 0) : 0;
      const n = Math.max(0, (read.bySource[source] ?? 0) - claimed);
      for (let i = 0; i < n; i++) waiting.push(source);
    }
    // Rows of this place's kinds that wait and cannot apply yet still wait on the person: they light it (5b).
    for (const source of wholeLightsOf(place)) {
      for (let i = 0; i < (read.blockedBySource?.[source] ?? 0); i++) waiting.push(`blocked:${source}`);
      // A kind the list carries and never counts (an application, a proposal from outside) with a row waiting on the
      // person lights it too: the Gate lights for a steward's "Your move". The answer says only which kinds, never how many.
      if (read.listedSources?.includes(source)) waiting.push(`listed:${source}`);
    }
    // A queue of this place's kinds that did not load leaves it unable to say it is quiet: unknown, unless something
    // it can see already waits, which lights it (5c).
    const kinds = new Set(lightsOf(place).map((s) => (s.startsWith("form:") ? "form" : s)));
    const failed = (read.failedSources ?? []).some((s) => kinds.has(s as InboxSource));
    out[place] = failed && waiting.length === 0 ? { known: false } : { known: true, waiting };
  }
  // The Tower's own rows beside its decisions (the server's `towerWaits`, shared/towerNeeds.ts). Not sent, or not
  // sayable, leaves the Tower as its decisions say.
  // The Tower's own read was theirs to make and did not load: unknown, unless something it can see already waits.
  if (read.phase === "ready" && read.towerFailed && out.tower.known && out.tower.waiting.length === 0) out.tower = { known: false };
  if (read.phase === "ready" && typeof read.towerWaits === "number" && read.towerWaits > 0) {
    // Something it can see waits there, so it lights, even when one of its queues did not load.
    const tower = out.tower;
    out.tower = { known: true, waiting: [...(tower.known ? tower.waiting : []), ...Array.from({ length: read.towerWaits }, () => "tower")] };
  }
  return out;
}

export interface GardenNeeds {
  /** Each place's waits. */
  waits: Record<GardenPlaceKey, PlaceWaits>;
  /** Each place's lantern: lit, dark or unknown (the frame lane's one rule). */
  lantern: Record<GardenPlaceKey, LanternState>;
  /** The Fire's count across the lit places, and the places that could not say. */
  fire: { waiting: number; lit: GardenPlaceKey[]; unknown: GardenPlaceKey[] };
}

/** The one result. */
export function gardenNeeds(read: Lanterns): GardenNeeds {
  const waits = placeWaits(read);
  const places = GARDEN_PLACE_KEYS as readonly GardenPlaceKey[];
  const lantern = lanterns(waits, places) as Record<GardenPlaceKey, LanternState>;
  const fire = fireCount(waits, places) as GardenNeeds["fire"];
  // The Fire is where a person's day starts: lit whenever any place is lit, and unknown, never dark, while any place
  // could not say (5a).
  lantern.fire = fire.lit.length > 0 ? "lit" : fire.unknown.length > 0 ? "unknown" : "dark";
  return { waits, lantern, fire };
}
