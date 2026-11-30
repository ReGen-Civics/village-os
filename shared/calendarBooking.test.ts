/** The booking calendar's deliveries, read, and our links filled in (the lead, 30 Nov 2026). PURE. */
import { describe, expect, it } from "vitest";
import { readCalendarDelivery, withBookingPrefill } from "./calendarBooking";

const REF = "op-0123456789abcdef0123";

describe("readCalendarDelivery", () => {
  it("reads our own shape, and refuses one with no booking id or an unknown action", () => {
    expect(readCalendarDelivery({ action: "booked", bookingId: "b1", startsAt: "2026-12-03T15:00:00Z", email: "Ana@Example.test", ref: REF })).toEqual({ action: "booked", bookingId: "b1", startsAt: "2026-12-03T15:00:00.000Z", email: "ana@example.test", ref: REF });
    expect(readCalendarDelivery({ action: "booked", startsAt: "2026-12-03T15:00:00Z" })).toBeNull();
    expect(readCalendarDelivery({ action: "maybe", bookingId: "b1" })).toBeNull();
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
