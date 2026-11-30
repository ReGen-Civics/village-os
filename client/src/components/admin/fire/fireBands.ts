/**
 * THE FIRE AS ONE LIST (6B step 5; the lead's answers of 30 Nov 2026 on the pictures: the one list on the first screen,
 * "Love it"; the bands Yours / To review / To sign or approve, "yes"; one pointer row per other place with the act staying
 * home, "yes"; and, for the vital that was "the oldest", "try something else").
 *
 * Built only from the rows `fireList` already reads (one read of the review list), so a band, a vital and a pointer can
 * never disagree with a plaque. Nothing ranks, scores or reorders: each band keeps the server's one order.
 *
 *   band       which of the three a row stands in, by its kind
 *   due        a row that lapses within the next 48 hours: the vital that replaces "the oldest" (the rows' own
 *              `lapsesAt`, which the list already carries; a row with no lapse date is never "due")
 *   pointers   rows that belong to a place other than the review list's own (the Fire and the Hall): one row for each
 *              such place, with how many wait there, opening that place's first row where it is decided. The act
 *              stays in its home, so no act has two homes. The Gate's pointer names no number (the applicant rule).
 *
 * Pure: no React, no I/O.
 */
import type { InboxSource } from "@shared/reviewInboxSources";
import type { GardenPlaceKey } from "@shared/gardenArt";
import type { FireRow } from "./fireList";

export type FireBand = "yours" | "review" | "sign";
export const FIRE_BANDS: readonly FireBand[] = ["yours", "review", "sign"];

/** A person's own work: tasks, tensions, handoffs and recaps. */
const YOURS: ReadonlySet<InboxSource> = new Set<InboxSource>(["task", "tension", "handoff", "recap"]);
/** Asked for a signature, a vote or a consent. */
const SIGN: ReadonlySet<InboxSource> = new Set<InboxSource>(["approval", "vote", "consent", "cosign"]);

/** The band a kind of waiting thing stands in. Anything not a person's own and not a signature is to review. */
export function bandOf(source: InboxSource): FireBand {
  if (YOURS.has(source)) return "yours";
  if (SIGN.has(source)) return "sign";
  return "review";
}

/** The places whose rows the one list draws itself; every other place's rows become its pointer row. */
export const LIST_PLACES: readonly GardenPlaceKey[] = ["fire", "hall"];

/** How long ahead "due" looks. */
export const DUE_WITHIN_MS = 48 * 60 * 60 * 1000;

/** Whether a row lapses within the next 48 hours (or already has, and still waits). */
export function isDue(row: FireRow, now: number): boolean {
  const at = row.item.lapsesAt ? Date.parse(row.item.lapsesAt) : NaN;
  return Number.isFinite(at) && at <= now + DUE_WITHIN_MS;
}

export interface FirePointer {
  place: GardenPlaceKey;
  /** How many wait there; null where no number may be said (the Gate: no count of applicants outside its board). */
  count: number | null;
  /** Where the pointer opens: that place's first row, in the list's one order. */
  door: string;
}

export interface FireBands {
  bands: Record<FireBand, FireRow[]>;
  pointers: FirePointer[];
  due: FireRow[];
}

/** Split the rows that need a person into the three bands, the pointer rows and the due rows. */
export function fireBands(needs: readonly FireRow[], now: number): FireBands {
  const bands: Record<FireBand, FireRow[]> = { yours: [], review: [], sign: [] };
  const elsewhere = new Map<GardenPlaceKey, FireRow[]>();
  for (const row of needs) {
    if (LIST_PLACES.includes(row.place)) bands[bandOf(row.item.source)].push(row);
    else elsewhere.set(row.place, [...(elsewhere.get(row.place) ?? []), row]);
  }
  const pointers = Array.from(elsewhere.entries()).map(([place, rows]) => ({ place, count: place === "gate" ? null : rows.length, door: rows[0].door }));
  const due = needs.filter((r) => LIST_PLACES.includes(r.place) && isDue(r, now));
  return { bands, pointers, due };
}

/** A room of the Fire, as Today draws it under the list. */
export type FireRoom = "held" | "batches" | "approvals" | "decisions" | "decided" | "home";
export const FIRE_ROOMS: readonly FireRoom[] = ["held", "batches", "approvals", "decisions", "decided", "home"];

/**
 * The queues each room's work comes from, in the review list's one read. Home is Admin's own old tab: its queue is the
 * one read only for a person who can open Admin (`invite`, the review list's `adminDoor` queue).
 */
const ROOM_SOURCES: Readonly<Record<FireRoom, readonly InboxSource[]>> = {
  held: ["connector"],
  batches: ["connector"],
  approvals: ["approval"],
  decisions: ["vote", "consent"],
  // What was decided at the review list, an admin's view (`hall.review.decided`): the queue only an admin's read holds,
  // the connector's changes. Structure review, change and suggestion answer "ok" with no rows for every member (the walk
  // of 30 Nov), so they open nothing here.
  decided: ["connector"],
  home: ["invite"],
};

/**
 * THE ROOMS THIS PERSON CAN ACT IN (the lead, 30 Nov 2026, answer 12: what a person sees is "based on what powers they
 * have and what's actually for them (which could be nothing)"). Read from the same answer that fills the list, never a
 * second gate: a room shows when one of its queues was read for this person, refused neither by its own door nor by a
 * module that is off. A queue that failed to load still shows its room: not knowing is not being refused.
 */
export function roomsFor(sections: readonly { source: InboxSource; state: string }[]): FireRoom[] {
  const open = (s: InboxSource) => sections.some((x) => x.source === s && x.state !== "refused" && x.state !== "off");
  return FIRE_ROOMS.filter((room) => ROOM_SOURCES[room].some(open));
}
