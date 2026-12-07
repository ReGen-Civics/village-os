// @vitest-environment jsdom
/**
 * THE ADD FORM WAITS BEHIND ITS NAME (admin phone pass, 7 Dec 2026): fifteen fields stood open above the calendar.
 * It starts shut, opens by itself to edit a gathering, and its choices read in words, never their stored values.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import EventsAdminPanel from "./EventsAdminPanel";

const GATHERING = {
  id: "g1", occurrenceKey: null, title: "Harvest work party", description: "", startsAt: "2026-12-20T15:00:00Z", endsAt: null,
  locationText: "", structureKeys: [], capacity: null, status: "draft", attendanceMode: "offline", onlineUrl: null,
  kind: "gathering", layer: "village", allDay: false, recurrence: null, link: null, seatPrice: 0, seatToken: null, timePoll: null,
};

function serve() {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const body = String(url) === "/api/admin/events" ? { events: [GATHERING], timezone: "" } : {};
    return { ok: true, status: 200, json: async () => body } as Response;
  }));
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the add-a-gathering form", () => {
  it("starts shut, with its choices in words", async () => {
    serve();
    const { container } = render(<EventsAdminPanel password="pw" />);
    await screen.findByText("Harvest work party");
    const form = container.querySelector("[data-events-form]") as HTMLDetailsElement;
    expect(form.open).toBe(false);
    const status = within(form).getByLabelText("Status") as HTMLSelectElement;
    expect(Array.from(status.options).map((o) => o.textContent)).toEqual(["Draft", "Scheduled", "Cancelled", "Postponed"]);
    const mode = within(form).getByLabelText("Attendance") as HTMLSelectElement;
    expect(Array.from(mode.options).map((o) => o.textContent)).toContain("In person");
  });

  it("control: opens by itself to edit a gathering", async () => {
    serve();
    const { container } = render(<EventsAdminPanel password="pw" />);
    await screen.findByText("Harvest work party");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((container.querySelector("[data-events-form]") as HTMLDetailsElement).open).toBe(true);
  });
});
