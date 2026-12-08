import { describe, expect, it } from "vitest";
import { filterCounts, groupOf, grouped, keeps, lapsesSoon, needsFix, tickable } from "./inboxGroups";

const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const card = (over: Record<string, unknown> = {}) => ({ id: "prop_a", kind: "setting", expiresAt: "2026-12-14T12:00:00.000Z", ...over });

describe("the approvals desk's shape", () => {
  it("puts each kind in its group, and an unknown kind in Other, never nowhere", () => {
    expect(["role_change", "setting", "listing", "page_copy", "seating", "map_publish", "something_new"].map(groupOf)).toEqual(["roles", "settings", "settings", "settings", "seatings", "map", "other"]);
  });

  it("orders the groups the same way whatever order the cards come in, and leaves empty groups out", () => {
    const g = grouped([card({ id: "s", kind: "seating" }), card({ id: "a" }), card({ id: "r", kind: "role_change" }), card({ id: "b" })]);
    expect(g.map((x) => x.key)).toEqual(["roles", "settings", "seatings"]);
    expect(g[1].cards.map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("reads a card's state: fix when it cannot be approved as it is, soon inside two days of lapsing", () => {
    expect(needsFix(card({ blocked: "A role answers for 3 to 6 things." }))).toBe(true);
    expect(needsFix(card({ moved: true }))).toBe(true);
    expect(needsFix(card({ id: "draft:d", kind: "role_change", expiresAt: null, changes: 0 }))).toBe(true);
    expect(needsFix(card({ id: "draft:d", kind: "role_change", expiresAt: null, changes: 2 }))).toBe(false);
    expect(needsFix(card())).toBe(false);
    expect(lapsesSoon(card({ expiresAt: "2026-12-09T12:00:00.000Z" }), NOW)).toBe(true);
    expect(lapsesSoon(card(), NOW)).toBe(false);
    expect(lapsesSoon(card({ expiresAt: null }), NOW)).toBe(false);
    expect(tickable(card({ blocked: "x" }))).toBe(false);
  });

  it("counts what each filter keeps, and a ready card can also lapse soon", () => {
    const cards = [card(), card({ id: "b", blocked: "x" }), card({ id: "c", expiresAt: "2026-12-09T00:00:00.000Z" })];
    expect(filterCounts(cards, NOW)).toEqual({ all: 3, ready: 2, fix: 1, soon: 1 });
    expect(keeps("ready", cards[2], NOW) && keeps("soon", cards[2], NOW)).toBe(true);
  });
});
