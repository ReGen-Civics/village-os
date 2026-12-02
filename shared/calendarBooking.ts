/**
 * THE VILLAGE'S BOOKING CALENDAR, TALKING BACK (the lead, 30 Nov 2026). The calendar the operations role runs offers to
 * post each booking to an address of ours; the door is `POST /api/integrations/calendar-bookings`
 * (server/routes/calendarBookings.ts), and what it does with a booking is server/lib/calendarBookings.ts.
 *
 * This file is the PURE part, read by both: what a delivery says (`readCalendarDelivery`), how our booking links carry
 * the applicant's name, address and proposal so the calendar's form fills itself in (`withBookingPrefill`), and the
 * signature's format. The payload we expect is written down in docs/CALENDAR_BOOKINGS.md.
 *
 * Three shapes are read, because the village's calendar may be any of them: our own generic shape (the one the doc
 * names), Cal.com's (`triggerEvent` and `payload`), and Calendly's (`event` and `payload` with `scheduled_event`).
 * Nothing here trusts the delivery: the server checks the signature first, then matches the proposal by its ref AND
 * its address, and a booking that does not match is recorded and flagged, never silently taken.
 *
 * No clock, no pool, no Node builtins.
 */

export const CALENDAR_ACTIONS = ["booked", "rescheduled", "cancelled"] as const;
export type CalendarAction = (typeof CALENDAR_ACTIONS)[number];

/** A delivery, read. Every field the calendar may leave out is null. */
export interface CalendarDelivery {
  action: CalendarAction;
  /** The calendar's own id for the booking, stable across a reschedule where the calendar keeps one. */
  bookingId: string;
  /** When the call is, as the calendar says it (ISO). Null on a cancellation that does not say. */
  startsAt: string | null;
  /** The address the person booked with. */
  email: string | null;
  /** The proposal's ref, as our link carried it (`op-…`). */
  ref: string | null;
  /**
   * The calendar's own test (`ref=TEST`, any case): a delivery its builder sends to prove the connection. It is never
   * matched to a proposal, never stamped on a story and never mailed: the village notes it in the admin audit trail
   * and answers `test: true` (server/lib/calendarBookings.ts).
   */
  test: boolean;
}

/** The ref a calendar's builder sends to test the connection (`ref=TEST`). */
export const TEST_REF = "TEST";

/** The header our signature rides in: `sha256=<hex>` of an HMAC-SHA256 over the exact bytes sent. */
export const SIGNATURE_HEADER = "x-village-signature";
/** Cal.com's own header: the same HMAC-SHA256 over the same bytes, as bare hex. */
export const CALCOM_SIGNATURE_HEADER = "x-cal-signature-256";

/** The longest id, address or ref we keep from a delivery; anything longer is cut, never stored whole. */
const FIELD_MAX = 200;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, FIELD_MAX) : null);
/** A form answer that may be a value or `{ value }` (Cal.com's `responses`). */
const answer = (v: unknown): string | null => str(v) ?? (isObj(v) ? str(v.value) : null);
const iso = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
};
/** Only a ref shaped like an open proposal's id is kept: anything else reads as no ref. */
const refOf = (v: unknown): string | null => {
  const s = answer(v);
  return s && /^op-[0-9a-f]{20}$/.test(s) ? s : null;
};
/** Whether a ref says this is the calendar's own test (`TEST`, any case). */
const isTestRef = (v: unknown): boolean => answer(v)?.toUpperCase() === TEST_REF;
const emailOf = (v: unknown): string | null => {
  const s = answer(v);
  return s && s.includes("@") ? s.toLowerCase() : null;
};

/**
 * A body JSON-encoded twice: the parsed body is a JSON string that holds the object (the lead, 2 Dec 2026: the village
 * calendar's first signed test parsed to a string and was refused). Unwrapped at most twice, so a string is never
 * read without end; anything that is not JSON inside stays the string it was, and reads as no booking. PURE.
 */
function unwrapped(v: unknown): unknown {
  let out = v;
  for (let i = 0; i < 2 && typeof out === "string"; i++) {
    try {
      out = JSON.parse(out);
    } catch {
      return out;
    }
  }
  return out;
}

/** An action as the calendar wrote it, with stray capitals or spaces forgiven ("Booked ", "CANCELLED"). */
const actionOf = (v: unknown): CalendarAction | null => {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return (CALENDAR_ACTIONS as readonly string[]).includes(s) ? (s as CalendarAction) : null;
};

/** What a delivery says, or null when it is none of the three shapes. PURE. */
export function readCalendarDelivery(body: unknown): CalendarDelivery | null {
  const raw = unwrapped(body);
  if (!isObj(raw)) return null;

  // Our own generic shape (docs/CALENDAR_BOOKINGS.md), in either spelling: `action`, `bookingId`, `startsAt`, or the
  // one the village's own calendar sends (its builder, 1 Dec 2026): `event`, `booking_id`, `start`.
  const action = actionOf(raw.action) ?? actionOf(raw.event);
  if (action) {
    const bookingId = str(raw.bookingId) ?? str(raw.booking_id);
    if (!bookingId) return null;
    return { action, bookingId, startsAt: iso(raw.startsAt) ?? iso(raw.start), email: emailOf(raw.email), ref: refOf(raw.ref), test: isTestRef(raw.ref) };
  }

  // Cal.com: { triggerEvent, payload: { uid, startTime, attendees: [{ email }], metadata: { ref }, responses } }.
  if (typeof raw.triggerEvent === "string" && isObj(raw.payload)) {
    const map: Record<string, CalendarAction> = { BOOKING_CREATED: "booked", BOOKING_RESCHEDULED: "rescheduled", BOOKING_CANCELLED: "cancelled" };
    const action = map[raw.triggerEvent];
    const p = raw.payload;
    const bookingId = str(p.uid) ?? str(p.bookingId);
    if (!action || !bookingId) return null;
    const responses = isObj(p.responses) ? p.responses : {};
    const metadata = isObj(p.metadata) ? p.metadata : {};
    const attendee = Array.isArray(p.attendees) && isObj(p.attendees[0]) ? p.attendees[0] : {};
    return { action, bookingId, startsAt: iso(p.startTime), email: emailOf(attendee.email) ?? emailOf(responses.email), ref: refOf(metadata.ref) ?? refOf(responses.ref), test: isTestRef(metadata.ref) || isTestRef(responses.ref) };
  }

  // Calendly: { event: "invitee.created" | "invitee.canceled", payload: { email, uri, scheduled_event, tracking, rescheduled } }.
  if (typeof raw.event === "string" && isObj(raw.payload)) {
    const p = raw.payload;
    const created = raw.event === "invitee.created";
    const canceled = raw.event === "invitee.canceled";
    if (!created && !canceled) return null;
    const bookingId = str(p.uri) ?? str(p.uuid);
    if (!bookingId) return null;
    const scheduled = isObj(p.scheduled_event) ? p.scheduled_event : {};
    const tracking = isObj(p.tracking) ? p.tracking : {};
    // A reschedule cancels the old invitee (rescheduled: true) and creates a new one; the new one is the booking.
    const action: CalendarAction = canceled ? (p.rescheduled === true ? "rescheduled" : "cancelled") : "booked";
    return { action, bookingId, startsAt: iso(scheduled.start_time), email: emailOf(p.email), ref: refOf(tracking.utm_content) ?? refOf(p.ref), test: isTestRef(tracking.utm_content) || isTestRef(p.ref) };
  }

  return null;
}

const WHATSAPP_HOSTS = new Set(["wa.me", "api.whatsapp.com", "whatsapp.com", "www.whatsapp.com", "chat.whatsapp.com"]);

/**
 * OUR BOOKING LINK, FILLED IN FOR THE PERSON IT IS SENT TO (the lead, 30 Nov 2026): `?name=&email=&ref=`, so the
 * calendar's form fills itself in and its delivery names the proposal. `ref` rides twice more, as `metadata[ref]`
 * (where Cal.com keeps it for its delivery) and `utm_content` (where Calendly keeps it), so whichever calendar the
 * village runs hands it back. An existing value of the same name in the link is replaced, never doubled. A WhatsApp
 * link, or anything that is not an https address, is left exactly as it is. PURE.
 */
export function withBookingPrefill(url: string, who: { name?: string | null; email?: string | null; ref?: string | null }): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.protocol !== "https:" || WHATSAPP_HOSTS.has(u.hostname.toLowerCase())) return url;
  const name = who.name?.trim();
  const email = who.email?.trim();
  const ref = who.ref && /^op-[0-9a-f]{20}$/.test(who.ref) ? who.ref : null;
  if (name) u.searchParams.set("name", name);
  if (email) u.searchParams.set("email", email);
  if (ref) {
    u.searchParams.set("ref", ref);
    u.searchParams.set("metadata[ref]", ref);
    u.searchParams.set("utm_content", ref);
  }
  return u.toString();
}

/** Why a booking from the calendar was flagged on the card, never silently taken. */
export const CALENDAR_FLAGS = ["not_shortlisted", "email_mismatch", "no_conversation", "decided"] as const;
export type CalendarFlag = (typeof CALENDAR_FLAGS)[number];
