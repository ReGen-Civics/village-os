/**
 * A YES COVERS WHAT IS ACTUALLY WRITTEN (the coordinator, 9 Dec 2026; server/lib/agentTargetRead.ts).
 *
 *   rules       which writes read their target, through which GET, picking which one thing
 *   edited      a target edited between the Yes and the write is never written: the agent is told to ask again,
 *               and the person's next Yes covers it as it is now
 *   steady      a clock in the read's answer does not refuse the write
 *   unreadable  a target unreadable at the Yes and readable at the write is refused
 *   batch       admin_batch is bound the same way, and nothing in the batch is written
 *   card        the card says whether the target was read
 */
import { describe, expect, it } from "vitest";
import { fakePersonYes } from "../db/personYesFixture";
import { handleMcpMessage, type RouteAnswer, type ToolContext } from "./agentMcp";
import { pickTarget, readTarget, targetRuleFor } from "./agentTargetRead";
import { CONFIRM_REASON_SENTENCE, createConfirmSpendBook, mintConfirmToken, verifyConfirmToken, type AgentScope } from "./agentTokens";
import { DEFAULT_AGENT_ADMIN_PATHS } from "../../shared/agentAdmin";

const SECRET = "test-secret-for-target-reads"; // module-review-ok: a throwaway confirm-token key; every route here is a stand-in
const info = { name: "Example Village", version: "1.3.0" };
const rpc = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const ask = (name: string, args: Record<string, unknown>, scopes: AgentScope[], ctx: ToolContext) => handleMcpMessage(rpc(name, args), { scopes, info, ctx }) as Promise<any>;
const out = (r: any) => r.result.structuredContent;

/** A holder with full access whose FAQ pathways live in `state`, read through GET /api/admin/faqs. */
function holder(opts: { readable?: () => boolean; clock?: () => string } = {}) {
  const state: Record<string, Array<{ q: string; a: string }>> = { steward: [{ q: "Who decides?", a: "The circle." }], land: [{ q: "Where?", a: "By the creek." }] };
  const yes = fakePersonYes("waiting");
  const writes: Array<{ method: string; path: string; body?: any }> = [];
  const spend = createConfirmSpendBook();
  const dispatch: ToolContext["dispatch"] = async (method, path, body) => {
    if (method === "GET" && path === "/api/admin/faqs") {
      if (opts.readable && !opts.readable()) return { status: 500, body: { error: "down" } } as RouteAnswer;
      return { status: 200, body: { ...state, ...(opts.clock ? { now: opts.clock() } : {}) } };
    }
    if (method === "PUT" && path.startsWith("/api/admin/faqs/")) {
      writes.push({ method, path, body });
      state[path.split("/").pop()!] = (body as { faqs: Array<{ q: string; a: string }> }).faqs;
      return { status: 200, body: { ok: true } };
    }
    return { status: 404, body: { error: "Not found" } };
  };
  const ctx: ToolContext = {
    dispatch,
    targetState: (method, path) => readTarget({ dispatch }, method, path),
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-ops", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-ops", echo });
      if (!c.ok) return { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
      return spend.spend(String(token)) ? { ok: true } : { ok: false, reason: "spent", sentence: CONFIRM_REASON_SENTENCE.spent };
    },
    holderId: "u-ops",
    adminPaths: async () => DEFAULT_AGENT_ADMIN_PATHS,
    applicantDataOpen: async () => false,
    recordAction: async () => undefined,
    personYes: yes.personYes,
    leadApproved: { on: async () => false, seat: async () => null, recorded: async () => undefined, settled: async () => undefined },
    fullAccess: { on: async () => true, recorded: async () => undefined },
  };
  return { ctx, state, writes, yes };
}

const approval = { approvedBy: "The lead", approvalNote: "Yes, replace the steward questions." };
const put = (path: string, faqs: unknown) => ({ summary: "Replace the steward pathway's questions.", method: "PUT", path, body: { faqs, ...approval } });
const STEWARD = put("/api/admin/faqs/steward", [{ q: "Who decides?", a: "The circle, by consent." }]);

describe("which writes read their target", () => {
  it("names the read and the one thing it picks, and leaves an unlisted write unread", () => {
    expect(targetRuleFor("POST", "/api/admin/org/drafts/d1/changes")).toMatchObject({ rule: { read: "/api/admin/org/drafts", pick: "id" }, params: { id: "d1" } });
    expect(targetRuleFor("PUT", "/api/admin/faqs/steward")).toMatchObject({ params: { pathway: "steward" } });
    expect(targetRuleFor("PUT", "/api/admin/something/else")).toBeNull();
    expect(targetRuleFor("GET", "/api/admin/faqs/steward")).toBeNull();
  });

  it("picks the draft by id out of a list, a pathway by name out of an object, a dial by key at any depth", () => {
    expect(pickTarget([{ id: "d0", status: "open" }, { id: "d1", status: "open", changes: [] }], "d1")).toEqual({ id: "d1", status: "open", changes: [] });
    expect(pickTarget({ steward: [1], land: [2] }, "land")).toEqual([2]);
    expect(pickTarget({ variables: [{ key: "a.b", value: 1 }, { key: "c.d", value: 2 }] }, "c.d")).toEqual({ key: "c.d", value: 2 });
    expect(pickTarget({ variables: [] }, "x")).toBeUndefined();
  });
});

describe("a Yes covers the target as it was when the person said it", () => {
  it("writes once when nothing moved, and the card says the target was read", async () => {
    const h = holder();
    const first = out(await ask("admin_request", STEWARD, ["admin"], h.ctx));
    expect(first.targetRead).toBe("seen");
    expect(h.yes.rows[0]!.asked.detail?.writes?.[0]?.target).toBe("seen");
    h.yes.press(h.yes.rows[0]!.id, true);
    const second = out(await ask("admin_request", { ...STEWARD, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.written).toBe(true);
    expect(h.writes).toHaveLength(1);
  });

  it("an edit to the target after the Yes writes nothing, and the next Yes covers it as it is now", async () => {
    const h = holder();
    const first = out(await ask("admin_request", STEWARD, ["admin"], h.ctx));
    h.yes.press(h.yes.rows[0]!.id, true);
    // Somebody else rewords the steward pathway between the Yes and the write.
    h.state.steward = [{ q: "Who decides?", a: "The steward, alone." }];
    const second = out(await ask("admin_request", { ...STEWARD, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail.code).toBe("person_yes_missing");
    expect(second.error).toContain("edited since the person was asked");
    expect(h.writes).toEqual([]);
    // Asked again, the person reads it as it is now; their new Yes writes it.
    const again = out(await ask("admin_request", STEWARD, ["admin"], h.ctx));
    expect(h.yes.rows).toHaveLength(2);
    h.yes.press(h.yes.rows[1]!.id, true);
    const third = out(await ask("admin_request", { ...STEWARD, confirmToken: again.confirmToken }, ["admin"], h.ctx));
    expect(third.written).toBe(true);
    expect(h.writes).toHaveLength(1);
  });

  it("an edit to another pathway does not refuse this one", async () => {
    const h = holder();
    const first = out(await ask("admin_request", STEWARD, ["admin"], h.ctx));
    h.yes.press(h.yes.rows[0]!.id, true);
    h.state.land = [{ q: "Where?", a: "The ridge." }];
    expect(out(await ask("admin_request", { ...STEWARD, confirmToken: first.confirmToken }, ["admin"], h.ctx)).written).toBe(true);
  });

  it("a clock in the read's answer does not refuse the write", async () => {
    let tick = 0;
    const h = holder({ clock: () => `2026-12-09T15:0${tick++}:00.000Z` });
    const first = out(await ask("admin_request", put("/api/admin/faqs/steward", [{ q: "x", a: "y" }]), ["admin"], h.ctx));
    h.yes.press(h.yes.rows[0]!.id, true);
    // The steward pathway is picked by name, so the clock never enters its state; the whole answer is not the target.
    expect(out(await ask("admin_request", { ...put("/api/admin/faqs/steward", [{ q: "x", a: "y" }]), confirmToken: first.confirmToken }, ["admin"], h.ctx)).written).toBe(true);
  });

  it("a target unreadable at the Yes and readable at the write is refused, never written", async () => {
    let up = false;
    const h = holder({ readable: () => up });
    const first = out(await ask("admin_request", STEWARD, ["admin"], h.ctx));
    expect(first.targetRead).toBe("unreadable");
    h.yes.press(h.yes.rows[0]!.id, true);
    up = true;
    const second = out(await ask("admin_request", { ...STEWARD, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail.code).toBe("person_yes_missing");
    expect(h.writes).toEqual([]);
  });

  it("binds a batch the same way: an edit to one target after the Yes writes none of the batch", async () => {
    const h = holder();
    const land = put("/api/admin/faqs/land", [{ q: "Where?", a: "By the river." }]);
    const args = { summary: "Replace the steward and land questions.", writes: [STEWARD, land] };
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    expect(first.writes.map((w: any) => w.target)).toEqual(["seen", "seen"]);
    h.yes.press(h.yes.rows[0]!.id, true);
    h.state.land = [{ q: "Where?", a: "Somewhere else." }];
    const second = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail.code).toBe("person_yes_missing");
    expect(h.writes).toEqual([]);
  });
});
