// @vitest-environment jsdom
/** One row on /admin/review: an agent's proposal that lapses undecided says when, and nothing else claims a date. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import InboxRow from "./InboxRow";

const base = { source: "agent" as const, kind: "seating", code: null, summary: "Seat someone", filedAt: "2026-11-20T00:00:00.000Z", batch: null, decideAt: "/approvals", touchesPerson: true };

afterEach(() => cleanup());

describe("a row on the one list", () => {
  it("says when an agent's proposal lapses if nobody decides it", () => {
    // Midday on Nov 27 in the machine's own zone: the row says the reader's local date, and midnight UTC is still
    // Nov 26 west of Greenwich (Hawaii), so a UTC midnight here failed on any machine not on UTC.
    const lapsesAt = new Date(2026, 10, 27, 12).toISOString();
    render(<ul><InboxRow item={{ ...base, key: "agent:seating:s1", lapsesAt }} /></ul>);
    expect(screen.getByTestId("lapses-agent:seating:s1").textContent).toBe("Lapses on Nov 27 if nobody decides it");
  });

  it("a row that no page decides yet says so, and offers no door that leads nowhere (polish after train 148, D2)", () => {
    const suggestion = { ...base, key: "suggestion:g1", source: "suggestion" as const, kind: "budget_lines", summary: "A suggested edit", decideAt: "/admin/review", noDoor: true as const, touchesPerson: false };
    render(<ul><InboxRow item={suggestion} /></ul>);
    expect(screen.getByTestId("no-door-suggestion:g1").textContent).toBe("No page decides this yet, so it waits here.");
    // No link at all, and no sentence promising that accepting it makes the edit.
    expect(screen.getByTestId("row-suggestion:g1").querySelector("a")).toBeNull();
    expect(screen.queryByText("Accepting it makes the edit.")).toBeNull();
  });

  it("every other row keeps its door and its sentence about what deciding does", () => {
    render(<ul><InboxRow item={{ ...base, key: "feedback:f1", source: "feedback" as const, kind: "feedback", summary: "Read this", decideAt: "/admin?tab=feedback", touchesPerson: false }} /></ul>);
    expect(screen.getByTestId("row-feedback:f1").querySelector("a")?.getAttribute("href")).toBe("/admin?tab=feedback");
    expect(screen.queryByTestId("no-door-feedback:f1")).toBeNull();
  });

  it("names no lapse for what waits until somebody decides it", () => {
    render(<ul><InboxRow item={{ ...base, key: "structure:d1", kind: "role_change", lapsesAt: null }} /></ul>);
    expect(screen.queryByTestId("lapses-structure:d1")).toBeNull();
  });
});
