import { describe, expect, it } from "vitest";
import type { ModuleLifecycle } from "../../shared/modules";
import type { Inventory } from "../../shared/profileInventory";
import { inventoryFor, modulesHiddenFrom, readerReaches } from "./readerReach";

const at = (table: Record<string, ModuleLifecycle>) => (id: string): ModuleLifecycle => table[id] ?? "off";

describe("readerReaches: the lifecycle decides a visitor's reach (the lead, 7 Dec 2026)", () => {
  it("public lets visitors, members and admins in", () => {
    const lc = at({ library: "public" });
    expect(readerReaches("visitor", "library", lc)).toBe(true);
    expect(readerReaches("member", "library", lc)).toBe(true);
    expect(readerReaches("admin", "library", lc)).toBe(true);
  });

  it("members shuts a visitor out and lets a member in", () => {
    const lc = at({ library: "members" });
    expect(readerReaches("visitor", "library", lc)).toBe(false);
    expect(readerReaches("member", "library", lc)).toBe(true);
    expect(readerReaches("admin", "library", lc)).toBe(true);
  });

  it("preview is for admins only, and off is for nobody", () => {
    expect(readerReaches("member", "library", at({ library: "preview" }))).toBe(false);
    expect(readerReaches("admin", "library", at({ library: "preview" }))).toBe(true);
    expect(readerReaches("admin", "library", at({ library: "off" }))).toBe(false);
  });

  it("a core module is always public, and an id that names no module is not hidden", () => {
    expect(readerReaches("visitor", "quests", at({}))).toBe(true);
    expect(readerReaches("visitor", "not-a-module", at({}))).toBe(true);
  });

  it("modulesHiddenFrom lists the members-only module for a visitor and not for a member", () => {
    const lc = at({ rites: "members", events: "public" });
    expect(modulesHiddenFrom("visitor", lc)).toContain("rites");
    expect(modulesHiddenFrom("visitor", lc)).not.toContain("events");
    expect(modulesHiddenFrom("member", lc)).not.toContain("rites");
    expect(modulesHiddenFrom("visitor", lc)).not.toContain("quests");
  });
});

describe("inventoryFor: loans and stays follow their own modules", () => {
  const inv: Inventory = {
    loans: [{ id: "l1", item: "TEST ladder", status: "active", dueOn: "2026-12-20" }],
    stays: [{ id: "s1", place: "TEST cabin", status: "requested", arriveOn: "2026-12-24" }],
    lots: [{ id: "h1", homeType: "TEST", structureKey: null, standing: "waiting" }],
  };

  it("a visitor sees loans and stays only while library and stays are public", () => {
    const out = inventoryFor(inv, "visitor", at({ library: "members", stays: "public" }));
    expect(out.loans).toEqual([]);
    expect(out.stays).toHaveLength(1);
    expect(out.lots).toHaveLength(1);
  });

  it("a member sees them at members", () => {
    const out = inventoryFor(inv, "member", at({ library: "members", stays: "members" }));
    expect(out.loans).toHaveLength(1);
    expect(out.stays).toHaveLength(1);
  });
});
