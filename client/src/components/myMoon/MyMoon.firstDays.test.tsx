// @vitest-environment jsdom
/**
 * MY MOON IN SOMEBODY'S FIRST DAYS (RT-19, 23 Dec 2026). An hour after joining, a new holder opened Roles on a phone and
 * met eighteen screens: an invoice with a total, a tax declaration, a role audit, next moon's goals. Now it is the moon
 * and its chapters, what they look after, and the day their first recap opens. The rest waits in one fold, whole.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMyMoon = vi.fn();
vi.mock("./moonApi", async (orig) => ({
  ...(await orig<typeof import("./moonApi")>()),
  fetchMyMoon: (...a: unknown[]) => fetchMyMoon(...a),
  fetchVillageRoles: async () => [],
}));

import MyMoon, { MyMoonView } from "./MyMoon";
import { invoice, myMoon } from "./myMoon.fixture";

/** The fixture's moon runs 10 October to 8 November 2026, and is walked through on 5 November. */
const FIRST_HOUR = "2026-10-12";
const held = myMoon();
const fresh = myMoon({
  items: [], firstRecapOn: "2026-11-05", invoiceNeeded: true, invoice: invoice(),
  coverage: { ...held.coverage, roles: [{ roleId: "role-seeds", name: "Seed keeper", lines: [{ words: "Keep the seed bank in order", kind: "accountability", itemIds: [] }], untagged: [], itemCount: 0 }] },
});
const draw = (over: Partial<Parameters<typeof MyMoonView>[0]> = {}) =>
  render(<MyMoonView data={fresh} villageRoles={[]} onCycle={() => {}} reload={async () => null} today={FIRST_HOUR} firstDays {...over} />);
const fold = () => screen.queryByTestId("whole-moon") as HTMLDetailsElement | null;
/** What is read without opening anything. */
const inView = () => {
  const page = screen.getByTestId("my-moon").cloneNode(true) as HTMLElement;
  page.querySelector("[data-testid=whole-moon]")?.remove();
  return page.textContent ?? "";
};

beforeEach(() => {
  fetchMyMoon.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("My moon in the first days", () => {
  it("draws the moon with its chapters, what they look after, and the day their first recap opens", () => {
    draw();
    expect(screen.getByTestId("moon-spiral")).toBeTruthy();
    expect(within(screen.getByTestId("moon-chapters")).getAllByRole("listitem")).toHaveLength(4);
    expect(within(screen.getByTestId("coverage-role")).getByText("Keep the seed bank in order")).toBeTruthy();
    expect(screen.getByTestId("first-recap").textContent).toBe("Your first recap opens on 5 November.");
    expect(fold()?.open).toBe(false);
  });

  it("says nothing was left undone, counts no day of the moon, and names no act for a recap that is not open", () => {
    draw();
    expect(screen.queryAllByTestId("resting-line")).toHaveLength(0);
    expect(screen.getByTestId("role-bed-words").textContent).toBe("Fresh soil. Your first work grows here.");
    expect(inView()).not.toMatch(/Resting soil|Day \d+ of \d+|Season goals/);
    expect(screen.queryByTestId("moon-act")).toBeNull();
    // CONTROL: the same moon for somebody settled in it says all three.
    cleanup();
    draw({ firstDays: false });
    expect(screen.queryAllByTestId("resting-line")).toHaveLength(1);
    expect(inView()).toMatch(/Day 3 of 30/);
    expect(screen.getByTestId("moon-act")).toBeTruthy();
  });

  it("keeps everything else whole in one fold, and nothing of it outside", () => {
    draw();
    const inside = within(fold()!);
    for (const name of ["Invoice", "Role audit", "Next moon's goals", "Gather"]) {
      const headings = screen.getAllByRole("heading", { name, hidden: true });
      expect(headings, name).toHaveLength(1);
      expect(inside.getByRole("heading", { name, hidden: true })).toBe(headings[0]);
    }
    expect(inside.getByText("See the whole moon")).toBeTruthy();
    // One spiral and one set of beds, whether the fold is open or not.
    expect(screen.getAllByTestId("moon-spiral")).toHaveLength(1);
    expect(screen.getAllByTestId("coverage-role")).toHaveLength(1);
  });

  it("opens by itself once they have begun a recap, so nothing they brought in is out of sight", () => {
    draw({ data: { ...fresh, recap: { id: "rc-1", status: "draft", statusLine: "Draft" } as never } });
    expect(fold()?.open).toBe(true);
  });

  it("is the whole moon from the day the recap opens, still in their first days", () => {
    draw({ today: "2026-11-05" });
    expect(fold()).toBeNull();
    expect(screen.getByRole("heading", { name: "Invoice" })).toBeTruthy();
    // Somebody who started after this moon's walkthrough is asked by the next one, so theirs stays folded.
    cleanup();
    draw({ today: "2026-11-05", data: { ...fresh, firstRecapOn: "2026-12-04" } });
    expect(screen.getByTestId("first-recap").textContent).toBe("Your first recap opens on 4 December.");
  });

  it("waits while the page does not know yet who is reading, and never opens as one page and turns into the other", async () => {
    fetchMyMoon.mockResolvedValue({ ok: true, data: fresh });
    const { rerender } = render(<MyMoon firstDays={null} />);
    await vi.waitFor(() => expect(fetchMyMoon).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.queryByTestId("my-moon")).toBeNull();
    rerender(<MyMoon firstDays={false} />);
    expect(await screen.findByTestId("my-moon")).toBeTruthy();
    expect(fold()).toBeNull();
  });
});
