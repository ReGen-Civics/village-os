import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleLifecycle } from "../../shared/modules";
import type { Inventory } from "../../shared/profileInventory";

const lifecycles: Record<string, ModuleLifecycle> = {};
vi.mock("./modules", async (orig) => ({
  ...(await orig<typeof import("./modules")>()),
  effectiveLifecycle: (id: string) => lifecycles[id] ?? "off",
}));
const asked: string[] = [];
vi.mock("./visitorDoors", async (orig) => {
  const real = await orig<typeof import("./visitorDoors")>();
  return { ...real, openToVisitors: (id: string) => (asked.push(id), real.openToVisitors(id)) };
});

import { inventoryFor, modulesHiddenFrom, readerReaches } from "./readerReach";

const at = (table: Record<string, ModuleLifecycle>) => {
  for (const k of Object.keys(lifecycles)) delete lifecycles[k];
  Object.assign(lifecycles, table);
};

beforeEach(() => {
  asked.length = 0;
});

describe("readerReaches: the lifecycle decides a visitor's reach (the lead, 7 Dec 2026)", () => {
  it("a visitor's rung is the visitor doors' own check, openToVisitors", () => {
    at({ library: "public", stays: "members" });
    expect(readerReaches("visitor", "library")).toBe(true);
    expect(readerReaches("visitor", "stays")).toBe(false);
    expect(asked).toEqual(["library", "stays"]);
    readerReaches("member", "library");
    expect(asked, "a member is not asked through the visitor check").toEqual(["library", "stays"]);
  });

  it("public lets visitors, members and admins in", () => {
    at({ library: "public" });
    expect(readerReaches("visitor", "library")).toBe(true);
    expect(readerReaches("member", "library")).toBe(true);
    expect(readerReaches("admin", "library")).toBe(true);
  });

  it("members shuts a visitor out and lets a member in", () => {
    at({ library: "members" });
    expect(readerReaches("visitor", "library")).toBe(false);
    expect(readerReaches("member", "library")).toBe(true);
    expect(readerReaches("admin", "library")).toBe(true);
  });

  it("preview is for admins only, and off is for nobody", () => {
    at({ library: "preview" });
    expect(readerReaches("member", "library")).toBe(false);
    expect(readerReaches("admin", "library")).toBe(true);
    at({ library: "off" });
    expect(readerReaches("admin", "library")).toBe(false);
  });

  it("a core module is always public, and an id that names no module is not hidden", () => {
    at({});
    expect(readerReaches("visitor", "quests")).toBe(true);
    expect(readerReaches("visitor", "not-a-module")).toBe(true);
  });

  it("modulesHiddenFrom lists the members-only module for a visitor and not for a member", () => {
    at({ rites: "members", events: "public" });
    expect(modulesHiddenFrom("visitor")).toContain("rites");
    expect(modulesHiddenFrom("visitor")).not.toContain("events");
    expect(modulesHiddenFrom("member")).not.toContain("rites");
    expect(modulesHiddenFrom("visitor")).not.toContain("quests");
  });
});

describe("inventoryFor: loans and stays follow their own modules", () => {
  const inv: Inventory = {
    loans: [{ id: "l1", item: "TEST ladder", status: "active", dueOn: "2026-12-20" }],
    stays: [{ id: "s1", place: "TEST cabin", status: "requested", arriveOn: "2026-12-24" }],
    lots: [{ id: "h1", homeType: "TEST", structureKey: null, standing: "waiting" }],
  };

  it("a visitor sees loans and stays only while library and stays are public", () => {
    at({ library: "members", stays: "public" });
    const out = inventoryFor(inv, "visitor");
    expect(out.loans).toEqual([]);
    expect(out.stays).toHaveLength(1);
    expect(out.lots).toHaveLength(1);
  });

  it("a member sees them at members", () => {
    at({ library: "members", stays: "members" });
    const out = inventoryFor(inv, "member");
    expect(out.loans).toHaveLength(1);
    expect(out.stays).toHaveLength(1);
  });
});
