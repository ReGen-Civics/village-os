// @vitest-environment jsdom
/**
 * THE COUNT LINE AND THE RAIL'S ORDER LINE, DRAWN WHERE THE REVIEW VIEWS ARE (the admin phone pass, 7 Dec 2026): the
 * Fire said "The Hall is quiet. Nothing waits on you here." above five listed proposals. The line names the place it
 * is drawn in, never calls the list empty, and the rail says the list's order only over a list with decisions in it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

function serve(body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
}

const open = (n: number) => ({ key: `open:${n}`, source: "open", kind: "open", code: null, summary: `A proposal ${n}`, filedAt: "2026-12-06T10:00:00Z", batch: null, decideAt: `/open/${n}`, touchesPerson: false });
const form = (n: number) => ({ key: `form:${n}`, source: "form", kind: "form", code: null, summary: `A form ${n}`, filedAt: "2026-12-06T10:00:00Z", batch: null, decideAt: "/admin?tab=submissions", touchesPerson: false });

/** Only proposals from outside, none of them waiting on this person: the screen the pass measured. */
const PROPOSALS_ONLY = {
  items: [open(1), open(2)],
  sections: [{ source: "open", state: "ok", count: 2 }],
  counts: { decisions: 0, applications: 2, applicationsYours: 0, blocked: 0, unknown: [], waiting: 2 },
  byPlace: {},
  firstAt: {},
  bySource: {},
  blockedBySource: {},
  listedSources: [],
  failedSources: [],
};

const ONE_FORM = {
  ...PROPOSALS_ONLY,
  items: [form(1)],
  sections: [{ source: "form", state: "ok", count: 1 }],
  counts: { decisions: 1, applications: 0, applicationsYours: 0, blocked: 0, unknown: [], waiting: 1 },
  byPlace: { fire: 1 },
  bySource: { form: 1 },
};

/** A fresh module each time: the Hall's read is shared for a few seconds across renders on purpose. */
async function load() {
  vi.resetModules();
  const line = (await import("./HallCountLine")).default;
  const rail = (await import("./HallRail")).default;
  return { HallCountLine: line, HallRail: rail };
}

beforeEach(() => window.history.pushState({}, "", "/admin?place=hall&view=waiting"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the count line", () => {
  it("names the Fire when it is drawn at the Fire, and says listed rows wait on others", async () => {
    window.history.pushState({}, "", "/admin?place=fire&view=waiting");
    serve(PROPOSALS_ONLY);
    const { HallCountLine } = await load();
    const { container } = render(<HallCountLine />);
    await waitFor(() => expect(container.querySelector("[data-hall-quiet]")).not.toBeNull());
    const text = container.textContent ?? "";
    expect(container.querySelector("[data-hall-quiet]")!.getAttribute("data-hall-quiet")).toBe("fire");
    expect(text).toContain("Nothing at the Fire waits on your decision.");
    expect(text).toContain("Anything listed below waits on others.");
    // The control: the old line called the list empty and named the wrong place.
    expect(text).not.toContain("Hall");
    expect(text).not.toContain("quiet");
  });

  it("names the Hall in the Hall", async () => {
    serve(PROPOSALS_ONLY);
    const { HallCountLine } = await load();
    const { container } = render(<HallCountLine />);
    await waitFor(() => expect(container.querySelector("[data-hall-quiet]")).not.toBeNull());
    expect(container.textContent).toContain("Nothing in the Hall waits on your decision.");
  });

  it("says the count when a decision waits", async () => {
    serve(ONE_FORM);
    const { HallCountLine } = await load();
    const { container } = render(<HallCountLine />);
    await waitFor(() => expect(container.querySelector('[data-hall-count="1"]')).not.toBeNull());
    expect(container.textContent).toContain("One decision waits on you here.");
    expect(container.textContent).not.toContain("waits on others");
  });
});

describe("the rail's order line", () => {
  const order = "Blocked comes first, then what lapses soonest, then the oldest.";

  it("is said over a waiting list with a decision in it", async () => {
    serve(ONE_FORM);
    const { HallRail } = await load();
    const { container } = render(<HallRail view="waiting" onOpenView={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-hall-rail-order]")).not.toBeNull());
    expect(container.textContent).toContain(order);
  });

  it("is not said over a room with no decision, nor over a view with an order of its own", async () => {
    serve(PROPOSALS_ONLY);
    const first = await load();
    const empty = render(<first.HallRail view="waiting" onOpenView={() => {}} />);
    // The rail draws its Find box at once; wait for the read to land before asserting the line stays away.
    await waitFor(() => expect((globalThis.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(empty.container.textContent).not.toContain(order);
    cleanup();
    serve(ONE_FORM);
    const second = await load();
    const decided = render(<second.HallRail view="decided" onOpenView={() => {}} />);
    await waitFor(() => expect((globalThis.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(decided.container.textContent).not.toContain(order);
  });
});
