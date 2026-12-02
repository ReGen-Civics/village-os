/** The booking calendar's deliveries, read, and our links filled in (the lead, 30 Nov 2026). PURE. */
import { describe, expect, it } from "vitest";
import { readCalendarDelivery, withBookingPrefill } from "./calendarBooking";

const REF = "op-0123456789abcdef0123";

describe("readCalendarDelivery", () => {
  it("reads our own shape, and refuses one with no booking id or an unknown action", () => {
    expect(readCalendarDelivery({ action: "booked", bookingId: "b1", startsAt: "2026-12-03T15:00:00Z", email: "Ana@Example.test", ref: REF })).toEqual({ action: "booked", bookingId: "b1", startsAt: "2026-12-03T15:00:00.000Z", email: "ana@example.test", ref: REF, test: false });
    expect(readCalendarDelivery({ action: "booked", startsAt: "2026-12-03T15:00:00Z" })).toBeNull();
    expect(readCalendarDelivery({ action: "maybe", bookingId: "b1" })).toBeNull();
  });

  it("reads the village calendar's spelling (event, booking_id, start with its offset), and its TEST ref as a test", () => {
    expect(readCalendarDelivery({ event: "rescheduled", booking_id: "bk-1", start: "2026-12-03T09:00:00-06:00", email: "Ana@Example.test", ref: REF })).toEqual({ action: "rescheduled", bookingId: "bk-1", startsAt: "2026-12-03T15:00:00.000Z", email: "ana@example.test", ref: REF, test: false });
    expect(readCalendarDelivery({ event: "cancelled", booking_id: "bk-1", email: "a@example.test", ref: REF })).toMatchObject({ action: "cancelled", startsAt: null });
    for (const ref of ["TEST", "test", " Test "]) expect(readCalendarDelivery({ event: "booked", booking_id: "bk-t", start: "2026-12-03T09:00:00-06:00", email: "a@example.test", ref })).toMatchObject({ ref: null, test: true });
    // Only TEST is a test: any other ref that is no proposal's reads as no ref, and not a test.
    expect(readCalendarDelivery({ event: "booked", booking_id: "bk-t", ref: "TESTING" })).toMatchObject({ ref: null, test: false });
    expect(readCalendarDelivery({ event: "maybe", booking_id: "bk-t" })).toBeNull();
    expect(readCalendarDelivery({ event: "booked", ref: REF })).toBeNull();
  });

  // THE CALENDAR'S FIRST SIGNED TEST (the lead, 2 Dec 2026): its body arrived JSON-encoded twice, a string holding the
  // object, and was refused. Both are read now, and an event with stray capitals or spaces with them.
  it("reads a body JSON-encoded twice, and an event with stray capitals or spaces", () => {
    const sent = { event: "booked", booking_id: "bk-2", start: "2026-12-03T09:00:00-06:00", email: "a@example.test", ref: "TEST" };
    const want = { action: "booked", bookingId: "bk-2", startsAt: "2026-12-03T15:00:00.000Z", email: "a@example.test", ref: null, test: true };
    // What JSON.parse gives back for a body encoded twice: a string, and then (inside it) the object.
    expect(readCalendarDelivery(JSON.stringify(sent))).toEqual(want);
    // Three times over is one too many: a string still, so no booking.
    expect(readCalendarDelivery(JSON.stringify(JSON.stringify(JSON.stringify(sent))))).toBeNull();
    for (const event of ["Booked", " booked ", "BOOKED\n"]) expect(readCalendarDelivery({ ...sent, event }), event).toEqual(want);
    expect(readCalendarDelivery({ ...sent, event: " Cancelled " })).toMatchObject({ action: "cancelled" });
    expect(readCalendarDelivery({ ...sent, event: "BOOKING_CREATED" })).toBeNull();
    // A string that is no JSON, or JSON that is no object, is no booking.
    for (const body of ["booked", "not json {", "42", "null", JSON.stringify(["booked"])]) expect(readCalendarDelivery(body), body).toBeNull();
  });

  it("reads Cal.com's shape, its three events, and the ref from metadata or a booking question", () => {
    const base = { payload: { uid: "u1", startTime: "2026-12-03T15:00:00Z", attendees: [{ email: "ana@example.test", name: "Ana" }], metadata: { ref: REF } } };
    expect(readCalendarDelivery({ triggerEvent: "BOOKING_CREATED", ...base })).toMatchObject({ action: "booked", bookingId: "u1", ref: REF, email: "ana@example.test" });
    expect(readCalendarDelivery({ triggerEvent: "BOOKING_RESCHEDULED", ...base })?.action).toBe("rescheduled");
    expect(readCalendarDelivery({ triggerEvent: "BOOKING_CANCELLED", ...base })?.action).toBe("cancelled");
    expect(readCalendarDelivery({ triggerEvent: "BOOKING_CREATED", payload: { uid: "u2", responses: { ref: { value: REF }, email: { value: "ana@example.test" } } } })).toMatchObject({ ref: REF, email: "ana@example.test" });
    expect(readCalendarDelivery({ triggerEvent: "MEETING_ENDED", ...base })).toBeNull();
  });

  it("reads Calendly's shape: a cancel that reschedules is a reschedule, and the ref rides in utm_content", () => {
    const p = { uri: "https://cal.example/inv/1", email: "ana@example.test", scheduled_event: { start_time: "2026-12-03T15:00:00Z" }, tracking: { utm_content: REF } };
    expect(readCalendarDelivery({ event: "invitee.created", payload: p })).toMatchObject({ action: "booked", ref: REF });
    expect(readCalendarDelivery({ event: "invitee.canceled", payload: { ...p, rescheduled: true } })?.action).toBe("rescheduled");
    expect(readCalendarDelivery({ event: "invitee.canceled", payload: p })?.action).toBe("cancelled");
  });

  it("keeps no ref that is not a proposal's id, and no address without an @", () => {
    const d = readCalendarDelivery({ action: "booked", bookingId: "b1", ref: "'; DROP TABLE x", email: "nobody" });
    expect(d).toMatchObject({ ref: null, email: null });
    expect(readCalendarDelivery(null)).toBeNull();
    expect(readCalendarDelivery([1, 2])).toBeNull();
  });
});

describe("withBookingPrefill", () => {
  it("adds name, email and the ref three ways, replacing any of the same name", () => {
    const out = new URL(withBookingPrefill("https://cal.example/ops?name=old", { name: "Ana Lee", email: "ana@example.test", ref: REF }));
    expect(out.searchParams.getAll("name")).toEqual(["Ana Lee"]);
    expect(out.searchParams.get("email")).toBe("ana@example.test");
    expect(out.searchParams.get("ref")).toBe(REF);
    expect(out.searchParams.get("metadata[ref]")).toBe(REF);
    expect(out.searchParams.get("utm_content")).toBe(REF);
  });

  it("leaves a WhatsApp link, a non-https link and a bad ref alone", () => {
    expect(withBookingPrefill("https://wa.me/5551234", { name: "Ana", email: "a@example.test", ref: REF })).toBe("https://wa.me/5551234");
    expect(withBookingPrefill("http://cal.example/ops", { name: "Ana" })).toBe("http://cal.example/ops");
    expect(new URL(withBookingPrefill("https://cal.example/ops", { ref: "sa-123" })).searchParams.has("ref")).toBe(false);
  });
});
