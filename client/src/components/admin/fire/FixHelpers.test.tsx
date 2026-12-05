// @vitest-environment jsdom
/**
 * WHO HELPED, DRAWN (docs/FIX_DESK_SPEC.md section 7a, the tracking half): the switch between the two faces, the table
 * in the server's order with plain headings, the unsigned bucket named as nobody, the calm line about tokens with no
 * button beside it, the empty line, and a failed read said as failed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import FixesView from "./FixesView";
import { readHelpers } from "./FixHelpers";

const PEOPLE = [
  { userId: "m-ana", name: "Ana Torres", sent: 4, accepted: 3, live: 2, confirmed: 2, alsoReported: 0, declined: 1, lastAt: "2026-12-01T10:00:00.000Z", thanked: [{ token: "Gratitude", amount: 6 }] },
  { userId: "m-ben", name: "Ben Okafor", sent: 2, accepted: 1, live: 0, confirmed: 0, alsoReported: 1, declined: 0, lastAt: "2026-11-20T10:00:00.000Z" },
  { userId: null, name: null, sent: 3, accepted: 1, live: 0, confirmed: 0, alsoReported: 0, declined: 0, lastAt: "2026-11-02T10:00:00.000Z" },
];

function serve(helpers: { status: number; body: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).endsWith("/admin/feedback/helpers")) return new Response(JSON.stringify(helpers.body), { status: helpers.status });
      return new Response(JSON.stringify({ items: [], totals: { all: 0 }, relayOn: false, relayDialOn: false, hubConfigured: true, desk: { on: false, greenLane: "hold" } }), { status: 200 });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("who helped", () => {
  it("the switch shows which face is open and asks for the other", () => {
    serve({ status: 200, body: { people: [] } });
    const shown: string[] = [];
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} show="board" onShow={(s) => shown.push(s)} />);
    expect(container.querySelector('[data-fixes-show="board"]')!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(container.querySelector('[data-fixes-show="helpers"]')!);
    expect(shown).toEqual(["helpers"]);
    expect(container.querySelector("[data-fixes-helpers]")).toBeNull();
  });

  it("draws the table in the server's order, with plain headings, and names nobody for the unsigned reports", async () => {
    serve({ status: 200, body: { people: PEOPLE } });
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} show="helpers" />);
    await waitFor(() => expect(container.querySelector("[data-fixes-helpers-table]")).not.toBeNull());
    const heads = Array.from(container.querySelectorAll("[data-fixes-helpers-table] thead th")).map((e) => e.textContent);
    expect(heads).toEqual(["Who", "Sent", "Accepted", "Live", "Said it is fixed", "Also reported", "Declined", "Thanked", "Last sent"]);
    const rows = Array.from(container.querySelectorAll("[data-fixes-helpers-table] tbody tr"));
    expect(rows.map((r) => r.getAttribute("data-fixes-helper"))).toEqual(["m-ana", "m-ben", "unsigned"]);
    expect(rows[0].querySelector('[data-count="live"]')!.textContent).toBe("2");
    expect(rows[1].querySelector('[data-count="alsoReported"]')!.textContent).toBe("1");
    expect(rows[2].querySelector("th")!.textContent).toBe("Not signed in");
    // What each was sent in thanks, from the Store, per token; nothing for someone never thanked.
    expect(rows[0].querySelector('[data-count="thanked"]')!.textContent).toBe("6 Gratitude");
    expect(rows[1].querySelector('[data-count="thanked"]')!.textContent).toBe("");
    // The calm line about tokens, and no button in this face at all: nothing here moves value.
    expect(container.querySelector("[data-fixes-thanks-later]")!.textContent).toBe("Thanks for fixes are sent from the Store, under Thanks for fixes.");
    expect(container.querySelector("[data-fixes-helpers] button")).toBeNull();
    // On a phone, one card per person carries the same counts.
    expect(container.querySelectorAll("[data-fixes-helper-card]").length).toBe(3);
  });

  it("a village with no reports reads a plain empty line; a failed read is said as failed", async () => {
    serve({ status: 200, body: { people: [] } });
    const empty = render(<FixesView token="t" open={null} onOpen={() => {}} show="helpers" />);
    await waitFor(() => expect(empty.container.querySelector("[data-fixes-helpers-empty]")).not.toBeNull());
    cleanup();
    serve({ status: 500, body: { error: "x" } });
    const failed = render(<FixesView token="t" open={null} onOpen={() => {}} show="helpers" />);
    await waitFor(() => expect(failed.container.querySelector("[data-fixes-helpers] [data-read-failed]")).not.toBeNull());
    expect(failed.container.querySelector("[data-fixes-helpers-empty]")).toBeNull();
  });

  it("a body that is not the list is never read as nobody", () => {
    for (const bad of [null, {}, { people: "x" }, []]) expect(readHelpers(bad)).toBeNull();
    expect(readHelpers({ people: [] })).toEqual([]);
  });
});
