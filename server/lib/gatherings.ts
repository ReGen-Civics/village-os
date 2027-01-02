/**
 * The Events module's data access: the village's calendar (0059), now the
 * write side people type into and a thin list over the one calendar read.
 *
 * NAMED `gatherings` DELIBERATELY. `server/lib/events.ts` is the platform's
 * event SPINE (recordEvent, the one way into health_events). The module id is
 * `events` and the tables are `events` and `event_rsvps`, and this file is
 * where those live, but an import called `events` already means something
 * else in this codebase and would be wrong exactly when somebody is tired.
 *
 * Since 0085 the `events` table is the village's ONE calendar (see
 * server/lib/calendar.ts): quest windows, the sky, cycle marks and imported
 * calendars live beside the gatherings. This file keeps what a person does
 * with a gathering (create, edit, delete, RSVP, check who is coming) and
 * `listGatherings` is a thin call over `listCalendarItems`, so the flat list,
 * the map and the wheel can never disagree about what is on.
 *
 * Every read returns the same `CalendarItem` shape from shared/gatherings.ts
 * (a superset of `Gathering`), so the client, the map and the JSON-LD emitter
 * all agree on what a gathering is. `daysUntil` is computed there and never in
 * SQL: the map needs it too, and one implementation cannot drift from itself.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  ATTENDANCE_MODES,
  AUTHORED_KINDS,
  CALENDAR_LAYERS,
  EVENT_STATUSES,
  RSVP_STATUSES,
  daysUntil,
  isFull,
  type AttendanceMode,
  type CalendarItem,
  type CalendarKind,
  type CalendarLayer,
  type EventStatus,
  type Recurrence,
  type RsvpStatus,
} from "../../shared/gatherings";
import {
  cleanRecurrence,
  getCalendarItem,
  getCalendarRow,
  iso,
  listCalendarItems,
  type CalendarViewer,
} from "./calendar";
import { firePromotionSink, keepFee, promoteForCapacityChange, promoteWaitlist, queueAnswerKey, type PromotedEntry } from "./calendarCommunity";
import { retryLostRace } from "../db/concurrency";
import { answerTurn } from "./inTurn";
import { chargeForPlace, finishRefund, heldSeatValue, refundAllPlaces, releaseChargeWithoutPlace, seatChargeFor, type ChargeResult, type SeatChargeRow, type SeatPrice } from "./eventSeats";
// Village Comms: the one door to the email system. Every call fires after the
// change it reports is written, and never throws (server/lib/commsSink.ts).
import { commsSink } from "./commsSink";
import { answerNow, closeGathering, dropAnswer, dropChargesOver, lockGathering, revertSeat, type EarlierAnswer } from "../repos/eventPlaces";
import { forgetWindowMail, meetMeWindowIdsOf } from "../repos/meetMeWindows";
import { gatheringTriggers } from "../../shared/comms/contracts";

const newId = () => `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

export interface GatheringInput {
  title: string;
  description?: string | null;
  startsAt: string;
  endsAt?: string | null;
  locationText?: string | null;
  structureKeys?: string[];
  visitTypeId?: string | null;
  capacity?: number | null;
  status?: EventStatus;
  attendanceMode?: AttendanceMode;
  onlineUrl?: string | null;
  /** 0085: `gathering` or `festival`; anything else belongs to a module. */
  kind?: CalendarKind;
  layer?: CalendarLayer;
  allDay?: boolean;
  recurrence?: Recurrence | null;
  link?: string | null;
  colour?: string | null;
  /**
   * 0088: the one person a private-layer row belongs to. The member
   * post-to-my-layer route sets it to the author; admin surfaces leave it.
   */
  ownerUserId?: string | null;
  /**
   * 0092: what a place costs, and in what. 0 is free and is the default for
   * everything, so a village that never prices a gathering sees no change.
   */
  seatPrice?: number | null;
  seatToken?: string | null;
}

export interface ListOptions {
  /** Signed-in viewer, for their own RSVP. */
  userId?: string | null;
  /** Include `draft`. Admin surfaces only. */
  includeDrafts?: boolean;
  /** The viewer is an admin: the admin layer opens. Defaults to includeDrafts. */
  isAdmin?: boolean;
  /** How far ahead to look. */
  upcomingDays: number;
  /** How long a finished gathering stays listed. */
  pastVisibleDays: number;
  /** Only gatherings touching this map structure. */
  structureKey?: string | null;
  /** The village's zone, for occurrence keys. UTC when the caller has none. */
  timezone?: string;
  /** Which kinds. Defaults to the authored kinds: gathering and festival. */
  kinds?: CalendarKind[];
  limit?: number;
}

/**
 * The calendar, soonest-first within the visible window.
 *
 * The window is two-sided on purpose. An events page that drops a gathering
 * the moment it starts tells someone standing outside the greenhouse that
 * nothing is happening, so `pastVisibleDays` keeps it listed after the fact.
 *
 * A thin call over listCalendarItems (0085): the same read the wheel, the
 * .ics feed and the assistant use, narrowed to the kinds asked for.
 */
export async function listGatherings(pool: Pool, opts: ListOptions): Promise<CalendarItem[]> {
  const now = new Date();
  const day = 86_400_000;
  return listCalendarItems(pool, {
    from: new Date(now.getTime() - Math.max(0, opts.pastVisibleDays) * day),
    to: new Date(now.getTime() + Math.max(0, opts.upcomingDays) * day),
    viewer: { userId: opts.userId ?? null, isAdmin: opts.isAdmin ?? Boolean(opts.includeDrafts) },
    timezone: opts.timezone ?? "UTC",
    kinds: opts.kinds ?? AUTHORED_KINDS,
    includeDrafts: Boolean(opts.includeDrafts),
    structureKey: opts.structureKey ?? null,
    limit: opts.limit,
    now,
  });
}

/**
 * Each repeating gathering's own row beside the evenings listed from it, by
 * id. An evening carries its own date, and its own title or its being called
 * off; an edit is an edit of the row, so the editor opens with these.
 */
export async function seriesBasesOf(
  pool: Pool,
  items: CalendarItem[],
): Promise<Record<string, Pick<CalendarItem, "title" | "startsAt" | "endsAt" | "status">>> {
  const ids = Array.from(new Set(items.filter((i) => i.recurrence).map((i) => i.id)));
  const bases: Record<string, Pick<CalendarItem, "title" | "startsAt" | "endsAt" | "status">> = {};
  for (const id of ids) {
    const row = await getCalendarRow(pool, id);
    if (row) bases[id] = { title: row.title, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null, status: row.status };
  }
  return bases;
}

export async function getGathering(
  pool: Pool,
  id: string,
  userId?: string | null,
): Promise<CalendarItem | null> {
  const viewer: CalendarViewer = { userId: userId ?? null, isAdmin: false };
  return getCalendarItem(pool, id, viewer);
}

/** Reject anything the enum columns would silently coerce. */
function cleanStatus(v: unknown, fallback: EventStatus): EventStatus {
  return EVENT_STATUSES.includes(v as EventStatus) ? (v as EventStatus) : fallback;
}
function cleanMode(v: unknown): AttendanceMode {
  return ATTENDANCE_MODES.includes(v as AttendanceMode) ? (v as AttendanceMode) : "offline";
}

/**
 * Capacity as stored: null for uncapped, and a floor of 0 so a negative
 * cannot be written. 0 is a real value meaning nobody, distinct from null.
 */
function cleanCapacity(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}
/** A person may author a gathering or a festival; every other kind is a module's. */
function cleanKind(v: unknown): CalendarKind {
  return AUTHORED_KINDS.includes(v as CalendarKind) ? (v as CalendarKind) : "gathering";
}
function cleanLayer(v: unknown): CalendarLayer {
  return CALENDAR_LAYERS.includes(v as CalendarLayer) ? (v as CalendarLayer) : "village";
}
/**
 * An https link or a site-relative path; anything else is dropped. Control
 * characters are refused outright: `new URL()` strips CR and LF before it
 * parses, so a link that "validates" could still carry a line break into the
 * .ics feed, where a line break is a new property.
 */
const cleanUrl = (v: unknown): string | null => {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = v.trim().slice(0, 500);
  if (/[\u0000-\u001f\u007f\s]/.test(t)) return null;
  if (t.startsWith("/") && !t.startsWith("//")) return t;
  try { return new URL(t).protocol === "https:" ? t : null; } catch { return null; }
};
/**
 * 0092: a seat price is an amount AND a token, or it is nothing.
 *
 * Either half alone is a gathering that looks priced and charges nobody, or
 * charges an amount of something unnamed. Collapsing to free is the honest
 * reading of an incomplete form, and the route validator refuses the
 * half-filled version out loud before it gets here, so this is the second
 * line rather than the only one.
 */
function cleanSeat(price: unknown, token: unknown): { price: number; token: string | null } {
  const amount = Math.max(0, Math.trunc(Number(price) || 0));
  const slug = typeof token === "string" ? token.trim() : "";
  if (amount <= 0 || !slug) return { price: 0, token: null };
  return { price: amount, token: slug.slice(0, 32) };
}

const cleanColour = (v: unknown): string | null =>
  typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : null;

export async function createGathering(
  pool: Pool,
  input: GatheringInput,
  createdBy: string | null,
): Promise<CalendarItem> {
  const id = newId();
  const recurrence = input.recurrence ? cleanRecurrence(input.recurrence) : null;
  const seat = cleanSeat(input.seatPrice, input.seatToken);
  await pool.query(
    `INSERT INTO events
      (id, title, description, starts_at, ends_at, location_text, structure_keys,
       visit_type_id, capacity, status, attendance_mode, online_url, created_by,
       kind, layer, all_day, recurrence, link, colour, owner_user_id,
       seat_price, seat_token)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      input.title,
      input.description ?? null,
      new Date(input.startsAt),
      input.endsAt ? new Date(input.endsAt) : null,
      input.locationText ?? null,
      JSON.stringify(input.structureKeys ?? []),
      input.visitTypeId ?? null,
      cleanCapacity(input.capacity),
      // Ships as a draft unless the caller says otherwise. Publishing is a
      // deliberate act, the same posture as a module's lifecycle.
      cleanStatus(input.status, "draft"),
      cleanMode(input.attendanceMode),
      input.onlineUrl ?? null,
      createdBy,
      cleanKind(input.kind),
      cleanLayer(input.layer),
      input.allDay ? 1 : 0,
      recurrence ? JSON.stringify(recurrence) : null,
      cleanUrl(input.link),
      cleanColour(input.colour),
      input.ownerUserId ?? null,
      seat.price,
      seat.token,
    ],
  );
  if (cleanStatus(input.status, "draft") === "scheduled") commsSink.fire({ type: "gathering_published", eventId: id });
  return (await getGathering(pool, id))!;
}

/**
 * Patch a gathering. Only keys actually present are written, so a caller
 * sending `{status}` cannot blank a description it never loaded.
 *
 * `opts.cause` names who made the edit when it was not a person at the
 * editor: the live time vote passes `time_vote`, and the comms trigger
 * carries it, so the vote's moves are ordinary edits for the seat fees, the
 * queue and the calendar while the vote sends its own words about them.
 */
export async function updateGathering(
  pool: Pool,
  id: string,
  patch: Partial<GatheringInput>,
  opts: { cause?: "time_vote" } = {},
): Promise<CalendarItem | null> {
  const sets: string[] = [];
  const params: any[] = [];
  const put = (col: string, value: any) => { sets.push(`${col} = ?`); params.push(value); };

  if (patch.title !== undefined) put("title", patch.title);
  if (patch.description !== undefined) put("description", patch.description ?? null);
  if (patch.startsAt !== undefined) put("starts_at", new Date(patch.startsAt));
  if (patch.endsAt !== undefined) put("ends_at", patch.endsAt ? new Date(patch.endsAt) : null);
  if (patch.locationText !== undefined) put("location_text", patch.locationText ?? null);
  if (patch.structureKeys !== undefined) put("structure_keys", JSON.stringify(patch.structureKeys ?? []));
  if (patch.visitTypeId !== undefined) put("visit_type_id", patch.visitTypeId ?? null);
  if (patch.capacity !== undefined) put("capacity", cleanCapacity(patch.capacity));
  if (patch.status !== undefined) put("status", cleanStatus(patch.status, "draft"));
  if (patch.attendanceMode !== undefined) put("attendance_mode", cleanMode(patch.attendanceMode));
  if (patch.onlineUrl !== undefined) put("online_url", patch.onlineUrl ?? null);
  if (patch.kind !== undefined) put("kind", cleanKind(patch.kind));
  if (patch.layer !== undefined) put("layer", cleanLayer(patch.layer));
  if (patch.allDay !== undefined) put("all_day", patch.allDay ? 1 : 0);
  if (patch.recurrence !== undefined) {
    const rec = patch.recurrence ? cleanRecurrence(patch.recurrence) : null;
    put("recurrence", rec ? JSON.stringify(rec) : null);
  }
  if (patch.link !== undefined) put("link", cleanUrl(patch.link));
  if (patch.colour !== undefined) put("colour", cleanColour(patch.colour));
  /*
   * 0092: price and token move TOGETHER or not at all. Writing one without the
   * other is how a gathering ends up with an amount and no token (free, per
   * `seatPriceFor`) or a token and no amount, and a half-set price is a
   * refusal a host would never see. `cleanSeat` collapses both to zero when
   * either is missing.
   *
   * Re-pricing never re-rates anybody: `event_seat_charges` snapshots the
   * amount at the moment a place is taken, so a raised fee applies to the next
   * person through the door and to nobody already inside.
   */
  if (patch.seatPrice !== undefined || patch.seatToken !== undefined) {
    const seat = cleanSeat(patch.seatPrice, patch.seatToken);
    put("seat_price", seat.price);
    put("seat_token", seat.token);
  }

  if (!sets.length) return getGathering(pool, id);
  params.push(id);
  // What it was, so the comms trigger below reports what CHANGED and never
  // what the editor happened to resend (gatheringTriggers says why).
  const before = await getGathering(pool, id);
  await pool.query(`UPDATE events SET ${sets.join(", ")} WHERE id = ?`, params);
  /*
   * 0092: A GATHERING THAT STOPS HAPPENING GIVES THE SEAT FEES BACK.
   *
   * Cancelling never touched `event_rsvps` and sent nothing, which was fine
   * while an answer was only an answer. Once a seat costs credits, the same
   * edit leaves members paid for a room that will not open, and nothing else
   * in the system would ever have looked at it again: `settleFinishedSeats`
   * skips anything not scheduled or postponed, so the money would have rested
   * in escrow permanently.
   *
   * `draft` counts too. Un-publishing takes the gathering off the calendar as
   * completely as cancelling it, and a member cannot answer a draft, so
   * holding their fee against it would be holding it against nothing.
   *
   * Idempotent: a second save finishes a refund that stopped part way, and the
   * ledger key lets every other one be.
   */
  const next = patch.status === undefined ? null : cleanStatus(patch.status, "draft");
  if (next) {
    if (next === "cancelled" || next === "draft") {
      const reason = next === "cancelled" ? "The gathering was cancelled" : "The gathering was taken off the calendar";
      try {
        await refundAllPlaces(pool, id, reason);
      } catch (e) {
        console.error("[seats] refund on status change failed (edit saved)", e);
      }
    }
  }
  // 0088: a raised (or removed) capacity means seats exist that the queue is
  // owed. The promotion takes its own transaction and the same events-row
  // lock as every other seat path; a lowered capacity promotes nobody
  // because promoteWaitlist checks `going < capacity` before each seat.
  //
  // A gathering that goes on the calendar from a draft or from cancelled serves
  // the queue the same way, once in one save: a draft and a cancelled gathering
  // seat nobody, and a seat can be given back at a draft. Either way it is the
  // evenings still ahead that are served.
  const on = (s: EventStatus | null | undefined) => s === "scheduled" || s === "postponed";
  if (patch.capacity !== undefined || (on(next) && !on(before?.status))) {
    try {
      await firePromotionSink(await promoteForCapacityChange(pool, id));
    } catch (e) {
      console.error("[waitlist] promotion after an edit failed (edit saved)", e);
    }
  }
  const after = await getGathering(pool, id);
  for (const t of gatheringTriggers(id, before, after, opts.cause)) commsSink.fire(t);
  return after;
}

export async function deleteGathering(pool: Pool, id: string): Promise<boolean> {
  const deleted = await removeGatheringRows(pool, id, "The gathering was deleted");
  // Its answers are gone by now, so its journey enrollments are what is left
  // of its audience (the CommsTrigger union says so beside this trigger).
  if (deleted) commsSink.fire({ type: "gathering_cancelled", eventId: id });
  return deleted;
}

/**
 * Every row a gathering holds, closed, refunded and then deleted, and nobody told.
 *
 * The half of `deleteGathering` that is about ROWS, split out so the erasure's
 * meet-me step (below) frees a window the way the event rules free any
 * gathering, without the "gathering cancelled" email that would write to every
 * person who answered it about somebody's erasure.
 */
async function removeGatheringRows(pool: Pool, id: string, reason: string): Promise<boolean> {
  /*
   * 0092: CLOSED FIRST, THEN REFUNDED, THEN DELETED.
   *
   * Closed under its own row lock, so the fees read next are the fees of every
   * answer there is going to be. The charge rows say who is owed what, so the
   * refund runs on them before they go, and a crash anywhere in between leaves
   * a draft that can be removed again or called off in the editor, and rows a
   * retry can still refund from.
   *
   * A fee still on its way at that moment is returned by the call that posts
   * it, from the charge it holds in memory (`keepFee`).
   */
  await closeGathering(pool, id);
  try {
    return await dropClosedGathering(pool, id, reason);
  } catch (e) {
    // By its id, so somebody reading the log can find the draft in the editor.
    console.error("[gatherings] a removal stopped part way. The gathering is a draft, and deleting it again finishes the removal:", id, e);
    throw e;
  }
}

/** The second half of a removal, on a gathering that is closed: its fees go back, and then its rows go. */
async function dropClosedGathering(pool: Pool, id: string, reason: string): Promise<boolean> {
  const { over } = await refundAllPlaces(pool, id, reason);
  // RSVPs go with it. They are answers to a question that no longer exists.
  // The queue and the slots (0088) are answers of the same kind and go the
  // same way, and a seat charge follows once the ledger holds its refund or its
  // keep leg: the ledger keeps the history of what moved, which is the book that
  // matters. Any other row stays. A fee on its way belongs to the call that posts
  // it, and the settlement job goes on asking about the row: one whose refund the
  // ledger refused is tried again, and a fee that arrives later goes back.
  await pool.query("DELETE FROM event_rsvps WHERE event_id = ?", [id]);
  await dropChargesOver(pool, id, over);
  await pool.query("DELETE FROM event_waitlist WHERE event_id = ?", [id]);
  await pool.query("DELETE ss FROM event_slot_signups ss JOIN event_slots s ON s.id = ss.slot_id WHERE s.event_id = ?", [id]);
  await pool.query("DELETE FROM event_slots WHERE event_id = ?", [id]);
  const [res] = await pool.query<any>("DELETE FROM events WHERE id = ?", [id]);
  return Number(res?.affectedRows ?? 0) > 0;
}

/**
 * An erased member's meet-me windows go with them (server/lib/erasure.ts,
 * "meet-me-windows-after-tombstone"). A window is the member's own offer,
 * titled "Meet <first name>" with their place and their note, on a layer a
 * signed-out visitor reads, and nobody can close it once the tombstone has
 * ended the sessions `cancelMeetMe` needs.
 *
 * Past windows go too: a month view reads them as readily as next Saturday's.
 * Each one is freed the way any gathering is, so a fee somebody paid for a
 * place is refunded before its row goes and the answers other members gave
 * it are deleted with it. Keyed on the member and every statement a DELETE,
 * so a second run finds nothing, and a run that stopped half way leaves the
 * window's own row for the next one to find.
 *
 * FIRST, WHAT THE WINDOW LEFT IN ITS GUESTS' MAIL (round 2, finding 13): each
 * guest's journey kept the title and the place it told them, and their
 * confirmation kept the title, the place, the note and the calendar file.
 * `forgetWindowMail` takes those words out and sends nothing, before the
 * window's row goes, because that row is how a resume finds the window again.
 */
export async function forgetMeetMeWindowsOf(pool: Pool, userId: string): Promise<number> {
  if (!userId) return 0;
  let removed = 0;
  for (const id of await meetMeWindowIdsOf(pool, userId)) {
    await forgetWindowMail(pool, id);
    if (await removeGatheringRows(pool, id, "The meet-me window closed when its host left the village")) removed += 1;
  }
  return removed;
}

export type RsvpOutcome =
  | { ok: true; status: RsvpStatus; goingCount: number; duplicate: boolean; charged?: number; tokenType?: string | null }
  /**
   * `unpaid` carries its own sentence because only the ledger knows what the
   * fee was and what the balance is, and "409" tells a member nothing they can
   * act on. `price_changed` is heard only by a caller that passed the price
   * the person agreed to.
   */
  | { ok: false; reason: "not_found" | "not_open" | "full" | "unpaid" | "price_changed"; message?: string };

/**
 * A refused fee gives the seat back, and the member's answer is what it was before the call: an earlier maybe or declined stands with
 * its own key and time, and where there was no answer there is no row.
 *
 * The same events-row lock as every other seat path, and the queue is served inside it, so somebody who started waiting while the seat
 * was taken gets it. An answer that is no longer `going`, or a place somebody has paid for since, was made by another call and stands.
 *
 * Comms is told the answer that stands. It sends nobody an email, and it ends what a second yes may have started while the seat was held.
 *
 * Returns who the queue seated. That can be this member: somebody refused here may also be the first in the queue.
 */
async function putAnswerBack(pool: Pool, eventId: string, userId: string, occurrenceKey: string, earlier: EarlierAnswer | null): Promise<PromotedEntry[]> {
  const { back, promoted } = await retryLostRace(async () => {
    const conn: PoolConnection = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockGathering(conn, eventId);
      const paidFor = (await seatChargeFor(conn, eventId, userId, occurrenceKey))?.status === "held";
      const back = !paidFor && (await revertSeat(conn, eventId, userId, occurrenceKey, earlier));
      const promoted = back ? await promoteWaitlist(conn, eventId, occurrenceKey) : [];
      await conn.commit();
      return { back, promoted };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  });
  if (back && !promoted.some((p) => p.userId === userId)) {
    commsSink.fire({ type: "rsvp_changed", eventId, occurrenceKey, personKey: userId, status: earlier?.status ?? "withdrawn" });
  }
  await firePromotionSink(promoted);
  return promoted;
}

/**
 * Answer a gathering.
 *
 * The capacity check runs INSIDE the transaction, after `SELECT ... FOR
 * UPDATE` on the gathering row. Reading a count, deciding, and then inserting
 * is check-then-act: two people answering the last seat at the same moment
 * both read 9 of 10 and both get in. The row lock serialises answers per
 * gathering, which is the smallest lock that makes the cap true. This exact
 * bug has been found twice in this codebase already, in swap caps and in the
 * per-cycle mint cap.
 *
 * Changing an answer UPDATEs the single row the unique key permits, so
 * going -> declined frees the seat and never appends a second row.
 *
 * A fee that is refused (`unpaid`, `price_changed`) takes nothing and leaves
 * the answer as it was before the call (`putAnswerBack`), and so does a charge
 * that throws. A fee is kept only while its own charge, and the place with it,
 * still stands once it is paid (`keepFee`).
 */
export async function rsvp(
  pool: Pool,
  eventId: string,
  userId: string,
  status: RsvpStatus,
  idempotencyKey?: string,
  /**
   * Which evening of a recurring gathering (village-time YYYY-MM-DD). Ignored,
   * and stored as "", for a one-off: one gathering, one answer (0085, §8 27).
   */
  occurrenceKey?: string,
  /**
   * The price this person was shown (`seatPriceShown`, server/lib/eventSeats.ts):
   * `null` when they were shown none, left out by a caller that does not know.
   * A fee is then that price or none at all (`chargeForPlace`), and another
   * price is refused as `price_changed`. An answer that takes no fee never
   * asks.
   */
  agreed?: SeatPrice | null,
): Promise<RsvpOutcome> {
  const wanted: RsvpStatus = RSVP_STATUSES.includes(status) ? status : "going";
  /**
   * Filled by the seat transaction and acted on AFTER it closes. The fee has
   * to post through `postTransfer`, which opens its own transaction and takes
   * its own locks; running it while this connection still holds the events row
   * would nest one under the other.
   */
  let seated: { occ: string; takingSeat: boolean; goingCount: number; duplicate: boolean; earlier: EarlierAnswer | null; gaveUp: SeatChargeRow | null; promoted: PromotedEntry[] } | null = null;
  const conn: PoolConnection = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[event]] = await conn.query<any[]>(
      "SELECT id, capacity, status, recurrence, removed_at FROM events WHERE id = ? FOR UPDATE",
      [eventId],
    );
    if (!event || event.removed_at) { await conn.rollback(); return { ok: false, reason: "not_found" }; }
    // A cancelled gathering stays visible so people learn it is off; it stops
    // taking answers. A draft is not public, so it cannot be answered either.
    if (event.status !== "scheduled" && event.status !== "postponed") {
      await conn.rollback();
      return { ok: false, reason: "not_open" };
    }
    // The occurrence identity. A recurring row needs a well-formed key so two
    // evenings never share one answer; a one-off has exactly one evening.
    const recurring = Boolean(cleanRecurrence(event.recurrence));
    const occ = recurring && typeof occurrenceKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(occurrenceKey)
      ? occurrenceKey
      : "";
    if (recurring && !occ) { await conn.rollback(); return { ok: false, reason: "not_found" }; }
    // What was paid for this place, for an answer that may give it up.
    let charge = wanted === "going" ? null : await seatChargeFor(conn, eventId, userId, occ, true);

    const [[prior]] = await conn.query<any[]>(
      "SELECT id, status, idempotency_key, updated_at FROM event_rsvps WHERE event_id = ? AND user_id = ? AND occurrence_key = ?",
      [eventId, userId, occ],
    );
    const [[counts]] = await conn.query<any[]>(
      "SELECT COUNT(*) AS going FROM event_rsvps WHERE event_id = ? AND status = 'going' AND occurrence_key = ?",
      [eventId, occ],
    );
    const going = Number(counts.going ?? 0);
    const capacity = event.capacity === null ? null : Number(event.capacity);

    // Only a NEW `going` consumes a seat. Someone already counted who
    // re-confirms is not a second body in the room.
    const takingSeat = wanted === "going" && prior?.status !== "going";
    if (takingSeat && isFull(capacity, going)) {
      await conn.rollback();
      return { ok: false, reason: "full" };
    }

    const key = idempotencyKey || `rsvp:${eventId}:${userId}${occ ? `:${occ}` : ""}`;
    if (prior) {
      await conn.query(
        "UPDATE event_rsvps SET status = ?, idempotency_key = ? WHERE id = ?",
        [wanted, key, prior.id],
      );
    } else {
      await conn.query(
        "INSERT INTO event_rsvps (id, event_id, user_id, status, idempotency_key, occurrence_key) VALUES (?,?,?,?,?,?)",
        [`rs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, eventId, userId, wanted, key, occ],
      );
    }

    // 0088: an answer moving OFF `going` frees a seat, and the waitlist is
    // served inside this same transaction, under the row lock taken above,
    // so the freed seat cannot also be handed to a walk-up.
    const freedSeat = prior?.status === "going" && wanted !== "going";
    const promoted = freedSeat ? await promoteWaitlist(conn, eventId, occ) : [];
    // The line can have seated this same person again, or they can still be waiting in it: their fee then stays with that place.
    charge = await releaseChargeWithoutPlace(conn, charge);

    const nextGoing = going + (takingSeat ? 1 : 0) - (freedSeat ? 1 : 0) + promoted.length;
    await conn.commit();
    const earlier = prior ? { status: prior.status, answerKey: prior.idempotency_key, updatedAt: prior.updated_at } : null;
    seated = { occ, takingSeat, goingCount: nextGoing, duplicate: prior?.status === wanted, earlier, gaveUp: charge, promoted };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // Unreachable: every path out of the block above either returns or fills
  // this in. Stated rather than asserted away, because a `!` here would be the
  // one line that hides a future edit dropping the assignment.
  if (!seated) throw new Error("rsvp: the seat transaction closed without a result");
  const { occ, takingSeat, goingCount, duplicate, earlier, gaveUp, promoted: served } = seated;
  // Notify only once the promotion is real, and with the connection back in the pool, because the notice takes one of its own. Never throws.
  await firePromotionSink(served);

  /*
   * 0092: THE SEAT FIRST, THEN THE FEE.
   *
   * This follows the library's borrow path exactly: claim the thing, then take
   * the money, and COMPENSATE if the money refuses.
   *
   * The ordering avoids the expensive failure. Charging first and seating
   * second means a crash in between leaves a member paid for a seat they do
   * not have, with nothing pointing at the money. Seating first means a crash
   * leaves a free seat, which is a discrepancy somebody can see and fix, and
   * which nobody is out of pocket for.
   *
   * A member already holding a paid place (they queued, then were promoted)
   * charges nothing here: the fee is held against the PLACE, and they have
   * been holding one all along.
   */
  if (takingSeat) {
    let charge: ChargeResult;
    try {
      charge = await chargeForPlace(
        pool, eventId, userId, occ,
        `Seat: ${eventId}${occ ? ` (${occ})` : ""}`,
        agreed,
      );
    } catch (e) {
      // A charge that threw is over and its fee is returned (`chargeForPlace`), so the seat goes back the same way, and the reason is thrown on.
      await putAnswerBack(pool, eventId, userId, occ, earlier).catch((err) => console.error("[seats] the seat was not handed back", err));
      throw e;
    }
    if (!charge.ok) {
      // Hand the seat straight back, and leave the answer as it was.
      // Compensating, never a rollback: the transaction above is committed and
      // the queue may already have been told. This takes the same lock and
      // serves the queue again.
      const promoted = await putAnswerBack(pool, eventId, userId, occ, earlier);
      // First in the queue themselves, so the queue gave them the seat.
      if (promoted.some((p) => p.userId === userId)) {
        return { ok: true, status: wanted, goingCount: goingCount - 1 + promoted.length, duplicate, charged: 0, tokenType: null };
      }
      return { ok: false, reason: charge.reason ?? "unpaid", message: charge.error };
    }
    // The place can be given up, and even taken again, or the gathering called off, while the fee is on its way.
    const fee = charge.row ? await keepFee(pool, charge.row) : "kept";
    if (fee === "gone") return { ok: false, reason: "not_open" };
    // A place with a fee on it can be another one by now, so the answer is read again. A free gathering is asked nothing more.
    const stands = charge.row ? await answerNow(pool, eventId, userId, occ) : null;
    // What they have now is a place in the line, which they could only take because the gathering was full, or nothing if it was given up since `keepFee`.
    if (charge.row && stands?.status !== "going") return { ok: false, reason: "full" };
    // They are going by another answer, which carries its own fee and tells comms itself.
    if (fee === "elsewhere") return { ok: true, status: wanted, goingCount, duplicate: true, charged: 0, tokenType: null };
    // The seat was given up and the queue gave it back to them: this fee stays with it, and the queue has told them.
    if (stands?.answerKey === queueAnswerKey(eventId, userId, occ)) {
      return { ok: true, status: wanted, goingCount, duplicate: true, charged: charge.duplicate ? 0 : charge.charged, tokenType: charge.tokenType };
    }
    // Only now that the place is paid for: a refused fee hands the seat back above.
    commsSink.fire({ type: "rsvp_changed", eventId, occurrenceKey: occ, personKey: userId, status: wanted });
    return {
      ok: true, status: wanted, goingCount, duplicate,
      charged: charge.duplicate ? 0 : charge.charged, tokenType: charge.tokenType,
    };
  }
  /*
   * An answer moving OFF `going` gave the seat up, and with no place left its
   * charge was ended in the same transaction, so the fee comes back. Idempotent
   * at both layers, so a double tap refunds once and a retry of a crashed refund
   * finishes it. A charge that is still held belongs to the place they have.
   */
  await finishRefund(pool, gaveUp, "You changed your answer");
  commsSink.fire({ type: "rsvp_changed", eventId, occurrenceKey: occ, personKey: userId, status: wanted });
  return { ok: true, status: wanted, goingCount, duplicate };
}

/**
 * `rsvp()`, one at a time for each person at each gathering. A seat is taken first and paid for second, so a second yes waits until the
 * first one's fee is decided: it then finds the place taken and paid for, or asks for the fee itself and hears the same reason. Every door
 * a person answers through takes this one.
 */
export function rsvpInTurn(...args: Parameters<typeof rsvp>): Promise<RsvpOutcome> {
  return answerTurn(args[1], args[2], () => rsvp(...args));
}

export interface RsvpRow {
  userId: string;
  name: string | null;
  status: RsvpStatus;
  at: string;
  /** Which evening, for a recurring gathering; "" for a one-off. */
  occurrenceKey: string;
  /**
   * True for somebody with no account (`guest:<contactId>`, shared/comms/kinds.ts).
   * Their name is the one they gave, read from `comms_contacts`; their address
   * never leaves the address book.
   */
  guest: boolean;
}

/**
 * Who answered, for the organiser.
 *
 * A LEFT JOIN, so an answer whose account row is missing still counts toward
 * the room rather than vanishing from a headcount the organiser is catering
 * against, and its name comes back null. A member who asked to be forgotten
 * is a different case: the erasure gives up every answer they gave
 * (`releasePlacesOf`, server/lib/calendarCommunity.ts), so they leave the
 * headcount, and a seat they held on an evening ahead goes to the queue.
 *
 * Emails are deliberately absent. An organiser needs to know who is coming;
 * a downloadable address list is a different feature with its own consent
 * question.
 *
 * A GUEST (`guest:<contactId>`, the comms build spec 5.8) has no `users` row,
 * so their name comes from the address book, and the row says `guest` so the
 * list can mark them. The join keys on the contact's primary key: the prefix
 * is six characters, and the id is what follows it.
 */
export async function listRsvps(pool: Pool, eventId: string, occurrenceKey?: string): Promise<RsvpRow[]> {
  const params: any[] = [eventId];
  let occ = "";
  if (occurrenceKey !== undefined) { occ = " AND r.occurrence_key = ?"; params.push(occurrenceKey); }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.user_id, r.status, r.created_at, r.occurrence_key, COALESCE(u.name, c.name) AS name,
            (r.user_id LIKE 'guest:%') AS is_guest
       FROM event_rsvps r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN comms_contacts c ON r.user_id LIKE 'guest:%' AND c.id = SUBSTRING(r.user_id, 7)
      WHERE r.event_id = ?${occ}
      ORDER BY r.occurrence_key, FIELD(r.status,'going','maybe','declined'), COALESCE(u.name, c.name) IS NULL, COALESCE(u.name, c.name)`,
    params,
  );
  return rows.map((r) => ({
    userId: String(r.user_id),
    name: r.name ?? null,
    status: String(r.status) as RsvpStatus,
    at: iso(r.created_at),
    occurrenceKey: String(r.occurrence_key ?? ""),
    guest: Number(r.is_guest) === 1,
  }));
}

/**
 * Take an answer back.
 *
 * Since 0088 this runs in a transaction under the SAME events-row lock
 * `rsvp()` takes, because a withdrawn `going` frees a seat and the waitlist
 * must be served before anyone else can read the count. The bare DELETE this
 * used to be would have freed seats the queue never heard about.
 */
export async function withdrawRsvp(pool: Pool, eventId: string, userId: string, occurrenceKey = ""): Promise<boolean> {
  let answered = false;
  let promoted: PromotedEntry[] = [];
  let charge: SeatChargeRow | null = null;
  const conn: PoolConnection = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Lock order matches rsvp(): events row first, then the charge, then answer rows.
    const [[event]] = await conn.query<any[]>("SELECT id FROM events WHERE id = ? FOR UPDATE", [eventId]);
    charge = await seatChargeFor(conn, eventId, userId, occurrenceKey, true);
    const prior = await dropAnswer(conn, eventId, userId, occurrenceKey);
    answered = prior !== null;
    promoted = event && prior === "going" ? await promoteWaitlist(conn, eventId, occurrenceKey) : [];
    // The line can have seated this same person again, or they can still be waiting in it: their fee then stays with that place.
    charge = await releaseChargeWithoutPlace(conn, charge);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  // The notice takes a connection of its own, so it goes once this one is back in the pool.
  await firePromotionSink(promoted);
  /*
   * 0092: with no place left the charge was ended with the seat, so the fee
   * comes back. OUTSIDE the transaction for the same reason the charge is:
   * `postTransfer` opens its own. Somebody still in the line, or seated again
   * by it just now, has one place and the one fee stays with it.
   *
   * `finishRefund` is safe on a free gathering, on a place that was never
   * charged, and on one already refunded, so this call needs no condition of
   * its own. Pressed again with no answer left, it finishes a refund that
   * stopped part way, and it returns the fee of a charge that was still held
   * with no place behind it (`releaseChargeWithoutPlace`). Otherwise it posts
   * nothing.
   */
  await finishRefund(pool, charge, "You took your answer back");
  if (!answered) return false;
  commsSink.fire({ type: "rsvp_changed", eventId, occurrenceKey, personKey: userId, status: "withdrawn" });
  return true;
}

/** `withdrawRsvp()`, in the same line as the person's answers (`rsvpInTurn`): what they pressed last is what stands. */
export function withdrawRsvpInTurn(...args: Parameters<typeof withdrawRsvp>): Promise<boolean> {
  return answerTurn(args[1], args[2], () => withdrawRsvp(...args));
}

/**
 * What the map needs, and nothing else.
 *
 * The Living Map brightens a building by how soon the next gathering there
 * is, so it wants one row per structure key with the soonest start. Returning
 * the whole calendar and letting the map reduce it would ship every
 * description and every capacity to a page that draws lanterns.
 */
export async function upcomingByStructure(
  pool: Pool,
  withinDays: number,
): Promise<Record<string, { eventId: string; title: string; startsAt: string; daysUntil: number }>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, title, starts_at, structure_keys
       FROM events
      WHERE status = 'scheduled'
        AND removed_at IS NULL
        AND kind IN ('gathering','festival')
        AND layer IN ('public','village')
        AND starts_at >= UTC_TIMESTAMP()
        AND starts_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)
      ORDER BY starts_at ASC`,
    [withinDays],
  );
  const now = new Date();
  const out: Record<string, { eventId: string; title: string; startsAt: string; daysUntil: number }> = {};
  const parseKeys = (raw: unknown): string[] => {
    if (Array.isArray(raw)) return raw.filter((k): k is string => typeof k === "string");
    if (typeof raw === "string") {
      try { const p = JSON.parse(raw); return Array.isArray(p) ? p.filter((k): k is string => typeof k === "string") : []; } catch { return []; }
    }
    return [];
  };
  for (const r of rows) {
    for (const key of parseKeys(r.structure_keys)) {
      // Ascending start order means the first write per key is the soonest.
      if (out[key]) continue;
      out[key] = {
        eventId: String(r.id),
        title: String(r.title),
        startsAt: iso(r.starts_at),
        daysUntil: daysUntil(iso(r.starts_at), now),
      };
    }
  }
  return out;
}

/**
 * Open state for the module gate: gatherings still to come.
 *
 * Turning the module off unmounts the page people were told to check, so a
 * village with a harvest festival on the calendar is asked to deal with it
 * first. This is guidance, not value at risk: nothing here holds tokens.
 */
export async function eventsOpenState(pool: Pool): Promise<{ count: number; description: string }> {
  const [[row]] = await pool.query<any[]>(
    "SELECT COUNT(*) AS n FROM events WHERE status = 'scheduled' AND removed_at IS NULL AND kind IN ('gathering','festival') AND starts_at >= UTC_TIMESTAMP()",
  );
  const count = Number(row?.n ?? 0);
  /*
   * 0092: held seat fees are open ECONOMIC state, which is the kind
   * `openStateCheck` exists for. Switching the calendar off with members'
   * credits inside the escrow account would strand them behind a 404, and
   * "settle first" is the rule the invariant states.
   */
  const held = await heldSeatValue(pool);
  const parts: string[] = [];
  if (count) {
    parts.push(
      count === 1
        ? "1 gathering is still on the calendar. Cancel it or let it pass before turning events off."
        : `${count} gatherings are still on the calendar. Cancel them or let them pass before turning events off.`,
    );
  }
  if (held.count) {
    parts.push(
      `${held.count} seat fee(s) worth ${held.byToken.map((b) => `${b.amount} ${b.tokenType}`).join(", ")} are still held in escrow. Cancel those gatherings to refund them, or let them happen.`,
    );
  }
  return {
    count: count + held.count,
    description: parts.join(" ") || "Nothing is outstanding.",
  };
}
