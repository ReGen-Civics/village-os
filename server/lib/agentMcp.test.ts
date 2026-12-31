/**
 * The connector's protocol and tool table, against a fake holder's routes
 * (addendum v6, B4). What each case pins:
 *
 *   check 31  a moon.read token lists no write tool, and a write tool is
 *             refused to a token without its scope
 *   check 31  a write answers the echo first and writes only on the
 *             matching confirm; a replay after its own write is refused
 *   check 32  no tool names a route that sends, approves, issues, pays or
 *             touches a pay route, and no result carries a redacted key
 *   protocol  initialize names the village, notifications take no answer,
 *             an unknown method is an error
 */
import { describe, expect, it } from "vitest";
import { handleMcpMessage, MCP_TOOLS, isRedactedKey, redactToolResult, matchCircle, toolsFor, type RouteAnswer, type ToolContext } from "./agentMcp";
import { CONFIRM_REASON_SENTENCE, CONFIRM_TTL_MS, createConfirmSpendBook, mintConfirmToken, verifyConfirmToken, type AgentScope } from "./agentTokens";
import { DEFAULT_AGENT_ADMIN_PATHS } from "../../shared/agentAdmin";

const SECRET = "test-secret-for-confirm-tokens";

/** A holder with a board of one open task, whose routes are recorded. */
function holder(initial: { status?: string; version?: number } = {}) {
  const task = { id: "t-1", title: "Water the seedlings", status: initial.status ?? "open", version: initial.version ?? 3 };
  const calls: Array<{ method: string; path: string; body?: any }> = [];
  const dispatch: ToolContext["dispatch"] = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "GET" && path === "/api/member-tasks/me") {
      const list = { open: task.status === "open" ? [task] : [], done: task.status === "done" ? [task] : [], removed: task.status === "removed" ? [task] : [] };
      return { status: 200, body: { on: true, ...list } };
    }
    if (method === "POST" && path === `/api/member-tasks/me/${task.id}/done`) {
      if ((body as { version?: number } | undefined)?.version !== task.version) return { status: 409, body: { error: "version_conflict" } };
      task.status = "done";
      task.version += 1;
      return { status: 200, body: { task } };
    }
    if (method === "GET" && path === "/api/me/moon") {
      return { status: 200, body: { recap: { id: "r-1", amountMinor: 120000, payRoute: "local_contractor", items: [{ text: "Fixed the pump", legal_name: "X", billingAddress: "Y", minutes: 30 }] } } };
    }
    return { status: 404, body: { error: "Not found" } } as RouteAnswer;
  };
  const ctx: ToolContext = {
    dispatch,
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-1", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-1", echo });
      return c.ok ? { ok: true } : { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
    },
  };
  return { task, calls, ctx };
}

const info = { name: "Example Village", version: "1.2.0" };
const rpc = (method: string, params?: unknown, id: number | null = 1) => ({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, ...(params === undefined ? {} : { params }) });
// A write names what it does in plain words (admin_request's `summary`); a case that is not about it gets a default.
const callTool = (name: string, args: Record<string, unknown>) =>
  rpc("tools/call", { name, arguments: name === "admin_request" && args.method !== "GET" && !("summary" in args) ? { summary: "Switch on Ana's task board.", ...args } : args });

async function ask(message: unknown, scopes: AgentScope[], ctx: ToolContext) {
  return handleMcpMessage(message, { scopes, info, ctx }) as Promise<any>;
}

describe("the connector protocol", () => {
  it("initializes with the village's own name and the version the client asked for", async () => {
    const { ctx } = holder();
    const r = await ask(rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } }), ["moon.read"], ctx);
    expect(r.result.serverInfo).toEqual(info);
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities.tools).toBeTruthy();
    const unknown = await ask(rpc("initialize", { protocolVersion: "1999-01-01" }), ["moon.read"], ctx);
    expect(unknown.result.protocolVersion).toBe("2025-11-25");
    // The revision before resource metadata is not offered back.
    const old = await ask(rpc("initialize", { protocolVersion: "2025-03-26" }), ["moon.read"], ctx);
    expect(old.result.protocolVersion).toBe("2025-11-25");
  });

  it("marks the writes that can change or remove what is there, and Sera's as writing at once", async () => {
    const { ctx } = holder();
    const r = await ask(rpc("tools/list"), ["admin", "sera.undoable", "tasks.write"], ctx);
    const hint = (name: string) => r.result.tools.find((t: any) => t.name === name)?.annotations.destructiveHint;
    expect(hint("admin_request")).toBe(true);
    expect(hint("set_board_access")).toBe(true);
    expect(hint("undo_sera_action")).toBe(true);
    expect(hint("suggest_task")).toBe(false);
    for (const t of MCP_TOOLS.filter((x) => x.scope === "sera.undoable")) expect(t.writesAtOnce, t.name).toBe(true);
    for (const t of MCP_TOOLS.filter((x) => x.scope !== "sera.undoable")) expect(t.writesAtOnce, t.name).toBeFalsy();
  });

  it("takes a notification without an answer and refuses an unknown method", async () => {
    const { ctx } = holder();
    expect(await ask(rpc("notifications/initialized", undefined, null), ["moon.read"], ctx)).toBeNull();
    const r = await ask(rpc("resources/list"), ["moon.read"], ctx);
    expect(r.error.code).toBe(-32601);
    const bad = await ask([rpc("ping")], ["moon.read"], ctx);
    expect(bad.error.code).toBe(-32600);
  });
});

describe("scopes decide the tools (check 31)", () => {
  it("lists no write tool for a token with only moon.read", async () => {
    const { ctx } = holder();
    const r = await ask(rpc("tools/list"), ["moon.read"], ctx);
    const names = r.result.tools.map((t: any) => t.name);
    expect(names).toEqual(["get_my_moon", "get_my_seats", "get_season"]);
    for (const t of r.result.tools) expect(t.annotations.readOnlyHint).toBe(true);
  });

  it("refuses a write tool to a token without tasks.write, and calls no route", async () => {
    const { ctx, calls } = holder();
    const r = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done" }), ["moon.read"], ctx);
    expect(r.error.code).toBe(-32602);
    expect(r.error.message).toContain("tasks.write");
    expect(calls).toEqual([]);
  });

  it("lists the board tool for tasks.write", () => {
    expect(toolsFor(["tasks.write"]).map((t) => t.name)).toEqual(["mark_my_task", "hand_task_to_role"]);
  });
});

describe("a write answers the echo first (check 31)", () => {
  it("writes nothing without a confirm token, then exactly once on the matching confirm", async () => {
    const h = holder();
    const first = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done" }), ["tasks.write"], h.ctx);
    const asked = first.result.structuredContent;
    expect(first.result.isError).toBe(false);
    expect(asked.confirmRequired).toBe(true);
    expect(asked.echo).toEqual({ taskId: "t-1", title: "Water the seedlings", from: "open", action: "done", reason: null, note: null, version: 3 });
    expect(h.calls.filter((c) => c.method === "POST")).toEqual([]);

    const second = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done", confirmToken: asked.confirmToken }), ["tasks.write"], h.ctx);
    expect(second.result.isError).toBe(false);
    expect(second.result.structuredContent.written).toBe(true);
    const posts = h.calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ path: "/api/member-tasks/me/t-1/done", body: { version: 3, context: { surface: "assistant" } } });

    // The same token again: the task is done and its version moved, so nothing writes.
    const replay = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done", confirmToken: asked.confirmToken }), ["tasks.write"], h.ctx);
    expect(replay.result.isError).toBe(true);
    expect(h.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("refuses a token minted for different arguments", async () => {
    const h = holder();
    const first = await ask(callTool("mark_my_task", { taskId: "t-1", action: "remove", reason: "done_elsewhere" }), ["tasks.write"], h.ctx);
    const token = first.result.structuredContent.confirmToken;
    const other = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done", confirmToken: token }), ["tasks.write"], h.ctx);
    expect(other.result.isError).toBe(true);
    expect(other.result.structuredContent.detail.reason).toBe("echo_mismatch");
    expect(h.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("refuses a token that is not this server's", async () => {
    const h = holder();
    const r = await ask(callTool("mark_my_task", { taskId: "t-1", action: "done", confirmToken: "forged.token" }), ["tasks.write"], h.ctx);
    expect(r.result.isError).toBe(true);
    expect(h.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("says when the action does not apply to the task's status", async () => {
    const h = holder({ status: "open" });
    const r = await ask(callTool("mark_my_task", { taskId: "t-1", action: "undo" }), ["tasks.write"], h.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain("open");
  });
});

describe("no tool sends, approves, issues, pays or touches a pay route (check 32)", () => {
  const NEVER = /send|approve|issue|pay|invoice|return|take-?back|mark-?paid|pay-?route|routes\/|settle|cash/i;
  /**
   * THE ONE TOOL THAT SENDS (the lead, 24 Dec 2026: "You definitely need to be able to do this for me from my account when
   * I give you explicit permissions to do so!"): a person's own letters to applicants, on their quoted yes. It is excused
   * the word "send" at the start of its name and nothing else; its routes are held to the whole rule like every tool's.
   */
  const SENDS_BY_NAME: Record<string, RegExp> = { send_applicant_letters: /^send_/ };

  it("names no such route anywhere in the table", () => {
    for (const t of MCP_TOOLS) {
      for (const r of t.routes) expect(r, `${t.name} names ${r}`).not.toMatch(NEVER);
      expect(SENDS_BY_NAME[t.name] ? t.name.replace(SENDS_BY_NAME[t.name]!, "") : t.name).not.toMatch(NEVER);
    }
  });

  it("only the letters' token may come back unspent: every write it covers is held once by the mail record", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const files = readdirSync(__dirname).filter((f) => /^agentMcp.*\.ts$/.test(f) && !f.endsWith(".test.ts"));
    expect(files.filter((f) => /again: true/.test(readFileSync(`${__dirname}/${f}`, "utf8")))).toEqual(["agentMcpLetters.ts"]);
  });

  it("CONTROL: the one named sender is excused its one word and no other, and no other tool is excused it", () => {
    expect(Object.keys(SENDS_BY_NAME)).toEqual(["send_applicant_letters"]);
    expect(MCP_TOOLS.filter((t) => /send/i.test(t.name)).map((t) => t.name)).toEqual(["send_applicant_letters"]);
    expect("send_applicant_letters".replace(/^send_/, "")).not.toMatch(NEVER);
    for (const planted of ["send_invoice", "send_recap_paid"]) expect(planted.replace(/^send_applicant_letters$/, "")).toMatch(NEVER);
  });

  it("carries no redacted key in a result, at any depth", async () => {
    const { ctx } = holder();
    const r = await ask(callTool("get_my_moon", {}), ["moon.read"], ctx);
    const text = r.result.content[0].text as string;
    for (const k of ["amountMinor", "payRoute", "legal_name", "billingAddress"]) expect(text).not.toContain(k);
    expect(r.result.structuredContent.moon.recap.items[0]).toEqual({ text: "Fixed the pump", minutes: 30 });
  });

  it("never carries a member's private detail", () => {
    expect(redactToolResult({ tasks: [{ title: "Call the vet", privateDetail: "her number", private_detail: "x" }] })).toEqual({ tasks: [{ title: "Call the vet" }] });
  });

  it("redacts the pack's forbidden keys and the connector's own", () => {
    const out = redactToolResult({ ok: 1, nested: [{ currency: "USD", taxId: "x", legalName: "y", address: "z", route: "r", keep: true }] });
    expect(out).toEqual({ ok: 1, nested: [{ keep: true }] });
  });

  it("reads a key word by word: money stays hidden, words that only look like money show (8 Dec 2026)", () => {
    const money = ["pay", "payment", "payments", "payout", "payoutRoute", "amount", "amountMinor", "pay_amount", "total-fee", "fxRate", "priceUsd", "salary", "bankAccount", "iban", "taxId", "paywall", "payamount", "PAYMENT"];
    for (const k of money) expect(isRedactedKey(k), k).toBe(true);
    const shown = ["payload", "feedback", "syntax", "generatedAt", "operator", "separateLine", "feedbackId", "payloads"];
    for (const k of shown) expect(isRedactedKey(k), k).toBe(false);
    // An org draft's change keeps its payload, and the money inside it still goes.
    expect(redactToolResult({ echo: { body: { changes: [{ op: "create_seat", payload: { name: "Steward", payAmount: 5, feedback: "ok" } }] } } })).toEqual({
      echo: { body: { changes: [{ op: "create_seat", payload: { name: "Steward", feedback: "ok" } }] } },
    });
  });

  it("drops what an account holds, read word by word, and shows a word that only contains it", () => {
    const held = ["balance", "balances", "recognitionBalance", "token_balance", "onchain-balances", "balanceUnits", "BALANCE"];
    for (const k of held) expect(isRedactedKey(k), k).toBe(true);
    const shown = ["balanced", "unbalanced", "rebalanceAt", "budget", "decimals"];
    for (const k of shown) expect(isRedactedKey(k), k).toBe(false);
    expect(redactToolResult({ gratitude: { balance: 5, decimals: 0, budget: 3 }, accounts: [{ name: "Kitchen", balances: { credits: 12 } }], presets: { balanced: { tier: 6 } } })).toEqual({
      gratitude: { decimals: 0, budget: 3 },
      accounts: [{ name: "Kitchen" }],
      presets: { balanced: { tier: 6 } },
    });
  });
});

describe("admin_request (check 52)", () => {
  function admin() {
    const h = holder();
    const actions: Array<{ state: string; method: string | null; path: string | null }> = [];
    const routeCalls: Array<{ method: string; path: string; body?: unknown }> = [];
    const ctx: ToolContext = {
      ...h.ctx,
      holderId: "agent-1",
      adminPaths: async () => DEFAULT_AGENT_ADMIN_PATHS,
      recordAction: async (a) => {
        actions.push({ state: a.state, method: a.method, path: a.path });
      },
      dispatch: async (method, path, body) => {
        routeCalls.push({ method, path, body });
        if (method === "GET" && path === "/api/admin/member-tasks/access") return { status: 200, body: { on: ["u-1"] } };
        if (method === "PUT" && path === "/api/admin/member-tasks/access/u-2") return { status: 200, body: { userId: "u-2", on: true } };
        return { status: 404, body: { error: "Not found" } };
      },
    };
    return { ctx, actions, routeCalls };
  }

  it("is listed only for the admin scope", () => {
    expect(toolsFor(["moon.read", "tasks.write"]).map((t) => t.name)).not.toContain("admin_request");
    expect(toolsFor(["admin"]).map((t) => t.name)).toEqual(["admin_request", "admin_batch", "propose_changes", "read_proposal_lessons", "read_proposal_queue", "discard_my_proposals", "accept_proposals", "read_seat_terms"]);
  });

  it("reads an allowed path at once and records the call", async () => {
    const a = admin();
    const r = await ask(callTool("admin_request", { method: "GET", path: "/api/admin/member-tasks/access" }), ["admin"], a.ctx);
    expect(r.result.isError).toBe(false);
    expect(r.result.structuredContent).toEqual({ on: ["u-1"] });
    expect(a.actions).toEqual([{ state: "done", method: "GET", path: "/api/admin/member-tasks/access" }]);
  });

  it("writes nothing without the confirm token, then once on the confirm, recording each call", async () => {
    const a = admin();
    const args = { method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true } };
    const first = await ask(callTool("admin_request", args), ["admin"], a.ctx);
    expect(first.result.structuredContent.confirmRequired).toBe(true);
    expect(a.routeCalls).toEqual([]);
    const second = await ask(callTool("admin_request", { ...args, confirmToken: first.result.structuredContent.confirmToken }), ["admin"], a.ctx);
    expect(second.result.structuredContent.written).toBe(true);
    expect(a.routeCalls).toEqual([{ method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true } }]);
    const changed = await ask(callTool("admin_request", { ...args, body: { on: false }, confirmToken: first.result.structuredContent.confirmToken }), ["admin"], a.ctx);
    expect(changed.result.isError).toBe(true);
    expect(a.routeCalls).toHaveLength(1);
    expect(a.actions.map((x) => x.state)).toEqual(["asked", "done", "refused"]);
  });

  it("takes a read without a summary", async () => {
    const a = admin();
    const r = await ask(callTool("admin_request", { method: "GET", path: "/api/admin/member-tasks/access" }), ["admin"], a.ctx);
    expect(r.result.isError).toBe(false);
  });

  it("refuses a write with no summary, and puts the summary in the preview and never in the route's body", async () => {
    const a = admin();
    const args = { method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true } };
    const bare = await ask(callTool("admin_request", { ...args, summary: "" }), ["admin"], a.ctx);
    expect(bare.result.isError).toBe(true);
    expect(bare.result.structuredContent.detail.code).toBe("summary_required");
    const full = { ...args, summary: "Give Ana a task board." };
    const first = await ask(callTool("admin_request", full), ["admin"], a.ctx);
    expect(first.result.structuredContent.summary).toBe("Give Ana a task board.");
    expect(first.result.structuredContent.message.startsWith("Give Ana a task board.")).toBe(true);
    await ask(callTool("admin_request", { ...full, confirmToken: first.result.structuredContent.confirmToken }), ["admin"], a.ctx);
    expect(a.routeCalls).toEqual([{ method: "PUT", path: args.path, body: { on: true } }]);
  });

  it("takes the summary from body.summary for a client whose cached schema has no summary, and never forwards it", async () => {
    // Built by hand: callTool would add a top-level summary.
    const raw = (args: Record<string, unknown>) => rpc("tools/call", { name: "admin_request", arguments: args });
    const a = admin();
    const args = { method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true, summary: "Give Ana a task board." } };
    const first = await ask(raw(args), ["admin"], a.ctx);
    expect(first.result.isError).toBe(false);
    expect(first.result.structuredContent.summary).toBe("Give Ana a task board.");
    const done = await ask(raw({ ...args, confirmToken: first.result.structuredContent.confirmToken }), ["admin"], a.ctx);
    expect(done.result.isError).toBe(false);
    expect(a.routeCalls).toEqual([{ method: "PUT", path: args.path, body: { on: true } }]);
    const neither = await ask(raw({ ...args, body: { on: true } }), ["admin"], a.ctx);
    expect(neither.result.structuredContent.detail.code).toBe("summary_required");
    expect(a.routeCalls).toHaveLength(1);
  });

  it("refuses a path a person must take, and one not on the list, calling no route", async () => {
    const a = admin();
    const erase = await ask(callTool("admin_request", { method: "DELETE", path: "/api/admin/players/u-9" }), ["admin"], a.ctx);
    expect(erase.result.isError).toBe(true);
    expect(erase.result.structuredContent.detail.code).toBe("always_a_person");
    const fresh = await ask(callTool("admin_request", { method: "POST", path: "/api/admin/events", body: {} }), ["admin"], a.ctx);
    expect(fresh.result.structuredContent.detail.code).toBe("not_allowed");
    expect(a.routeCalls).toEqual([]);
    expect(a.actions.map((x) => x.state)).toEqual(["refused", "refused"]);
  });

  it("writes once per confirm token: the same token sent again is refused, even with nothing changed", async () => {
    const a = admin();
    // The route's wiring: a token is spent the moment it verifies.
    const book = createConfirmSpendBook();
    const verify = a.ctx.verifyConfirm;
    a.ctx.verifyConfirm = (tool, token, echo) => {
      const c = verify(tool, token, echo);
      if (c.ok && !book.spend(String(token))) return { ok: false, reason: "spent", sentence: CONFIRM_REASON_SENTENCE.spent };
      return c;
    };
    const args = { method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true } };
    const first = await ask(callTool("admin_request", args), ["admin"], a.ctx);
    const token = first.result.structuredContent.confirmToken;
    expect((await ask(callTool("admin_request", { ...args, confirmToken: token }), ["admin"], a.ctx)).result.isError).toBe(false);
    const again = await ask(callTool("admin_request", { ...args, confirmToken: token }), ["admin"], a.ctx);
    expect(again.result.isError).toBe(true);
    expect(again.result.structuredContent.detail.reason).toBe("spent");
    expect(a.routeCalls).toHaveLength(1);
  });

  it("dispatches no path with a query string", async () => {
    const a = admin();
    const r = await ask(callTool("admin_request", { method: "GET", path: "/api/admin/member-tasks/access?userId=u-9" }), ["admin"], a.ctx);
    expect(r.result.isError).toBe(true);
    expect(a.routeCalls).toEqual([]);
  });

  it("leaves a write marked for a person to a person", async () => {
    const a = admin();
    a.ctx.adminPaths = async () => ({ paths: [{ method: "POST", path: "/api/admin/events", confirm: "person", label: "Put a gathering on the calendar" }] });
    const r = await ask(callTool("admin_request", { method: "POST", path: "/api/admin/events", body: { title: "x" } }), ["admin"], a.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.detail.code).toBe("person_confirms");
    expect(a.routeCalls).toEqual([]);
  });
});

describe("sera.undoable (check 56)", () => {
  it("opens exactly the closed list, and no other scope opens any of it", () => {
    expect(toolsFor(["sera.undoable"]).map((t) => t.name)).toEqual(["link_sera_person", "suggest_task", "set_board_access", "draft_agenda_item", "suggest_moon_item", "undo_sera_action"]);
    for (const s of ["moon.read", "tasks.write", "admin", "moon.write", "moon.review"] as const) {
      expect(toolsFor([s]).some((t) => t.scope === "sera.undoable")).toBe(false);
    }
    // No Sera tool names a route: they reach only server/lib/seraAgent.ts, which notifies nobody.
    for (const t of toolsFor(["sera.undoable"])) expect(t.routes).toEqual([]);
  });

  it("hands each call to the Sera port and never to a route", async () => {
    const h = holder();
    const seen: string[] = [];
    const ctx: ToolContext = {
      ...h.ctx,
      sera: {
        run: async (tool) => {
          seen.push(tool);
          return { ok: true, result: { written: true, actionId: "aac-1" } };
        },
        undo: async (id) => (id === "aac-1" ? { ok: true } : { ok: false, error: "There is no such Sera action." }),
      },
    };
    const r = await ask(callTool("suggest_task", { userId: "u-2", title: "x" }), ["sera.undoable"], ctx);
    expect(r.result.isError).toBe(false);
    const u = await ask(callTool("undo_sera_action", { actionId: "nope" }), ["sera.undoable"], ctx);
    expect(u.result.isError).toBe(true);
    expect(seen).toEqual(["suggest_task"]);
    expect(h.calls).toEqual([]);
  });
});


describe("moon.write and moon.review", () => {
  function moon(previewHash = "ph-1") {
    const h = holder();
    const posts: Array<{ path: string; body: any }> = [];
    const ctx: ToolContext = {
      ...h.ctx,
      dispatch: async (method, path, body) => {
        if (method === "POST" && path === "/api/me/moon/2026-10/import") {
          posts.push({ path, body });
          return (body as any)?.confirm
            ? { status: 200, body: { written: true, added: 1 } }
            : { status: 200, body: { written: false, previewHash, preview: { add: [{ text: "Wrote the report" }], merge: [], skip: [] } } };
        }
        if (path.startsWith("/api/moon-review/")) return { status: 404, body: { error: "Not found" } };
        return { status: 404, body: { error: "Not found" } };
      },
    };
    return { ctx, posts };
  }

  it("imports a pack in two calls: the preview writes nothing, the confirm sends the preview's hash", async () => {
    const m = moon();
    const first = await ask(callTool("import_moon_pack", { cycleId: "2026-10", pack: { v: 1 } }), ["moon.write"], m.ctx);
    expect(first.result.structuredContent.confirmRequired).toBe(true);
    expect(m.posts.map((p) => p.body.confirm ?? false)).toEqual([false]);
    const second = await ask(callTool("import_moon_pack", { cycleId: "2026-10", pack: { v: 1 }, confirmToken: first.result.structuredContent.confirmToken }), ["moon.write"], m.ctx);
    expect(second.result.structuredContent.written).toBe(true);
    expect(m.posts.at(-1)!.body).toEqual({ pack: { v: 1 }, confirm: true, previewHash: "ph-1" });
  });

  it("refuses the confirm when the preview has changed since the first call", async () => {
    const m1 = moon("ph-1");
    const first = await ask(callTool("import_moon_pack", { cycleId: "2026-10", pack: { v: 1 } }), ["moon.write"], m1.ctx);
    const m2 = moon("ph-2");
    const second = await ask(callTool("import_moon_pack", { cycleId: "2026-10", pack: { v: 1 }, confirmToken: first.result.structuredContent.confirmToken }), ["moon.write"], m2.ctx);
    expect(second.result.isError).toBe(true);
    expect(m2.posts.filter((p) => p.body.confirm)).toEqual([]);
  });

  it("says the moon review is not open when its route answers 404", async () => {
    const m = moon();
    const r = await ask(callTool("get_review_queue", {}), ["moon.review"], m.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain("not open");
  });
});

describe("the confirm spend book", () => {
  it("spends a token once, and forgets it only after it would have expired anyway", () => {
    let now = 1_000_000;
    const book = createConfirmSpendBook(() => now);
    const { token } = mintConfirmToken(SECRET, { action: "mcp:x", userId: "u-1", echo: { a: 1 } }, now);
    expect(book.spend(token)).toBe(true);
    expect(book.spend(token)).toBe(false);
    now += CONFIRM_TTL_MS - 1;
    expect(book.spend(token)).toBe(false);
    now += 2;
    // Past its expiry the token fails verification first, so the book may drop it.
    expect(verifyConfirmToken(SECRET, token, { action: "mcp:x", userId: "u-1", echo: { a: 1 } }, now)).toMatchObject({ ok: false, reason: "expired" });
    book.spend("other.token");
    expect(book.size()).toBe(1);
  });
});

describe("add_agenda_item (sessions.write)", () => {
  /** A holder whose agenda library answers the way the route does. */
  function library(answer: RouteAnswer = { status: 200, body: { item: { id: 7, title: "Budget for the three lead roles" } } }) {
    const base = holder();
    const calls: Array<{ method: string; path: string; body?: any }> = [];
    const ctx: ToolContext = {
      ...base.ctx,
      dispatch: async (method, path, body) => {
        calls.push({ method, path, body });
        if (method === "POST" && path === "/api/sessions/library") return answer;
        if (method === "GET" && path === "/api/sessions") return { status: 200, body: { circles: [{ id: "general", name: "General Circle" }, { id: "anchor", name: "Anchor Circle" }, { id: "water", name: "Water" }] } };
        return { status: 404, body: { error: "Not found" } };
      },
    };
    return { ctx, calls };
  }
  const args = { title: "Budget for the three lead roles", circleId: "general", aim: "decide", note: "Pay bands first." };

  it("is the only tool sessions.write opens beside its sibling withdraw_agenda_item, and no other scope opens it", () => {
    expect(toolsFor(["sessions.write"]).map((t) => t.name)).toEqual(["add_agenda_item", "withdraw_agenda_item"]);
    const others = (["moon.read", "tasks.write", "moon.write", "roles.propose", "sera.undoable"] as AgentScope[]).flatMap((s) => toolsFor([s]).map((t) => t.name));
    expect(others).not.toContain("add_agenda_item");
  });

  it("refuses a token without sessions.write, and calls no route", async () => {
    const l = library();
    const r = await ask(callTool("add_agenda_item", args), ["moon.read", "tasks.write"], l.ctx);
    expect(r.error.code).toBe(-32602);
    expect(r.error.message).toContain("sessions.write");
    expect(l.calls).toEqual([]);
  });

  it("adds nothing without a confirm token, then exactly once on the matching confirm", async () => {
    const l = library();
    const first = await ask(callTool("add_agenda_item", args), ["sessions.write"], l.ctx);
    const asked = first.result.structuredContent;
    expect(asked.confirmRequired).toBe(true);
    expect(asked.echo).toEqual({ method: "POST", path: "/api/sessions/library", body: { title: args.title, aim: "decide", note: "Pay bands first.", circleId: "general" } });
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([]);

    const second = await ask(callTool("add_agenda_item", { ...args, confirmToken: asked.confirmToken }), ["sessions.write"], l.ctx);
    expect(second.result.isError).toBe(false);
    expect(second.result.structuredContent.written).toBe(true);
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([{ method: "POST", path: "/api/sessions/library", body: { title: args.title, aim: "decide", note: "Pay bands first.", circleId: "general" } }]);
  });

  it("refuses a token minted for a different item", async () => {
    const l = library();
    const first = await ask(callTool("add_agenda_item", args), ["sessions.write"], l.ctx);
    const r = await ask(callTool("add_agenda_item", { ...args, title: "Something else", confirmToken: first.result.structuredContent.confirmToken }), ["sessions.write"], l.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.detail.reason).toBe("echo_mismatch");
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("checks the title and the aim before anything is asked", async () => {
    const l = library();
    expect((await ask(callTool("add_agenda_item", { title: "  " }), ["sessions.write"], l.ctx)).result.structuredContent.error).toContain("title");
    expect((await ask(callTool("add_agenda_item", { title: "x", aim: "vote" }), ["sessions.write"], l.ctx)).result.structuredContent.error).toContain("report, explore, decide");
    expect(l.calls).toEqual([]);
  });

  it("echoes the text the library will store, hidden characters out, and refuses a malformed circle", async () => {
    const l = library();
    const r = await ask(callTool("add_agenda_item", { title: "Budget\u202e  for   roles\u200b", note: "a\n\n\n\nb" }), ["sessions.write"], l.ctx);
    expect(r.result.structuredContent.echo.body).toEqual({ title: "Budget for roles", aim: null, note: "a\n\nb", circleId: null });
    expect((await ask(callTool("add_agenda_item", { title: "x", circleId: 7 }), ["sessions.write"], l.ctx)).result.isError).toBe(true);
    expect((await ask(callTool("add_agenda_item", { title: "x", circleId: "c".repeat(65) }), ["sessions.write"], l.ctx)).result.isError).toBe(true);
    expect(l.calls).toEqual([]);
  });

  // The coordinator, 7 Dec 2026: an assistant without roles.read guessed the circle's name and the library refused it.
  it("takes a circle by its name, with case and the word circle set aside, and stores its id", async () => {
    const l = library();
    for (const name of ["Anchor Circle", "anchor circle", "  ANCHOR  ", "the Anchor circle", "anchor"]) {
      const r = await ask(callTool("add_agenda_item", { title: "Ratify the new hire policies", circleId: name }), ["sessions.write"], l.ctx);
      expect(r.result.structuredContent.echo?.body.circleId, name).toBe("anchor");
    }
    const water = await ask(callTool("add_agenda_item", { title: "x", circleId: "water circle" }), ["sessions.write"], l.ctx);
    expect(water.result.structuredContent.echo.body.circleId).toBe("water");
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("refuses a circle it cannot find and lists the circles, so the assistant can ask the member", async () => {
    const l = library();
    const r = await ask(callTool("add_agenda_item", { title: "x", circleId: "Kitchen" }), ["sessions.write"], l.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain('No circle is called "Kitchen"');
    expect(r.result.structuredContent.detail.circles).toEqual([
      { id: "general", name: "General Circle" },
      { id: "anchor", name: "Anchor Circle" },
      { id: "water", name: "Water" },
    ]);
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  // 0460, the lead, 7 Dec 2026: "ask a few basic questions ... This covers the connector path too."
  it("asks the questions the member has not answered, and sends each answer it has", async () => {
    const l = library();
    const bare = (await ask(callTool("add_agenda_item", { title: "Ratify the new hire policies", circleId: "Anchor" }), ["sessions.write"], l.ctx)).result.structuredContent;
    expect(bare.questions).toHaveLength(3);
    expect(bare.echo.body).toEqual({ title: "Ratify the new hire policies", aim: null, note: null, circleId: "anchor" });
    const full = { title: "Ratify the new hire policies", circleId: "Anchor", alsoCircles: ["general circle"], outcomeWanted: "The circle consents", neededBy: "2026-12-14" };
    const first = (await ask(callTool("add_agenda_item", full), ["sessions.write"], l.ctx)).result.structuredContent;
    expect(first.questions).toBeUndefined();
    expect(first.echo.body).toEqual({
      title: "Ratify the new hire policies",
      aim: null,
      note: null,
      circleId: "anchor",
      circleIds: ["anchor", "general"],
      outcomeWanted: "The circle consents",
      neededBy: "2026-12-14",
    });
    const second = await ask(callTool("add_agenda_item", { ...full, confirmToken: first.confirmToken }), ["sessions.write"], l.ctx);
    expect(second.result.structuredContent.written).toBe(true);
    expect(l.calls.filter((c) => c.method === "POST")).toEqual([{ method: "POST", path: "/api/sessions/library", body: first.echo.body }]);
  });

  it("refuses an unknown other circle with the list, other circles without its own, and a day that is not one", async () => {
    const l = library();
    const unknown = (await ask(callTool("add_agenda_item", { title: "x", circleId: "anchor", alsoCircles: ["Kitchen"] }), ["sessions.write"], l.ctx)).result.structuredContent;
    expect(unknown.error).toContain('No circle is called "Kitchen"');
    expect(unknown.detail.circles).toHaveLength(3);
    expect((await ask(callTool("add_agenda_item", { title: "x", alsoCircles: ["water"] }), ["sessions.write"], l.ctx)).result.structuredContent.error).toContain("circleId first");
    expect((await ask(callTool("add_agenda_item", { title: "x", neededBy: "14/12/2026" }), ["sessions.write"], l.ctx)).result.structuredContent.error).toContain("YYYY-MM-DD");
    expect(l.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("matches an id before a name, and refuses a name two circles share", () => {
    const circles = [{ id: "a", name: "Land" }, { id: "b", name: "land circle" }, { id: "land", name: "Something else" }];
    expect(matchCircle("land", circles)?.id).toBe("land");
    expect(matchCircle("Land", circles)?.id).toBe("a");
    expect(matchCircle("Land Circle", [{ id: "a", name: "Land" }, { id: "b", name: "Land circle" }])?.id).toBe("b");
    expect(matchCircle("the land", [{ id: "a", name: "Land" }, { id: "b", name: "Land circle" }])).toBeNull();
  });

  it("passes the route's refusal on in its words, and says when sessions is off", async () => {
    const refused = library({ status: 400, body: { error: "There is no circle with that id." } });
    const t1 = (await ask(callTool("add_agenda_item", args), ["sessions.write"], refused.ctx)).result.structuredContent.confirmToken;
    const r1 = await ask(callTool("add_agenda_item", { ...args, confirmToken: t1 }), ["sessions.write"], refused.ctx);
    expect(r1.result.isError).toBe(true);
    expect(r1.result.structuredContent.error).toContain("There is no circle with that id.");

    const off = library({ status: 404, body: { error: "Not found" } });
    const t2 = (await ask(callTool("add_agenda_item", args), ["sessions.write"], off.ctx)).result.structuredContent.confirmToken;
    const r2 = await ask(callTool("add_agenda_item", { ...args, confirmToken: t2 }), ["sessions.write"], off.ctx);
    expect(r2.result.structuredContent.error).toContain("sessions module is off");
  });
});

describe("hand_task_to_role (tasks.write)", () => {
  /** A holder whose task routes answer the way the real ones do. People are in the targets, and must never come back out. */
  function handoffs(post: RouteAnswer = { status: 201, body: { id: "rq-00000000-0000-4000-8000-000000000001" } }, listOn = true) {
    const base = holder();
    const calls: Array<{ method: string; path: string; body?: any }> = [];
    const ctx: ToolContext = {
      ...base.ctx,
      dispatch: async (method, path, body) => {
        calls.push({ method, path, body });
        if (method === "GET" && path === "/api/member-tasks/redirect-targets") {
          if (!listOn) return { status: 403, body: { error: "list_off" } };
          return { status: 200, body: { people: [{ id: "u-9", name: "Ana Example" }], roles: [{ id: "r-fin", name: "Finance steward" }, { id: "r-ops", name: "Operations steward" }] } };
        }
        if (method === "POST" && path === "/api/member-tasks/handoffs") return post;
        return { status: 404, body: { error: "Not found" } };
      },
    };
    return { ctx, calls };
  }
  const args = { roleId: "r-fin", title: "Reconcile the moon's receipts", note: "Before Friday's call.", dueOn: "2099-01-15" };
  const posts = (calls: Array<{ method: string }>) => calls.filter((c) => c.method === "POST");

  it("is listed under tasks.write only", () => {
    for (const s of ["moon.read", "moon.write", "sessions.write", "roles.propose", "sera.undoable"] as AgentScope[]) {
      expect(toolsFor([s]).map((t) => t.name)).not.toContain("hand_task_to_role");
    }
  });

  it("refuses a token without tasks.write, and calls no route", async () => {
    const h = handoffs();
    const r = await ask(callTool("hand_task_to_role", args), ["moon.read"], h.ctx);
    expect(r.error.code).toBe(-32602);
    expect(h.calls).toEqual([]);
  });

  it("sends nothing without a confirm token, names the role, then sends exactly once on the matching confirm", async () => {
    const h = handoffs();
    const first = await ask(callTool("hand_task_to_role", args), ["tasks.write"], h.ctx);
    const asked = first.result.structuredContent;
    expect(asked.confirmRequired).toBe(true);
    expect(asked.echo).toEqual({ method: "POST", path: "/api/member-tasks/handoffs", role: "Finance steward", body: { roleId: "r-fin", title: args.title, note: args.note, dueOn: "2099-01-15" } });
    expect(posts(h.calls)).toEqual([]);

    const second = await ask(callTool("hand_task_to_role", { ...args, confirmToken: asked.confirmToken }), ["tasks.write"], h.ctx);
    expect(second.result.isError).toBe(false);
    expect(second.result.structuredContent).toMatchObject({ written: true, id: "rq-00000000-0000-4000-8000-000000000001" });
    expect(posts(h.calls)).toEqual([{ method: "POST", path: "/api/member-tasks/handoffs", body: { roleId: "r-fin", title: args.title, note: args.note, dueOn: "2099-01-15" } }]);
  });

  it("refuses a token minted for a different role or task", async () => {
    const h = handoffs();
    const token = (await ask(callTool("hand_task_to_role", args), ["tasks.write"], h.ctx)).result.structuredContent.confirmToken;
    const r = await ask(callTool("hand_task_to_role", { ...args, roleId: "r-ops", confirmToken: token }), ["tasks.write"], h.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.detail.reason).toBe("echo_mismatch");
    expect(posts(h.calls)).toEqual([]);
  });

  it("lists the roles when no role is named, and never reads out people", async () => {
    const h = handoffs();
    const r = await ask(callTool("hand_task_to_role", {}), ["tasks.write"], h.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.detail.roles).toEqual([{ id: "r-fin", name: "Finance steward" }, { id: "r-ops", name: "Operations steward" }]);
    expect(JSON.stringify(r.result)).not.toContain("Ana Example");
    const unknown = await ask(callTool("hand_task_to_role", { ...args, roleId: "r-gone" }), ["tasks.write"], h.ctx);
    expect(unknown.result.structuredContent.error).toContain("not one a task can go to");
    expect(posts(h.calls)).toEqual([]);
  });

  it("echoes the words the route will store, and checks the day's shape", async () => {
    const h = handoffs();
    const r = await ask(callTool("hand_task_to_role", { roleId: "r-fin", title: "Reconcile\u200b   receipts\u202e", note: "a\n\n\n\nb" }), ["tasks.write"], h.ctx);
    expect(r.result.structuredContent.echo.body).toEqual({ roleId: "r-fin", title: "Reconcile receipts", note: "a\n\nb", dueOn: null });
    expect((await ask(callTool("hand_task_to_role", { ...args, dueOn: "next friday" }), ["tasks.write"], h.ctx)).result.structuredContent.error).toContain("YYYY-MM-DD");
    expect((await ask(callTool("hand_task_to_role", { ...args, dueOn: "2099-13-45" }), ["tasks.write"], h.ctx)).result.structuredContent.error).toContain("YYYY-MM-DD");
    expect((await ask(callTool("hand_task_to_role", { ...args, title: " " }), ["tasks.write"], h.ctx)).result.structuredContent.error).toContain("title");
    expect(posts(h.calls)).toEqual([]);
  });

  it("says in words when the member's task list is off, on the read and on the send", async () => {
    const off = handoffs(undefined, false);
    const r = await ask(callTool("hand_task_to_role", args), ["tasks.write"], off.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain("task list is off");
    expect(r.result.structuredContent.error).not.toContain("list_off");

    const sendOff = handoffs({ status: 403, body: { error: "list_off" } });
    const token = (await ask(callTool("hand_task_to_role", args), ["tasks.write"], sendOff.ctx)).result.structuredContent.confirmToken;
    const r2 = await ask(callTool("hand_task_to_role", { ...args, confirmToken: token }), ["tasks.write"], sendOff.ctx);
    expect(r2.result.structuredContent.error).toContain("task list is off");
  });

  it("passes the route's refusal on in its words", async () => {
    const h = handoffs({ status: 400, body: { error: "Pick a day from today on." } });
    const token = (await ask(callTool("hand_task_to_role", args), ["tasks.write"], h.ctx)).result.structuredContent.confirmToken;
    const r = await ask(callTool("hand_task_to_role", { ...args, confirmToken: token }), ["tasks.write"], h.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain("Pick a day from today on.");
  });
});

describe("agent powers, 19 Nov 2026: the queue, putting aside what it filed, and a role's terms as words", () => {
  function queueHolder(discardAnswer: RouteAnswer = { status: 200, body: { results: [{ id: "c-mine", ok: true }], discarded: 1 } }) {
    const h = holder();
    const calls: Array<{ method: string; path: string; body?: any }> = [];
    const items = [
      { id: "c-mine", code: "B-1.1", batchId: "b-1", kind: "page_content", summary: "Rename the contribution token.", state: "waiting", stuck: false, yours: true },
      { id: "c-theirs", code: "B-1.2", batchId: "b-1", kind: "variable", summary: "A person's own change.", state: "waiting", stuck: false, yours: false },
      { id: "c-done", code: "B-2.1", batchId: "b-2", kind: "faq_add", summary: "An accepted one.", state: "accepted", stuck: false, yours: true },
    ];
    const ctx: ToolContext = {
      ...h.ctx,
      dispatch: async (method, path, body) => {
        calls.push({ method, path, body });
        if (method === "GET" && path.startsWith("/api/admin/proposals/queue")) return { status: 200, body: { waiting: 2, batches: [{ batchId: "b-1", code: "B-1", items: items.slice(0, 2) }, { batchId: "b-2", code: "B-2", items: items.slice(2) }] } };
        if (method === "POST" && path === "/api/admin/proposals/discard-mine") return discardAnswer;
        if (method === "GET" && path.startsWith("/api/admin/proposals/seat-terms")) {
          // A route that sent too much: the connector's redaction still keeps every figure out.
          return { status: 200, body: { roles: [{ roleId: "r-1", name: "Lead Steward", words: { bonus: "A share of the moon when its goals are met." }, commitmentPct: 100, setGroups: ["Pay", "Bonus"], pay: { kind: "fixed", amountMinor: 300000, currency: "USD" } }] } };
        }
        return { status: 404, body: { error: "Not found" } };
      },
    };
    return { ctx, calls };
  }

  it("reads the queue through its own route and never through admin_request", async () => {
    const q = queueHolder();
    const r = await ask(callTool("read_proposal_queue", {}), ["admin"], q.ctx);
    expect(r.result.isError).toBe(false);
    expect(r.result.structuredContent.batches[0].items[0]).toEqual(expect.objectContaining({ id: "c-mine", code: "B-1.1", state: "waiting", yours: true }));
    expect(q.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /api/admin/proposals/queue"]);
  });

  it("puts aside only what it filed and still waits, after two calls, and never accepts", async () => {
    const q = queueHolder();
    const first = await ask(callTool("discard_my_proposals", { ids: ["c-mine", "c-theirs", "c-done"] }), ["admin"], q.ctx);
    const asked = first.result.structuredContent;
    expect(asked.confirmRequired).toBe(true);
    expect(asked.echo.putAside).toEqual([{ id: "c-mine", code: "B-1.1", summary: "Rename the contribution token." }]);
    expect(asked.skipped.sort()).toEqual(["c-done", "c-theirs"]);
    expect(q.calls.some((c) => c.method === "POST")).toBe(false);
    const second = await ask(callTool("discard_my_proposals", { ids: ["c-done", "c-theirs", "c-mine"], confirmToken: asked.confirmToken }), ["admin"], q.ctx);
    expect(second.result.isError).toBe(false);
    const posts = q.calls.filter((c) => c.method === "POST");
    expect(posts).toEqual([{ method: "POST", path: "/api/admin/proposals/discard-mine", body: { ids: ["c-mine"] } }]);
    // Only accept_proposals names an accept route, and it refuses unless full access is on (the lead, 20 Nov 2026).
    expect(MCP_TOOLS.filter((t) => t.routes.some((r) => /\/accept/.test(r))).map((t) => t.name)).toEqual(["accept_proposals"]);
  });

  it("names changes by short code too: a change code, and a batch code for every one of its own that waits", async () => {
    const q = queueHolder();
    const byCode = await ask(callTool("discard_my_proposals", { ids: ["b-1.1"] }), ["admin"], q.ctx);
    expect(byCode.result.structuredContent.echo.putAside).toEqual([{ id: "c-mine", code: "B-1.1", summary: "Rename the contribution token." }]);
    const byBatch = await ask(callTool("discard_my_proposals", { ids: ["B-1"] }), ["admin"], q.ctx);
    expect(byBatch.result.structuredContent.echo.putAside.map((x: any) => x.id)).toEqual(["c-mine"]);
    expect(byBatch.result.structuredContent.skipped).toEqual(["c-theirs"]);
    // A batch code never reaches into another batch.
    const other = await ask(callTool("discard_my_proposals", { ids: ["B-2"] }), ["admin"], q.ctx);
    expect(other.result.isError).toBe(true);
    const confirmed = await ask(callTool("discard_my_proposals", { ids: ["B-1.1"], confirmToken: byCode.result.structuredContent.confirmToken }), ["admin"], q.ctx);
    expect(confirmed.result.isError).toBe(false);
    expect(q.calls.filter((c) => c.method === "POST")).toEqual([{ method: "POST", path: "/api/admin/proposals/discard-mine", body: { ids: ["c-mine"] } }]);
  });

  it("refuses at once when none of the ids is its own and waiting", async () => {
    const q = queueHolder();
    const r = await ask(callTool("discard_my_proposals", { ids: ["c-theirs"] }), ["admin"], q.ctx);
    expect(r.result.isError).toBe(true);
    expect(r.result.structuredContent.error).toContain("nothing would be put aside");
  });

  it("reads a role's terms as words, and no figure survives the connector's redaction", async () => {
    const q = queueHolder();
    const r = await ask(callTool("read_seat_terms", { roleId: "r-1" }), ["admin"], q.ctx);
    expect(q.calls[0].path).toBe("/api/admin/proposals/seat-terms?roleId=r-1");
    const text = JSON.stringify(r.result);
    expect(text).toContain("A share of the moon");
    for (const k of ["amountMinor", "300000", "USD", "\"pay\""]) expect(text).not.toContain(k);
  });

  it("names the vocabulary and the terms wording in the proposal tool's own words", () => {
    const t = MCP_TOOLS.find((x) => x.name === "propose_changes")!;
    expect(t.description).toContain("app-vocabulary");
    expect(t.description).toContain("contributionToken");
    expect(t.description).toContain("seat_terms");
    const kinds = ((t.inputSchema as any).properties.items.items.properties.kind.enum) as string[];
    expect(kinds).toEqual(expect.arrayContaining(["vocabulary", "seat_terms", "page_content"]));
    const lessons = MCP_TOOLS.find((x) => x.name === "read_proposal_lessons")!;
    expect((lessons.inputSchema as any).properties.kind.enum).toEqual(expect.arrayContaining(["vocabulary", "seat_terms"]));
  });
});
