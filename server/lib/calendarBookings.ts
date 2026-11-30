/**
 * WHAT A BOOKING FROM THE VILLAGE'S CALENDAR DOES (the lead, 30 Nov 2026). The door is
 * server/routes/calendarBookings.ts, which has already proved the delivery came from the calendar; the payload is
 * read by shared/calendarBooking.ts.
 *
 * A booking is matched to a proposal by the `ref` our booking link carried, and the address it was booked with must be
 * the proposal's own: both, never one. Then it is recorded as the review's own `booked` step (or `unbooked` for a
 * cancellation), so the applicant's story on the Gate card shows it beside every other step. The step's subject is a
 * hash of the delivery, so the calendar sending the same booking twice records it once (the unique key on the steps).
 *
 * NEVER SILENTLY TAKEN. A booking for a proposal that is not shortlisted (`mayBookOf`), booked with another address,
 * with no conversation open, or for a decided proposal is still recorded, with its flag, so the card says so and the
 * team decides; it does not set the conversation's time and stops no reminder. A delivery that names no proposal we
 * hold is answered and kept nowhere: there is nothing to attach it to, and it carries a stranger's address.
 *
 * Only ids, times and a flag are kept: never the person's name or address.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import type { CalendarDelivery, CalendarFlag } from "../../shared/calendarBooking";
import { mayBookOf } from "../../shared/applicantOnboarding";
import * as review from "../repos/applicationReview";
import { readOpenProposal } from "../repos/openProposals";

export type CalendarOutcome =
  | { matched: false }
  | { matched: true; ref: string; recorded: boolean; flag: CalendarFlag | null };

/** The step's subject: `c:` and a hash of what makes this delivery this delivery, under the column's 32 characters. */
export function deliverySubject(d: CalendarDelivery): string {
  return `c:${crypto.createHash("sha256").update(`${d.action}|${d.bookingId}|${d.startsAt ?? ""}`).digest("hex").slice(0, 24)}`;
}

export async function receiveCalendarBooking(deps: { getPool(): Pool; now(): Date }, d: CalendarDelivery): Promise<CalendarOutcome> {
  const pool = deps.getPool();
  if (!d.ref) return { matched: false };
  const p = await readOpenProposal(pool, d.ref);
  if (!p) return { matched: false };
  const steps = await review.stepsOf(pool, d.ref);
  const open = (await review.interviewsOf(pool, d.ref)).find((i) => i.state === "open");
  const sameAddress = !!d.email && !!p.email && d.email === p.email.trim().toLowerCase();
  const flag: CalendarFlag | null = !sameAddress
    ? "email_mismatch"
    : steps.some((s) => s.kind === "decided")
      ? "decided"
      : !mayBookOf(steps)
        ? "not_shortlisted"
        : !open
          ? "no_conversation"
          : null;
  const subject = deliverySubject(d);
  const at = d.startsAt ? new Date(d.startsAt) : null;
  const detail = { position: open?.position ?? null, at: d.startsAt, by: "applicant", via: "calendar", action: d.action, ...(flag ? { flag } : {}) };
  const recorded = await review.stampStep(pool, { ref: d.ref, kind: d.action === "cancelled" ? "unbooked" : "booked", subject, at: deps.now(), actorUserId: null, detail });
  // Only a clean booking moves the conversation's time (which stops the reminder to book); a flagged one waits for a person.
  if (recorded && !flag && open && at) {
    if (d.action === "cancelled") await review.clearBooked(pool, open.id, at);
    else await review.markBooked(pool, open.id, at);
  }
  return { matched: true, ref: d.ref, recorded, flag };
}
