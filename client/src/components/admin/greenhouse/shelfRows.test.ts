/**
 * THE SHELF IN FOUR ROWS (design GREENHOUSE.md, 2.3 and step 3 of 5.3): every module in exactly one row, the rows in
 * MODULES order, and the Next card only when a real next act exists.
 */
import { describe, expect, it } from "vitest";
import { MODULES } from "@shared/modules";
import { nextAct, SHELF_ROWS, shelfCounts, shelfRowOf, shelfRows, type ShelfModule } from "./shelfRows";

const LIFECYCLES = ["off", "preview", "members", "public"] as const;

/** Every module of the registry, each given a lifecycle and a readiness in turn, as a steward's catalog would say. */
function catalog(seed: number): ShelfModule[] {
  return MODULES.map((m, i) => {
    const lifecycle = LIFECYCLES[(i + seed) % 4];
    const setup = m.setup ?? "none";
    return { id: m.id, name: m.name, core: !!m.core, setup, lifecycle, ready: setup === "none" ? null : { ready: (i + seed) % 3 === 0, hint: "Say one thing first" } };
  });
}

describe("the shelf's four rows", () => {
  it("puts every module in exactly one row, whatever the village has turned on", () => {
    for (const seed of [0, 1, 2, 3, 5]) {
      const mods = catalog(seed);
      const rows = shelfRows(mods);
      const placed = SHELF_ROWS.flatMap((r) => rows[r].map((m) => m.id));
      expect(placed.slice().sort()).toEqual(MODULES.map((m) => m.id).sort());
      expect(new Set(placed).size).toBe(MODULES.length);
      const n = shelfCounts(mods);
      expect(n.running + n.preview + n.needs + n.resting).toBe(MODULES.length);
    }
  });

  it("keeps the order of MODULES inside each row, so no row reads as a ranking", () => {
    const order = new Map(MODULES.map((m, i) => [m.id, i]));
    const rows = shelfRows(catalog(2));
    for (const r of SHELF_ROWS) {
      const idx = rows[r].map((m) => order.get(m.id)!);
      expect(idx, r).toEqual(idx.slice().sort((a, b) => a - b));
    }
  });

  it("reads each row from the module's own state", () => {
    const base = { id: "x", name: "X", core: false, setup: "required" };
    expect(shelfRowOf({ ...base, core: true, lifecycle: "off" })).toBe("running");
    expect(shelfRowOf({ ...base, lifecycle: "members" })).toBe("running");
    expect(shelfRowOf({ ...base, lifecycle: "public" })).toBe("running");
    expect(shelfRowOf({ ...base, lifecycle: "preview" })).toBe("preview");
    expect(shelfRowOf({ ...base, lifecycle: "off", ready: { ready: false, hint: "h" } })).toBe("needs");
    expect(shelfRowOf({ ...base, lifecycle: "off", ready: { ready: true, hint: "h" } })).toBe("resting");
    expect(shelfRowOf({ ...base, setup: "none", lifecycle: "off" })).toBe("resting");
    // A reader the catalog tells only "on": on is running, the rest rests.
    expect(shelfRowOf({ ...base, setup: "none", on: true })).toBe("running");
  });
});

describe("the Next card", () => {
  const m = (id: string, lifecycle: string, setup = "none", ready?: boolean): ShelfModule => ({ id, name: id, core: false, setup, lifecycle, ready: ready === undefined ? null : { ready, hint: "Name the place" } });

  it("offers a go live first, then a missing answer of a module that is on, else nothing", () => {
    expect(nextAct([m("a", "members", "required", false), m("b", "preview")])).toMatchObject({ kind: "go-live", module: { id: "b" } });
    expect(nextAct([m("a", "members", "required", false), m("b", "preview", "required", false)])).toMatchObject({ kind: "answer", module: { id: "a" }, need: "Name the place" });
    expect(nextAct([m("a", "off", "required", false), m("b", "members")])).toBeNull();
    expect(nextAct([])).toBeNull();
  });
});
