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
import { recordEvent } from "./events";

export type CalendarOutcome =
  | { matched: false; test?: true }
  | { matched: true; ref: string; recorded: boolean; flag: CalendarFlag | null };

/** The step's subject: `c:` and a hash of what makes this delivery this delivery, under the column's 32 characters. */
export function deliverySubject(d: CalendarDelivery): string {
  return `c:${crypto.createHash("sha256").update(`${d.action}|${d.bookingId}|${d.startsAt ?? ""}`).digest("hex").slice(0, 24)}`;
}

export async function receiveCalendarBooking(deps: { getPool(): Pool; now(): Date }, d: CalendarDelivery): Promise<CalendarOutcome> {
  const pool = deps.getPool();
  // THE CALENDAR'S OWN TEST (`ref=TEST`): one line in the admin audit trail, so the team can read that the connection
  // works. Never matched to a proposal, never on anybody's story, never an email. The line keeps the action, the
  // calendar's id and the time it was told; never the address it carried.
  if (d.test) {
    await recordEvent(pool, {
      kind: "audit",
      text: `Booking calendar test delivery: ${d.action}, booking ${d.bookingId.slice(0, 80)}${d.startsAt ? `, for ${d.startsAt}` : ""}. Nothing was recorded on any proposal.`,
      actorUserId: null,
      actorKind: "system",
      entityType: "calendar_booking_test",
      entityRef: d.bookingId.slice(0, 64),
      audience: "admin",
    });
    return { matched: false, test: true };
  }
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
  // The calendar's own id rides on the step (an id, never a name or an address), so a cancellation that does not say
  // its time can still be matched to the booking it cancels (below).
  const detail = { position: open?.position ?? null, at: d.startsAt, by: "applicant", via: "calendar", action: d.action, bookingId: d.bookingId, ...(flag ? { flag } : {}) };
  // A CANCELLATION WITH NO TIME (the village's own calendar sends none, 1 Dec 2026): it cancels the time this same
  // booking last set, read off its latest clean step. Taken off only while the conversation still holds that time.
  const lastAt = (): Date | null => {
    const mine = steps
      .map((s) => ({ kind: s.kind, det: (s.detail ?? {}) as Record<string, unknown> }))
      .filter(({ kind, det }) => kind === "booked" && det.via === "calendar" && det.bookingId === d.bookingId && !det.flag && typeof det.at === "string");
    const last = mine[mine.length - 1];
    return last ? new Date(last.det.at as string) : null;
  };
  const recorded = await review.stampStep(pool, { ref: d.ref, kind: d.action === "cancelled" ? "unbooked" : "booked", subject, at: deps.now(), actorUserId: null, detail });
  // Only a clean booking moves the conversation's time (which stops the reminder to book); a flagged one waits for a person.
  if (recorded && !flag && open) {
    if (d.action === "cancelled") {
      const was = at ?? lastAt();
      if (was) await review.clearBooked(pool, open.id, was);
    } else if (at) await review.markBooked(pool, open.id, at);
  }
  return { matched: true, ref: d.ref, recorded, flag };
}
