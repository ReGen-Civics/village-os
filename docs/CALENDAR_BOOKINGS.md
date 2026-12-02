# The booking calendar's deliveries

The village's booking calendar, which the operations role runs, posts each booking, reschedule and cancellation to the
village. The village records it as a step of the proposal's review, so it shows in the applicant's story on the Gate
card. This page is the contract: what we send in the booking link, and what we expect back.

Code: `shared/calendarBooking.ts` (reading a delivery, filling in a link), `server/lib/calendarBookings.ts` (what a
delivery does), `server/routes/calendarBookings.ts` (the door).

## The address

`POST /api/integrations/calendar-bookings` on the village's own site. It is never behind a module, and it takes the
body as raw bytes, so the signature is checked over exactly what the calendar sent.

## The secret and the signature

1. A person in the operations role chooses a long random secret.
2. An admin types it under Admin, Integrations, "Booking calendar deliveries" (`calendar_booking_webhook_secret`).
   It is sealed at rest and never shown again, only its last four characters.
3. The calendar's webhook is given the same secret.

Every delivery carries an HMAC-SHA256 of the raw request body under that secret, as lowercase hex, in either header:

- `x-village-signature: sha256=<hex>` (our own form), or
- `x-cal-signature-256: <hex>` (the form Cal.com sends).

A delivery with no signature, or a wrong one, is answered 401 and recorded nowhere.

## What our booking link carries

A link reaches an applicant only after a person's yes (a shortlist; on the review-first track, the invitation). Every
such link gains:

| Parameter | Value | Why |
|---|---|---|
| `name` | the applicant's name as they gave it | the calendar's form fills itself in |
| `email` | the address they applied with | the same, and the check below |
| `ref` | the proposal's id, `op-` and 20 hex characters | which proposal the booking is for |
| `metadata[ref]` | the same id | where Cal.com keeps it for its delivery |
| `utm_content` | the same id | where Calendly keeps it for its delivery |

A WhatsApp link is left as it is.

## What a delivery must say

The village reads three shapes. The first is ours; the other two are the calendars' own.

### Our own shape

```json
{
  "action": "booked",
  "bookingId": "the calendar's own id for this booking",
  "startsAt": "2026-12-03T15:00:00Z",
  "email": "the address the person booked with",
  "ref": "op-0123456789abcdef0123"
}
```

- `action`: `booked`, `rescheduled` or `cancelled`. Required.
- `bookingId`: the calendar's id for the booking. Required.
- `startsAt`: when the call is, ISO 8601 with its zone. Required for `booked` and `rescheduled`.
- `email`: the address the booking was made with. Required.
- `ref`: the proposal's id, as our link carried it. Required.

The same shape is read in the spelling the village's own calendar sends: `event` for `action`, `booking_id` for
`bookingId` and `start` for `startsAt`, as in:

```json
{
  "event": "rescheduled",
  "booking_id": "the same id across a move",
  "start": "2026-12-03T09:00:00-06:00",
  "email": "the address the person booked with",
  "ref": "op-0123456789abcdef0123"
}
```

A body that arrives JSON-encoded twice (a JSON string holding the object) is read as the object, and the event is read
with stray capitals or spaces forgiven (`"Booked "`). The signature is still checked over the exact bytes sent.

A time with an offset is read as the moment it names and kept in UTC. A cancellation may leave out its time: it then
takes off the time this same booking (by its id) last set.

### Testing the connection

A delivery whose `ref` is `TEST` (any case), signed like any other, is the calendar's own test. It is answered
`{ "ok": true, "matched": false, "test": true }` and noted in the admin record (`GET /api/admin/audit`, admins only) as
"Booking calendar test delivery", with its action, the calendar's id and the time. It is never matched to a
proposal, never shown on anybody's story, and never sends an email. The address it carried is not kept.

### Cal.com

`triggerEvent` is `BOOKING_CREATED`, `BOOKING_RESCHEDULED` or `BOOKING_CANCELLED`; from `payload`, the village reads
`uid`, `startTime`, the first attendee's `email`, and the ref from `metadata.ref` (or a booking question named `ref`).

### Calendly

`event` is `invitee.created` or `invitee.canceled` (a cancel with `rescheduled: true` is a reschedule); from `payload`,
the village reads `uri`, `email`, `scheduled_event.start_time`, and the ref from `tracking.utm_content`.

## What the village does with it

- The proposal is found by `ref`, and the address must be the proposal's own. Both, never one.
- A clean booking is recorded as the review's `booked` step and sets the open conversation's time, which stops the
  reminder to book. A cancellation is an `unbooked` step and takes that time off.
- **Never silently taken.** A booking for a proposal that is not shortlisted, booked with another address, with no
  conversation open, or for a proposal already decided is still recorded, flagged, on the Gate card and in its story.
  It sets nothing, and the team decides.
- The same delivery sent twice is recorded once.
- A delivery whose `ref` names no proposal the village holds is answered 200 with `matched: false` and kept nowhere.
- Only ids, the time and a flag are kept. The name and the address are compared and never stored.

## What it answers

| Status | When |
|---|---|
| 200 | recorded, already recorded, or matched to no proposal (`matched: false`) |
| 400 | a signed body that is not one of the three shapes |
| 401 | the signature does not prove the calendar sent it |
| 429 | too many deliveries from one address in a minute; the calendar retries |
| 500 | the record failed; the calendar retries |
| 503 | the secret is not set yet; the calendar retries |
