/**
 * Seat fees: a gathering that asks for the village's credits, and the refund
 * discipline that makes asking honest.
 *
 * A gathering carries `seat_price` and `seat_token` (0092). Zero means free,
 * which is what every gathering was before this existed and what most will
 * stay. When a price is set, taking a PLACE takes the fee into escrow and
 * giving the place up returns it.
 *
 * ── PAYING FOR A QUEUE POSITION IS DELIBERATE ────────────────────────────────
 *
 * `promoteWaitlist` writes a `going` answer with nobody present. If the fee
 * were taken at the moment a seat is granted, the queue would silently bill
 * people when their turn came, from inside a transaction that cannot post to
 * the ledger anyway. So a PLACE is charged, and a place is either a seat or a
 * position in the queue. You pay when you take your place, promotion moves no
 * money because the money is already held, and you get it back whole if the
 * place never becomes a seat.
 *
 * ── THE REFUND IS THE FEATURE ────────────────────────────────────────────────
 *
 * Every exit refunds: withdrawing, answering something other than `going`,
 * leaving the queue, the gathering being cancelled, the gathering being
 * deleted. A person has one place for an evening and one fee on it: the fee
 * stays while they have a seat or a live place in the queue, and goes back once
 * they have neither (`releaseChargeWithoutPlace`). Each exit is idempotent twice
 * over, and both layers are load-bearing:
 *
 *   1. AN ATOMIC CLAIM on the charge row decides the terminal exactly once
 *      (`WHERE id = ? AND status = 'held'`). A second caller loses the claim
 *      and repairs from what is stored instead of deciding again. This is the
 *      shape `settleLoan` uses in the library, for the same reason.
 *   2. A KEYED LEDGER LEG. The claim winner still has to post, and a crash
 *      between claim and post leaves money in escrow with a row that says
 *      released. The repair path re-posts the identical key, which the UNIQUE
 *      index turns into a no-op when it already landed and into the missing
 *      refund when it did not.
 *
 * So a retry never pays twice, and never keeps money for a seat nobody got.
 *
 * ── WHERE THE MONEY SITS ─────────────────────────────────────────────────────
 *
 *   take a place   mem:guest        → sys:event-escrow   (event_seat_fee)
 *   give it up     sys:event-escrow → mem:guest          (event_seat_refund)
 *   it happened    sys:event-escrow → sys:treasury       (event_seat_kept)
 *                  or → org:<roleId>, the venture that runs the gathering,
 *                  when `ledger.org_service_routing` is on (0419,
 *                  `seatFeeDestination` in server/lib/orgAccounts.ts)
 *
 * `sys:event-escrow` is NOT a faucet, so it can only ever pay out what
 * somebody paid in. A refund that would drive it negative is refused by the
 * ledger, which is the property that makes "provably funded" true instead of
 * asserted.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { retryLostRace } from "../db/concurrency";
import { heldWithoutGathering, releasedChargesBefore } from "../repos/eventPlaces";
import { ledgerKeysPresent } from "../repos/failureSources";
import { seatPriceChangedSentence } from "../../shared/seatPriceWords";
import { getCalendarRow, occurrenceOf, type CalendarRow } from "./calendar";
import { fromLedgerUnits, toLedgerUnits } from "./economy";
import { TREASURY, ledgerEntryExists, memberAccount, postTransfer, tokenDef } from "./ledger";
import { EVENT_ESCROW } from "./spending";
import { seatFeeDestination } from "./orgAccounts";
import { villageTimezone } from "./villageReaders";
import { refusalWords } from "./refuse";
import { placeStands, stillInLine } from "../repos/eventPlaces";

export interface SeatPrice {
  tokenType: string;
  /**
   * MINOR units, converted from the human `events.seat_price` by
   * `seatPriceFor`. See the units note on that function: this is the one
   * boundary in the module where a human number becomes a ledger number, and
   * every amount downstream of it is minor.
   */
  amount: number;
}

export interface SeatChargeRow {
  id: string;
  eventId: string;
  userId: string;
  occurrenceKey: string;
  tokenType: string;
  /**
   * MINOR units. `event_seat_charges.amount` is a snapshot of the leg that
   * was posted, so it carries the ledger's unit and not the host's: the pay
   * leg, the refund and the settle all replay this number unchanged, and
   * `seatEscrowDrift` compares its SUM against `token_balances.balance`,
   * which is minor.
   */
  amount: number;
  status: "held" | "released" | "kept";
  chargeSeq: number;
}

const newId = () => `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Ledger keys for one attempt on one place. Derived, never typed twice: the
 * failed-actions report imports this to ask whether a kept fee's transfer
 * landed, so the key format keeps one home.
 */
export function keysFor(row: { eventId: string; occurrenceKey: string; userId: string; chargeSeq: number }) {
  const place = `seat:${row.eventId}:${row.occurrenceKey || "-"}:${row.userId}:${row.chargeSeq}`;
  return { pay: `${place}:pay`, refund: `${place}:refund`, keep: `${place}:keep` };
}

function toRow(r: RowDataPacket): SeatChargeRow {
  return {
    id: String(r.id),
    eventId: String(r.event_id),
    userId: String(r.user_id),
    occurrenceKey: String(r.occurrence_key ?? ""),
    tokenType: String(r.token_type),
    amount: Number(r.amount),
    status: r.status,
    chargeSeq: Number(r.charge_seq ?? 1),
  };
}

/**
 * What this gathering asks for a place, or null when it is free.
 *
 * A price with no token, or a token that has since been retired from the
 * registry, reads as FREE. Refusing every RSVP because an admin half-filled a
 * form would close a calendar over a typo, and an unregistered token cannot be
 * posted anyway.
 *
 * ── THE UNITS BOUNDARY FOR THE WHOLE MODULE ──────────────────────────────────
 *
 * `events.seat_price` is a HUMAN number. A host types 12 into the events admin
 * panel meaning twelve credits, the route refuses anything that is not a whole
 * number, and the column stores it verbatim. `postTransfer` takes MINOR units.
 * At `decimals = 0` those are the same number and the difference is invisible;
 * at 4 they are ten thousand apart, and a 12-credit gathering would charge
 * 0.0012 with every invariant still green, because escrow nets to zero at any
 * scale.
 *
 * So the conversion happens HERE, once, at the moment the host's number leaves
 * its table, and never at a `postTransfer` call. The reason it cannot go at the
 * call is that the same number is also STORED: `chargeForPlace` writes it to
 * `event_seat_charges.amount`, and `seatEscrowDrift` compares the sum of that
 * column against `token_balances.balance`. Convert at the post alone and the
 * stored mirror stays human, so the reconciliation reports drift on every held
 * charge and the admin ledger route goes red.
 *
 * The truthiness test at the gatherings promise card survives the change:
 * `toLedgerUnits` maps every positive human price to a positive minor one.
 *
 * `lock` holds the gathering's row until the caller's transaction ends, so the
 * price read is the price until then (`chargeForPlace`).
 */
export async function seatPriceFor(pool: Pool | PoolConnection, eventId: string, lock = false): Promise<SeatPrice | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT seat_price, seat_token FROM events WHERE id = ?${lock ? " FOR UPDATE" : ""}`,
    [eventId],
  );
  if (!rows[0]) return null;
  const human = Math.max(0, Math.trunc(Number(rows[0].seat_price ?? 0)));
  const tokenType = String(rows[0].seat_token ?? "");
  if (human <= 0 || !tokenType) return null;
  // After the registry guard, so the scale is read from a token that is
  // provably registered rather than from `toLedgerUnits`' cold fallback.
  if (!tokenDef(tokenType)) return null;
  return { tokenType, amount: toLedgerUnits(tokenType, human) };
}

/**
 * A price somebody was shown, read back in the charge's own terms: the token, and the amount in MINOR units. `null` is "shown none".
 *
 * The rule is `seatPriceFor`'s: an amount with no token, or a token out of the registry, is charged to nobody, so it reads as none.
 */
export function seatPriceShown(shown: unknown): SeatPrice | null {
  const s = (shown && typeof shown === "object" ? shown : {}) as { seatPrice?: unknown; seatToken?: unknown };
  const human = Math.max(0, Math.trunc(Number(s.seatPrice) || 0));
  const tokenType = typeof s.seatToken === "string" ? s.seatToken : "";
  if (human <= 0 || !tokenType || !tokenDef(tokenType)) return null;
  return { tokenType, amount: toLedgerUnits(tokenType, human) };
}

/**
 * The price a request says its page showed, for `agreed`: undefined when the request names none at all. Whatever else `seatPrice` holds is
 * a price that was sent, and one that reads as no amount is "shown none".
 */
export const seatPriceSent = (body: { seatPrice?: unknown } | null | undefined): SeatPrice | null | undefined =>
  body?.seatPrice === undefined ? undefined : seatPriceShown(body);

/** The same amount of the same token, or none on both sides. */
export const sameSeatPrice = (a: SeatPrice | null, b: SeatPrice | null): boolean =>
  a?.amount === b?.amount && a?.tokenType === b?.tokenType;

export async function seatChargeFor(
  pool: Pool | PoolConnection,
  eventId: string,
  userId: string,
  occurrenceKey: string,
  lock = false,
): Promise<SeatChargeRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM event_seat_charges WHERE event_id = ? AND user_id = ? AND occurrence_key = ?${lock ? " FOR UPDATE" : ""}`,
    [eventId, userId, occurrenceKey],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export type ChargeResult =
  /**
   * `charged` is MINOR units, the number that was posted. A route that puts it in front of a member divides by the token's scale first.
   * `row` is the charge this answer rests on, as it was claimed: the caller asks whether that very charge still stands (`keepFee`).
   */
  | { ok: true; charged: number; tokenType: string | null; duplicate: boolean; row: SeatChargeRow | null }
  /** `price_changed`: the gathering asks something other than the price the person agreed to. With no reason, the ledger refused the post. */
  | { ok: false; error: string; reason?: "price_changed" };

const FREE: ChargeResult = { ok: true, charged: 0, tokenType: null, duplicate: false, row: null };

/**
 * Claim the place's charge row under a row lock, so two taps cannot both
 * decide they are the first attempt and both spend a sequence number.
 * One transaction: `claimed` is the row to post for, `done` an answer that
 * posts nothing. `chargeForPlace` runs it, and says what `agreed` is.
 */
async function claimCharge(
  pool: Pool, eventId: string, userId: string, occurrenceKey: string, seen: SeatPrice | null, agreed: SeatPrice | null | undefined,
): Promise<{ done: ChargeResult } | { claimed: SeatChargeRow; previous: SeatChargeRow | null }> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // The gathering's row first, the order every seat path takes.
    const price = agreed === undefined ? seen : await seatPriceFor(conn, eventId, true);
    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM event_seat_charges WHERE event_id = ? AND user_id = ? AND occurrence_key = ? FOR UPDATE",
      [eventId, userId, occurrenceKey],
    );
    const existing = existingRows[0] ? toRow(existingRows[0]) : null;
    if (existing?.status === "held") {
      await conn.commit();
      return { done: { ok: true, charged: existing.amount, tokenType: existing.tokenType, duplicate: true, row: existing } };
    }
    if (agreed !== undefined && !sameSeatPrice(agreed, price)) {
      await conn.rollback();
      return { done: { ok: false, reason: "price_changed", error: seatPriceChangedSentence("en") } };
    }
    if (!price) {
      await conn.commit();
      return { done: FREE };
    }
    let claimed: SeatChargeRow;
    if (existing) {
      const seq = existing.chargeSeq + 1;
      await conn.query( // module-review-ok: event_seat_charges' one enumerable home (the ballots.ts pattern; no cache sits above it)
        "UPDATE event_seat_charges SET status = 'held', charge_seq = ?, token_type = ?, amount = ?, settled_at = NULL WHERE id = ?",
        [seq, price.tokenType, price.amount, existing.id],
      );
      claimed = { ...existing, status: "held", chargeSeq: seq, tokenType: price.tokenType, amount: price.amount };
    } else {
      const id = newId();
      await conn.query( // module-review-ok: event_seat_charges' one enumerable home (the ballots.ts pattern; no cache sits above it)
        "INSERT INTO event_seat_charges (id, event_id, user_id, occurrence_key, token_type, amount, status, charge_seq) " +
          "VALUES (?,?,?,?,?,?, 'held', 1)",
        [id, eventId, userId, occurrenceKey, price.tokenType, price.amount],
      );
      claimed = {
        id, eventId, userId, occurrenceKey,
        tokenType: price.tokenType, amount: price.amount, status: "held", chargeSeq: 1,
      };
    }
    await conn.commit();
    return { claimed, previous: existing };
  } catch (e) {
    try { await conn.rollback(); } catch { /* already gone */ }
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Take the fee for a place, or do nothing when the gathering is free.
 *
 * Returns `ok` with `charged: 0` for a free gathering and for a place that is
 * already paid for, so every caller can treat it the same way.
 *
 * On a refused post NOTHING is left behind: a row born for this attempt is
 * deleted and a reused row is put back exactly as it was. Only this attempt's
 * own sequence number is undone: a row that has moved on to a later one is
 * another call's charge.
 *
 * A post that THREW can have landed all the same, when its commit arrived and
 * the answer to it did not. So its charge is ended at its own number, through
 * `refundPlace`: a fee that is in the ledger goes back, here or on the
 * settlement's next run, which reads the row. A charge that goes on saying
 * `held` is then a charge that landed, which is what lets the escrow
 * reconciliation compare the two sides and mean something.
 *
 * AN EARLIER FEE GOES BACK FIRST. A charge row names one number, so a fee under
 * an earlier number that is still to go back is returned before the row is
 * claimed for the next one.
 *
 * ── THE PRICE SOMEBODY AGREED TO ─────────────────────────────────────────────
 *
 * `agreed` is the price the person was shown: `null` when they were shown none,
 * left out when the caller does not know. With it, the fee is that price or
 * there is no fee. The comparison runs in the transaction that writes the
 * charge row, on the gathering's own row, locked: a host's save lands before it
 * and is compared, or waits until the amount is decided. The amount decided
 * there is the amount posted.
 *
 * A place already paid for takes nothing, so it stands whatever was agreed.
 *
 * The transaction is run again when it lost a race (`retryLostRace`): two first
 * charges beside each other in the index can deadlock on the gap between them,
 * and nothing has been posted yet.
 */
export async function chargeForPlace(
  pool: Pool,
  eventId: string,
  userId: string,
  occurrenceKey: string,
  description: string,
  agreed?: SeatPrice | null,
): Promise<ChargeResult> {
  const seen = await seatPriceFor(pool, eventId);
  if (!seen && !agreed) return FREE;

  /** Until the fee before this one is back, the row stays with it. */
  const giveBackFirst = async (before: SeatChargeRow | null) => {
    if (!(await finishRefund(pool, before, "The place was given up"))) throw new Error(`[seats] the fee before this one is still to go back for ${before?.id}`);
  };
  await giveBackFirst(await seatChargeFor(pool, eventId, userId, occurrenceKey));

  const claim = await retryLostRace(() => claimCharge(pool, eventId, userId, occurrenceKey, seen, agreed));
  if ("done" in claim) return claim.done;
  const { claimed, previous } = claim;

  const undo = async () => {
    if (!previous) {
      await pool.query("DELETE FROM event_seat_charges WHERE id = ? AND status = 'held' AND charge_seq = ?", [claimed.id, claimed.chargeSeq]); // module-review-ok: event_seat_charges' one enumerable home (the ballots.ts pattern; no cache sits above it)
    } else {
      await pool.query( // module-review-ok: event_seat_charges' one enumerable home (the ballots.ts pattern; no cache sits above it)
        "UPDATE event_seat_charges SET status = ?, charge_seq = ?, token_type = ?, amount = ?, settled_at = ? WHERE id = ? AND status = 'held' AND charge_seq = ?",
        [previous.status, previous.chargeSeq, previous.tokenType, previous.amount, new Date(), claimed.id, claimed.chargeSeq],
      );
    }
  };

  try {
    // Asked again of the row as it was claimed, for a place given up since the question above.
    await giveBackFirst(previous);
  } catch (e) {
    await undo();
    throw e;
  }
  let result;
  try {
    result = await postTransfer(pool, {
      from: memberAccount(userId),
      to: EVENT_ESCROW,
      tokenType: claimed.tokenType,
      amount: claimed.amount,
      source: "event_seat_fee",
      sourceRef: eventId,
      description: description.slice(0, 255),
      idempotencyKey: keysFor(claimed).pay,
    });
  } catch (e) {
    // The charge is over, whether its fee arrived or not. Rethrow after,
    // because the compensation must never swallow the reason.
    await refundPlace(pool, eventId, userId, occurrenceKey, "The place was given up", claimed).catch((err) => console.error(`[seats] ${claimed.id} waits for the settlement`, err));
    throw e;
  }
  if (!result.ok) {
    await undo();
    const name = tokenDef(claimed.tokenType)?.name ?? claimed.tokenType;
    // A member reads this sentence, so it carries the price the host set and
    // not the ledger's minor units.
    const asked = fromLedgerUnits(claimed.tokenType, claimed.amount);
    return { ok: false, ...refusalWords("event.oneAsksBalanceDoesNot", "This one asks for {asked} {name} and your balance does not cover it", { asked, name }) };
  }
  return { ok: true, charged: claimed.amount, tokenType: claimed.tokenType, duplicate: result.duplicate, row: claimed };
}

export interface RefundResult {
  /** MINOR units, and exactly what the pay leg posted. Divide for display. */
  refunded: number;
  tokenType: string | null;
  /** True when this call lost the claim and only repaired. */
  alreadySettled: boolean;
  /** Set when the ledger refused the refund: the fee is still in escrow, and the charge row is what the next try reads. */
  refused?: true;
  /** Set when the refund leg is in the ledger, from this call or an earlier one. */
  back?: true;
}

/** How this charge stands by now: as its row says at this sequence number, and by whether the keep leg is in the ledger once the row has moved on. */
async function standsAs(pool: Pool, charge: SeatChargeRow): Promise<SeatChargeRow["status"]> {
  const now = await seatChargeFor(pool, charge.eventId, charge.userId, charge.occurrenceKey);
  if (now?.chargeSeq === charge.chargeSeq) return now.status;
  return (await ledgerEntryExists(pool, keysFor(charge).keep)) ? "kept" : "released";
}

/**
 * Give a place's fee back. Safe to call when nothing was ever taken.
 *
 * The claim decides once; the keyed leg posts whether or not this caller won
 * it, because the loser's job is to finish a winner that may have crashed
 * between the two. The UNIQUE index makes the second post a no-op.
 *
 * ONLY A FEE THAT ARRIVED, AND THAT NOBODY KEPT, GOES BACK. The charge row is
 * written before the pay leg, and escrow holds everybody's fees together, so the
 * pay leg and the keep leg are looked up first, in one question. A charge whose
 * keep leg is in the ledger is settled. A pay leg that lands after that look is
 * given back by the call that posted it, which asks whether its own charge still
 * stands (`keepFee`).
 *
 * A charge that is held under this number after the claim was lost belongs to
 * another call, which took the number up once it was free. Its fee is for that
 * place, and whoever ends that charge returns it.
 *
 * `own` is a charge the caller holds from its claim. The refund is then for
 * that charge, by its key and its amount, whatever the row says by now and
 * whether or not there is still a row. Left out, the stored row is read.
 *
 * UNITS: this posts `existing.amount` unconverted, on purpose. It has to move
 * exactly what the pay leg moved, whatever scale that was, and the stored row
 * is the only record of it. `sys:event-escrow` is not a faucet, so converting
 * here would ask it for ten thousand times its contents, the ledger would
 * refuse, and the money would sit stuck behind the error below.
 */
export async function refundPlace(
  pool: Pool,
  eventId: string,
  userId: string,
  occurrenceKey: string,
  reason: string,
  own?: SeatChargeRow,
): Promise<RefundResult> {
  const existing = own ?? (await seatChargeFor(pool, eventId, userId, occurrenceKey));
  if (!existing) return { refunded: 0, tokenType: null, alreadySettled: false };
  if (existing.status === "kept") {
    // The gathering already happened and the village has it. Withdrawing an
    // answer afterwards is bookkeeping, never a claw-back out of the treasury.
    return { refunded: 0, tokenType: existing.tokenType, alreadySettled: true };
  }

  const [claim] = await pool.query<any>(
    "UPDATE event_seat_charges SET status = 'released', settled_at = NOW() WHERE id = ? AND status = 'held' AND charge_seq = ?",
    [existing.id, existing.chargeSeq],
  );
  const won = Number((claim as any)?.affectedRows ?? 0) > 0;
  if (!won && (await standsAs(pool, existing)) !== "released") return { refunded: 0, tokenType: existing.tokenType, alreadySettled: true };
  const { pay, keep } = keysFor(existing);
  const posted = await ledgerKeysPresent(pool, [pay, keep]);
  if (!posted.has(pay) || posted.has(keep)) return { refunded: 0, tokenType: existing.tokenType, alreadySettled: !won || posted.has(keep) };

  const r = await postTransfer(pool, {
    from: EVENT_ESCROW,
    to: memberAccount(userId),
    tokenType: existing.tokenType,
    amount: existing.amount,
    source: "event_seat_refund",
    sourceRef: eventId,
    description: reason.slice(0, 255),
    idempotencyKey: keysFor(existing).refund,
  });
  if (!r.ok) {
    // The fee arrived and escrow cannot cover it, which should be unreachable.
    // If it is reached, say so loudly and leave the row claimed: money is
    // never invented out of a non-faucet account. The settlement job tries
    // the same refund again (`finishReleased`).
    console.error(`[seats] refund refused for ${existing.id}: ${r.error}`);
    return { refunded: 0, tokenType: existing.tokenType, alreadySettled: !won, refused: true };
  }
  return { refunded: r.duplicate ? 0 : existing.amount, tokenType: existing.tokenType, alreadySettled: !won, back: true };
}

/**
 * ONE PERSON, ONE EVENING, ONE PLACE, ONE FEE. Every press that can give a place
 * up (an answer changed or taken back, a line left, a position given back) ends
 * with this question, in its own transaction, once its own writes are done: does
 * this person still have a seat, or a live place in the line, at a gathering that
 * is on (`placeStands`)? Then the charge is theirs as it is. With neither, or at a
 * gathering called off or taken back to draft, it ends here, so whoever takes a
 * place next is asked for a fee of their own.
 *
 * Returns the charge as it stands, for `finishRefund` to give its fee back once
 * that transaction is closed. A charge can also be held with no place behind it,
 * from a yes whose place was taken back before its charge was written, and the
 * next press ends that one too. A call whose fee is still on its way finds its
 * charge ended, and returns that fee itself (`keepFee`,
 * server/lib/calendarCommunity.ts).
 *
 * The caller read `charge` with `seatChargeFor`'s `lock`, right after the
 * gathering's row and before its first plain read: a charge is also written by
 * calls that hold no gathering lock, and a plain read would fix the view that
 * the lock is then checked against.
 *
 * Asked only of a held charge, so a free gathering is asked nothing more. The
 * settlement never asks it: a used place whose answer is gone keeps its fee for
 * the village (`releasePlacesOf`).
 */
export async function releaseChargeWithoutPlace(conn: PoolConnection, charge: SeatChargeRow | null): Promise<SeatChargeRow | null> {
  if (charge?.status !== "held" || (await placeStands(conn, charge.eventId, charge.userId, charge.occurrenceKey))) return charge;
  await conn.query("UPDATE event_seat_charges SET status = 'released', settled_at = NOW() WHERE id = ?", [charge.id]); // module-review-ok: event_seat_charges' one enumerable home (the ballots.ts pattern; no cache sits above it)
  return { ...charge, status: "released" };
}

/**
 * Give back the fee of a charge that says `released`, when neither its refund leg
 * nor its keep leg is in the ledger: the second half of giving a place up, and of
 * a refund that stopped between its two halves. Any other charge is left alone,
 * and so is one that is held, which can belong to a place in the line. Every exit
 * asks this, pressed once or again, and so does the next yes before its own fee.
 *
 * False when the ledger refused the refund, so the charge is still to be finished.
 */
export async function finishRefund(pool: Pool, charge: SeatChargeRow | null, reason: string): Promise<boolean> {
  if (charge?.status !== "released") return true;
  const { refund, keep } = keysFor(charge);
  if ((await ledgerKeysPresent(pool, [refund, keep])).size) return true;
  return !(await refundPlace(pool, charge.eventId, charge.userId, charge.occurrenceKey, reason, charge)).refused;
}

/**
 * Refund every place still holding a fee on this gathering, optionally on one
 * evening only. The cancel and delete paths both come through here.
 *
 * A charge that says `released` is read too: `refundPlace` marks the row before
 * it posts the leg, so doing the same thing again finishes a refund that
 * stopped between the two, and the ledger key lets a finished one be.
 *
 * `refunded` is a sum of MINOR units ACROSS TOKENS, which is not a quantity of
 * anything: a gathering priced in credits and one priced in voice add together
 * here. Both callers discard it. Group by token before anybody prints it.
 *
 * `over` names the charges that are finished, by what the ledger holds: the
 * refund leg, or the keep leg. The keep legs are asked for together, and a charge
 * that has one is refunded nothing. A removal drops the rows named and no others.
 * A charge with no pay leg is not named, because its fee can still arrive.
 */
export async function refundAllPlaces(
  pool: Pool,
  eventId: string,
  reason: string,
  occurrenceKey?: string,
): Promise<{ refunded: number; people: number; over: Array<{ id: string; chargeSeq: number }> }> {
  const params: any[] = [eventId];
  let occ = "";
  if (occurrenceKey !== undefined) { occ = " AND occurrence_key = ?"; params.push(occurrenceKey); }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM event_seat_charges WHERE event_id = ?${occ}`,
    params,
  );
  const charges = rows.map(toRow);
  const keepKeys = charges.filter((row) => row.status !== "held").map((row) => keysFor(row).keep);
  const landed = await ledgerKeysPresent(pool, keepKeys);
  let refunded = 0;
  let people = 0;
  const over: Array<{ id: string; chargeSeq: number }> = [];
  for (const row of charges) {
    const kept = landed.has(keysFor(row).keep);
    const r = kept || row.status === "kept" ? null : await refundPlace(pool, row.eventId, row.userId, row.occurrenceKey, reason);
    if (r && r.refunded > 0) { refunded += r.refunded; people += 1; }
    if (kept || r?.back) over.push({ id: row.id, chargeSeq: row.chargeSeq });
  }
  return { refunded, people, over };
}

/** How many released charges `finishReleased` reads at a time. */
const RELEASED_PAGE = 200;

/**
 * Finish every refund that stopped between its two halves: the charge says
 * `released`, its pay leg is in the ledger, and neither its refund leg nor its
 * keep leg is. Whoever ended the charge, and whether its gathering is still
 * there, makes no difference: a place given up, a line left, a gathering called
 * off or removed.
 *
 * THE BOUND IS A LIMIT. Released charges are read in pages of `RELEASED_PAGE`
 * by primary key, and each page asks the ledger once, for its keys, by the
 * ledger's unique index. No index begins with the status, so a run is one pass
 * over the table, kept charges included, with never more than a page in memory
 * and no lock taken, and the statements of a refund only where one is due.
 * There is no window of days, because a refund may wait for any length of
 * time: each one is asked about until it is back.
 *
 * One refund that fails is logged with its charge, and the others go on.
 * Returns how many were due and did not go through, which the job reports.
 */
async function finishReleased(pool: Pool): Promise<number> {
  let waiting = 0;
  let before: string | null = null;
  do {
    const page: SeatChargeRow[] = (await releasedChargesBefore(pool, before, RELEASED_PAGE)).map(toRow);
    const posted = await ledgerKeysPresent(pool, page.flatMap((row) => Object.values(keysFor(row))));
    for (const row of page) {
      const { pay, refund, keep } = keysFor(row);
      if (!posted.has(pay) || posted.has(refund) || posted.has(keep)) continue;
      try {
        // This very charge, by its own number: the same person can hold a later one by now.
        if ((await refundPlace(pool, row.eventId, row.userId, row.occurrenceKey, "The seat fee came back", row)).refused) waiting += 1;
      } catch (e) {
        waiting += 1;
        console.error(`[seats] the refund of ${row.id} waits for the next run`, e);
      }
    }
    before = page.length < RELEASED_PAGE ? null : page[page.length - 1].id;
  } while (before !== null);
  return waiting;
}

/**
 * The evening one fee paid for, or null when the gathering holds no such
 * evening.
 *
 * A one-off has one evening, its own row. So does a fee taken under the empty
 * key on a row that later became a series: it was taken for the row's own
 * time, which is the series' first evening. Every other fee on a series is for
 * the evening its key names, with the host's move or call-off applied.
 */
function eveningOf(
  gathering: CalendarRow,
  occurrenceKey: string,
  zone: string,
): { startsAt: Date; endsAt: Date | null; cancelled: boolean } | null {
  if (!gathering.recurrence || occurrenceKey === "") {
    return { startsAt: gathering.startsAt, endsAt: gathering.endsAt, cancelled: false };
  }
  return occurrenceOf(gathering, occurrenceKey, zone);
}

/**
 * Whether a place on a past evening was used, so its fee waits for the
 * settlement: the gathering is on the calendar, that evening was held, and this
 * person is not still standing in the line without a seat (`stillInLine`).
 * `settleFinishedSeats` decides the same way, evening by evening.
 */
export async function placeWasUsed(pool: Pool, place: { eventId: string; userId: string; occurrenceKey: string }, zone: string): Promise<boolean> {
  const gathering = await getCalendarRow(pool, place.eventId);
  if (!gathering || gathering.removedAt || (gathering.status !== "scheduled" && gathering.status !== "postponed")) return false;
  const evening = eveningOf(gathering, place.occurrenceKey, zone);
  return !!evening && !evening.cancelled && !(await stillInLine(pool, place));
}

/**
 * The gathering happened, so the village keeps the fees.
 *
 * Without this the escrow only ever grows and a host is never paid, which is a
 * dead end of its own shape. A gathering is over when its end time has passed
 * (or its start, when nobody set an end), and only a gathering that was still
 * on can have happened: a cancelled one refunded at the moment it was
 * cancelled.
 *
 * The grace hours exist so a host who cancels an hour late still cancels into
 * a refund instead of into a treasury transfer.
 *
 * ── EACH FEE BY ITS OWN EVENING ──────────────────────────────────────────────
 *
 * A series charges each evening on its own, under that evening's village-time
 * date, and the row's own `starts_at` / `ends_at` are only its FIRST evening.
 * Reading those columns kept every fee on a weekly gathering once its first
 * evening was a day old, fees for evenings weeks ahead included, and a member
 * who then gave their place back was told the fee had already been kept.
 *
 * So the SQL only narrows (a one-off whose time is past, and every fee on a
 * series), and each fee is then read against the evening its key names,
 * through the calendar's own expansion in the village's zone: a moved evening
 * counts from where it moved to, and an evening called off or taken out of the
 * series never happened, so its fee is never kept. It stays held, where giving
 * the place back still returns it.
 *
 * ── A PLACE THAT NEVER BECAME A SEAT GOES BACK WHOLE ────────────────────────
 *
 * Somebody still standing in the line when the evening ends was charged for a
 * place and never seated, so their fee takes the refund path (`refundPlace`:
 * the same atomic claim and the same keyed leg every other refund uses) and is
 * never kept. Somebody with a seat used it, whether or not their place in the
 * line is still open beside it, so their one fee is kept. A fee already settled
 * is not read here at all.
 *
 * UNITS: each leg posts `row.amount` unconverted, for the same reason the
 * refund does. The returned `amount` is therefore a sum of MINOR units across
 * tokens, and its one caller logs it. Group by token before printing it.
 *
 * ── ONLY A FEE THAT ARRIVED IS KEPT ─────────────────────────────────────────
 *
 * Escrow holds everybody's fees together, so a charge is kept only when its own
 * pay leg is in the ledger. One without it is ended through `refundPlace`,
 * which pays nothing for a fee that is not there. The keep leg is posted for a
 * charge this run claimed, or one another run marked kept; a charge that went
 * back to its member in the meantime stays with them.
 *
 * A charge still held at a gathering that has been removed is ended here too:
 * its fee goes back when it arrived, and the row stops counting as held. And
 * every refund that stopped part way is finished (`finishReleased`). `waiting`
 * is how many of those did not go through this time, left out when none.
 */
export async function settleFinishedSeats(
  pool: Pool,
  opts: { now?: Date; graceHours?: number; timezone?: string } = {},
): Promise<{ settled: number; amount: number; returned: number; waiting?: number }> {
  const grace = Math.max(0, Math.floor(opts.graceHours ?? 24));
  const now = opts.now ?? new Date();
  const zone = opts.timezone ?? villageTimezone();
  const cutoff = now.getTime() - grace * 3_600_000;
  for (const raw of await heldWithoutGathering(pool)) {
    const row = toRow(raw);
    await refundPlace(pool, row.eventId, row.userId, row.occurrenceKey, "The gathering was removed", row);
  }
  const waiting = await finishReleased(pool);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT c.* FROM event_seat_charges c JOIN events e ON e.id = c.event_id " +
      "WHERE c.status = 'held' AND e.removed_at IS NULL AND e.status IN ('scheduled','postponed') " +
      "AND (e.recurrence IS NOT NULL OR COALESCE(e.ends_at, e.starts_at) < (? - INTERVAL ? HOUR))",
    [now, grace],
  );
  const gatherings = new Map<string, CalendarRow | null>();
  let settled = 0;
  let amount = 0;
  let returned = 0;
  for (const raw of rows) {
    const row = toRow(raw);
    if (!gatherings.has(row.eventId)) gatherings.set(row.eventId, await getCalendarRow(pool, row.eventId));
    const gathering = gatherings.get(row.eventId);
    if (!gathering) continue;
    const evening = eveningOf(gathering, row.occurrenceKey, zone);
    if (!evening || evening.cancelled) continue;
    // Asked first, of a finished evening: a charge whose fee is not in the ledger is never kept.
    const over = (evening.endsAt ?? evening.startsAt).getTime() < cutoff;
    if (over && !(await ledgerEntryExists(pool, keysFor(row).pay))) {
      await refundPlace(pool, row.eventId, row.userId, row.occurrenceKey, "The seat fee came back", row);
      continue;
    }
    if ((evening.endsAt ?? evening.startsAt).getTime() >= cutoff) continue;
    if (await stillInLine(pool, row)) {
      const back = await refundPlace(pool, row.eventId, row.userId, row.occurrenceKey, "No seat came free");
      if (back.refunded > 0) returned += 1;
      continue;
    }
    const [claim] = await pool.query<any>(
      "UPDATE event_seat_charges SET status = 'kept', settled_at = NOW() WHERE id = ? AND status = 'held' AND charge_seq = ?",
      [row.id, row.chargeSeq],
    );
    const won = Number((claim as any)?.affectedRows ?? 0) > 0;
    if (!won && (await standsAs(pool, row)) !== "kept") continue;
    // A venture's own gathering keeps its fee in the venture's account, when the village has that dial on (0419).
    const venture = await seatFeeDestination(pool, { eventId: row.eventId, payerUserId: row.userId });
    const r = await postTransfer(pool, {
      from: EVENT_ESCROW,
      to: venture?.accountId ?? TREASURY,
      tokenType: row.tokenType,
      amount: row.amount,
      source: "event_seat_kept",
      sourceRef: row.eventId,
      description: venture ? "Seat fee, gathering held, kept by the venture that ran it" : "Seat fee, gathering held",
      idempotencyKey: keysFor(row).keep,
    });
    if (r.ok && !r.duplicate && won) {
      settled += 1;
      amount += row.amount;
    }
  }
  return { settled, amount, returned, ...(waiting ? { waiting } : {}) };
}

/** One token's share of what the events module is holding, in HUMAN units. */
export interface HeldByToken {
  tokenType: string;
  /** HUMAN units: the minor sum divided by this token's own scale. */
  amount: number;
}

/**
 * Value the events module is holding on members' behalf. `openStateCheck`
 * refuses to switch a module off while this is above zero, which is the rule
 * that stops a village turning the calendar off with everyone's credits inside
 * it.
 *
 * ── WHY THIS GROUPS BY TOKEN ─────────────────────────────────────────────────
 *
 * The stored amounts are MINOR units and every token sets its own scale, so one
 * `SUM(amount)` over the whole table adds numbers that are not the same kind of
 * thing. At `decimals = 0` on every token that was invisible; it stops being
 * invisible the moment two tokens differ, and it was already wrong for a village
 * pricing one gathering in credits and another in voice.
 *
 * `byToken` is the honest figure: one row per token, divided by that token's own
 * scale, so it reads in whole tokens. `amount` is kept for the one caller that
 * prints a single number and now carries the sum of those HUMAN figures, which
 * still adds different tokens together and is legibility rather than a
 * quantity. Print `byToken`.
 */
export async function heldSeatValue(
  pool: Pool,
): Promise<{ count: number; amount: number; byToken: HeldByToken[] }> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT token_type, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total " +
      "FROM event_seat_charges WHERE status = 'held' GROUP BY token_type ORDER BY token_type",
  );
  let count = 0;
  let amount = 0;
  const byToken: HeldByToken[] = [];
  for (const r of rows) {
    const tokenType = String(r.token_type);
    const human = fromLedgerUnits(tokenType, Number(r.total ?? 0));
    count += Number(r.n ?? 0);
    amount += human;
    byToken.push({ tokenType, amount: human });
  }
  return { count, amount, byToken };
}

/**
 * Does the escrow account hold exactly what the open charges say it should,
 * per token? The library proves the same thing about its own escrow, and it is
 * the one check that catches a posting path which skipped the discipline.
 *
 * BOTH SIDES ARE MINOR UNITS, and that is what makes the comparison honest at
 * any scale: `event_seat_charges.amount` is the snapshot of a posted leg and
 * `token_balances.balance` is the ledger's own sum. It is also why the
 * conversion belongs in `seatPriceFor` and nowhere lower. The numbers in the
 * sentences below are therefore minor, the way `checkLedgerInvariants` reports
 * its own, and a drift big enough to matter reads the same at either scale.
 */
export async function seatEscrowDrift(pool: Pool): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT c.token_type, COALESCE(SUM(c.amount), 0) AS expected, COALESCE(b.balance, 0) AS actual " +
      "FROM event_seat_charges c LEFT JOIN token_balances b " +
      "ON b.account_id = ? AND b.token_type = c.token_type " +
      "WHERE c.status = 'held' GROUP BY c.token_type, b.balance",
    [EVENT_ESCROW],
  );
  const problems: string[] = [];
  for (const r of rows) {
    if (Number(r.expected) !== Number(r.actual)) {
      problems.push(
        `seat escrow drift for "${r.token_type}": held charges total ${r.expected}, ${EVENT_ESCROW} holds ${r.actual}`,
      );
    }
  }
  return problems;
}
