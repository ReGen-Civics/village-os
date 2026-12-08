import { describe, expect, it } from "vitest";
import { itemsOf, planImport, planSummary, type HeldTask } from "./memberTaskImport";

const OWNER = "own-jess";
const item = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Task ${id}`, priority: "High", status: "Open", owner_id: OWNER, ...over });

describe("planning a library import", () => {
  it("maps priorities, skips done and cancelled, queues Needs Owner, flags the unknown", () => {
    const plan = planImport(
      [
        item("1"),
        item("2", { priority: "Medium" }),
        item("3", { priority: "Low", due_date: "2026-11-20" }),
        item("4", { priority: "Urgent" }),
        item("5", { status: "Done" }),
        item("6", { status: "Cancelled" }),
        item("7", { status: "Needs Owner" }),
        item("8", { owner_id: "someone-else" }),
        item("1"),
      ],
      OWNER, [],
    );
    expect(plan.create.map((t) => [t.externalId, t.tier])).toEqual([["1", "high"], ["2", "priority"], ["3", "not_yet"], ["4", "priority"]]);
    expect(plan.create[2].dueOn).toBe("2026-11-20");
    expect(plan.flagged.map((t) => t.externalId)).toEqual(["4"]);
    expect(plan.needsOwner.map((t) => t.externalId)).toEqual(["7"]);
    expect(plan.skipped.map((s) => s.why)).toEqual(["done", "cancelled", "other_owner", "duplicate"]);
    const sum = planSummary(plan);
    expect(sum.counts.create).toBe(4);
    expect(sum.firstTitles).toHaveLength(4);
  });

  it("is idempotent: a second run over what the first made changes nothing", () => {
    const items = [item("1"), item("2", { priority: "Low" })];
    const first = planImport(items, OWNER, []);
    const held: HeldTask[] = first.create.map((t, i) => ({ id: `mt-${i}`, externalId: t.externalId, title: t.title, tier: t.tier, dueOn: t.dueOn, status: "open", memberEdited: false }));
    const second = planImport(items, OWNER, held);
    expect(second.create).toHaveLength(0);
    expect(second.update).toHaveLength(0);
    expect(second.unchanged).toHaveLength(2);
  });

  it("never overwrites the member's edits, and never brings back what they removed or finished", () => {
    const held: HeldTask[] = [
      { id: "a", externalId: "1", title: "Mine now", tier: "not_yet", dueOn: null, status: "open", memberEdited: true },
      { id: "b", externalId: "2", title: "Task 2", tier: "high", dueOn: null, status: "removed", memberEdited: false },
      { id: "c", externalId: "3", title: "Task 3", tier: "high", dueOn: null, status: "done", memberEdited: false },
      { id: "d", externalId: "4", title: "Old words", tier: "high", dueOn: null, status: "open", memberEdited: false },
    ];
    const plan = planImport([item("1"), item("2"), item("3"), item("4")], OWNER, held);
    expect(plan.keptEdits.map((t) => t.externalId)).toEqual(["1"]);
    expect(plan.tombstoned.map((t) => t.externalId)).toEqual(["2", "3"]);
    expect(plan.update).toEqual([{ id: "d", next: expect.objectContaining({ externalId: "4", title: "Task 4" }) }]);
  });

  it("reads the answer whether it is an array or wrapped", () => {
    expect(itemsOf([1, 2])).toHaveLength(2);
    expect(itemsOf({ tasks: [1] })).toHaveLength(1);
    expect(itemsOf({ result: { items: [1, 2, 3] } })).toHaveLength(3);
    expect(itemsOf("nope")).toEqual([]);
    expect(itemsOf([{ tasks: [1, 2], next_cursor: "c" }, { tasks: [3] }])).toHaveLength(3);
  });
});

describe("requested_by from the library", () => {
  it("reads it, takes out emails, and refreshes an unedited task when it changes", async () => {
    const { readLibraryTask, planImport } = await import("./memberTaskImport");
    expect(readLibraryTask({ id: "x", title: "T", requested_by: "Ana (ana@x.org)" })!.requestedBy).not.toContain("@");
    expect(readLibraryTask({ id: "x", title: "T" })!.requestedBy).toBeNull();
    const held = [{ id: "m1", externalId: "x", title: "T", tier: "high" as const, dueOn: null, status: "open" as const, memberEdited: false, requestedBy: null }];
    const p = planImport([{ id: "x", title: "T", priority: "High", requested_by: "Ana" }], "own", held);
    expect(p.update).toHaveLength(1);
  });
});

describe("role routing from the library", () => {
  it("reads the role id, keeps a member's own task on their list marked, and queues an unheld one", async () => {
    const { planImport, readLibraryTask } = await import("./memberTaskImport");
    expect(readLibraryTask({ id: "x", title: "T", role_id: "r-9" })!.roleId).toBe("r-9");
    expect(readLibraryTask({ id: "x", title: "T", role: { id: "r-8" } })!.roleId).toBe("r-8");
    const held = [{ id: "m1", externalId: "a", title: "A", tier: "high" as const, dueOn: null, status: "open" as const, memberEdited: false }];
    const p = planImport([
      { id: "a", title: "A", status: "Needs Owner", role_id: "r-1" },
      { id: "b", title: "B", status: "Needs Owner", role_id: "r-2" },
    ], "own", held);
    expect(p.roleWaiting).toEqual([{ id: "m1", roleId: "r-1" }]);
    expect(p.needsOwner.map((t) => [t.externalId, t.roleId])).toEqual([["b", "r-2"]]);
    expect(planImport([{ id: "a", title: "A", priority: "High", owner_id: "own" }], "own", held).ownedAgain).toEqual(["m1"]);
  });
});

describe("offers and origins from the library", () => {
  it("reads a proposed task as an offer, with its source", async () => {
    const { readLibraryTask } = await import("./memberTaskImport");
    const t = readLibraryTask({
      id: "s-1", title: "Chase the drilling quote", status: "Proposed", role_id: "r-water",
      source_meeting_id: "mtg-1", meeting_date: "2026-12-07", source_quote: "Ask a@b.test about the rig", season_goal_id: "g-water",
    })!;
    expect(t).toMatchObject({ offered: true, originKind: "meeting", originRef: "mtg-1", originDate: "2026-12-07", seasonGoalId: "g-water", roleId: "r-water" });
    expect(t.originQuote).toBe("Ask about the rig");
  });

  it("takes today's evidence line as the words said, and is no offer when open", async () => {
    const { readLibraryTask } = await import("./memberTaskImport");
    const t = readLibraryTask({ id: "s-2", title: "Book the potluck", status: "Open", evidence: "[Operations] Potluck: book the hall" })!;
    expect(t).toMatchObject({ offered: false, originKind: null, originQuote: "[Operations] Potluck: book the hall", originDate: null });
  });

  it("refreshes a held task when only its source changed", async () => {
    const { planImport } = await import("./memberTaskImport");
    const held = [{ id: "mt-1", externalId: "s-2", title: "Book the potluck", tier: "priority" as const, dueOn: null, status: "open" as const, memberEdited: false, requestedBy: null,
      origin: { ref: null, quote: null, date: null, seasonGoalId: null } }];
    const item = { id: "s-2", title: "Book the potluck", priority: "Medium", status: "Open", evidence: "said on the call" };
    expect(planImport([item], "own", held).update).toHaveLength(1);
    expect(planImport([{ ...item, evidence: undefined }], "own", held).unchanged).toHaveLength(1);
  });
});

describe("a goal the member tagged themselves", () => {
  it("is no change when the library names no goal", async () => {
    const { planImport } = await import("./memberTaskImport");
    const held = [{ id: "mt-1", externalId: "s-2", title: "Book the potluck", tier: "priority" as const, dueOn: null, status: "open" as const, memberEdited: false, requestedBy: null,
      origin: { ref: null, quote: null, date: null, seasonGoalId: "g-mine" } }];
    expect(planImport([{ id: "s-2", title: "Book the potluck", priority: "Medium", status: "Open" }], "own", held).unchanged).toHaveLength(1);
    expect(planImport([{ id: "s-2", title: "Book the potluck", priority: "Medium", status: "Open", season_goal_id: "g-other" }], "own", held).update).toHaveLength(1);
  });
});
