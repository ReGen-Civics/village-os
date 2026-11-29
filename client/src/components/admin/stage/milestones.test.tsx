// @vitest-environment jsdom
/** A milestone's status under "What we show in numbers": the room's four stands, saved through the room's own route. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MilestoneStatus, { MILESTONE_STATUSES } from "./MilestoneStatus";

vi.mock("./stageWords", () => ({}));

const words = {
  story: { fallback: "The server did not say why.", refused: (t: string) => `That switch didn't save: ${t}` },
  milestones: { saves: "", saved: (t: string) => `Thanks. ${t} is saved.`, failed: "failed", none: "none", status: { complete: "Complete", "in-progress": "In progress", upcoming: "Planned", future: "Future" } },
} as never;

afterEach(cleanup);

describe("a milestone's status in the Stage", () => {
  it("offers the room's four stands and saves a change at once through PUT /api/admin/milestones/:id", async () => {
    const calls: { url: string; method: string; body: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          calls.push({ url: String(url), method: "PUT", body: String(init.body) });
          return new Response("{}", { status: 200 });
        }
        return new Response(JSON.stringify([{ id: "m1", title: "Water system", status: "upcoming" }]), { status: 200 });
      }),
    );
    render(<MilestoneStatus token="tok" words={words} />);
    const select = (await screen.findByLabelText("Water system")) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([...MILESTONE_STATUSES]);
    fireEvent.change(select, { target: { value: "complete" } });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].url).toMatch(/\/api\/admin\/milestones\/m1$/);
    expect(JSON.parse(calls[0].body)).toEqual({ status: "complete" });
    await waitFor(() => expect(screen.getByText("Thanks. Water system is saved.")).toBeTruthy());
  });
});
