/**
 * THE BOOKING CALENDAR'S DOOR, `POST /api/integrations/calendar-bookings` (the lead, 30 Nov 2026: the village's
 * booking calendar offers to post each booking to an address of ours).
 *
 * It proves the delivery came from the calendar, reads it (shared/calendarBooking.ts), and hands it to
 * server/lib/calendarBookings.ts, which matches the proposal and records the booking as a step of its review. The
 * payload and the signature are written down in docs/CALENDAR_BOOKINGS.md.
 *
 * SIGNED, OVER THE BYTES SENT. An HMAC-SHA256 of the exact body under the secret held in the secrets store
 * (`calendar_booking_webhook_secret`: admin-typed under Integrations, sealed, never logged, never read back to a
 * browser), sent as `x-village-signature: sha256=<hex>`, or as Cal.com sends it, bare hex in `x-cal-signature-256`.
 * Registered BEFORE `express.json()`, for the reason the payments and email webhooks are: a parsed and re-serialised
 * body is not the bytes that were signed.
 *
 * NEVER BEHIND A MODULE GATE. A booking is a fact about a proposal; it is recorded whatever the modules say.
 *
 * WHAT IT ANSWERS
 *   429  the in-memory per-IP ceiling, ahead of everything.
 *   503  the village has not set the secret: the calendar retries, which is right for a booking made before it was set.
 *   401  the signature does not prove the calendar sent it. One answer for every way that fails.
 *   400  a signed body that is not a booking.
 *   200  recorded, or already recorded (a redelivery), or matched to no proposal we hold (`matched: false`). The
 *        calendar is told it was heard, so it stops retrying something that will never match. The calendar's own
 *        test (`ref=TEST`) answers `matched: false, test: true` and is noted in the admin audit trail only.
 *   500  the record failed, so the calendar retries.
 */
import crypto from "node:crypto";
import express, { type Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { secretValue } from "../lib/secrets";
import { CALCOM_SIGNATURE_HEADER, SIGNATURE_HEADER, readCalendarDelivery } from "../../shared/calendarBooking";
import { receiveCalendarBooking } from "../lib/calendarBookings";
import { refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "getPool" | "clientIp">;

export const CALENDAR_BOOKINGS_PATH = "/api/integrations/calendar-bookings";

/** Far above one village's bookings; a 429 is retried like any non-2xx, so a burst is delayed and never lost. */
const DELIVERIES_PER_MINUTE = 240;

/** The Integrations card for the secret (server/index.ts lists it with the others). */
export const CALENDAR_BOOKINGS_CARD = {
  key: "calendar_booking_webhook_secret",
  title: "Booking calendar deliveries",
  unlocks: "Each booking, reschedule and cancellation made on the village's booking calendar shows in the applicant's story on the Gate card. A booking for a proposal that is not shortlisted is flagged there. Without it, nothing from the calendar is recorded.",
  getAt: `Your booking calendar's webhook settings: point it at this village's ${CALENDAR_BOOKINGS_PATH} and give it this same secret`,
  placeholder: "a long random string you choose",
} as const;

/** True when `signature` is the HMAC-SHA256 of `body` under `secret`, compared in constant time. Bare hex or `sha256=<hex>`. */
export function signatureMatches(secret: string, body: Buffer, signature: string | undefined | null): boolean {
  const presented = String(signature ?? "").trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(presented)) return false;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(presented, "hex"), Buffer.from(expected, "hex"));
}

export function register(app: Express, deps: Deps): void {
  const { getPool, clientIp } = deps;
  const hits = new Map<string, { n: number; resetAt: number }>();

  app.post(CALENDAR_BOOKINGS_PATH, express.raw({ type: () => true, limit: "128kb" }), async (req, res) => {
    const now = Date.now();
    const who = clientIp(req);
    const slot = hits.get(who);
    if (!slot || slot.resetAt < now) {
      if (hits.size > 5000) hits.clear(); // bounded, never a leak
      hits.set(who, { n: 1, resetAt: now + 60_000 });
    } else if (++slot.n > DELIVERIES_PER_MINUTE) {
      return refuse(res, 429, "calendar.tooManyBookingsOnceRetry", "Too many bookings at once. Retry shortly.");
    }

    const secret = secretValue("calendar_booking_webhook_secret");
    if (!secret) return refuse(res, 503, "calendar.villageNotConnectedItsBooking", "This village has not connected its booking calendar yet.");
    const body = Buffer.isBuffer(req.body) ? req.body : null;
    const signature = req.header(SIGNATURE_HEADER) ?? req.header(CALCOM_SIGNATURE_HEADER);
    if (!body || !signatureMatches(secret, body, signature)) {
      // To the log only, and without the body: these come from anybody who has the address.
      console.warn("[calendar-bookings] a delivery was refused (bad signature)");
      return refuse(res, 401, "common.badSignature", "bad signature");
    }

    let payload: unknown;
    try {
      payload = JSON.parse(body.toString("utf8"));
    } catch {
      return refuse(res, 400, "calendar.deliveryNotJson", "That delivery is not JSON.");
    }
    const delivery = readCalendarDelivery(payload);
    if (!delivery) return refuse(res, 400, "calendar.notBookingRescheduleCancellation", "That is not a booking, a reschedule or a cancellation.");

    try {
      const out = await receiveCalendarBooking({ getPool, now: () => new Date() }, delivery);
      return res.json(out.matched ? { ok: true, matched: true, recorded: out.recorded, flagged: out.flag !== null } : { ok: true, matched: false, ...(out.test ? { test: true } : {}) });
    } catch (err) {
      console.error("[calendar-bookings] a booking could not be recorded, so the calendar will retry it", err);
      return refuse(res, 500, "calendar.bookingCouldNotRecordedRetry", "The booking could not be recorded. Retry it.");
    }
  });
}
