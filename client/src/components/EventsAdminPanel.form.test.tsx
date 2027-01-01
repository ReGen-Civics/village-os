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
  it("send both times when either one is changed, so an end before the start is seen", async () => {
    serve([{ ...GATHERING, endsAt: "2026-12-20T18:00:00Z" }], "America/Costa_Rica");
    render(<EventsAdminPanel password="pw" />);
    await screen.findByText("Harvest work party");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-12-27T09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sentBody("PUT")).toMatchObject({ startsAt: "2026-12-27T15:00:00.000Z", endsAt: "2026-12-20T18:00:00.000Z" }));
  });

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

describe("one evening of a repeating gathering", () => {
  const SERIES = { freq: "weekly", byWeekday: [5], interval: 2, until: "2027-06-01T00:00:00.000Z", exceptions: ["2027-01-29"] };
  // The evening of 12 February, called off on its own, of a series that began on 1 January at 19:00.
  const EVENING = { ...GATHERING, occurrenceKey: "2027-02-12", title: "Supper, this one outside", startsAt: "2027-02-13T01:00:00.000Z", status: "cancelled", recurrence: SERIES };
  const BASE = { title: "Friday supper", startsAt: "2027-01-02T01:00:00.000Z", endsAt: null, status: "scheduled" };
  const open = async (evening: unknown = EVENING) => {
    serve([evening], "America/Costa_Rica", { seriesBases: { g1: BASE } });
    render(<EventsAdminPanel password="pw" />);
    await screen.findByText(/Supper, this one outside/);
  };

  it("edits the series' own row, and sends neither its time nor its rule when they were not touched", async () => {
    await open();
    expect(screen.getByText("Edit, Cancel and Delete act on the whole series.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByText(/You are editing the whole series/)).toBeTruthy();
    expect((screen.getByLabelText("Starts") as HTMLInputElement).value).toBe("2027-01-01T19:00");
    fireEvent.change(screen.getByLabelText("Where (in words)"), { target: { value: "The barn" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sentBody("PUT")).toMatchObject({ title: "Friday supper", locationText: "The barn", status: "scheduled" }));
    for (const key of ["startsAt", "endsAt", "recurrence"]) expect(sentBody("PUT")).not.toHaveProperty(key);
  });

  it("a start moved to another weekday keeps the rest of the rule", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2027-01-02T19:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sentBody("PUT")?.recurrence).toEqual({ ...SERIES, byWeekday: [6] }));
  });

  it("asks before Cancel and Delete, and names the whole series", async () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    await open({ ...EVENING, status: "scheduled" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(ask).toHaveBeenCalledTimes(2);
    for (const call of ask.mock.calls as unknown as string[][]) expect(call[0]).toContain("the whole series");
    expect(sentBody("PUT")).toBeNull();
    expect(sentBody("DELETE")).toBeNull();
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(sentBody("PUT")).toEqual({ status: "cancelled" }));
  });
});
