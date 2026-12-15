/**
 * MOVING APPLICATIONS ON, THROUGH THE PERSON'S OWN AGENT (the lead, 15 Dec 2026; server/lib/agentMcpMoveOn.ts). The
 * connector's half, on a fake context: what each tool lists under, reads, asks and refuses. The move itself, the Yes,
 * the No and the letter are pinned on a real schema in server/routes/applicantOnboarding.test.ts.
 *
 *   1. Each tool is listed only under its own scope.
 *   2. Both stay closed, calling no route, until the Anchor records its approval of AI agents.
 *   3. My next steps passes on a first name, roles, step and acts, and nothing else the route might carry.
 *   4. The ask only reads and asks: one GET of the move's own preview, one ask of kind move_on bound to the move as read,
 *      and no write to any route.
 *   5. It refuses what the person could not press, an application not theirs to see, a malformed reference or step,
 *      and a server that cannot ask a person's yes, each before any ask.
 */
import { describe, expect, it, vi } from "vitest";
import { toolsFor, type RouteAnswer, type ToolContext } from "./agentMcp";
import { MOVE_ON_TOOLS } from "./agentMcpMoveOn";
import { echoHash } from "./agentTokens";
import { moveOnEchoOf, type MoveOnPreview } from "../../shared/moveOnAsk";

const REF = "op-0123456789abcdef0123";
const PREVIEW: MoveOnPreview = {
  ref: REF, first: "Rowan", from: "review", to: "references", skipped: ["Channel Role"], shortlisted: true, bookWith: "CRM & Hiring",
  letter: "Rowan gets the References and proposal letter: it asks for their references and carries the booking link for the conversation with the CRM & Hiring role.",
};

const tool = (name: string) => MOVE_ON_TOOLS.find((t) => t.name === name)!;

function fake(answer: (method: string, path: string) => RouteAnswer, opts: { open?: boolean; personYes?: boolean } = {}) {
  const calls: Array<{ method: string; path: string }> = [];
  const asks: any[] = [];
  const ctx: ToolContext = {
    dispatch: async (method, path) => {
      calls.push({ method, path });
      return answer(method, path);
    },
    mintConfirm: () => ({ token: "never", expiresAt: "" }),
    verifyConfirm: () => ({ ok: false, reason: "never", sentence: "never" }),
    applicantDataOpen: async () => opts.open ?? true,
    ...(opts.personYes === false ? {} : {
      personYes: {
        ask: async (a: any) => {
          asks.push(a);
          return { id: "awc_1", status: "waiting" as const, expiresAt: "2026-12-15T23:00:00.000Z" };
        },
        find: vi.fn(async () => null),
        spend: vi.fn(async () => false),
      },
    }),
  };
  return { ctx, calls, asks };
}

describe("the connector's move-on tools", () => {
  it("lists each tool only under its own scope", () => {
    expect(toolsFor(["applicants.read"]).map((t) => t.name)).toContain("my_next_steps");
    expect(toolsFor(["applicants.read"]).map((t) => t.name)).not.toContain("ask_to_move_application_on");
    expect(toolsFor(["applications.move"]).map((t) => t.name)).toEqual(["ask_to_move_application_on"]);
    expect(toolsFor(["moon.read", "me.read", "admin"]).map((t) => t.name)).not.toEqual(expect.arrayContaining(["my_next_steps"]));
    expect(toolsFor(["moon.read", "me.read", "admin"]).map((t) => t.name)).not.toContain("ask_to_move_application_on");
  });

  it("stays closed until the Anchor approves AI agents, and calls no route", async () => {
    for (const [name, args] of [["my_next_steps", {}], ["ask_to_move_application_on", { ref: REF, to: "references" }]] as const) {
      const f = fake(() => ({ status: 200, body: {} }), { open: false });
      const out = await tool(name).run({ ...args }, f.ctx);
      expect(out.ok, name).toBe(false);
      expect((out as any).detail.code).toBe("ai_agents_not_approved");
      expect(f.calls, name).toEqual([]);
      expect(f.asks, name).toEqual([]);
    }
  });

  it("passes on a first name, the roles, the step and the acts, and nothing else", async () => {
    const f = fake(() => ({ status: 200, body: { rows: [{ ref: REF, firstName: "Rowan", roles: ["Lead Steward"], stage: "review", acts: ["score"], scoreRole: "Channel Role", email: "rowan@example.test", answers: { why: "x" } }] } }));
    const out = await tool("my_next_steps").run({}, f.ctx);
    expect(out).toEqual({ ok: true, result: { rows: [{ ref: REF, firstName: "Rowan", roles: ["Lead Steward"], stage: "review", acts: ["score"] }] } });
    expect(f.calls).toEqual([{ method: "GET", path: "/api/governance/applications/next-steps" }]);
  });

  it("asks once, bound to the move as read, and writes nothing", async () => {
    const f = fake(() => ({ status: 200, body: { preview: PREVIEW } }));
    const out = await tool("ask_to_move_application_on").run({ ref: REF, to: "references" }, f.ctx);
    expect(out.ok, JSON.stringify(out)).toBe(true);
    expect((out as any).result).toMatchObject({ asked: true, moved: false, summary: "Move Rowan on to References and proposal", personYes: { id: "awc_1", status: "waiting" } });
    expect((out as any).result.says).toContain("The conversation with Channel Role is marked done offline, with no scorecard and the notes kept.");
    expect((out as any).result.says).toContain(PREVIEW.letter);
    // One read of the preview, and no route that writes.
    expect(f.calls).toEqual([{ method: "GET", path: `/api/governance/applications/${REF}/move-on?to=references` }]);
    expect(f.asks).toHaveLength(1);
    expect(f.asks[0]).toMatchObject({ tool: "ask_to_move_application_on", kind: "move_on", method: "POST", path: `/api/governance/applications/${REF}/move-on`, agentSays: null, detail: { move: { ref: REF, first: "Rowan", to: "references" } } });
    expect(f.asks[0].echoHash).toBe(echoHash(moveOnEchoOf(PREVIEW)));
    expect(JSON.stringify(out)).not.toContain("@");
  });

  it("refuses what the person could not press, and an application not theirs, before any ask", async () => {
    for (const [status, code] of [[403, "not_allowed"], [404, "not_found"]] as const) {
      const f = fake(() => ({ status, body: { error: "x" } }));
      const out = await tool("ask_to_move_application_on").run({ ref: REF, to: "references" }, f.ctx);
      expect(out.ok).toBe(false);
      expect((out as any).detail.code).toBe(code);
      expect(f.asks).toEqual([]);
    }
    // The move's own refusal, in its words: already there, decided, not shortlisted.
    const f = fake(() => ({ status: 409, body: { error: "already", message: "It is already at that step or further on." } }));
    const out = await tool("ask_to_move_application_on").run({ ref: REF, to: "references" }, f.ctx);
    expect(out).toMatchObject({ ok: false, error: "It cannot be moved on: It is already at that step or further on." });
    expect(f.asks).toEqual([]);
  });

  it("refuses a malformed reference or step, and a server that cannot ask a person, calling no route", async () => {
    for (const args of [{ ref: "u-123", to: "references" }, { ref: `${REF}/../x`, to: "references" }, { ref: REF, to: "agreement" }, { ref: REF }]) {
      const f = fake(() => ({ status: 200, body: { preview: PREVIEW } }));
      const out = await tool("ask_to_move_application_on").run(args, f.ctx);
      expect(out.ok, JSON.stringify(args)).toBe(false);
      expect(f.calls).toEqual([]);
    }
    const f = fake(() => ({ status: 200, body: { preview: PREVIEW } }), { personYes: false });
    const out = await tool("ask_to_move_application_on").run({ ref: REF, to: "references" }, f.ctx);
    expect((out as any).detail.code).toBe("person_yes_not_wired");
    expect(f.calls).toEqual([]);
  });

  it("refuses a preview for another application or step than the one asked", async () => {
    const f = fake(() => ({ status: 200, body: { preview: { ...PREVIEW, ref: "op-ffffffffffffffffffff" } } }));
    const out = await tool("ask_to_move_application_on").run({ ref: REF, to: "references" }, f.ctx);
    expect(out.ok).toBe(false);
    expect(f.asks).toEqual([]);
  });
});
