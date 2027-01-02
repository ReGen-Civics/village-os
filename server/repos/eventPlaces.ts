/**
 * A member's places at the village's gatherings, read and given up when they
 * leave: their answers (`event_rsvps`), their queue places (`event_waitlist`),
 * the slots they took (`event_slot_signups`), and the fees on those places
 * that are not settled for good (`event_seat_charges`).
 *
 * "A member" is a person key: a user id, or `guest:<contactId>` for the seats
 * and queue places somebody held as a guest before they joined, which carry
 * no account and leave with the account all the same.
 *
 * The RULES live in server/lib/calendarCommunity.ts (`releasePlacesOf`): which
 * freed seat serves the queue, and which held fee comes back. This file is the
 * statements, so a table's readers stay enumerable in one known directory.
 *
 * Every read here is keyed on the one person, and every write the erasure uses
 * is a DELETE keyed on them, so a second run matches nothing. That is its
 * idempotency rule (server/lib/erasure.ts), kept by shape. `revertSeat`,
 * `closeGathering`, `leaveQueue` and `leaveQueuePlace` are writes the calendar's
 * own calls make (server/lib/gatherings.ts, server/lib/calendarCommunity.ts).
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { RsvpStatus } from "../../shared/gatherings";

/** One answer a member gave, with what decides whether its evening is still ahead. */
export interface HeldAnswer {
  eventId: string;
  occurrenceKey: string;
  status: string;
}

/** The gathering a place belongs to, as far as "is this evening still ahead" needs it. */
export interface PlaceGathering {
  startsAt: Date | null;
  endsAt: Date | null;
  recurrence: unknown;
}

/**
 * A fee on one of the member's places that is not settled for good: still in
 * escrow (`held`), or claimed for a refund (`released`) whose ledger leg may
 * not have landed. `chargeSeq` is what the leg's key is built from.
 */
export interface OpenCharge extends PlaceGathering {
  eventId: string;
  userId: string;
  occurrenceKey: string;
  chargeSeq: number;
  status: "held" | "released";
  /** The gathering's row is gone, so the place is too. */
  gone: boolean;
}

const dateOrNull = (v: unknown): Date | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d : null;
};

/** Every answer this member gave, past evenings included. */
export async function answersOf(pool: Pool, userId: string): Promise<HeldAnswer[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT event_id, occurrence_key, status FROM event_rsvps WHERE user_id = ? ORDER BY event_id, occurrence_key",
    [userId],
  );
  return rows.map((r) => ({
    eventId: String(r.event_id),
    occurrenceKey: String(r.occurrence_key ?? ""),
    status: String(r.status),
  }));
}

/**
 * Take the gathering's row lock, the one every seat path takes first
 * (`rsvp`, `withdrawRsvp`, `joinWaitlist`), and say when it is. Null when the
 * gathering is gone.
 */
export async function lockGathering(conn: PoolConnection, eventId: string): Promise<PlaceGathering | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT id, starts_at, ends_at, recurrence FROM events WHERE id = ? FOR UPDATE",
    [eventId],
  );
  const r = rows[0];
  if (!r) return null;
  return { startsAt: dateOrNull(r.starts_at), endsAt: dateOrNull(r.ends_at), recurrence: r.recurrence ?? null };
}

/**
 * Close a gathering that is about to be removed. The statement takes the row
 * lock every seat path takes first, so an answer already inside it is finished
 * before this lands, and one that comes after reads a gathering that takes no
 * answers. A second run writes the same thing.
 *
 * It closes as a `draft`, which takes no answers and never leaves the admin
 * surface. The journeys of the people who said yes go on while the fees go
 * back, because only a cancelled or a removed gathering ends them, so each of
 * them is there to be told (`onGatheringCancelled`,
 * server/lib/comms/eventEmails.ts).
 */
export async function closeGathering(pool: Pool, eventId: string): Promise<void> {
  await pool.query("UPDATE events SET status = 'draft' WHERE id = ?", [eventId]);
}

/**
 * Delete one answer, under the gathering lock the caller holds, and say what it
 * was. Null when there was none, which is what a resume meets.
 */
export async function dropAnswer(
  conn: PoolConnection,
  eventId: string,
  userId: string,
  occurrenceKey: string,
): Promise<string | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT id, status FROM event_rsvps WHERE event_id = ? AND user_id = ? AND occurrence_key = ? FOR UPDATE",
    [eventId, userId, occurrenceKey],
  );
  const prior = rows[0];
  if (!prior) return null;
  await conn.query("DELETE FROM event_rsvps WHERE id = ?", [prior.id]);
  return String(prior.status);
}

/** An answer as it stood before a call changed it: every field of the row that the call writes over. */
export interface EarlierAnswer {
  status: RsvpStatus;
  answerKey: string;
  updatedAt: Date;
}

/**
 * Take one `going` back to the answer before it, or to no answer at all, under
 * the gathering lock the caller holds. False when the answer is no longer
 * `going`, which then stands as it is.
 *
 * `updated_at` is named because the column moves by itself on any other write.
 */
export async function revertSeat(
  conn: PoolConnection,
  eventId: string,
  userId: string,
  occurrenceKey: string,
  earlier: EarlierAnswer | null,
): Promise<boolean> {
  const seat = "WHERE event_id = ? AND user_id = ? AND occurrence_key = ? AND status = 'going'";
  const place = [eventId, userId, occurrenceKey];
  const [r] = earlier
    ? await conn.query<any>(`UPDATE event_rsvps SET status = ?, idempotency_key = ?, updated_at = ? ${seat}`, [earlier.status, earlier.answerKey, earlier.updatedAt, ...place])
    : await conn.query<any>(`DELETE FROM event_rsvps ${seat}`, place);
  return Number(r?.affectedRows ?? 0) > 0;
}

/** Step out of the queue for one evening, under the gathering lock the caller holds. False when this person was not waiting. */
export async function leaveQueue(conn: PoolConnection, eventId: string, userId: string, occurrenceKey: string): Promise<boolean> {
  const [r] = await conn.query<any>(
    "UPDATE event_waitlist SET left_at = NOW() WHERE event_id = ? AND user_id = ? AND occurrence_key = ? AND promoted_at IS NULL AND left_at IS NULL",
    [eventId, userId, occurrenceKey],
  );
  return Number(r?.affectedRows ?? 0) > 0;
}

/** One position in a queue: the row, and the moment it was taken, which joining again moves on. */
export interface QueuePlace {
  id: string;
  since: Date;
}

/** Step out of one position in the queue, under the gathering lock the caller holds. A position taken since is another one, and stands: false then. */
export async function leaveQueuePlace(conn: PoolConnection, place: QueuePlace): Promise<boolean> {
  const [r] = await conn.query<any>("UPDATE event_waitlist SET left_at = NOW() WHERE id = ? AND created_at = ? AND promoted_at IS NULL AND left_at IS NULL", [place.id, place.since]);
  return Number(r?.affectedRows ?? 0) > 0;
}

/** Whether this very position was given up, asked by the call that took it once its fee is posted. */
export async function leftQueuePlace(pool: Pool, place: QueuePlace): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM event_waitlist WHERE id = ? AND left_at IS NOT NULL", [place.id]);
  return rows.length > 0;
}

/** One person's answer for one evening as it is now, with the key it was written under, or null when there is none. */
export async function answerNow(pool: Pool, eventId: string, userId: string, occurrenceKey: string): Promise<{ status: string; answerKey: string } | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT status, idempotency_key FROM event_rsvps WHERE event_id = ? AND user_id = ? AND occurrence_key = ? LIMIT 1",
    [eventId, userId, occurrenceKey],
  );
  return rows[0] ? { status: String(rows[0].status), answerKey: String(rows[0].idempotency_key) } : null;
}

/** A seat, or a live place in the queue, for one person's evening: two times the three keys `[eventId, userId, occurrenceKey]`. */
const HOLDS =
  "(EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = ? AND r.user_id = ? AND r.occurrence_key = ? AND r.status = 'going') " +
  "OR EXISTS (SELECT 1 FROM event_waitlist w WHERE w.event_id = ? AND w.user_id = ? AND w.occurrence_key = ? AND w.promoted_at IS NULL AND w.left_at IS NULL))";

/** Whether this person has a seat or a live place in the queue, asked inside the transaction and under the gathering lock the caller holds. */
export async function holdsPlace(conn: PoolConnection, eventId: string, userId: string, occurrenceKey: string): Promise<boolean> {
  const place = [eventId, userId, occurrenceKey];
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT 1 AS held FROM DUAL WHERE ${HOLDS}`, [...place, ...place]);
  return rows.length > 0;
}

/**
 * Whether this person still has a place for this evening: a seat, or a live
 * place in the queue, at a gathering that is still on. A fee belongs to a
 * place, so whoever just took one asks this and gives it back on a no.
 */
export async function placeStands(pool: Pool, eventId: string, userId: string, occurrenceKey: string): Promise<boolean> {
  const place = [eventId, userId, occurrenceKey];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.id FROM events e WHERE e.id = ? AND e.removed_at IS NULL AND e.status IN ('scheduled', 'postponed') AND ${HOLDS}`,
    [eventId, ...place, ...place],
  );
  return rows.length > 0;
}

/** Charges still held at a gathering whose row is gone, whole rows, for the settlement job (`settleFinishedSeats`) to end. */
export async function heldWithoutGathering(pool: Pool): Promise<RowDataPacket[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT c.* FROM event_seat_charges c LEFT JOIN events e ON e.id = c.event_id WHERE c.status = 'held' AND e.id IS NULL",
  );
  return rows;
}

/**
 * Drop a removed gathering's charges that are over: the ones named, each at the number it was read at (`refundAllPlaces`,
 * server/lib/eventSeats.ts). Any other row stays. With none named nothing is asked.
 */
export async function dropChargesOver(pool: Pool, eventId: string, over: ReadonlyArray<{ id: string; chargeSeq: number }>): Promise<void> {
  if (!over.length) return;
  await pool.query("DELETE FROM event_seat_charges WHERE event_id = ? AND (id, charge_seq) IN (?)", [eventId, over.map((c) => [c.id, c.chargeSeq])]);
}

/**
 * Charges that say `released`, whole rows, newest first, one page at a time: `beforeId` is the last id of the page before, null for the
 * first. Read by primary key with a limit, the way `keptSeatChargesBefore` (server/repos/failureSources.ts) pages the kept ones.
 */
export async function releasedChargesBefore(pool: Pool, beforeId: string | null, size: number): Promise<RowDataPacket[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM event_seat_charges WHERE status = 'released' ${beforeId === null ? "" : "AND id < ? "}ORDER BY id DESC LIMIT ?`,
    beforeId === null ? [size] : [beforeId, size],
  );
  return rows;
}

/** Every queue place this member holds or held. Returns how many went. */
export async function dropQueuePlacesOf(pool: Pool, userId: string): Promise<number> {
  const [r] = await pool.query<any>("DELETE FROM event_waitlist WHERE user_id = ?", [userId]);
  return Number(r?.affectedRows ?? 0);
}

/** Every slot this member took, and the note they left on it. Returns how many went. */
export async function dropSlotSignupsOf(pool: Pool, userId: string): Promise<number> {
  const [r] = await pool.query<any>("DELETE FROM event_slot_signups WHERE user_id = ?", [userId]);
  return Number(r?.affectedRows ?? 0);
}

/**
 * The fees on this member's places that are not settled for good, with their
 * gatherings' dates. A `released` row is read too: `refundPlace` claims the
 * row before it posts the leg, so a death between the two leaves a row that
 * says released over a fee still in escrow, and the only way to finish it is
 * to be handed the row again (server/lib/calendarCommunity.ts decides). A fee
 * at a gathering that was removed is the member's all the same, and is marked.
 */
export async function openChargesOf(pool: Pool, userId: string): Promise<OpenCharge[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT c.event_id, c.user_id, c.occurrence_key, c.charge_seq, c.status, e.id AS gathering_id, e.starts_at, e.ends_at, e.recurrence FROM event_seat_charges c " +
      "LEFT JOIN events e ON e.id = c.event_id WHERE c.user_id = ? AND c.status IN ('held', 'released') ORDER BY c.event_id, c.occurrence_key",
    [userId],
  );
  return rows.map((r) => ({
    eventId: String(r.event_id),
    userId: String(r.user_id),
    occurrenceKey: String(r.occurrence_key ?? ""),
    chargeSeq: Number(r.charge_seq ?? 1),
    status: r.status === "released" ? "released" : "held",
    gone: r.gathering_id == null,
    startsAt: dateOrNull(r.starts_at),
    endsAt: dateOrNull(r.ends_at),
    recurrence: r.recurrence ?? null,
  }));
}

/**
 * Whether a fee is for a place in the line that never became a seat. True only for somebody still waiting (not seated
 * by the queue, not stepped out) who holds no `going` answer for that evening.
 */
export async function stillInLine(pool: Pool, p: { eventId: string; userId: string; occurrenceKey: string }): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT w.id FROM event_waitlist w WHERE w.event_id = ? AND w.user_id = ? AND w.occurrence_key = ? " +
      "AND w.promoted_at IS NULL AND w.left_at IS NULL AND NOT EXISTS (" +
      "SELECT 1 FROM event_rsvps r WHERE r.event_id = ? AND r.user_id = ? AND r.occurrence_key = ? AND r.status = 'going') LIMIT 1",
    [p.eventId, p.userId, p.occurrenceKey, p.eventId, p.userId, p.occurrenceKey],
  );
  return rows.length > 0;
}
