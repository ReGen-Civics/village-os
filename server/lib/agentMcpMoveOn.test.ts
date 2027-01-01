/**
 * MOVING APPLICATIONS ON, AND A CONVERSATION'S NOTES, THROUGH THE PERSON'S OWN AGENT (the lead, 15 Dec 2026;
 * server/lib/agentMcpMoveOn.ts). The connector's half, on a fake context: what each tool lists under, reads, asks,
 * shows, writes and refuses. The routes, the Yes, the No, the letters and the notes are pinned on a real schema in
 * server/routes/applicantOnboarding.test.ts.
 *
 *   1. Each tool is listed only under its own scope.
 *   2. Every tool stays closed, calling no route, until the Anchor records its approval of AI agents.
 *   3. My next steps and the conversations pass on only what they name.
 *   4. A. With no quoted approval the move only reads and asks: one GET of each move's preview, one ask of kind move_on
 *      bound to each move as read, and no write to any route.
 *   5. B. With the quoted approval the first call reads and writes nothing; the second, with the token, posts each move
 *      once with the approval and what was shown. Half an approval, or a token without one, is refused.
 *   6. One refusal among the named applications stops the whole call before anything is asked or moved.
 *   7. The notes: the first call saves nothing; the second posts exactly one item; no approval, a conversation the
 *      person may not read or that is closed, an empty or overlong body, each refused before any write.
 */
import { describe, expect, it, vi } from "vitest";
import { toolsFor, type RouteAnswer, type ToolContext } from "./agentMcp";
import { MOVE_ON_TOOLS } from "./agentMcpMoveOn";
import { echoHash } from "./agentTokens";
import { moveOnEchoOf, type MoveOnPreview } from "../../shared/moveOnAsk";
import { AGENT_NOTES_MAX, AGENT_TRANSCRIPT_MAX } from "../../shared/agentNotes";

const REF = "op-0123456789abcdef0123";
const REF2 = "op-aaaaaaaaaaaaaaaaaaaa";
const PREVIEW: MoveOnPreview = {
  ref: REF, first: "Rowan", from: "review", to: "references", skipped: ["Channel Role"], shortlisted: true, bookWith: "CRM & Hiring",
  letter: "Rowan gets the References and proposal letter: it asks for their references and carries the booking link for the conversation with the CRM & Hiring role.",
};
const PREVIEW2: MoveOnPreview = { ...PREVIEW, ref: REF2, first: "Sky", letter: "Sky gets the References and proposal letter." };
const APPROVAL = { approvedBy: "Ana", approvalNote: "Yes, move Rowan and Sky on to references now." };
const CONVERSATIONS = {
  ref: REF,
  first: "Rowan",
  conversations: [
    { id: 41, position: 1, role: "Channel Role", final: false, state: "held", bookedAt: "2026-12-14T15:00:00.000Z", heldAt: "2026-12-14T16:00:00.000Z", notes: 1, mayAddNotes: true },
    { id: 42, position: 2, role: "CRM & Hiring", final: false, state: "waiting", bookedAt: null, heldAt: null, notes: 0, mayAddNotes: false },
  ],
};

const tool = (name: string) => MOVE_ON_TOOLS.find((t) => t.name === name)!;

/** A context whose confirm token binds the echo, as the real one does. */
function fake(answer: (method: string, path: string, body?: unknown) => RouteAnswer, opts: { open?: boolean; personYes?: boolean } = {}) {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const asks: any[] = [];
  const ctx: ToolContext = {
    dispatch: async (method, path, body) => {
      calls.push({ method, path, ...(body === undefined ? {} : { body }) });
      return answer(method, path, body);
    },
    mintConfirm: (t, echo) => ({ token: `${t}:${echoHash(echo)}`, expiresAt: "2026-12-16T23:00:00.000Z" }),
    verifyConfirm: (t, token, echo) => (token === `${t}:${echoHash(echo)}` ? { ok: true } : { ok: false, reason: "mismatch", sentence: "That confirmToken is for another call." }),
    applicantDataOpen: async () => opts.open ?? true,
    ...(opts.personYes === false ? {} : {
      personYes: {
        ask: async (a: any) => {
          asks.push(a);
          return { id: `awc_${asks.length}`, status: "waiting" as const, expiresAt: "2026-12-15T23:00:00.000Z" };
        },
        find: vi.fn(async () => null),
        spend: vi.fn(async () => false),
      },
    }),
  };
  return { ctx, calls, asks };
}

/** The routes as an agent reaches them: each preview, each move, the conversations and the notes. */
const routes = (method: string, path: string): RouteAnswer => {
  if (method === "GET" && path.includes(`${REF}/move-on`)) return { status: 200, body: { preview: PREVIEW } };
  if (method === "GET" && path.includes(`${REF2}/move-on`)) return { status: 200, body: { preview: PREVIEW2 } };
  if (method === "POST" && path.endsWith("/move-on")) return { status: 200, body: { success: true } };
  if (method === "GET" && path.endsWith("/conversations")) return { status: 200, body: CONVERSATIONS };
  if (method === "POST" && path.endsWith("/notes")) return { status: 200, body: { success: true, id: 7 } };
  return { status: 500, body: {} };
};
const writes = (calls: Array<{ method: string }>) => calls.filter((c) => c.method !== "GET");

describe("the connector's move-on and notes tools", () => {
  it("lists each tool only under its own scope", () => {
    const read = toolsFor(["applicants.read"]).map((t) => t.name);
    expect(read).toEqual(expect.arrayContaining(["my_next_steps", "list_application_conversations"]));
    expect(read).not.toEqual(expect.arrayContaining(["move_applications_on"]));
    expect(read).not.toContain("add_conversation_notes");
    expect(toolsFor(["applications.move"]).map((t) => t.name)).toEqual(["move_applications_on"]);
    expect(toolsFor(["applications.notes"]).map((t) => t.name)).toEqual(["add_conversation_notes"]);
    const other = toolsFor(["moon.read", "me.read", "admin"]).map((t) => t.name);
    for (const n of ["my_next_steps", "move_applications_on", "list_application_conversations", "add_conversation_notes"]) expect(other).not.toContain(n);
  });

  it("stays closed until the Anchor approves AI agents, and calls no route", async () => {
    for (const [name, args] of [
      ["my_next_steps", {}],
      ["move_applications_on", { refs: [REF], to: "references" }],
      ["move_applications_on", { refs: [REF], to: "references", ...APPROVAL }],
      ["list_application_conversations", { ref: REF }],
      ["add_conversation_notes", { ref: REF, conversationId: 41, kind: "notes", body: "x", ...APPROVAL }],
    ] as const) {
      const f = fake(routes, { open: false });
      const out = await tool(name).run({ ...args }, f.ctx);
      expect(out.ok, name).toBe(false);
      expect((out as any).detail.code).toBe("ai_agents_not_approved");
      expect(f.calls, name).toEqual([]);
      expect(f.asks, name).toEqual([]);
    }
  });

  it("passes on a first name, the roles, the step and the acts, and nothing else", async () => {
    const f = fake(() => ({ status: 200, body: { rows: [{ ref: REF, firstName: "Rowan", roles: ["Lead Steward"], stage: "review", acts: ["score"], waiting: ["write_times"], waits: "team", turn: "writes", scoreRole: "Channel Role", email: "rowan@example.test", answers: { why: "x" } }] } }));
    const out = await tool("my_next_steps").run({}, f.ctx);
    expect(out).toEqual({ ok: true, result: { rows: [{ ref: REF, firstName: "Rowan", roles: ["Lead Steward"], stage: "review", acts: ["score"], waiting: ["write_times"] }] } });
    expect(f.calls).toEqual([{ method: "GET", path: "/api/governance/applications/next-steps" }]);
  });

  describe("A: by default, it asks and the person's Yes moves it", () => {
    it("asks once for each named application, bound to its move as read, and writes nothing", async () => {
      const f = fake(routes);
      const out = await tool("move_applications_on").run({ refs: [REF, REF2], to: "references" }, f.ctx);
      expect(out.ok, JSON.stringify(out)).toBe(true);
      const r = (out as any).result;
      expect(r).toMatchObject({ asked: true, moved: false });
      expect(r.moves.map((m: any) => [m.first, m.summary, m.personYes.id])).toEqual([["Rowan", "Move Rowan on to References and proposal", "awc_1"], ["Sky", "Move Sky on to References and proposal", "awc_2"]]);
      expect(r.moves[0].says).toContain("The conversation with Channel Role is marked done offline, with no scorecard and the notes kept.");
      expect(r.moves[0].says).toContain(PREVIEW.letter);
      expect(f.calls).toEqual([
        { method: "GET", path: `/api/governance/applications/${REF}/move-on?to=references` },
        { method: "GET", path: `/api/governance/applications/${REF2}/move-on?to=references` },
      ]);
      expect(f.asks).toHaveLength(2);
      expect(f.asks[0]).toMatchObject({ tool: "move_applications_on", kind: "move_on", method: "POST", path: `/api/governance/applications/${REF}/move-on`, agentSays: null, detail: { move: { ref: REF, first: "Rowan", to: "references" } } });
      expect(f.asks[0].echoHash).toBe(echoHash(moveOnEchoOf(PREVIEW)));
      expect(f.asks[1].echoHash).toBe(echoHash(moveOnEchoOf(PREVIEW2)));
      expect(JSON.stringify(out)).not.toContain("@");
    });

    it("refuses a server that cannot ask a person, calling no route", async () => {
      const f = fake(routes, { personYes: false });
      const out = await tool("move_applications_on").run({ refs: [REF], to: "references" }, f.ctx);
      expect((out as any).detail.code).toBe("person_yes_not_wired");
      expect(f.calls).toEqual([]);
    });
  });

  describe("B: on the person's express permission, quoted, it shows and then moves", () => {
    it("shows every move on the first call and writes nothing", async () => {
      const f = fake(routes);
      const out = await tool("move_applications_on").run({ refs: [REF, REF2], to: "references", ...APPROVAL }, f.ctx);
      expect(out.ok, JSON.stringify(out)).toBe(true);
      const r = (out as any).result;
      expect(r).toMatchObject({ confirmRequired: true, moved: false, approvedBy: "Ana", approvalNote: APPROVAL.approvalNote });
      expect(r.moves.map((m: any) => m.first)).toEqual(["Rowan", "Sky"]);
      expect(r.moves[0].says).toContain("The letter cannot be taken back once it goes.");
      expect(r.message).toContain("cannot be taken back");
      expect(writes(f.calls)).toEqual([]);
      expect(f.asks).toEqual([]);
    });

    it("moves each named application once on the second call, carrying the approval and what was shown", async () => {
      const f = fake(routes);
      const first = await tool("move_applications_on").run({ refs: [REF, REF2], to: "references", ...APPROVAL }, f.ctx);
      const confirmToken = (first as any).result.confirmToken;
      const out = await tool("move_applications_on").run({ refs: [REF, REF2], to: "references", ...APPROVAL, confirmToken }, f.ctx);
      expect(out.ok, JSON.stringify(out)).toBe(true);
      expect((out as any).result).toMatchObject({ moved: 2, of: 2 });
      expect(writes(f.calls)).toEqual([
        { method: "POST", path: `/api/governance/applications/${REF}/move-on`, body: { to: "references", ...APPROVAL, shown: echoHash(moveOnEchoOf(PREVIEW)) } },
        { method: "POST", path: `/api/governance/applications/${REF2}/move-on`, body: { to: "references", ...APPROVAL, shown: echoHash(moveOnEchoOf(PREVIEW2)) } },
      ]);
      expect(f.asks).toEqual([]);
    });

    it("refuses a token for other words, other applications or another step, moving nothing", async () => {
      const f = fake(routes);
      const first = await tool("move_applications_on").run({ refs: [REF], to: "references", ...APPROVAL }, f.ctx);
      const confirmToken = (first as any).result.confirmToken;
      for (const args of [
        { refs: [REF], to: "references", ...APPROVAL, approvalNote: "Yes, move everyone.", confirmToken },
        { refs: [REF, REF2], to: "references", ...APPROVAL, confirmToken },
        { refs: [REF], to: "final_interview", ...APPROVAL, confirmToken },
      ]) {
        const out = await tool("move_applications_on").run(args, f.ctx);
        expect(out.ok, JSON.stringify(args)).toBe(false);
      }
      expect(writes(f.calls)).toEqual([]);
    });

    it("refuses half an approval, an empty one, or a token with none, before any route", async () => {
      for (const args of [
        { refs: [REF], to: "references", approvedBy: "Ana" },
        { refs: [REF], to: "references", approvalNote: "Yes." },
        { refs: [REF], to: "references", approvedBy: "Ana", approvalNote: "   " },
        { refs: [REF], to: "references", confirmToken: "move_applications_on:x" },
      ]) {
        const f = fake(routes);
        const out = await tool("move_applications_on").run(args, f.ctx);
        expect(out.ok, JSON.stringify(args)).toBe(false);
        expect((out as any).detail.code, JSON.stringify(args)).toBe("approval_needed");
        expect(f.calls).toEqual([]);
        expect(f.asks).toEqual([]);
      }
    });
  });

  it("stops the whole call when any named application cannot be moved, naming it, before any ask or move", async () => {
    for (const [status, code] of [[403, "not_allowed"], [404, "not_found"]] as const) {
      for (const approval of [{}, APPROVAL]) {
        const f = fake((m, p) => (p.includes(REF2) ? { status, body: { error: "x" } } : routes(m, p)));
        const out = await tool("move_applications_on").run({ refs: [REF, REF2], to: "references", ...approval }, f.ctx);
        expect(out.ok).toBe(false);
        expect((out as any).detail).toMatchObject({ code, ref: REF2 });
        expect(f.asks).toEqual([]);
        expect(writes(f.calls)).toEqual([]);
      }
    }
    const f = fake(() => ({ status: 409, body: { error: "already", message: "It is already at that step or further on." } }));
    const out = await tool("move_applications_on").run({ refs: [REF], to: "references" }, f.ctx);
    expect(out).toMatchObject({ ok: false, error: `${REF} cannot be moved on: It is already at that step or further on.` });
    expect(f.asks).toEqual([]);
  });

  it("refuses malformed, repeated or too many references, and a malformed step, calling no route", async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `op-${String(i).padStart(20, "0")}`);
    for (const args of [{ refs: ["u-123"], to: "references" }, { refs: [`${REF}/../x`], to: "references" }, { refs: [REF, REF], to: "references" }, { refs: eleven, to: "references" }, { refs: [], to: "references" }, { ref: REF, to: "references" }, { refs: [REF], to: "agreement" }]) {
      const f = fake(routes);
      const out = await tool("move_applications_on").run(args, f.ctx);
      expect(out.ok, JSON.stringify(args)).toBe(false);
      expect(f.calls).toEqual([]);
    }
  });

  it("refuses a preview for another application or step than the one named", async () => {
    const f = fake(() => ({ status: 200, body: { preview: { ...PREVIEW, ref: "op-ffffffffffffffffffff" } } }));
    const out = await tool("move_applications_on").run({ refs: [REF], to: "references" }, f.ctx);
    expect(out.ok).toBe(false);
    expect(f.asks).toEqual([]);
  });

  describe("an application's conversations", () => {
    it("passes on each readable conversation's id, role, state and dates, and nothing else the route might carry", async () => {
      const f = fake(() => ({ status: 200, body: { ...CONVERSATIONS, email: "rowan@example.test", conversations: [{ ...CONVERSATIONS.conversations[0], noteWords: "secret" }] } }));
      const out = await tool("list_application_conversations").run({ ref: REF }, f.ctx);
      expect(out.ok).toBe(true);
      expect((out as any).result.first).toBe("Rowan");
      expect((out as any).result.ref).toBe(REF);
      expect((out as any).result.conversations).toEqual([CONVERSATIONS.conversations[0]]);
      expect(JSON.stringify(out)).not.toContain("@");
      expect(JSON.stringify(out)).not.toContain("secret");
      expect(f.calls).toEqual([{ method: "GET", path: `/api/governance/applications/${REF}/conversations` }]);
    });

    it("refuses an application the person may read none of", async () => {
      const f = fake(() => ({ status: 404, body: { error: "not_found" } }));
      const out = await tool("list_application_conversations").run({ ref: REF }, f.ctx);
      expect((out as any).detail.code).toBe("not_found");
    });
  });

  describe("a conversation's notes", () => {
    const notes = { ref: REF, conversationId: 41, kind: "notes", body: "Rowan spoke about the land and the children's garden.", ...APPROVAL };

    it("shows where it goes and how it opens on the first call, and saves nothing", async () => {
      const f = fake(routes);
      const out = await tool("add_conversation_notes").run(notes, f.ctx);
      expect(out.ok, JSON.stringify(out)).toBe(true);
      expect((out as any).result).toMatchObject({ confirmRequired: true, saved: false, first: "Rowan", conversation: { id: 41, position: 1, role: "Channel Role" }, kind: "notes" });
      expect((out as any).result.opensWith).toContain("Drafted by Ana's own agent");
      expect((out as any).result.opensWith).toContain(APPROVAL.approvalNote);
      expect(writes(f.calls)).toEqual([]);
    });

    it("saves exactly one item on the second call, with the approval", async () => {
      for (const kind of ["notes", "transcript"]) {
        const f = fake(routes);
        const first = await tool("add_conversation_notes").run({ ...notes, kind }, f.ctx);
        const out = await tool("add_conversation_notes").run({ ...notes, kind, confirmToken: (first as any).result.confirmToken }, f.ctx);
        expect(out.ok, JSON.stringify(out)).toBe(true);
        expect((out as any).result).toMatchObject({ saved: true, id: 7, kind });
        expect(writes(f.calls)).toEqual([{ method: "POST", path: `/api/governance/applications/${REF}/interviews/41/notes`, body: { kind, body: notes.body, ...APPROVAL } }]);
      }
    });

    it("refuses a token for a changed body, saving nothing", async () => {
      const f = fake(routes);
      const first = await tool("add_conversation_notes").run(notes, f.ctx);
      const out = await tool("add_conversation_notes").run({ ...notes, body: `${notes.body} And more.`, confirmToken: (first as any).result.confirmToken }, f.ctx);
      expect(out.ok).toBe(false);
      expect(writes(f.calls)).toEqual([]);
    });

    it("refuses no approval, half of one, a closed or unreadable conversation, and a body empty or too long, saving nothing", async () => {
      const cases: Array<[Record<string, unknown>, string]> = [
        [{ ...notes, approvedBy: undefined, approvalNote: undefined }, "approval_needed"],
        [{ ...notes, approvalNote: "" }, "approval_needed"],
        [{ ...notes, conversationId: 42 }, "closed"],
        [{ ...notes, conversationId: 99 }, "conversation"],
        [{ ...notes, body: "   " }, "empty"],
        [{ ...notes, body: "x".repeat(AGENT_NOTES_MAX + 1) }, "too_long"],
        [{ ...notes, kind: "transcript", body: "x".repeat(AGENT_TRANSCRIPT_MAX + 1) }, "too_long"],
        [{ ...notes, kind: "recording" }, "kind"],
      ];
      for (const [args, code] of cases) {
        const f = fake(routes);
        const clean = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
        const out = await tool("add_conversation_notes").run(clean, f.ctx);
        expect(out.ok, code).toBe(false);
        expect((out as any).detail.code, code).toBe(code);
        expect(writes(f.calls), code).toEqual([]);
      }
      // A transcript of a long hour fits.
      const f = fake(routes);
      const hour = await tool("add_conversation_notes").run({ ...notes, kind: "transcript", body: "word ".repeat(20_000) }, f.ctx);
      expect(hour.ok).toBe(true);
    });

    it("refuses a conversation of an application the person may read none of", async () => {
      const f = fake(() => ({ status: 404, body: { error: "not_found" } }));
      const out = await tool("add_conversation_notes").run(notes, f.ctx);
      expect((out as any).detail.code).toBe("not_found");
      expect(writes(f.calls)).toEqual([]);
    });
  });
});
