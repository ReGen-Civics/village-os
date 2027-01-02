/**
 * The calendar's community half (round 4, lane L5b, 0088): the waitlist, the
 * slots a gathering declares, "meet me" windows, and the who-is-here band.
 *
 * THE WAITLIST RULE, the one that keeps the cap true: promotion runs INSIDE
 * the transaction that freed the seat, after the `SELECT ... FOR UPDATE` on
 * the events row that `rsvp()` already takes. Every path that frees or adds a
 * seat (an answer moving off `going`, a withdrawn answer, a raised capacity, a
 * gathering put on the calendar from a draft or from cancelled) holds that same
 * row lock first, so a promoted person and a walk-up can never both land the
 * last seat. Reading a count and then inserting without the lock is the
 * check-then-act race this codebase has now met three times.
 *
 * Promotions NOTIFY through a sink the server sets at boot (`setPromotionSink`).
 * The sink fires after the owning transaction commits, never inside it: a
 * rolled-back promotion must not have told somebody they are in. The sink is
 * a no-op until set, so tests and scripts run quiet.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  SLOT_KINDS,
  isFull,
  type EventSlot,
  type SlotKind,
} from "../../shared/gatherings";
import { cleanRecurrence, iso } from "./calendar";
import { chargeForPlace, finishRefund, keysFor, placeWasUsed, refundPlace, releaseChargeWithoutPlace, seatChargeFor, type ChargeResult, type SeatChargeRow, type SeatPrice } from "./eventSeats";
import { ledgerEntryExists } from "./ledger";
import { civilDateKey } from "../../shared/lunar";
import { villageTimezone } from "./villageReaders";
import { retryLostRace } from "../db/concurrency";
import { answerTurn } from "./inTurn";
import { answersOf, dropAnswer, dropQueuePlacesOf, dropSlotSignupsOf, leaveQueue, leaveQueuePlace, leftQueuePlace, lockGathering, openChargesOf, placeStands, type QueuePlace } from "../repos/eventPlaces";
import { waitlistPlaceOf } from "../repos/eventGuests";
import { CLOSED_WINDOW_SUBJECT, forgetWindowMail, ownsMeetMeWindow } from "../repos/meetMeWindows";
// Village Comms: the one door to the email system (server/lib/commsSink.ts).
import { commsSink } from "./commsSink";
import { isGuestKey } from "../../shared/comms/kinds";

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

// ── The promotion sink ───────────────────────────────────────────────────────

export interface PromotedEntry {
  eventId: string;
  userId: string;
  occurrenceKey: string;
  title: string;
}

type PromotionSink = (promoted: PromotedEntry[]) => Promise<void> | void;

let promotionSink: PromotionSink | null = null;

/** The server wires notifications here once, in the events block. */
export function setPromotionSink(sink: PromotionSink | null): void {
  promotionSink = sink;
}

/**
 * Called by the owners of the transactions, AFTER commit. Never throws.
 *
 * Comms hears every promotion whether or not the notification sink is set,
 * which is why its line comes before the early return.
 *
 * A GUEST IS NOT HANDED TO THE NOTIFICATION SINK. A guest's key
 * (`guest:<contactId>`, the comms build spec 5.8) names no account, so an
 * in-app notification for it would be a row nobody can ever read; the comms
 * email that `waitlist_promoted` sends is how a guest hears.
 */
export async function firePromotionSink(promoted: PromotedEntry[]): Promise<void> {
  for (const p of promoted) commsSink.fire({ type: "waitlist_promoted", eventId: p.eventId, occurrenceKey: p.occurrenceKey, personKey: p.userId });
  const members = promoted.filter((p) => !isGuestKey(p.userId));
  if (!members.length || !promotionSink) return;
  try {
    await promotionSink(members);
  } catch (e) {
    console.error("[waitlist] promotion sink failed (promotion stands)", e);
  }
}

// ── Promotion ────────────────────────────────────────────────────────────────

/** The key of an answer the queue writes, which tells it from one the person gave. */
export const queueAnswerKey = (eventId: string, userId: string, occurrenceKey: string): string =>
  `waitlist:${eventId}:${userId}${occurrenceKey ? `:${occurrenceKey}` : ""}`;

/**
 * Seat everyone the freed capacity allows, oldest first, one at a time.
 *
 * MUST be called inside a transaction that already holds `FOR UPDATE` on the
 * events row: that lock is the whole concurrency story. Writes the `going`
 * answer with idempotency key `waitlist:<eventId>:<userId>:<occ>` (`queueAnswerKey`), stamps
 * `promoted_at` once, and returns who was seated so the caller can notify
 * after commit.
 *
 * A TOMBSTONE IS PASSED OVER. A member who asked to be forgotten keeps a
 * queue row until the erasure's `event-places-after-tombstone` step deletes
 * it, and a sweep can stop after the tombstone and wait for a retry. Seating
 * that row would hand a real seat to nobody and tell the next living person in
 * line nothing, so the queue read skips any member row carrying the tombstone
 * address, and the seat goes to whoever is next.
 *
 * A GUEST KEY IS PASSED OVER ON THE SAME RULE when its contact is linked to a
 * tombstone, or names it as the account its address left (`leftBy`,
 * server/repos/exactAddress.ts): that is the seat somebody held as a guest
 * before they joined, which the erasure's `guest-places-after-tombstone` step
 * gives up. Until it runs, the contact still stands and still reads the
 * person's real address, so seating the key would also mail "you're in" to
 * somebody gone. Any other guest key is a guest and is seated as one.
 */
export async function promoteWaitlist(
  conn: PoolConnection,
  eventId: string,
  occurrenceKey: string,
): Promise<PromotedEntry[]> {
  const [[event]] = await conn.query<any[]>(
    "SELECT id, title, capacity, status, removed_at FROM events WHERE id = ?",
    [eventId],
  );
  if (!event || event.removed_at) return [];
  // A cancelled or drafted gathering takes no answers, so it seats nobody.
  if (event.status !== "scheduled" && event.status !== "postponed") return [];
  const capacity = event.capacity === null ? null : Number(event.capacity);

  const promoted: PromotedEntry[] = [];
  // Bounded: one pass can seat at most a room's worth of people.
  for (let guard = 0; guard < 500; guard++) {
    const [[counts]] = await conn.query<any[]>(
      "SELECT COUNT(*) AS going FROM event_rsvps WHERE event_id = ? AND status = 'going' AND occurrence_key = ?",
      [eventId, occurrenceKey],
    );
    const going = Number(counts.going ?? 0);
    if (isFull(capacity, going)) break;

    const [[next]] = await conn.query<any[]>(
      "SELECT id, user_id FROM event_waitlist " +
        "WHERE event_id = ? AND occurrence_key = ? AND promoted_at IS NULL AND left_at IS NULL " +
        // The tombstone rule in the header. The subquery takes no lock: FOR UPDATE reaches the outer table only.
        "AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = event_waitlist.user_id AND u.email LIKE '%@anonymized.invalid') " +
        "AND NOT (event_waitlist.user_id LIKE 'guest:%' AND EXISTS (SELECT 1 FROM comms_contacts c JOIN users u ON (u.id = c.user_id OR c.user_id = CONCAT('left:', u.id)) " +
        "WHERE c.id = SUBSTRING(event_waitlist.user_id, 7) AND u.email LIKE '%@anonymized.invalid')) " +
        "ORDER BY created_at ASC, id ASC LIMIT 1 FOR UPDATE",
      [eventId, occurrenceKey],
    );
    if (!next) break;
    const userId = String(next.user_id);

    const key = queueAnswerKey(eventId, userId, occurrenceKey);
    const [[prior]] = await conn.query<any[]>(
      "SELECT id, status FROM event_rsvps WHERE event_id = ? AND user_id = ? AND occurrence_key = ?",
      [eventId, userId, occurrenceKey],
    );
    if (prior && prior.status === "going") {
      // Already seated by their own hand. Their queue place is spent.
      await conn.query("UPDATE event_waitlist SET promoted_at = NOW() WHERE id = ? AND promoted_at IS NULL", [next.id]);
      continue;
    }
    if (prior) {
      await conn.query("UPDATE event_rsvps SET status = 'going', idempotency_key = ? WHERE id = ?", [key, prior.id]);
    } else {
      await conn.query(
        "INSERT INTO event_rsvps (id, event_id, user_id, status, idempotency_key, occurrence_key) VALUES (?,?,?,'going',?,?)",
        [newId("rs"), eventId, userId, key, occurrenceKey],
      );
    }
    await conn.query("UPDATE event_waitlist SET promoted_at = NOW() WHERE id = ? AND promoted_at IS NULL", [next.id]);
    promoted.push({ eventId, userId, occurrenceKey, title: String(event.title ?? "") });
  }
  return promoted;
}

/**
 * Whether an edit of a gathering seats the line of this evening: one still
 * ahead does. An evening with a time of its own goes by that time, and one that
 * is called off seats nobody. A one-off that is postponed has its new date to
 * come, so it serves its line whatever date its row carries.
 */
function servesItsLine(gathering: NonNullable<Awaited<ReturnType<typeof lockGathering>>>, occurrenceKey: string, now: Date): boolean {
  const recurrence = cleanRecurrence(gathering.recurrence);
  if (!recurrence && gathering.status === "postponed") return true;
  const own = recurrence?.overrides?.[occurrenceKey];
  if (own?.cancelled) return false;
  if (own?.startsAt) return new Date(own.endsAt ?? own.startsAt) > now;
  return eveningAhead(gathering, occurrenceKey, now, villageTimezone());
}

/**
 * The capacity was raised (or removed) on the admin edit path, or the gathering
 * went on the calendar there, from a draft or from cancelled. That path runs no
 * transaction of its own. Take the same events-row lock every seat path
 * takes, seat whoever now fits on every evening with a queue that is still
 * ahead (`servesItsLine`), and hand back who was seated. The caller notifies
 * after this returns (the commit is in here).
 */
export async function promoteForCapacityChange(pool: Pool, eventId: string): Promise<PromotedEntry[]> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const gathering = await lockGathering(conn, eventId);
    const now = new Date();
    const [occs] = await conn.query<RowDataPacket[]>(
      "SELECT DISTINCT occurrence_key FROM event_waitlist WHERE event_id = ? AND promoted_at IS NULL AND left_at IS NULL",
      [eventId],
    );
    const promoted: PromotedEntry[] = [];
    for (const o of occs) {
      const evening = String(o.occurrence_key ?? "");
      if (gathering && servesItsLine(gathering, evening, now)) promoted.push(...(await promoteWaitlist(conn, eventId, evening)));
    }
    await conn.commit();
    return promoted;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ── A fee and its own charge ─────────────────────────────────────────────────

/**
 * Asked once a fee is posted, by both calls that take one (`rsvp`, `joinWaitlist`): does the charge it was posted for still stand, at its
 * own sequence number, and the place with it? Then the fee is kept. Otherwise that very fee goes back, by the charge's own key and amount.
 *
 * Whoever ends a charge marks its row first and looks for the fee second, and the fee is posted before this looks at the row. So one of the
 * two always sees the other, and when both do, the ledger key lets one refund through.
 *
 *   kept       the place is this charge's
 *   elsewhere  the fee went back, and this person has a place all the same: a seat, or a place in the line
 *   gone       the fee went back, and there is no place
 */
export async function keepFee(pool: Pool, charge: SeatChargeRow): Promise<"kept" | "elsewhere" | "gone"> {
  const { eventId, userId, occurrenceKey } = charge;
  const now = await seatChargeFor(pool, eventId, userId, occurrenceKey);
  const own = now?.chargeSeq === charge.chargeSeq && now.status !== "released";
  if (own && (await placeStands(pool, eventId, userId, occurrenceKey))) return "kept";
  await refundPlace(pool, eventId, userId, occurrenceKey, "The place was given up", charge);
  return (await placeStands(pool, eventId, userId, occurrenceKey)) ? "elsewhere" : "gone";
}

// ── Joining and leaving the queue ────────────────────────────────────────────

export type JoinWaitlistOutcome =
  | { ok: true; position: number; waiting: number; duplicate: boolean; charged?: number; tokenType?: string | null }
  /**
   * 0092: `unpaid` carries a sentence, because a queue that costs credits has
   * to say what it costs and what the balance was. `price_changed` is heard
   * only by a caller that passed the price the person agreed to.
   */
  | { ok: false; reason: "not_found" | "not_open" | "not_full" | "already_going" | "unpaid" | "price_changed"; message?: string };

/**
 * A refused fee gives back the position this call took, under the same events-row lock as every other seat path. A place that another
 * call has paid for since stands: its charge is held, and its fee is in the ledger.
 *
 * A charge that is held with no fee in the ledger belongs to a call whose fee is still to be decided, in a second process during a
 * release. It ends here with the position, in one transaction. That fee is then refused, or it arrives and goes back: by the call that
 * posted it, which finds its charge ended (`keepFee`), or by the look after the commit here. The ledger key lets one of the two through.
 *
 * Somebody who has a seat by then, taken in the other process, keeps the charge with it (`releaseChargeWithoutPlace`).
 *
 * The ledger is asked on this connection, as the transaction's first plain read, so it answers as of the locks.
 */
async function giveQueuePlaceBack(pool: Pool, eventId: string, userId: string, occurrenceKey: string, place: QueuePlace): Promise<void> {
  const ended = await retryLostRace(async () => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockGathering(conn, eventId);
      const charge = await seatChargeFor(conn, eventId, userId, occurrenceKey, true);
      const paidFor = charge?.status === "held" && (await ledgerEntryExists(conn, keysFor(charge).pay));
      const ended = !paidFor && (await leaveQueuePlace(conn, place)) ? await releaseChargeWithoutPlace(conn, charge) : null;
      await conn.commit();
      return ended;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  });
  // The position is back either way, and the settlement reads the row too.
  await finishRefund(pool, ended, "The place was given up").catch((err) => console.error(`[seats] ${ended?.id} waits for the settlement`, err));
}

/**
 * Queue for a seat. Refused unless the gathering is genuinely full right now,
 * measured under the same events-row lock `rsvp()` uses, so "join the
 * waitlist" and "take the last seat" cannot both win. Rejoining after leaving
 * or after a spent promotion moves the person to the back of the queue.
 *
 * A fee that is refused (`unpaid`, `price_changed`) takes nothing, and so does a
 * charge that throws. Somebody who was waiting before this call goes on waiting
 * in the same position.
 */
export async function joinWaitlist(
  pool: Pool,
  eventId: string,
  userId: string,
  occurrenceKey?: string,
  /** The price this person was shown, as `rsvp()` takes it: null for none, left out by a caller that does not know. */
  agreed?: SeatPrice | null,
): Promise<JoinWaitlistOutcome> {
  /** Filled by the queue transaction, acted on once it has closed. */
  let queued: { occ: string; position: number; waiting: number; duplicate: boolean; place: QueuePlace } | null = null;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[event]] = await conn.query<any[]>(
      "SELECT id, capacity, status, recurrence, removed_at FROM events WHERE id = ? FOR UPDATE",
      [eventId],
    );
    if (!event || event.removed_at) { await conn.rollback(); return { ok: false, reason: "not_found" }; }
    if (event.status !== "scheduled" && event.status !== "postponed") {
      await conn.rollback();
      return { ok: false, reason: "not_open" };
    }
    // The same occurrence identity rule as rsvp(): a recurring gathering
    // queues per evening, a one-off queues once.
    const recurring = Boolean(cleanRecurrence(event.recurrence));
    const occ = recurring && typeof occurrenceKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(occurrenceKey)
      ? occurrenceKey
      : "";
    if (recurring && !occ) { await conn.rollback(); return { ok: false, reason: "not_found" }; }

    const capacity = event.capacity === null ? null : Number(event.capacity);
    const [[counts]] = await conn.query<any[]>(
      "SELECT COUNT(*) AS going FROM event_rsvps WHERE event_id = ? AND status = 'going' AND occurrence_key = ?",
      [eventId, occ],
    );
    if (!isFull(capacity, Number(counts.going ?? 0))) {
      await conn.rollback();
      return { ok: false, reason: "not_full" };
    }
    const [[mine]] = await conn.query<any[]>(
      "SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ? AND occurrence_key = ?",
      [eventId, userId, occ],
    );
    if (mine?.status === "going") { await conn.rollback(); return { ok: false, reason: "already_going" }; }

    const [[existing]] = await conn.query<any[]>(
      "SELECT id, promoted_at, left_at FROM event_waitlist WHERE event_id = ? AND user_id = ? AND occurrence_key = ?",
      [eventId, userId, occ],
    );
    let duplicate = false;
    if (!existing) {
      await conn.query(
        "INSERT INTO event_waitlist (id, event_id, user_id, occurrence_key) VALUES (?,?,?,?)",
        [newId("wl"), eventId, userId, occ],
      );
    } else if (existing.promoted_at || existing.left_at) {
      // A spent or abandoned place: rejoin at the back.
      await conn.query(
        "UPDATE event_waitlist SET promoted_at = NULL, left_at = NULL, created_at = NOW(3) WHERE id = ?",
        [existing.id],
      );
    } else {
      duplicate = true; // already queued; their place stands
    }

    const [[me]] = await conn.query<any[]>(
      "SELECT created_at, id FROM event_waitlist WHERE event_id = ? AND user_id = ? AND occurrence_key = ?",
      [eventId, userId, occ],
    );
    const [[pos]] = await conn.query<any[]>(
      "SELECT COUNT(*) AS ahead, (SELECT COUNT(*) FROM event_waitlist WHERE event_id = ? AND occurrence_key = ? AND promoted_at IS NULL AND left_at IS NULL) AS waiting " +
        "FROM event_waitlist WHERE event_id = ? AND occurrence_key = ? AND promoted_at IS NULL AND left_at IS NULL " +
        "AND (created_at < ? OR (created_at = ? AND id <= ?))",
      [eventId, occ, eventId, occ, me.created_at, me.created_at, me.id],
    );
    await conn.commit();
    queued = { occ, position: Number(pos.ahead ?? 1), waiting: Number(pos.waiting ?? 1), duplicate, place: { id: String(me.id), since: me.created_at } };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  if (!queued) throw new Error("joinWaitlist: the queue transaction closed without a result");

  /*
   * 0092: A QUEUE POSITION IS A PLACE, AND A PLACE COSTS WHAT IT COSTS.
   *
   * Charging here rather than at promotion is the whole reason a paid
   * gathering can have a waitlist at all. `promoteWaitlist` writes a `going`
   * answer with nobody present to agree to a charge, and it runs inside a
   * transaction that cannot post to the ledger. Taking the fee when somebody
   * chooses to queue means promotion moves no money, and leaving the queue
   * gives it all back.
   *
   * Same order as the seat: claim the place, then take the money, then
   * compensate. A charge that is refused, or that throws, takes back the
   * position this call put there, and a position that was there before it
   * stands.
   */
  const { occ, duplicate, place } = queued;
  const stepOut = async () => { if (!duplicate) await giveQueuePlaceBack(pool, eventId, userId, occ, place); };
  let charge: ChargeResult;
  try {
    charge = await chargeForPlace(pool, eventId, userId, occ, `Queue place: ${eventId}${occ ? ` (${occ})` : ""}`, agreed);
  } catch (e) {
    await stepOut().catch((err) => console.error("[seats] the queue place was not handed back", err));
    throw e;
  }
  if (!charge.ok) {
    await stepOut();
    return { ok: false, reason: charge.reason ?? "unpaid", message: charge.error };
  }
  // The same question `rsvp()` asks: a place given up while its fee was on the way gets the fee back.
  const fee = charge.row ? await keepFee(pool, charge.row) : "kept";
  if (fee === "gone") return { ok: false, reason: "not_open" };
  // The position was given up meanwhile, and the fee stays with the seat they have.
  if (fee === "kept" && charge.row && (await leftQueuePlace(pool, place))) return { ok: false, reason: "already_going" };
  if (fee === "elsewhere") {
    // Joined again meanwhile, at the back, or seated: the answer is where they stand now.
    const position = await waitlistPlaceOf(pool, eventId, userId, occ);
    if (position === null) return { ok: false, reason: "already_going" };
    return { ok: true, position, waiting: Math.max(queued.waiting, position), duplicate: true, charged: 0, tokenType: null };
  }
  // Fired here and not in the route: only this function knows the evening the
  // place is for, once a one-off's stray occurrence key has been read as "".
  if (!queued.duplicate) commsSink.fire({ type: "waitlist_joined", eventId, occurrenceKey: queued.occ, personKey: userId });
  return {
    ok: true, position: queued.position, waiting: queued.waiting, duplicate: queued.duplicate,
    charged: charge.duplicate ? 0 : charge.charged, tokenType: charge.tokenType,
  };
}

/**
 * `joinWaitlist()`, one at a time for each person at each gathering, in one line with their answers (`rsvpInTurn`, server/lib/gatherings.ts).
 * A second page's press waits until the first one's fee is decided. It then finds the position taken and paid for, or takes one of its own,
 * which its own refused fee gives back. Every door a person joins the line through takes this one.
 */
export function joinWaitlistInTurn(...args: Parameters<typeof joinWaitlist>): Promise<JoinWaitlistOutcome> {
  return answerTurn(args[1], args[2], () => joinWaitlist(...args));
}

/**
 * Step out of the queue. Frees no seat, so it promotes nobody.
 *
 * 0092: it does return the fee. Standing down from a queue you paid to stand
 * in is the "money for a seat nobody got" case in its purest form. Somebody who
 * has a seat for the same evening keeps the seat, and the fee stays with it: one
 * place, one fee (`releaseChargeWithoutPlace`). The place and its charge end in
 * one transaction, and `finishRefund` posts under the charge's own ledger key,
 * so pressing it twice refunds once and the second press finishes a refund that
 * stopped part way.
 */
export async function leaveWaitlist(pool: Pool, eventId: string, userId: string, occurrenceKey = ""): Promise<boolean> {
  let left = false;
  let charge: SeatChargeRow | null = null;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockGathering(conn, eventId);
    charge = await seatChargeFor(conn, eventId, userId, occurrenceKey, true);
    left = await leaveQueue(conn, eventId, userId, occurrenceKey);
    charge = await releaseChargeWithoutPlace(conn, charge);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  await finishRefund(pool, charge, "You left the queue");
  return left;
}

/** `leaveWaitlist()`, in the same line as the person's other presses there (`joinWaitlistInTurn`): what they pressed last is what stands. */
export function leaveWaitlistInTurn(...args: Parameters<typeof leaveWaitlist>): Promise<boolean> {
  return answerTurn(args[1], args[2], () => leaveWaitlist(...args));
}

// ── A member who leaves the village gives every place up ────────────────────

/**
 * Whether one evening of a gathering is still to come.
 *
 * A one-off is ahead until it ends (its start, when nobody set an end). A
 * recurring gathering's evening is named by its village date, so it is ahead
 * through the whole of that day in the village's zone, and the test is the
 * village's date today against that name. Both are zero-padded YYYY-MM-DD, so
 * they compare as strings. Pure, so the rule can be read without a database.
 *
 * It used to format noon UTC on the named date in the village's zone, which is
 * already the NEXT day at UTC+12 and beyond: an evening in Auckland, Fiji or
 * Tonga read as ahead for the whole of the following day, so a freed seat was
 * handed to somebody for a night that was over.
 */
export function eveningAhead(
  gathering: { startsAt: Date | null; endsAt: Date | null; recurrence: unknown },
  occurrenceKey: string,
  now: Date,
  timeZone: string,
): boolean {
  if (cleanRecurrence(gathering.recurrence) && /^\d{4}-\d{2}-\d{2}$/.test(occurrenceKey)) {
    return occurrenceKey >= civilDateKey(now, timeZone);
  }
  const end = gathering.endsAt ?? gathering.startsAt;
  return !!end && end.getTime() > now.getTime();
}

/** How often `releasePlacesOf` goes round while it still finds an answer or a place in the line. Two is what it takes when nothing arrives meanwhile. */
const PLACE_ROUNDS = 5;

/**
 * Give up every place one person holds, for the erasure's
 * `event-places-after-tombstone` step (server/lib/erasure.ts), and for its
 * `guest-places-after-tombstone` step, which hands this the `guest:<contactId>`
 * key of each seat they held as a guest before they joined.
 *
 * THE SAME RULES AS EVERY OTHER EXIT, applied to all of them at once:
 *
 *   A FEE STILL IN ESCROW on an evening ahead comes back, which is the seat
 *   module's own rule ("every exit refunds", server/lib/eventSeats.ts). A fee
 *   on an evening already held stays for the settle job, because that place
 *   was used (`placeWasUsed`). A place in the line that never became a seat,
 *   an evening that was called off and a gathering that is gone were not used,
 *   so those fees come back too.
 *   AN ANSWER goes under the gathering's row lock, the order `withdrawRsvp`
 *   takes. A `going` on an evening still ahead frees a seat, and the queue is
 *   served in the same transaction, so the person waiting for that seat gets
 *   it. An evening that has passed seats nobody: promoting into it would tell
 *   somebody they are in for a night that is over.
 *   QUEUE PLACES AND SLOTS go whole, the slot's note with it.
 *
 * Nothing about the leaver is told to comms: its step has already run, and an
 * `rsvp_changed` for them now would write a fresh row about somebody gone. The
 * people promoted are told, as any promotion tells them.
 *
 * SAFE TO STOP ANYWHERE, AND WHY THE FEES GO FIRST. A death part way leaves the
 * step unrecorded, and the resume finds whatever is left: an answer already
 * deleted is gone from the read, and a deletion matches nothing twice. The
 * money is the part that needs more than that:
 *
 *   A REFUND HALF DONE IS FINISHED, ONCE. `refundPlace` claims the charge row
 *   (held to released) and then posts the keyed leg, two statements. A death
 *   between them leaves a row that says released over a fee still in escrow.
 *   So a released row is read back too, and when the ledger holds no leg under
 *   its refund key it goes to `refundPlace` again, with no "is it ahead"
 *   question: that was decided when it was claimed. The keyed leg lands once
 *   whatever happens, because the ledger refuses the key a second time.
 *   ONE CLOCK FOR THE SEAT AND ITS FEE. The fees are judged before any seat is
 *   given up. Judged last, a death after a seat had been handed on left its fee
 *   to a resume hours later, by which time the evening could be over, and the
 *   fee for a place somebody else now held went to the treasury. Judged first,
 *   every place this run gives up was judged on the clock its fee was.
 *
 *   THE LINE GOES BEFORE THE ANSWERS. Somebody can have a seat and a place in
 *   the line for the same evening, with one fee on both. With the line gone
 *   first, what a resume or the settlement meets on an evening that was held is
 *   the seat or nothing, and either reads as a used place (`placeWasUsed`).
 *
 * AND THE FEES ARE READ AGAIN AFTER THE PLACES ARE GONE, on the same clock. A
 * yes sent before the session ended can write its charge, or post its fee, after
 * the first read. So the same round runs again, until one finds no answer and no
 * place in the line: a refund whose fee has arrived since is finished, and a
 * charge written since goes back, whatever its evening. A fee that lands later
 * still finds no place, and the call that posted it returns it (`keepFee`).
 */
export async function releasePlacesOf(
  pool: Pool,
  userId: string,
  opts: { now?: Date; timeZone?: string } = {},
): Promise<{ answers: number; promoted: number; refunded: number }> {
  const now = opts.now ?? new Date();
  const zone = opts.timeZone ?? villageTimezone();
  let refunded = 0;
  let answers = 0;
  let seated = 0;
  /** The charges the first round leaves for the settlement, by pay key. */
  const used = new Set<string>();
  for (let round = 1; round <= PLACE_ROUNDS; round++) {
    for (const charge of await openChargesOf(pool, userId)) {
      const { pay, refund } = keysFor(charge);
      if (charge.status === "released") {
        // Claimed by an earlier attempt. Finish it only if its leg never landed.
        if (await ledgerEntryExists(pool, refund)) continue;
      } else if (round === 1 && !charge.gone && !eveningAhead(charge, charge.occurrenceKey, now, zone)) {
        if (await placeWasUsed(pool, charge, zone)) used.add(pay);
      }
      if (used.has(pay)) continue;
      const r = await refundPlace(pool, charge.eventId, userId, charge.occurrenceKey, "Place given up on leaving the village");
      if (r.refunded > 0) refunded += 1;
    }
    // The line first, so a used seat reads as one wherever the step stops.
    const waited = await dropQueuePlacesOf(pool, userId);
    const given = await answersOf(pool, userId);
    for (const held of given) {
      let promoted: PromotedEntry[] = [];
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const gathering = await lockGathering(conn, held.eventId);
        const prior = await dropAnswer(conn, held.eventId, userId, held.occurrenceKey);
        if (prior === "going" && gathering && eveningAhead(gathering, held.occurrenceKey, now, zone)) {
          promoted = await promoteWaitlist(conn, held.eventId, held.occurrenceKey);
        }
        await conn.commit();
        if (prior) answers += 1;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
      await firePromotionSink(promoted);
      seated += promoted.length;
    }
    await dropSlotSignupsOf(pool, userId);
    if (round > 1 && !given.length && !waited) break;
  }
  return { answers, promoted: seated, refunded };
}

/**
 * Fold queue numbers into calendar items: `waitlistCount` on anything with a
 * live queue, `myWaitlistPosition` for the viewer's own place. One query for
 * the counts, one for the viewer, run only when some item is capped.
 */
export async function attachWaitlistInfo<T extends { id: string; occurrenceKey: string; capacity: number | null; waitlistCount?: number | null; myWaitlistPosition?: number | null }>(
  pool: Pool,
  items: T[],
  userId: string | null,
): Promise<T[]> {
  const capped = items.filter((i) => i.capacity !== null);
  if (!capped.length) return items;
  const ids = Array.from(new Set(capped.map((i) => i.id)));
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT event_id, occurrence_key, user_id, created_at, id FROM event_waitlist
      WHERE event_id IN (${ids.map(() => "?").join(",")}) AND promoted_at IS NULL AND left_at IS NULL
      ORDER BY created_at ASC, id ASC`,
    ids,
  );
  const byOcc = new Map<string, { waiting: number; mine: number | null }>();
  for (const r of rows) {
    const key = `${r.event_id}|${r.occurrence_key ?? ""}`;
    const entry = byOcc.get(key) ?? { waiting: 0, mine: null };
    entry.waiting += 1;
    if (userId && String(r.user_id) === userId && entry.mine === null) entry.mine = entry.waiting;
    byOcc.set(key, entry);
  }
  for (const item of items) {
    const entry = byOcc.get(`${item.id}|${item.occurrenceKey}`);
    if (!entry) continue;
    item.waitlistCount = entry.waiting;
    if (entry.mine !== null) item.myWaitlistPosition = entry.mine;
  }
  return items;
}

// ── Slots ────────────────────────────────────────────────────────────────────

const cleanSlotKind = (v: unknown): SlotKind =>
  SLOT_KINDS.includes(v as SlotKind) ? (v as SlotKind) : "other";

export interface SlotInput {
  kind?: unknown;
  label?: unknown;
  needed?: unknown;
  note?: unknown;
  sortOrder?: unknown;
}

const cleanNeeded = (v: unknown): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 500) : 1;
};

export async function createSlot(pool: Pool, eventId: string, input: SlotInput): Promise<string> {
  const id = newId("slot");
  await pool.query(
    "INSERT INTO event_slots (id, event_id, kind, label, needed, note, sort_order) VALUES (?,?,?,?,?,?,?)",
    [
      id,
      eventId,
      cleanSlotKind(input.kind),
      String(input.label ?? "").trim().slice(0, 120),
      cleanNeeded(input.needed),
      String(input.note ?? "").trim().slice(0, 400) || null,
      Number.isFinite(Number(input.sortOrder)) ? Math.floor(Number(input.sortOrder)) : 0,
    ],
  );
  return id;
}

export async function updateSlot(pool: Pool, eventId: string, slotId: string, patch: SlotInput): Promise<boolean> {
  const sets: string[] = [];
  const params: any[] = [];
  if (patch.kind !== undefined) { sets.push("kind = ?"); params.push(cleanSlotKind(patch.kind)); }
  if (patch.label !== undefined) { sets.push("label = ?"); params.push(String(patch.label ?? "").trim().slice(0, 120)); }
  if (patch.needed !== undefined) { sets.push("needed = ?"); params.push(cleanNeeded(patch.needed)); }
  if (patch.note !== undefined) { sets.push("note = ?"); params.push(String(patch.note ?? "").trim().slice(0, 400) || null); }
  if (patch.sortOrder !== undefined) { sets.push("sort_order = ?"); params.push(Math.floor(Number(patch.sortOrder)) || 0); }
  if (!sets.length) return true;
  params.push(slotId, eventId);
  const [res] = await pool.query<any>(`UPDATE event_slots SET ${sets.join(", ")} WHERE id = ? AND event_id = ?`, params);
  return Number(res?.affectedRows ?? 0) > 0;
}

/** Signups go with the slot: they are answers to a question that is gone. */
export async function deleteSlot(pool: Pool, eventId: string, slotId: string): Promise<boolean> {
  const [[row]] = await pool.query<any[]>("SELECT id FROM event_slots WHERE id = ? AND event_id = ?", [slotId, eventId]);
  if (!row) return false;
  await pool.query("DELETE FROM event_slot_signups WHERE slot_id = ?", [slotId]);
  await pool.query("DELETE FROM event_slots WHERE id = ?", [slotId]);
  return true;
}

/**
 * The slots of one gathering, with taken counts for the evening asked about.
 * Names ride along ONLY when the caller says this viewer may see them (their
 * own answer is `going`, or they hold event.manage); everyone else gets
 * numbers. The viewer's own signup is always marked, because "you are
 * bringing a dish" is their own fact.
 */
export async function listSlotsFor(
  pool: Pool,
  eventId: string,
  occurrenceKey: string,
  viewer: { userId: string | null; withNames: boolean },
): Promise<EventSlot[]> {
  const [slots] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM event_slots WHERE event_id = ? ORDER BY sort_order, created_at, id",
    [eventId],
  );
  if (!slots.length) return [];
  const slotIds = slots.map((s) => String(s.id));
  const [signups] = await pool.query<RowDataPacket[]>(
    `SELECT ss.slot_id, ss.user_id, ss.note, ss.created_at, u.name
       FROM event_slot_signups ss
       LEFT JOIN users u ON u.id = ss.user_id
      WHERE ss.slot_id IN (${slotIds.map(() => "?").join(",")}) AND ss.occurrence_key = ?
      ORDER BY ss.created_at ASC, ss.id ASC`,
    [...slotIds, occurrenceKey],
  );
  const bySlot = new Map<string, RowDataPacket[]>();
  for (const s of signups) {
    const list = bySlot.get(String(s.slot_id)) ?? [];
    list.push(s);
    bySlot.set(String(s.slot_id), list);
  }
  return slots.map((s) => {
    const taken = bySlot.get(String(s.id)) ?? [];
    const out: EventSlot = {
      id: String(s.id),
      eventId: String(s.event_id),
      kind: cleanSlotKind(s.kind),
      label: String(s.label ?? ""),
      needed: Number(s.needed ?? 1),
      note: s.note ?? null,
      sortOrder: Number(s.sort_order ?? 0),
      isExample: Number(s.is_example ?? 0) === 1,
      takenCount: taken.length,
      mine: Boolean(viewer.userId && taken.some((t) => String(t.user_id) === viewer.userId)),
    };
    if (viewer.withNames) {
      out.names = taken.map((t) => ({
        userId: String(t.user_id),
        // A member who has since left still holds the dish they said they
        // would bring; the tombstone is a null name, spelled out client-side.
        name: t.name ?? null,
        note: t.note ?? null,
      }));
    }
    return out;
  });
}

export type SlotSignupOutcome =
  | { ok: true; duplicate: boolean; takenCount: number }
  | { ok: false; reason: "not_found" | "not_open" | "full" };

/**
 * Take a slot. The count check runs under `FOR UPDATE` on the slot row, the
 * same shape as the seat cap: two people reaching for the last dish at the
 * same moment must not both be told yes.
 */
export async function signupSlot(
  pool: Pool,
  eventId: string,
  slotId: string,
  userId: string,
  occurrenceKey?: string,
  note?: unknown,
): Promise<SlotSignupOutcome> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[slot]] = await conn.query<any[]>(
      "SELECT id, needed FROM event_slots WHERE id = ? AND event_id = ? FOR UPDATE",
      [slotId, eventId],
    );
    if (!slot) { await conn.rollback(); return { ok: false, reason: "not_found" }; }
    const [[event]] = await conn.query<any[]>(
      "SELECT status, recurrence, removed_at FROM events WHERE id = ?",
      [eventId],
    );
    if (!event || event.removed_at) { await conn.rollback(); return { ok: false, reason: "not_found" }; }
    if (event.status !== "scheduled" && event.status !== "postponed") {
      await conn.rollback();
      return { ok: false, reason: "not_open" };
    }
    const recurring = Boolean(cleanRecurrence(event.recurrence));
    const occ = recurring && typeof occurrenceKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(occurrenceKey)
      ? occurrenceKey
      : "";
    if (recurring && !occ) { await conn.rollback(); return { ok: false, reason: "not_found" }; }

    const [[counts]] = await conn.query<any[]>(
      "SELECT COUNT(*) AS taken, SUM(user_id = ?) AS mine FROM event_slot_signups WHERE slot_id = ? AND occurrence_key = ?",
      [userId, slotId, occ],
    );
    const taken = Number(counts.taken ?? 0);
    if (Number(counts.mine ?? 0) > 0) {
      await conn.commit();
      return { ok: true, duplicate: true, takenCount: taken };
    }
    if (taken >= Number(slot.needed ?? 1)) {
      await conn.rollback();
      return { ok: false, reason: "full" };
    }
    await conn.query(
      "INSERT INTO event_slot_signups (id, slot_id, user_id, occurrence_key, note) VALUES (?,?,?,?,?)",
      [newId("ss"), slotId, userId, occ, String(note ?? "").trim().slice(0, 200) || null],
    );
    await conn.commit();
    return { ok: true, duplicate: false, takenCount: taken + 1 };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function withdrawSlotSignup(pool: Pool, eventId: string, slotId: string, userId: string, occurrenceKey = ""): Promise<boolean> {
  const [res] = await pool.query<any>(
    "DELETE ss FROM event_slot_signups ss JOIN event_slots s ON s.id = ss.slot_id " +
      "WHERE ss.slot_id = ? AND s.event_id = ? AND ss.user_id = ? AND ss.occurrence_key = ?",
    [slotId, eventId, userId, occurrenceKey],
  );
  return Number(res?.affectedRows ?? 0) > 0;
}

// ── Meet me (A5) ─────────────────────────────────────────────────────────────

/** Open windows one member may hold at once. The eighth is refused. */
export const MEET_ME_OPEN_CAP = 7;

export type MeetMeOutcome =
  | { ok: true; id: string }
  | { ok: false; reason: "bad_time" | "too_many" | "bad_layer" };

/**
 * A member opens a window saying "I am around, come find me". Lands on the
 * calendar as its own kind, on the village layer or their own private one,
 * titled from their first name. L7 reads these through `listCalendarItems`.
 */
export async function createMeetMe(
  pool: Pool,
  input: {
    userId: string;
    firstName: string;
    startsAt: unknown;
    endsAt: unknown;
    place?: unknown;
    note?: unknown;
    layer?: unknown;
  },
): Promise<MeetMeOutcome> {
  const layer = input.layer === "private" ? "private" : input.layer === "village" || input.layer === undefined ? "village" : null;
  if (!layer) return { ok: false, reason: "bad_layer" };
  const starts = new Date(String(input.startsAt ?? ""));
  const ends = new Date(String(input.endsAt ?? ""));
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) return { ok: false, reason: "bad_time" };
  if (ends.getTime() <= starts.getTime()) return { ok: false, reason: "bad_time" };
  if (ends.getTime() - starts.getTime() > 24 * 60 * 60 * 1000) return { ok: false, reason: "bad_time" };
  if (starts.getTime() < Date.now() - 60 * 60 * 1000) return { ok: false, reason: "bad_time" };

  const [[open]] = await pool.query<any[]>(
    "SELECT COUNT(*) AS n FROM events WHERE kind = 'meet-me' AND created_by = ? AND removed_at IS NULL AND status = 'scheduled' AND (COALESCE(ends_at, starts_at) >= UTC_TIMESTAMP())",
    [input.userId],
  );
  if (Number(open?.n ?? 0) >= MEET_ME_OPEN_CAP) return { ok: false, reason: "too_many" };

  const id = newId("mm");
  const first = String(input.firstName ?? "").trim().split(/\s+/)[0] || "me";
  await pool.query(
    `INSERT INTO events
       (id, title, description, starts_at, ends_at, location_text, structure_keys, status, attendance_mode,
        created_by, kind, layer, owner_user_id, all_day)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)`,
    [
      id,
      `Meet ${first}`.slice(0, 200),
      String(input.note ?? "").trim().slice(0, 300) || null,
      starts,
      ends,
      String(input.place ?? "").trim().slice(0, 200) || null,
      JSON.stringify([]),
      "scheduled",
      "offline",
      input.userId,
      "meet-me",
      layer,
      input.userId,
    ],
  );
  return { ok: true, id };
}

/**
 * The owner closes their window. Nobody else can. When the owner leaves the
 * village, the erasure closes every window they ever opened through
 * `forgetMeetMeWindowsOf` (server/lib/gatherings.ts), which frees the answers
 * other members gave each one.
 *
 * THE WINDOW'S WORDS LEAVE ITS GUESTS' MAIL WITH IT (round 3, finding 15).
 * The erasure finds a window only through its row, so once its owner closed
 * it nothing could reach what it left in the journeys and mail of the people
 * who said yes. `forgetWindowMail` takes it out here, before the row goes,
 * and only once `ownsMeetMeWindow` has proven the window this member's: it is
 * keyed on the id alone, so asked first it would let anybody blank a real
 * gathering's guests' mail by sending its id. It sends nothing.
 */
export async function cancelMeetMe(pool: Pool, id: string, userId: string): Promise<boolean> {
  if (!(await ownsMeetMeWindow(pool, id, userId))) return false;
  await forgetWindowMail(pool, id, CLOSED_WINDOW_SUBJECT);
  const [res] = await pool.query<any>(
    "DELETE FROM events WHERE id = ? AND kind = 'meet-me' AND (created_by = ? OR owner_user_id = ?)",
    [id, userId, userId],
  );
  return Number(res?.affectedRows ?? 0) > 0;
}

export interface MeetMeWindow {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  place: string | null;
  note: string | null;
  layer: string;
}

/** A member's own open windows, soonest first, for the manage card. */
export async function listMyMeetMe(pool: Pool, userId: string): Promise<MeetMeWindow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, title, starts_at, ends_at, location_text, description, layer FROM events " +
      "WHERE kind = 'meet-me' AND (created_by = ? OR owner_user_id = ?) AND removed_at IS NULL " +
      "AND COALESCE(ends_at, starts_at) >= (UTC_TIMESTAMP() - INTERVAL 1 DAY) ORDER BY starts_at ASC LIMIT 50",
    [userId, userId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    startsAt: iso(r.starts_at),
    endsAt: r.ends_at ? iso(r.ends_at) : null,
    place: r.location_text ?? null,
    note: r.description ?? null,
    layer: String(r.layer ?? "village"),
  }));
}

// ── Who is here (§5 item 11) ────────────────────────────────────────────────

export interface WhoIsHereDay {
  date: string;
  count: number;
  names?: string[];
}

export interface WhoIsHere {
  here: { count: number; names?: string[] };
  arrivals: WhoIsHereDay[];
  departures: WhoIsHereDay[];
}

const dateKey = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/**
 * The stays picture for a window: who is on the land now, who arrives when,
 * and who left. Arrivals come from `arrive_on` with status requested or
 * active; "left" comes from status `ended` and the row's own `updated_at`,
 * never an invented departure date (stays has no departure column, and this
 * module will not pretend one).
 *
 * With `withNames` false the shape carries counts ONLY: no user id, no name,
 * no key that could hold either. That is the tier rule from the map ("anonymous
 * visitors get STRUCTURE only") applied to people.
 */
export async function whoIsHere(
  pool: Pool,
  window: { from: string; to: string },
  withNames: boolean,
): Promise<WhoIsHere> {
  const [hereRows] = await pool.query<RowDataPacket[]>(
    "SELECT s.user_id, u.name FROM stays s LEFT JOIN users u ON u.id = s.user_id WHERE s.status = 'active'",
  );
  const [arriveRows] = await pool.query<RowDataPacket[]>(
    "SELECT s.arrive_on, s.user_id, u.name FROM stays s LEFT JOIN users u ON u.id = s.user_id " +
      "WHERE s.status IN ('requested','active') AND s.arrive_on IS NOT NULL AND s.arrive_on >= ? AND s.arrive_on <= ? " +
      "ORDER BY s.arrive_on ASC",
    [window.from, window.to],
  );
  const [endedRows] = await pool.query<RowDataPacket[]>(
    "SELECT s.updated_at, s.user_id, u.name FROM stays s LEFT JOIN users u ON u.id = s.user_id " +
      "WHERE s.status = 'ended' AND s.updated_at >= ? AND s.updated_at <= DATE_ADD(?, INTERVAL 1 DAY) " +
      "ORDER BY s.updated_at ASC",
    [window.from, window.to],
  );

  const fold = (rows: RowDataPacket[], key: (r: RowDataPacket) => string | null): WhoIsHereDay[] => {
    const byDay = new Map<string, { count: number; names: string[] }>();
    for (const r of rows) {
      const day = key(r);
      if (!day) continue;
      const entry = byDay.get(day) ?? { count: 0, names: [] };
      entry.count += 1;
      entry.names.push(String(r.name ?? "a guest"));
      byDay.set(day, entry);
    }
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => (withNames ? { date, count: v.count, names: v.names } : { date, count: v.count }));
  };

  const here: WhoIsHere["here"] = withNames
    ? { count: hereRows.length, names: hereRows.map((r) => String(r.name ?? "a guest")) }
    : { count: hereRows.length };

  return {
    here,
    arrivals: fold(arriveRows, (r) => dateKey(r.arrive_on)),
    departures: fold(endedRows, (r) => dateKey(r.updated_at)),
  };
}
