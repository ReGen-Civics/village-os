// @vitest-environment jsdom
/**
 * THE STORE'S COMMAND CENTRE (6D, D1 and D7; Rye, 30 Nov 2026: "That's an acceptable v1"). Invented names and figures.
 *
 * For every one of the six vitals:
 *   - a failed read is "Not known" with Try again, never a number;
 *   - a person the room is closed to sees "Closed to you", never the number;
 *   - the tile is a door to the room its declaration names.
 * And: currencies are never added; the payouts waiting are one card per person; the rooms are in work order; the
 * picture says itself in words; a read still on its way says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { STORE_TILES, TILE_MODULE, tileOf, tileOffModule, type TileWords } from "./vitalTiles";
import { ROOMS, offModulesOf, payoutCards } from "./CommandCentre";
import { MOON_REVIEW_MODULE } from "@shared/moonRecap";
import { VITAL_OF } from "@shared/gardenVitals";

vi.mock("@/components/admin/gardenMount/useLanterns", () => ({ useLanterns: () => ({ phase: "loading" }) }));

const W: TileWords = {
  money: (m) => `${m.currency} ${(m.minor / 100).toFixed(2)}`,
  token: (n, s) => `${n} ${s}`,
  notKnown: "Not known",
  closed: "Closed to you",
  moduleOff: "Off",
  opensWhenOn: (m) => `This opens when ${m} is on.`,
  reading: "Reading",
  readAt: () => "Read at 14:05",
  purseLine: (p, q) => `of ${p} planned. ${q} promised.`,
  noMoon: "No budget this moon",
  owedLine: (p, l) => `${p} people, ${l} lines`,
  nothingOwed: "Nothing owed",
  invoicesValue: (n, a) => (a ? `At least ${n}` : String(n)),
  invoicesLine: "Moon invoices waiting for approval",
  outstandingValue: (f, m) => (m ? `${f} and ${m} more` : f),
  outstandingLine: () => "Token lines",
  nothingOutstanding: "Nothing outstanding",
  flowValue: (o) => (o ? `${o} out` : "Nothing out yet"),
  flowLine: (i, r) => (r ? `In: ${i}. Reversed: ${r}.` : `In: ${i}.`),
  nothingMoved: "Nothing yet",
  investorsValue: (n) => `${n} hold a key`,
  investorsLine: "to the investor page",
  investorsWaiting: (n) => `${n} waiting`,
  andMore: (f, m) => `${f} and ${m} more`,
};

describe("each tile, worked out", () => {
  it.each(STORE_TILES)("%s: a failed read is not known, a closed room is closed, never a number", (id) => {
    expect(tileOf(id, { state: "unknown", at: null }, W)).toEqual({ state: "unknown", value: "Not known" });
    expect(tileOf(id, { state: "refused", at: null }, W)).toEqual({ state: "refused", value: "Closed to you" });
    expect(tileOf(id, { state: "loading" }, W)).toEqual({ state: "loading", value: "Reading" });
  });
  it("left this moon: the left figure, planned and promised in the line, and a meter", () => {
    const t = tileOf("store.purse", { state: "known", at: "2026-11-30T14:05:00Z", fact: { moon: true, leftMinor: 314000, plannedMinor: 800000, currency: "USD" } }, W);
    expect(t).toEqual({ state: "known", value: "USD 3140.00", line: "of USD 8000.00 planned. USD 4860.00 promised.", fresh: "Read at 14:05", meter: { value: 314000, max: 800000 } });
  });
  it("payouts waiting: never adds two currencies", () => {
    const t = tileOf("store.owed", { state: "known", at: null, fact: { people: 2, lines: 3, amounts: [{ currency: "EUR", minor: 5000 }, { currency: "USD", minor: 62000 }] } }, W);
    expect(t.value).toBe("EUR 50.00 and 1 more");
    expect(t.line).toBe("2 people, 3 lines");
  });
  it("invoices waiting: a floor is said as one", () => {
    expect(tileOf("store.invoices", { state: "known", at: null, fact: { count: 2, atLeast: true } }, W).value).toBe("At least 2");
  });
  it("this moon in and out: out as the value, in and reversed in the line", () => {
    const t = tileOf("store.flow", { state: "known", at: null, fact: { in: [{ currency: "USD", minor: 125000, count: 3 }], returned: [{ currency: "USD", minor: 2000, count: 1 }], out: [] } }, W);
    expect(t.value).toBe("Nothing out yet");
    expect(t.line).toBe("In: USD 1250.00. Reversed: USD 20.00.");
  });
  it("investors: how many hold a key", () => {
    expect(tileOf("store.investors", { state: "known", at: null, fact: { holders: 5, fromKeys: true, waiting: 0 } }, W).value).toBe("5 hold a key");
  });
  it("investors: its line says how many wait for an answer, and says none when none do", () => {
    expect(tileOf("store.investors", { state: "known", at: null, fact: { holders: 5, fromKeys: true, waiting: 2 } }, W).line).toBe("2 waiting");
    expect(tileOf("store.investors", { state: "known", at: null, fact: { holders: 5, fromKeys: true, waiting: 0 } }, W).line).toBe(W.investorsLine);
  });
});

describe("a tile whose module is off", () => {
  it("says Off and where it opens, with no Try again; the same failed read with its module on stays not known", () => {
    const off = tileOf("store.invoices", { state: "unknown", at: null }, W, "moon-review");
    expect(off).toEqual({ state: "known", value: "Off", line: "This opens when moon-review is on.", off: "moon-review" });
    // The control: no module named off, the failed read is still "Not known" with Try again.
    expect(tileOf("store.invoices", { state: "unknown", at: null }, W, null)).toEqual({ state: "unknown", value: "Not known" });
  });
  it("a known answer is never overridden by a module said off", () => {
    expect(tileOf("store.invoices", { state: "known", at: null, fact: { count: 2, atLeast: false } }, W, "moon-review").value).toBe("2");
  });
  it("only the moon review's tiles follow the moon review's switch", () => {
    for (const m of Object.values(TILE_MODULE)) expect(m).toBe(MOON_REVIEW_MODULE);
    const off = new Set(["moon-review"]);
    expect(STORE_TILES.filter((id) => tileOffModule(id, off))).toEqual(["store.invoices", "store.outstanding"]);
    expect(STORE_TILES.filter((id) => tileOffModule(id, new Set(["redemption"])))).toEqual([]);
  });
  it("the Store's own reads name the module that is off, each once, and nothing for another failure", () => {
    const failed = (code: string | null, module: string | null) => ({ phase: "failed", status: 404, message: code, code, module, at: 1 });
    expect(Array.from(offModulesOf({ board: failed("module_disabled", "moon-review"), cash: failed("module_disabled", "moon-review"), audit: failed("boom", null), grants: { phase: "loading" } }))).toEqual(["moon-review"]);
    expect(Array.from(offModulesOf({ audit: failed("not_found", null) }))).toEqual([]);
  });
});

describe("the payouts waiting", () => {
  it("one card per person, each currency apart, most lines first", () => {
    const cards = payoutCards(
      [
        { id: "1", userId: "u1", workKind: "role", amountMinor: 42000, currency: "USD", state: "owed", memberName: "Kai M." },
        { id: "2", userId: "u2", workKind: "role", amountMinor: 20000, currency: "usd", state: "owed" },
        { id: "3", userId: "u1", workKind: "quest", amountMinor: 5000, currency: "EUR", state: "owed", memberName: "Kai M." },
      ],
      (id) => (id === "u2" ? "Ama O." : undefined),
    );
    expect(cards).toEqual([
      { userId: "u1", name: "Kai M.", lines: 2, amounts: [{ currency: "EUR", minor: 5000 }, { currency: "USD", minor: 42000 }] },
      { userId: "u2", name: "Ama O.", lines: 1, amounts: [{ currency: "USD", minor: 20000 }] },
    ]);
  });
});

describe("the doors", () => {
  it("every Store vital opens a room of the Store, never the command centre itself", () => {
    for (const id of STORE_TILES) expect(VITAL_OF[id].door.view).not.toBe("now");
  });
  it("draws only the rooms the place's own row does not carry, in the order the work goes", () => {
    // Held, owed, promised, The record, Investors and Capital plans are pills in the row: drawn here they were said twice.
    expect(ROOMS.map((r) => r.key)).toEqual(["pay", "mint"]);
  });
});

// ── The page, drawn ────────────────────────────────────────────────────────────────────────────────────────────────

type Vitals = Record<string, unknown>;
let vitals: Vitals = {};
let vitalsStatus = 200;
let lastVitalsUrl = "";
beforeEach(() => {
  vitalsStatus = 200;
  vitals = {
    "store.purse": { state: "known", fact: { moon: true, leftMinor: 314000, plannedMinor: 800000, currency: "USD" } },
    "store.owed": { state: "refused" },
    "store.invoices": { state: "unknown" },
    "store.outstanding": { state: "known", fact: { tokens: [{ token: "seeds", amount: 40 }], issuesAtLaunch: false } },
    "store.flow": { state: "known", fact: { in: [], returned: [], out: [{ currency: "USD", minor: 221000, count: 7 }] } },
    "store.investors": { state: "known", fact: { holders: 5, fromKeys: true } },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/garden/vitals")) {
        lastVitalsUrl = u;
        if (vitalsStatus !== 200) return new Response(JSON.stringify({ error: "boom" }), { status: vitalsStatus });
        return new Response(JSON.stringify({ at: "2026-11-30T14:05:00.000Z", vitals }), { status: 200 });
      }
      if (u.includes("/cash-owed/queue")) return new Response(JSON.stringify({ unpaid: [{ id: "c1", userId: "u1", workKind: "role", amountMinor: 62000, currency: "USD", state: "owed", memberName: "Kai M." }], paid: [] }), { status: 200 });
      if (u.includes("/treasury/mint-options")) return new Response(JSON.stringify({ members: [{ id: "u1", name: "Kai M." }] }), { status: 200 });
      if (u.includes("/admin/tokens")) return new Response(JSON.stringify({ tokens: [{ slug: "seeds", name: "Seeds", decimals: 0 }] }), { status: 200 });
      if (u.includes("/admin/audit")) return new Response(JSON.stringify([]), { status: 200 });
      if (u.includes("/mint-requests")) return new Response(JSON.stringify({ requests: [] }), { status: 200 });
      if (u.includes("/pay-board")) return new Response(JSON.stringify({ members: [] }), { status: 200 });
      return new Response(JSON.stringify({}), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function draw() {
  const { default: CommandCentre } = await import("./CommandCentre");
  const onOpenView = vi.fn();
  const onOpenTab = vi.fn();
  render(<CommandCentre token="tok" onOpenView={onOpenView} onOpenTab={onOpenTab} />);
  await waitFor(() => expect(document.querySelector('[data-vital="store.investors"]')?.getAttribute("data-state")).toBe("known"));
  return { onOpenView, onOpenTab };
}

describe("the command centre, drawn", () => {
  it("asks the one read for the six Store vitals only, and never an applicant vital", async () => {
    await draw();
    const ids = decodeURIComponent(lastVitalsUrl.split("ids=")[1] ?? "").split(",");
    expect(ids).toEqual([...STORE_TILES]);
  });
  it("a closed room shows no number; a failed read offers Try again", async () => {
    await draw();
    const owed = document.querySelector('[data-vital="store.owed"]')!;
    expect(owed.getAttribute("data-state")).toBe("refused");
    expect(owed.textContent).not.toMatch(/\d/);
    const invoices = document.querySelector('[data-vital="store.invoices"]')!;
    expect(invoices.getAttribute("data-state")).toBe("unknown");
    expect(invoices.querySelector("[data-vital-again]")).toBeTruthy();
  });
  it("when the one read fails, every tile is not known, never zero", async () => {
    vitalsStatus = 500;
    const { default: CommandCentre } = await import("./CommandCentre");
    render(<CommandCentre token="tok" onOpenView={vi.fn()} onOpenTab={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('[data-vital="store.purse"]')?.getAttribute("data-state")).toBe("unknown"));
    for (const id of STORE_TILES) {
      const tile = document.querySelector(`[data-vital="${id}"]`)!;
      expect(tile.getAttribute("data-state")).toBe("unknown");
      expect(tile.querySelector("[data-vital-value]")!.textContent).not.toMatch(/\d/);
    }
  });
  it("a tile's press opens the room its declaration names", async () => {
    const { onOpenView } = await draw();
    fireEvent.click(document.querySelector('[data-vital="store.purse"] [data-vital-door]')!);
    expect(onOpenView).toHaveBeenCalledWith("books", { panel: "holds" });
  });
  it("says neither the place's name nor Find a person twice, and draws no rooms the row already carries", async () => {
    await draw();
    expect(screen.queryByRole("heading", { name: "The Store" })).toBeNull();
    expect(document.querySelectorAll("[data-store-find]").length).toBe(1);
    expect(Array.from(document.querySelectorAll("[data-store-room]")).map((e) => e.getAttribute("data-store-room"))).toEqual(["pay", "mint"]);
  });
  it("with the moon review off: its two tiles say Off and open its leaf, with no Try again, and Lately says it once", async () => {
    vitals["store.outstanding"] = { state: "unknown" };
    const base = (globalThis.fetch as unknown as (u: string) => Promise<Response>);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/pay-board") ? new Response(JSON.stringify({ error: "module_disabled", module: "moon-review" }), { status: 404 }) : base(url))));
    await draw();
    await waitFor(() => expect(document.querySelector('[data-vital="store.invoices"]')?.getAttribute("data-state")).toBe("known"));
    for (const id of ["store.invoices", "store.outstanding"]) {
      const tile = document.querySelector(`[data-vital="${id}"]`)!;
      expect(tile.querySelector("[data-vital-again]")).toBeNull();
      expect(tile.querySelector("[data-vital-value]")!.textContent).toBe("Off");
      expect(tile.querySelector("[data-vital-door]")!.getAttribute("href")).toBe("/admin?tab=modules&module=moon-review");
    }
    expect(document.querySelectorAll('[data-module-off="moon-review"]').length).toBe(1);
    expect(document.body.textContent).not.toContain("module_disabled");
  });
  it("the picture draws the payout cards and says itself in words", async () => {
    const { onOpenTab } = await draw();
    await waitFor(() => expect(document.querySelector('[data-store-payout="u1"]')).toBeTruthy());
    expect(screen.getByText("Kai M.", { selector: "span" })).toBeTruthy();
    expect(document.querySelector("[data-store-flow-words]")!.textContent).toContain("went out");
    fireEvent.click(screen.getByRole("button", { name: "Open to pay" }));
    expect(onOpenTab).toHaveBeenCalledWith("cash-payouts");
  });
});
