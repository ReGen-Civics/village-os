// @vitest-environment jsdom
/**
 * THE ADD FORM WAITS BEHIND ITS NAME (admin phone pass, 7 Dec 2026): fifteen fields stood open above the calendar.
 * It starts shut, opens by itself to edit a gathering, and its choices read in words, never their stored values.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import EventsAdminPanel from "./EventsAdminPanel";

const GATHERING = {
  id: "g1", occurrenceKey: null, title: "Harvest work party", description: "", startsAt: "2026-12-20T15:00:00Z", endsAt: null,
  locationText: "", structureKeys: [], capacity: null, status: "draft", attendanceMode: "offline", onlineUrl: null,
  kind: "gathering", layer: "village", allDay: false, recurrence: null, link: null, seatPrice: 0, seatToken: null, timePoll: null,
};

function serve(events: unknown[] = [GATHERING], timezone = "", more = {}) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const body = String(url) === "/api/admin/events" ? { events, timezone, ...more } : {};
    return { ok: true, status: 200, json: async () => body } as Response;
  }));
}
/** What the page last sent with this method. */
const sentBody = (method: string) => {
  const call = vi.mocked(fetch).mock.calls.filter(([, o]) => o?.method === method).pop();
  return call ? JSON.parse(String(call[1]!.body ?? "{}")) : null;
};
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

describe("the time boxes", () => {
  it("show the village's clock under its name, and save it as the village's clock", async () => {
    serve([GATHERING], "America/Costa_Rica");
    const { container } = render(<EventsAdminPanel password="pw" />);
    await screen.findByText("Harvest work party");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const starts = screen.getByLabelText("Starts") as HTMLInputElement;
    expect(starts.value).toBe("2026-12-20T09:00");
    expect(within(container.querySelector("[data-events-form]") as HTMLElement).getAllByText(/Costa Rica time/)).toHaveLength(2);
    fireEvent.change(starts, { target: { value: "2026-12-20T18:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sentBody("PUT")?.startsAt).toBe("2026-12-21T00:00:00.000Z"));
  });
});
