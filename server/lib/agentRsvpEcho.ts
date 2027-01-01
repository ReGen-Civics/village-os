/**
 * THE PRICE IN AN AGENT'S RSVP ECHO, and the yes that is bound to it.
 *
 * An agent answers a gathering for its member in two calls (`POST /api/agent/v1/events/:id/rsvp`, server/index.ts). The first answers
 * with an echo of what will be written and a confirm token; the second sends the echo back with the token and writes. On a gathering with
 * a seat price (0092) that write takes the village's own credits, so the echo names them: the amount and the token as data, under the
 * names the calendar read gives them (`seatPrice`, `seatToken`, `seatTokenName`), and the sentence to say aloud (`priceSentence`, from
 * the one function every surface uses, shared/seatPriceWords.ts).
 *
 * THE PRICE IS THE ONE `rsvp()` WOULD TAKE, for this member, this answer and this evening. It follows `rsvp()` (server/lib/gatherings.ts)
 * and `chargeForPlace` (server/lib/eventSeats.ts), and agentRsvpEcho.db.test.ts holds the echo against what really leaves the balance:
 *
 *   - only `going` takes a fee; `maybe` and `declined` take nothing;
 *   - somebody already going to this evening takes no second place, whatever the gathering has come to cost since;
 *   - a place in the queue is paid for when it is taken, so somebody holding one pays nothing more when it becomes a place in the room;
 *   - a price whose token is out of the registry is charged to nobody (`seatPriceFor`).
 *
 * The platform has no discount of a member's own, so the gathering's price is the whole of it. When nothing would be taken, nothing is
 * added, and the echo of a free gathering is the same bytes it always was.
 *
 * A gathering that is full still names its price. The yes is then refused as `full` and takes nothing; if a place opens before the yes,
 * that yes takes the fee the member was told.
 */
import type { Pool } from "mysql2/promise";
import type { MailLanguage } from "../../shared/mailLanguage";
import { seatPriceSentence } from "../../shared/seatPriceWords";
import { rsvpStatusOf } from "../repos/commsEventFacts";
import { type ConfirmCheck, type createConfirmSpendBook, verifyConfirmToken } from "./agentTokens";
import { getCalendarRow } from "./calendar";
import { fromLedgerUnits } from "./economy";
import { seatChargeFor, seatPriceFor } from "./eventSeats";
import { tokenDef } from "./ledger";

/** What the echo carries when the answer would take a fee. */
export interface EchoedSeatPrice {
  /** Whole units of the token, the number the host set. */
  seatPrice: number;
  seatToken: string;
  /** The village's own word for the token. */
  seatTokenName: string;
  /** "The price is 12 credits.", in the member's language. */
  priceSentence: string;
}

export interface RsvpEcho extends Partial<EchoedSeatPrice> {
  eventId: string;
  title: string;
  startsAt: string;
  status: string;
  idempotencyKey: string | null;
  occurrenceKey: string | null;
}

/** The price this answer would take from this member now, or undefined when it would take nothing. Reads only. */
export async function seatPriceInEcho(
  pool: Pool,
  answer: { eventId: string; userId: string; status: string; occurrenceKey: string | null; lang: MailLanguage },
): Promise<EchoedSeatPrice | undefined> {
  const { eventId, userId } = answer;
  if (answer.status !== "going") return undefined;
  const price = await seatPriceFor(pool, eventId);
  if (!price) return undefined;
  // Which evening, by `rsvp()`'s own rule: the key names one on a recurring gathering and is ignored on a one-off.
  const recurring = Boolean((await getCalendarRow(pool, eventId))?.recurrence);
  const evening = recurring && /^\d{4}-\d{2}-\d{2}$/.test(answer.occurrenceKey ?? "") ? String(answer.occurrenceKey) : "";
  if ((await rsvpStatusOf(pool, eventId, evening, userId)) === "going") return undefined;
  if ((await seatChargeFor(pool, eventId, userId, evening))?.status === "held") return undefined;
  const seatPrice = fromLedgerUnits(price.tokenType, price.amount);
  const seatTokenName = tokenDef(price.tokenType)?.name ?? price.tokenType;
  return { seatPrice, seatToken: price.tokenType, seatTokenName, priceSentence: seatPriceSentence(answer.lang, seatPrice, seatTokenName) };
}

/** The price as it is compared: the amount and the token. A token renamed in between is the same price. */
const priceKey = (e: Partial<EchoedSeatPrice>): string => `${Number(e.seatPrice ?? 0)} ${String(e.seatToken ?? "")}`;

/**
 * Whether the second call's yes stands. `echo` is the echo THIS request would write, read a moment ago; `body` is what the client sent.
 *
 * In order: the token (the holder, the action, ten minutes, the hash of the echo sent back); that the echo sent back is this request's
 * own, or a token minted for one gathering could be replayed against a body naming another; that the token was not used before; and that
 * the answer still takes what the member was told. A wrong echo or another holder's attempt never uses up the member's yes. A price that
 * moved does: that yes was for another price, and the member is asked again. A token used already says so, whatever the price is now.
 */
export function rsvpYesStands(secret: string, book: ReturnType<typeof createConfirmSpendBook>, userId: string, echo: RsvpEcho, body: any): ConfirmCheck {
  const check = verifyConfirmToken(secret, body?.confirmToken, { action: "rsvp", userId, echo: body?.echo });
  if (!check.ok) return check;
  const sentBack = body?.echo ?? {};
  if (
    sentBack.eventId !== echo.eventId || sentBack.status !== echo.status
    || (sentBack.idempotencyKey ?? null) !== echo.idempotencyKey || (sentBack.occurrenceKey ?? null) !== echo.occurrenceKey
  ) {
    return { ok: false, reason: "echo_mismatch" };
  }
  if (!book.spend(String(body.confirmToken))) return { ok: false, reason: "spent" };
  return priceKey(sentBack) === priceKey(echo) ? { ok: true } : { ok: false, reason: "price_changed" };
}
