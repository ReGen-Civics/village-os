// @vitest-environment jsdom
/**
 * "Join the line" on a full gathering sends the price the card prints beside it, and a refused press says why and reads the card again.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";

vi.mock("@/modules/ModuleProvider", () => ({ useModuleOn: () => true }));
vi.mock("@/lib/gameApi", async (original) => ({ ...(await original<typeof import("@/lib/gameApi")>()), authToken: () => "a-session" }));

import CommunityCalendarCard from "./CommunityCalendarCard";

const CHANGED = "The price changed.";
let seat: { seatPrice: number; seatToken: string | null; seatTokenName: string | null };
let sent: unknown[];
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  seat = { seatPrice: 12, seatToken: "credits", seatTokenName: "Seeds" };
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/events/ev-1/waitlist") {
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      return body.seatPrice === seat.seatPrice ? reply({ position: 1, charged: 0 }) : reply({ error: CHANGED, reason: "price_changed" }, 409);
    }
    if (url === "/api/events") {
      return reply({ events: [{ id: "ev-1", title: "Long supper", kind: "gathering", status: "scheduled", daysUntil: 3, startsAt: "2099-01-08T19:00:00.000Z", occurrenceKey: "", capacity: 1, goingCount: 1, spotsLeft: 0, myRsvp: null, ...seat }] });
    }
    return reply({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("sends the price it prints, and after a refusal prints the new one and sends that", async () => {
  render(<CommunityCalendarCard signedIn />);
  fireEvent.click(screen.getByRole("button", { expanded: false }));
  const join = await screen.findByRole("button", { name: "Join the line" });
  expect(screen.getByText("12 Seeds")).toBeTruthy();
  seat = { ...seat, seatPrice: 20 };
  fireEvent.click(join);
  expect(await screen.findByText("20 Seeds")).toBeTruthy();
  expect(screen.getByText(CHANGED)).toBeTruthy();
  await waitFor(() => expect((screen.getByRole("button", { name: "Join the line" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Join the line" }));
  await waitFor(() => expect(sent).toEqual([{ seatPrice: 12, seatToken: "credits" }, { seatPrice: 20, seatToken: "credits" }]));
});
