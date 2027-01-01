// @vitest-environment jsdom
/**
 * The calendar page's answer carries the price printed beside the button, and a refused answer reads the calendar again, so the next
 * press is for what the page shows.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: (id: string) => ({ id }), useModules: () => ({ modules: [{ id: "events" }], loaded: true, failed: false }) }));
vi.mock("@/components/calendar/CalendarFeedCard", () => ({ default: () => null }));
vi.mock("@/components/calendar/CalendarNotes", () => ({ default: () => null, notesUnderMoon: () => false, usePhoneWidth: () => false }));
vi.mock("@/components/comms/GatheringEmailSettings", () => ({ default: () => null }));
vi.mock("@/components/comms/GuestRsvpForm", () => ({ default: () => null }));

import Events from "./Events";

let seat: { seatPrice: number; seatToken: string | null; seatTokenName: string | null };
let sent: unknown[];
const CHANGED = "The price changed, so nothing was taken. Read it as it is now, or open this page again to see it, then answer.";

const gathering = () => ({
  id: "ev-1", title: "Long supper", description: null, startsAt: "2099-01-08T19:00:00.000Z", endsAt: null, locationText: null, structureKeys: [], visitTypeId: null,
  capacity: null, goingCount: 1, spotsLeft: null, status: "scheduled", attendanceMode: "offline", onlineUrl: null, kind: "gathering", layer: "village", allDay: false,
  recurrence: null, link: null, colour: null, occurrenceKey: "", myRsvp: null, daysUntil: 3, isExample: false, timePoll: null, sourceModule: null, sourceId: null, ...seat,
});
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  window.localStorage.setItem("calendar.tab", "list");
  seat = { seatPrice: 12, seatToken: "credits", seatTokenName: "Seeds" };
  sent = [];
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && String(url) === "/api/events/ev-1/rsvp") {
      const body = JSON.parse(String(init.body));
      sent.push(body);
      return body.seatPrice === seat.seatPrice ? reply({ success: true, charged: seat.seatPrice, tokenName: seat.seatTokenName }) : reply({ error: CHANGED, reason: "price_changed" }, 409);
    }
    if (String(url).startsWith("/api/events")) {
      return reply({ events: [gathering()], rsvpEnabled: true, timezone: "UTC", window: { from: "", to: "" }, lunar: null, anchor: { type: "winter-solstice" }, hemisphere: "north", monthNames: [], moonOneCycle: null });
    }
    return reply({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

it("sends the price it shows, and after a refusal shows the new one and sends that", async () => {
  render(<Events />);
  const coming = await screen.findByRole("button", { name: "I'm coming" });
  expect(screen.getByText("12 Seeds")).toBeTruthy();
  seat = { ...seat, seatPrice: 20 };
  fireEvent.click(coming);
  expect(await screen.findByText("20 Seeds")).toBeTruthy();
  expect(screen.getByText(CHANGED)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "I'm coming" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent).toEqual([
    { status: "going", seatPrice: 12, seatToken: "credits" },
    { status: "going", seatPrice: 20, seatToken: "credits" },
  ]);
  expect(await screen.findByText("20 Seeds held for your place.")).toBeTruthy();
});

it("a free gathering's answer says its price is none", async () => {
  seat = { seatPrice: 0, seatToken: null, seatTokenName: null };
  render(<Events />);
  fireEvent.click(await screen.findByRole("button", { name: "I'm coming" }));
  await waitFor(() => expect(sent).toEqual([{ status: "going", seatPrice: 0, seatToken: null }]));
});
