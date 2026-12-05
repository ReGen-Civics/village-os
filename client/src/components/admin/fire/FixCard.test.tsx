// @vitest-environment jsdom
/**
 * ONE OPEN CARD ON THE FIRE'S BOARD, AND WHAT THE SERVER NOW SAYS (the review's round two, 4 Dec 2026):
 *
 *   - on a report the judge has not sorted, while the desk is on, a person who is not a founder sees Accept drawn
 *     disabled with the reason beside it, and the lanes closed with the same kind of line; a founder's Accept works;
 *   - the refusals `not_sorted` and `connector` have their own plain sentences, held to the server's own words
 *     (shared/fixDesk.ts) so the two cannot drift;
 *   - a work order that names a member shows the server's sentence under the box, and does not block;
 *   - a report of how something felt says it is never built, and Accept reads as acknowledging it.
 */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import FixCard from "./FixCard";
import { readFixes, type FixRow } from "./fixesModel";
import type { Said } from "./FixBits";
import { CONNECTOR_DESK_WORDS, HOW_IT_FELT_WORDS, NAMES_A_MEMBER_WORDS, NOT_SORTED_LANE_WORDS, NOT_SORTED_WORDS } from "@shared/fixDesk";

const rowOf = (over: Record<string, unknown> = {}): FixRow =>
  readFixes({
    items: [{ id: "r1", kind: "bug", title: "The wall is blank", detail: "Words", status: "new", created_at: "2026-12-04T10:00:00.000Z", submitted_by: "m-ana", submitter_name: "Ana", notes: [], ...over }],
  })!.rows[0];

type Call = { url: string; method: string; body: unknown };
function serve(answers: Record<string, { status: number; body: unknown }>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const a = answers[`${method} ${String(url).replace(/^.*\/api/, "/api")}`];
      return new Response(JSON.stringify(a ? a.body : {}), { status: a ? a.status : 404 });
    }),
  );
  return calls;
}

function Card({ row, founder, deskOn }: { row: FixRow; founder: boolean; deskOn: boolean }) {
  const [said, setSaid] = useState<Said | null>(null);
  return (
    <FixCard row={row} repeats={[]} root={null} rows={[row]} token="t" founder={founder} deskOn={deskOn} relayOn={false} said={said} onSaid={setSaid} reload={async () => {}} onClose={() => {}} onOpenOther={() => {}} />
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const accept = (c: HTMLElement) => c.querySelector('[data-fixes-act="accept"]') as HTMLButtonElement | null;
const said = (c: HTMLElement) => c.querySelector("[data-fixes-said]")?.textContent ?? "";

describe("a report the judge has not sorted yet", () => {
  it("draws Accept disabled for a non-founder while the desk is on, with the reason beside it, and closes the lanes", () => {
    serve({});
    const { container } = render(<Card row={rowOf()} founder={false} deskOn />);
    expect(accept(container)!.disabled).toBe(true);
    expect(container.querySelector('[data-fixes-accept-why="unsorted"]')!.textContent).toBe(NOT_SORTED_WORDS);
    for (const l of ["green", "yellow", "red"]) expect((container.querySelector(`[data-fixes-lane-choice="${l}"]`) as HTMLButtonElement).disabled, l).toBe(true);
    expect(container.querySelector('[data-fixes-lane-why="unsorted"]')!.textContent).toBe(NOT_SORTED_LANE_WORDS);
  });

  it("a founder's Accept is live and lands in one press", async () => {
    const calls = serve({ "POST /api/admin/feedback/r1/accept": { status: 200, body: { success: true, queued: true, told: 1 } } });
    const { container } = render(<Card row={rowOf()} founder deskOn />);
    expect(accept(container)!.disabled).toBe(false);
    expect(container.querySelector('[data-fixes-accept-why="unsorted"]')).toBeNull();
    expect((container.querySelector('[data-fixes-lane-choice="green"]') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(accept(container)!);
    await waitFor(() => expect(said(container)).toContain("Accepted. It is a work order now."));
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(["POST /api/admin/feedback/r1/accept"]);
  });

  it("CONTROL: the same reader's Accept is live once the judge has sorted it, or while the desk is off", () => {
    serve({});
    const sorted = render(<Card row={rowOf({ judge_lane: "yellow", judged_at: "2026-12-04T10:05:00.000Z" })} founder={false} deskOn />);
    expect(accept(sorted.container)!.disabled).toBe(false);
    expect((sorted.container.querySelector('[data-fixes-lane-choice="green"]') as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    const off = render(<Card row={rowOf()} founder={false} deskOn={false} />);
    expect(accept(off.container)!.disabled).toBe(false);
  });
});

describe("the server's refusals, in the board's own words, held to the server's", () => {
  it("says not_sorted and connector each in its own plain sentence", async () => {
    for (const [reason, words] of [["not_sorted", NOT_SORTED_WORDS], ["connector", CONNECTOR_DESK_WORDS]] as const) {
      serve({ "POST /api/admin/feedback/r1/accept": { status: 403, body: { reason, error: "server words" } } });
      const { container } = render(<Card row={rowOf({ judge_lane: "yellow", judged_at: "2026-12-04T10:05:00.000Z" })} founder deskOn />);
      fireEvent.click(accept(container)!);
      await waitFor(() => expect(container.querySelector('[data-fixes-said="no"]')).not.toBeNull());
      expect(said(container), reason).toBe(words);
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe("a work order that names a member", () => {
  it("shows the server's sentence under the box after saving, and keeps the order", async () => {
    const calls = serve({ "PUT /api/admin/feedback/r1": { status: 200, body: { success: true, notified: false, namesSomeone: true, message: NAMES_A_MEMBER_WORDS } } });
    const { container } = render(<Card row={rowOf({ judge_lane: "yellow", judged_at: "2026-12-04T10:05:00.000Z" })} founder={false} deskOn />);
    fireEvent.change(container.querySelector("[data-fixes-brief]")!, { target: { value: "Fix the wall\nAna saw it." } });
    fireEvent.click(container.querySelector('[data-fixes-act="brief"]')!);
    await waitFor(() => expect(container.querySelector("[data-fixes-brief-names]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-brief-names]")!.textContent).toBe(NAMES_A_MEMBER_WORDS);
    expect(said(container)).toBe("Work order saved.");
    expect(calls[0].body).toEqual({ workBrief: "Fix the wall\nAna saw it." });
  });

  it("CONTROL: says nothing under the box when the answer does not say it names someone", async () => {
    serve({ "PUT /api/admin/feedback/r1": { status: 200, body: { success: true, notified: false } } });
    const { container } = render(<Card row={rowOf({ judge_lane: "yellow", judged_at: "2026-12-04T10:05:00.000Z" })} founder={false} deskOn />);
    fireEvent.change(container.querySelector("[data-fixes-brief]")!, { target: { value: "Fix the wall." } });
    fireEvent.click(container.querySelector('[data-fixes-act="brief"]')!);
    await waitFor(() => expect(said(container)).toBe("Work order saved."));
    expect(container.querySelector("[data-fixes-brief-names]")).toBeNull();
  });
});

describe("a live fix whose page had more errors after it went live (docs/FIX_DESK_SPEC.md 7c)", () => {
  const live = { status: "done", work_state: "live", live_at: "2026-12-03T10:00:00.000Z", judge_lane: "green", judged_at: "2026-12-01T10:00:00.000Z" };
  const NOTE = JSON.stringify({ v: 1, page: "/roles", before: 2, after: 9 });
  const watch = (c: HTMLElement) => c.querySelector("[data-fixes-watch]");
  const seen = (c: HTMLElement) => c.querySelector('[data-fixes-act="watch-seen"]') as HTMLButtonElement | null;

  it("says so in plain words with both numbers and the page, beside a Seen button", () => {
    serve({});
    const { container } = render(<Card row={rowOf({ ...live, watch_note: NOTE })} founder={false} deskOn />);
    expect(watch(container)!.textContent).toContain(
      "Since this fix went live, the page /roles has had 9 errors in people's browsers. In the two days before it had 2. Someone should look.",
    );
    expect(seen(container)!.textContent).toBe("Seen");
  });

  it("CONTROL: shows neither the sentence nor Seen on the same live fix with no note, or after Seen emptied it", () => {
    serve({});
    for (const over of [{}, { watch_note: null }, { watch_note: "" }]) {
      const { container } = render(<Card row={rowOf({ ...live, ...over })} founder deskOn />);
      expect(watch(container)).toBeNull();
      expect(seen(container)).toBeNull();
      cleanup();
    }
  });

  it("Seen presses the route once and says what the answer says", async () => {
    const calls = serve({ "POST /api/admin/feedback/r1/watch-seen": { status: 200, body: { success: true, seen: true } } });
    const { container } = render(<Card row={rowOf({ ...live, watch_note: NOTE })} founder={false} deskOn />);
    fireEvent.click(seen(container)!);
    await waitFor(() => expect(said(container)).toBe("Marked as seen. The warning will not come back for this fix."));
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(["POST /api/admin/feedback/r1/watch-seen"]);
  });

  it("a refused Seen says the reason in the board's words", async () => {
    serve({ "POST /api/admin/feedback/r1/watch-seen": { status: 409, body: { reason: "no_warning", error: "server words" } } });
    const { container } = render(<Card row={rowOf({ ...live, watch_note: NOTE })} founder={false} deskOn />);
    fireEvent.click(seen(container)!);
    await waitFor(() => expect(container.querySelector('[data-fixes-said="no"]')).not.toBeNull());
    expect(said(container)).toBe("There is no warning on this report any more. Reload the board.");
  });
});

describe("a report of how something felt", () => {
  it("says it is never built, and Accept reads as acknowledging it, for anyone, desk on", async () => {
    serve({ "POST /api/admin/feedback/r1/accept": { status: 200, body: { success: true, queued: false, told: 1 } } });
    const { container } = render(<Card row={rowOf({ kind: "feedback", judged_at: "2026-12-04T10:05:00.000Z" })} founder={false} deskOn />);
    const button = accept(container)!;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Acknowledge it");
    expect(container.querySelector('[data-fixes-accept-why="felt"]')!.textContent).toBe("This says how something felt. It is never built: acknowledging it tells the person it was heard.");
    fireEvent.click(button);
    await waitFor(() => expect(said(container)).toBe("Acknowledged. It is never built. The person who reported it was told in their notifications."));
  });

  it("Build it again on one says why, in the server's words", async () => {
    serve({ "POST /api/admin/feedback/r1/requeue": { status: 409, body: { reason: "how_it_felt", error: "server words" } } });
    // A bug that came back, pressed again: the board's own sentence for the reason.
    const { container } = render(<Card row={rowOf({ status: "planned", work_state: "reopened", judge_lane: "yellow", judged_at: "2026-12-04T10:05:00.000Z" })} founder deskOn />);
    fireEvent.click(container.querySelector('[data-fixes-act="requeue"]')!);
    await waitFor(() => expect(container.querySelector('[data-fixes-said="no"]')).not.toBeNull());
    expect(said(container)).toBe(HOW_IT_FELT_WORDS);
  });
});
