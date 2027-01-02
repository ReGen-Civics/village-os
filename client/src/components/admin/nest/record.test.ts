/**
 * WHAT AGENTS DID, as rows (record.ts): newest first, every act and every refusal, and no direction invented.
 */
import { describe, expect, it } from "vitest";
import { buildRecord, filterRecord, kindOf, peopleOf } from "./record";
import type { AgentAction } from "./agentReads";
import { DEFAULT_AGENT_ADMIN_PATHS } from "@shared/agentAdmin";

const act = (over: Partial<AgentAction>): AgentAction => ({
  id: "a1",
  tokenId: "tok-1",
  actorUserId: "ops",
  scope: "admin",
  tool: "admin_request",
  method: "GET",
  path: "/api/admin/member-tasks/access",
  subjectUserId: null,
  state: "done",
  createdAt: "2026-11-20T10:00:00Z",
  undoneAt: null,
  undoneByUserId: null,
  ...over,
});

const players = [
  { id: "ops", name: "Ops agent" },
  { id: "rye", name: "Rye" },
  { id: "jess", name: "Jess" },
];

describe("the record's rows", () => {
  it("merges acts and approved writes newest first", () => {
    const rows = buildRecord({
      actions: [act({ id: "old", createdAt: "2026-11-19T09:00:00Z" }), act({ id: "new", createdAt: "2026-11-20T14:00:00Z", method: "PUT", path: "/api/admin/member-tasks/access/jess", subjectUserId: "jess" })],
      approvals: [{ writeKey: "w1", at: "2026-11-20T12:00:00Z", what: "Changed a role card", target: "Gardener", approvedBy: "Rye", approvalNote: "yes, go", text: "" }],
      agentIds: ["ops"],
      players,
      paths: DEFAULT_AGENT_ADMIN_PATHS.paths,
    });
    expect(rows.map((r) => r.key)).toEqual(["act:new", "approved:w1", "act:old"]);
    expect(rows[0]).toMatchObject({ kind: "pressed", actorIsAgent: true, aboutName: "Jess", pathLabel: "Turn a member's task board on or off" });
    expect(rows[1]).toMatchObject({ kind: "approved", approvedBy: "Rye", approvalNote: "yes, go" });
  });

  it("never names a director the record does not hold", () => {
    const [row] = buildRecord({ actions: [act({})], approvals: [], agentIds: ["ops"], players, paths: [] });
    expect(row.approvedBy).toBeNull();
    expect(row.approvalNote).toBeNull();
  });

  it("names the rule a refused path falls under, and only then", () => {
    const rows = buildRecord({
      actions: [
        act({ id: "r1", state: "refused", method: "PUT", path: "/api/admin/players/jess/role" }),
        act({ id: "r2", state: "refused", method: "POST", path: "/api/admin/somewhere-unlisted" }),
      ],
      approvals: [],
      agentIds: ["ops"],
      players,
      paths: [],
    });
    const byId = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(byId["act:r1"].ruleWords).toMatch(/always a person's act/);
    expect(byId["act:r2"].ruleWords).toBeNull();
  });

  it("reads a kind from the state and the method", () => {
    expect(kindOf({ state: "done", method: "GET", tool: "admin_request" })).toBe("read");
    expect(kindOf({ state: "done", method: "PUT", tool: "admin_request" })).toBe("pressed");
    expect(kindOf({ state: "done", method: null, tool: "suggest_task" })).toBe("pressed");
    expect(kindOf({ state: "asked", method: "PUT", tool: "admin_request" })).toBe("asked");
    expect(kindOf({ state: "undone", method: null, tool: "suggest_task" })).toBe("undone");
  });

  it("reads an admin_read row as a read, GET or HEAD, and its refusal as a refusal", () => {
    expect(kindOf({ state: "done", method: "GET", tool: "admin_read" })).toBe("read");
    expect(kindOf({ state: "done", method: "HEAD", tool: "admin_read" })).toBe("read");
    expect(kindOf({ state: "refused", method: "PUT", tool: "admin_read" })).toBe("refused");
    // Another tool's row is never a read by its method alone.
    expect(kindOf({ state: "done", method: "GET", tool: "suggest_task" })).toBe("pressed");
  });

  it("gives an admin_read row the path's own words, as it does for admin_request", () => {
    const rows = buildRecord({
      actions: [act({ id: "r1", tool: "admin_read", path: "/api/sessions", createdAt: "2026-11-20T10:00:02Z" }), act({ id: "r2", tool: "admin_request", path: "/api/sessions", createdAt: "2026-11-20T10:00:01Z" })],
      approvals: [],
      agentIds: [],
      players,
      paths: [],
    });
    const label = rows.find((r) => r.tool === "admin_request")!.pathLabel;
    expect(label).toBeTruthy();
    expect(rows.map((r) => [r.tool, r.kind, r.pathLabel])).toEqual([
      ["admin_read", "read", label],
      ["admin_request", "read", label],
    ]);
  });

  it("filters by agent, by person and by kind", () => {
    const rows = buildRecord({
      actions: [
        act({ id: "1", actorUserId: "ops" }),
        act({ id: "2", actorUserId: "rye", subjectUserId: "jess" }),
        act({ id: "3", actorUserId: "ops", state: "refused" }),
      ],
      approvals: [],
      agentIds: ["ops"],
      players,
      paths: [],
    });
    expect(filterRecord(rows, { agent: "ops" }).map((r) => r.key).sort()).toEqual(["act:1", "act:3"]);
    // Rye's own connector acts for Rye; the act touched Jess.
    expect(filterRecord(rows, { who: "rye" }).map((r) => r.key)).toEqual(["act:2"]);
    expect(filterRecord(rows, { who: "jess" }).map((r) => r.key)).toEqual(["act:2"]);
    expect(filterRecord(rows, { kind: "refused" }).map((r) => r.key)).toEqual(["act:3"]);
    expect(peopleOf(rows).map((p) => p.name)).toEqual(["Jess", "Rye"]);
  });
});
