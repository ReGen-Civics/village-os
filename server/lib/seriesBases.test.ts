/** The editor's starting point for a repeating gathering is its own row, never the evening that was pressed. Pure: a pool that answers one row. */
import { describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import type { CalendarItem } from "../../shared/gatherings";
import { seriesBasesOf } from "./gatherings";

describe("seriesBasesOf", () => {
  it("reads each series once, and leaves a one-off out", async () => {
    const query = vi.fn(async () => [[{
      id: "ev-1", title: "Friday supper", starts_at: new Date("2027-01-02T01:00:00Z"), ends_at: null, status: "scheduled",
      recurrence: JSON.stringify({ freq: "weekly", byWeekday: [5] }),
    }]]);
    const recurrence = { freq: "weekly", byWeekday: [5] };
    const items = [
      { id: "ev-1", occurrenceKey: "2027-02-12", startsAt: "2027-02-13T01:00:00.000Z", status: "cancelled", recurrence },
      { id: "ev-1", occurrenceKey: "2027-02-19", startsAt: "2027-02-20T01:00:00.000Z", status: "scheduled", recurrence },
      { id: "ev-2", occurrenceKey: "", startsAt: "2027-02-20T01:00:00.000Z", status: "scheduled", recurrence: null },
    ] as unknown as CalendarItem[];
    expect(await seriesBasesOf({ query } as unknown as Pool, items)).toEqual({
      "ev-1": { title: "Friday supper", startsAt: "2027-01-02T01:00:00.000Z", endsAt: null, status: "scheduled" },
    });
    expect(query).toHaveBeenCalledTimes(1);
  });
});
