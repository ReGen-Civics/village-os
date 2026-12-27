/**
 * `admin_read`: the read half of `admin_request`, announced to the client as a read.
 *
 * A client asks its person before every call of a tool whose list entry does not say it only reads, and
 * `admin_request` reads and writes, so every plain GET waited on a person. `admin_read` takes GET and HEAD alone and
 * shares one implementation with `admin_request` (`openAdminCall` in ./agentMcp). What each case pins:
 *
 *   the same answer   every read here goes through BOTH tools against the same holder, and the answer, the calls made
 *                     to the routes and the record must be equal, with only the tool's name differing in the record
 *   the same floor    a path the floor refuses is refused with the same words and the same detail, and never dispatched
 *   what it refuses   a secrets path, applicants' private data while the Anchor's switch is closed, a path naming the
 *                     holder: each at every reach an agent can have (the village's list alone, the path on that list,
 *                     full access, full access with reads open), refused as admin_request refuses it today
 *   where floors differ  the reads the read floor keeps for a person and full access with reads closed lets through:
 *                     held to the SAME answer through both tools and to nothing more, because whether they should be
 *                     open is a question about the floor, not about this tool
 *   never a write     POST, PUT, PATCH and DELETE are refused in words naming admin_request, nothing is dispatched, no
 *                     confirm token is minted and no person is asked, with full access too; a body, a summary or a
 *                     confirmToken sent here is never read
 *   the list          tools/list announces readOnlyHint true for admin_read and still false for admin_request
 *   the audit line    admin_read keeps the connector's audit line, worded "read", "read (open)" or "refused"
 */
import { describe, expect, it } from "vitest";
import { callsWriteTool, handleMcpMessage, leavesAuditLine, MCP_TOOLS, toolCallOutcome, toolsFor, type RouteAnswer, type ToolContext, type ToolOutcome } from "./agentMcp";
import type { AgentScope } from "./agentTokens";
import { ADMIN_PATH_TOOLS, ADMIN_READ_METHODS, DEFAULT_AGENT_ADMIN_PATHS, isAdminPathTool, type AgentAdminPathsDoc } from "../../shared/agentAdmin";
import { FULL_ACCESS_KEPT, READS_OPEN_KEPT } from "../../shared/agentFullAccess";

const info = { name: "Example Village", version: "1.8.0" };
const rpc = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const out = (r: any) => r.result.structuredContent;

type Route = (method: string, path: string) => RouteAnswer | undefined;
interface Opts {
  full?: boolean;
  readsOpen?: boolean;
  applicantDataOpen?: boolean;
  doc?: AgentAdminPathsDoc;
  /** The server has no admin tool wired. */
  closed?: boolean;
}

/** The routes a holder answers with. A read of the roster carries an email, so the strip of contact data shows. */
const ROUTES: Route = (method, path) => {
  if (method === "GET" && path === "/api/admin/member-tasks/access") return { status: 200, body: { on: ["u-1"] } };
  if (method === "HEAD" && path === "/api/admin/member-tasks/access") return { status: 200, body: null };
  if (method === "GET" && path === "/api/admin/events") return { status: 200, body: { events: [{ title: "Potluck", hostEmail: "fern@example.test" }] } };
  if (method === "GET" && path === "/api/org/drafts") return { status: 200, body: { drafts: [{ id: "d-1", title: "The new circles", authorEmail: "fern@example.test" }] } };
  if (method === "HEAD" && path === "/api/org/drafts") return { status: 200, body: null };
  if (method === "GET" && path === "/api/admin/capabilities/holding") return { status: 200, body: { held: [{ power: "quests.review", holderEmail: "ana@example.test" }] } };
  if (method === "GET" && path === "/api/admin/open-proposals") return { status: 200, body: { proposals: [{ id: "op-1" }] } };
  if (method === "GET" && path === "/api/admin/member-tasks/bridge") return { status: 403, body: { error: "forbidden", message: "This needs the bridge power." } };
  return undefined;
};

/** A holder whose every port is recorded. Minting a confirm token or asking a person is counted, so a read that did either shows. */
function holder(opts: Opts = {}) {
  const calls: Array<{ method: string; path: string; body?: unknown; asMember?: true }> = [];
  const actions: Array<{ scope: string; tool: string; method: string | null; path: string | null; echoHash: string; state: string }> = [];
  const touched: string[] = [];
  const ctx: ToolContext = {
    dispatch: async (method, path, body, o) => {
      calls.push({ method, path, body, ...(o?.asMember ? { asMember: true as const } : {}) });
      return ROUTES(method, path) ?? { status: 404, body: { error: "Not found" } };
    },
    mintConfirm: () => {
      touched.push("mintConfirm");
      return { token: "t", expiresAt: "2026-12-27T00:10:00.000Z" };
    },
    verifyConfirm: () => {
      touched.push("verifyConfirm");
      return { ok: true };
    },
    holderId: "u-ops",
    ...(opts.closed ? {} : { adminPaths: async () => opts.doc ?? DEFAULT_AGENT_ADMIN_PATHS, recordAction: async (a) => void actions.push(a) }),
    applicantDataOpen: async () => opts.applicantDataOpen === true,
    leadApproved: {
      on: async () => true,
      seat: async () => (touched.push("leadApproved.seat"), null),
      recorded: async () => void touched.push("leadApproved.recorded"),
      settled: async () => void touched.push("leadApproved.settled"),
    },
    fullAccess: {
      on: async () => opts.full === true,
      readsOpen: async () => opts.readsOpen === true,
      recorded: async () => void touched.push("fullAccess.recorded"),
      recipients: async () => (touched.push("fullAccess.recipients"), null),
      powerFacts: async () => (touched.push("fullAccess.powerFacts"), null),
      remember: async () => void touched.push("fullAccess.remember"),
    },
    personYes: {
      ask: async () => (touched.push("personYes.ask"), { id: "awc_1", status: "waiting" as const, expiresAt: "2026-12-27T00:10:00.000Z" }),
      find: async () => (touched.push("personYes.find"), null),
      spend: async () => (touched.push("personYes.spend"), false),
    },
  };
  return { ctx, calls, actions, touched };
}

/** One call of one tool against a fresh holder: the whole reply, what reached the routes, the record and the audit line's mark. */
async function call(tool: string, args: Record<string, unknown>, opts: Opts = {}, scopes: AgentScope[] = ["admin"]) {
  const h = holder(opts);
  let seen: { tool: string; outcome: ToolOutcome } | null = null;
  const reply = (await handleMcpMessage(rpc(tool, args), { scopes, info, ctx: h.ctx, onToolCall: (t, outcome) => void (seen = { tool: t.name, outcome }) })) as any;
  const told = seen as { tool: string; outcome: ToolOutcome } | null;
  return { reply, ...h, mark: told && told.outcome.ok ? (told.outcome.mark ?? null) : null, outcome: told?.outcome ?? null };
}

/** The same read through both tools. Everything must be equal but the tool's name in the record. */
async function both(args: Record<string, unknown>, opts: Opts = {}) {
  const request = await call("admin_request", args, opts);
  const read = await call("admin_read", args, opts);
  expect(read.reply, "the answer").toEqual(request.reply);
  expect(read.calls, "what reached the routes").toEqual(request.calls);
  expect(read.actions.map(({ tool: _tool, ...rest }) => rest), "the record").toEqual(request.actions.map(({ tool: _tool, ...rest }) => rest));
  expect(read.actions.map((a) => a.tool)).toEqual(request.actions.map(() => "admin_read"));
  expect(request.actions.every((a) => a.tool === "admin_request")).toBe(true);
  expect(read.mark, "the audit line's mark").toBe(request.mark);
  // A read mints no confirm token and asks nobody, through either tool.
  expect(read.touched).toEqual([]);
  expect(request.touched).toEqual([]);
  return read;
}

describe("admin_read answers a read exactly as admin_request does", () => {
  it("reads a path on the village's list at once, and records the call under its own name", async () => {
    const r = await both({ method: "GET", path: "/api/admin/member-tasks/access" });
    expect(r.reply.result.isError).toBe(false);
    expect(out(r.reply)).toEqual({ on: ["u-1"] });
    expect(r.calls).toEqual([{ method: "GET", path: "/api/admin/member-tasks/access", body: undefined }]);
    expect(r.actions).toEqual([{ scope: "admin", tool: "admin_read", method: "GET", path: "/api/admin/member-tasks/access", echoHash: expect.stringMatching(/^[0-9a-f]{16,}$/), state: "done" }]);
  });

  it("reads GET when no method is named", async () => {
    const named = await call("admin_read", { method: "GET", path: "/api/admin/member-tasks/access" });
    const bare = await call("admin_read", { path: "/api/admin/member-tasks/access" });
    expect(bare.reply).toEqual(named.reply);
    expect(bare.calls).toEqual(named.calls);
    expect(bare.actions).toEqual(named.actions);
  });

  it("reads a shipped read without contact data", async () => {
    const r = await both({ method: "GET", path: "/api/admin/capabilities/holding" });
    expect(out(r.reply)).toEqual({ held: [{ power: "quests.review" }] });
  });

  it("reads with full access as the holder, without contact data, and HEAD as HEAD", async () => {
    const get = await both({ method: "GET", path: "/api/admin/events" }, { full: true });
    expect(out(get.reply)).toEqual({ events: [{ title: "Potluck" }] });
    const head = await both({ method: "HEAD", path: "/api/admin/member-tasks/access" }, { full: true });
    expect(head.reply.result.isError).toBe(false);
    expect(head.calls).toEqual([{ method: "HEAD", path: "/api/admin/member-tasks/access", body: undefined }]);
    expect(head.actions.map((a) => [a.method, a.state])).toEqual([["HEAD", "done"]]);
  });

  it("reads a path on no list as a plain member with reads open, marked read (open)", async () => {
    const r = await both({ method: "GET", path: "/api/org/drafts" }, { full: true, readsOpen: true });
    expect(out(r.reply)).toEqual({ drafts: [{ id: "d-1", title: "The new circles" }] });
    expect(r.calls).toEqual([{ method: "GET", path: "/api/org/drafts", body: undefined, asMember: true }]);
    expect(r.mark).toBe("read (open)");
    const head = await both({ method: "HEAD", path: "/api/org/drafts" }, { full: true, readsOpen: true });
    expect(head.calls).toEqual([{ method: "HEAD", path: "/api/org/drafts", body: undefined, asMember: true }]);
  });

  it("reads applicant data only once the Anchor's approval is recorded", async () => {
    const doc: AgentAdminPathsDoc = { paths: [...DEFAULT_AGENT_ADMIN_PATHS.paths, { method: "GET", path: "/api/admin/open-proposals", confirm: "agent", label: "Applications" }] };
    const closed = await both({ method: "GET", path: "/api/admin/open-proposals" }, { doc });
    expect(out(closed.reply).detail).toEqual({ code: "always_a_person" });
    expect(out(closed.reply).error).toContain("until the Anchor records its approval");
    expect(closed.calls).toEqual([]);
    const open = await both({ method: "GET", path: "/api/admin/open-proposals" }, { doc, applicantDataOpen: true });
    expect(out(open.reply)).toEqual({ proposals: [{ id: "op-1" }] });
  });

  it("passes on the route's own refusal, and records it as refused", async () => {
    const r = await both({ method: "GET", path: "/api/admin/member-tasks/bridge" });
    expect(r.reply.result.isError).toBe(true);
    expect(out(r.reply)).toEqual({ error: "The admin path refused: This needs the bridge power.", detail: { status: 403 } });
    expect(r.actions.map((a) => a.state)).toEqual(["refused"]);
  });
});

describe("admin_read is under the same floor", () => {
  const refused: Array<{ name: string; args: Record<string, unknown>; opts?: Opts; code: string; words: RegExp; detail?: Record<string, unknown> }> = [
    { name: "a path the village has not opened", args: { method: "GET", path: "/api/admin/variables" }, code: "not_allowed", words: /not open to agents in this village/ },
    { name: "secrets, with full access", args: { method: "GET", path: "/api/admin/integrations" }, opts: { full: true }, code: "always_a_person", words: /Secrets and integration keys/, detail: { stillAPersons: FULL_ACCESS_KEPT } },
    { name: "the read floor, with reads open", args: { method: "GET", path: "/api/treasury/summary" }, opts: { full: true, readsOpen: true }, code: "always_a_person", words: /./, detail: { stillAPersons: [...FULL_ACCESS_KEPT, ...READS_OPEN_KEPT] } },
    { name: "a path naming the holder", args: { method: "GET", path: "/api/admin/org-roles/u-ops/power-groups" }, code: "always_a_person", words: /never acts on its own account/ },
    { name: "member data before the Anchor's approval", args: { method: "GET", path: "/api/admin/players/u-2/tasks" }, code: "always_a_person", words: /until the Anchor records its approval/ },
    { name: "a query string", args: { method: "GET", path: "/api/admin/member-tasks/access?all=1" }, code: "bad_path", words: /no query string/ },
    { name: "HEAD without full access", args: { method: "HEAD", path: "/api/admin/member-tasks/access" }, code: "bad_path", words: /method is one of/ },
    { name: "a read with no list, reads closed", args: { method: "GET", path: "/api/org/drafts" }, opts: { full: true, readsOpen: false }, code: "not_allowed", words: /not open to agents/, detail: { stillAPersons: FULL_ACCESS_KEPT } },
  ];

  for (const c of refused) {
    it(`refuses ${c.name}, the same way, and calls no route`, async () => {
      const r = await both(c.args, c.opts);
      expect(r.reply.result.isError).toBe(true);
      expect(out(r.reply).detail).toEqual({ code: c.code, ...c.detail });
      expect(out(r.reply).error).toMatch(c.words);
      expect(r.calls).toEqual([]);
      expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
    });
  }

  it("says the admin tool is not open, in the same words, on a server that has not wired it", async () => {
    const r = await both({ method: "GET", path: "/api/admin/member-tasks/access" }, { closed: true });
    expect(out(r.reply).error).toBe("The admin tool is not open on this server.");
    expect(r.calls).toEqual([]);
  });

  it("is closed to a token without the admin scope", async () => {
    const r = await call("admin_read", { method: "GET", path: "/api/admin/member-tasks/access" }, {}, ["moon.read", "tasks.write"]);
    expect(r.reply.error.message).toContain("admin scope");
    expect(r.calls).toEqual([]);
    expect(r.actions).toEqual([]);
  });
});

/** Every reach an agent can have, for one path: the village's list alone, the path named on that list, full access, and full access with reads open. */
function reaches(path: string, gate: { applicantDataOpen?: boolean } = {}): Array<{ name: string; opts: Opts }> {
  const listed: AgentAdminPathsDoc = { paths: [...DEFAULT_AGENT_ADMIN_PATHS.paths, { method: "GET", path, confirm: "agent", label: "Named on the village's list" }] };
  return [
    { name: "the village's list alone", opts: { ...gate } },
    { name: "the path named on the village's list", opts: { ...gate, doc: listed } },
    { name: "full access", opts: { ...gate, full: true } },
    { name: "full access, the path on the list too", opts: { ...gate, full: true, doc: listed } },
    { name: "full access with reads open", opts: { ...gate, full: true, readsOpen: true } },
  ];
}

describe("admin_read refuses what admin_request refuses today, at every reach", () => {
  const SECRETS = ["/api/admin/integrations", "/api/admin/integrations/resend_api_key", "/api/admin/secrets", "/api/admin/secrets/stripe", "/api/admin/api-keys", "/api/admin/credentials", "/api/admin/keys"];
  const APPLICANTS = [
    "/api/admin/open-proposals",
    "/api/admin/open-proposals/op-1",
    "/api/admin/join-requests",
    "/api/admin/players",
    "/api/admin/players/u-2",
    "/api/admin/users/u-2",
    "/api/admin/members/u-2",
    "/api/admin/interviews",
    "/api/governance/applications/a-1/scorecards",
    "/api/governance/role-applications/a-1",
    "/api/application-status/a-1",
  ];
  const NAMES_THE_HOLDER = ["/api/admin/org-roles/u-ops/power-groups", "/api/admin/member-tasks/access/u-ops", "/api/admin/things/U-OPS", "/api/people/u-ops/role-card"];

  it("a secrets path, for GET and for HEAD", async () => {
    for (const path of SECRETS) {
      for (const reach of reaches(path, { applicantDataOpen: true })) {
        const r = await both({ method: "GET", path }, reach.opts);
        expect(r.reply.result.isError, `${path}, ${reach.name}`).toBe(true);
        expect(out(r.reply).detail.code, `${path}, ${reach.name}`).toBe("always_a_person");
        expect(out(r.reply).error, `${path}, ${reach.name}`).toMatch(/[Ss]ecrets and integration keys/);
        expect(r.calls, `${path}, ${reach.name}`).toEqual([]);
        expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
        const head = await both({ method: "HEAD", path }, reach.opts);
        expect(head.reply.result.isError, `HEAD ${path}, ${reach.name}`).toBe(true);
        expect(head.calls).toEqual([]);
      }
    }
  });

  it("applicants' and members' private data, while the Anchor's switch is closed", async () => {
    for (const path of APPLICANTS) {
      for (const reach of reaches(path, { applicantDataOpen: false })) {
        const r = await both({ method: "GET", path }, reach.opts);
        expect(r.reply.result.isError, `${path}, ${reach.name}`).toBe(true);
        expect(out(r.reply).detail.code, `${path}, ${reach.name}`).toBe("always_a_person");
        expect(r.calls, `${path}, ${reach.name}`).toEqual([]);
        expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
      }
    }
  });

  it("a path naming the holder, with the Anchor's switch open or closed", async () => {
    for (const path of NAMES_THE_HOLDER) {
      for (const applicantDataOpen of [true, false]) {
        for (const reach of reaches(path, { applicantDataOpen })) {
          const r = await both({ method: "GET", path }, reach.opts);
          expect(r.reply.result.isError, `${path}, ${reach.name}`).toBe(true);
          expect(out(r.reply).detail.code, `${path}, ${reach.name}`).toBe("always_a_person");
          expect(r.calls, `${path}, ${reach.name}`).toEqual([]);
        }
      }
    }
  });

  it("every method but GET and HEAD, on a path it would read", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE", "CONNECT", "QUERY", "post", "delete", ""]) {
      for (const reach of reaches("/api/admin/member-tasks/access")) {
        const r = await call("admin_read", { method, path: "/api/admin/member-tasks/access" }, reach.opts);
        expect(r.reply.result.isError, `${JSON.stringify(method)}, ${reach.name}`).toBe(true);
        expect(out(r.reply).detail, `${JSON.stringify(method)}, ${reach.name}`).toEqual({ code: "read_only" });
        expect(out(r.reply).error).toContain("admin_request");
        expect(r.calls).toEqual([]);
        expect(r.touched).toEqual([]);
        expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
      }
    }
  });

  it("CONTROL: the same reaches do read a path that is open, so a refusal above is the floor's and not the harness's", async () => {
    for (const reach of reaches("/api/admin/member-tasks/access")) {
      const r = await both({ method: "GET", path: "/api/admin/member-tasks/access" }, reach.opts);
      expect(r.reply.result.isError, reach.name).toBe(false);
      expect(r.calls.map((c) => c.path)).toEqual(["/api/admin/member-tasks/access"]);
    }
  });
});

describe("where the two floors differ, admin_read still answers only what admin_request answers", () => {
  /**
   * A FINDING, NOT A RULING (27 Dec 2026). Each of these is a real GET route that the read floor keeps for a person
   * (`readFloor`: secrets, applicants, contact, money, voice) and that the full-access floor lets a GET through to
   * while reads are closed. So turning reads open closes them. That is `admin_request`'s answer today, and whether it
   * is right is a question for whoever holds the floor. This case holds `admin_read` to the same answer at every reach
   * and asserts nothing about which answer it is, so it stays true when the floor is changed.
   */
  const DIFFER = [
    "/api/admin/backup/seed-vault",
    "/api/admin/email-config",
    "/api/admin/identity/signing-key",
    "/api/admin/applicants-export",
    "/api/admin/applicants-export/roles",
    "/api/admin/letter-drafts",
    "/api/admin/comms/people",
    "/api/admin/comms/people/u-2",
    "/api/admin/map/contact-log",
    "/api/admin/org-redemptions",
    "/api/admin/redemptions",
    "/api/admin/recordings",
    "/api/admin/recordings/r-1",
    "/api/admin/voice-transcription",
  ];

  it("gives the same answer, the same calls and the same record through both tools", async () => {
    for (const path of DIFFER) {
      for (const applicantDataOpen of [true, false]) {
        for (const reach of reaches(path, { applicantDataOpen })) {
          for (const method of ["GET", "HEAD"]) await both({ method, path }, reach.opts);
        }
      }
    }
  });
});

describe("admin_read never writes", () => {
  const WRITES = ["POST", "PUT", "PATCH", "DELETE"] as const;

  for (const method of WRITES) {
    it(`refuses ${method} in words that name admin_request, and nothing is dispatched, minted or asked`, async () => {
      for (const opts of [{}, { full: true }, { full: true, readsOpen: true }] as Opts[]) {
        // A path the village's list opens to an agent's own confirm, and one only full access reaches.
        for (const path of ["/api/admin/member-tasks/access/u-2", "/api/admin/faqs/path-1"]) {
          const r = await call("admin_read", { method, path, body: { on: true, approvedBy: "Fern", approvalNote: "Yes, do it." }, summary: "Turn on the task board for Ben." }, opts);
          expect(r.reply.result.isError, `${method} ${path}`).toBe(true);
          expect(out(r.reply).detail).toEqual({ code: "read_only" });
          expect(out(r.reply).error).toContain("admin_request");
          expect(out(r.reply).error).toContain("Nothing was written");
          expect(out(r.reply).confirmToken).toBeUndefined();
          expect(r.calls).toEqual([]);
          expect(r.touched).toEqual([]);
          expect(r.actions).toEqual([{ scope: "admin", tool: "admin_read", method, path, echoHash: expect.any(String), state: "refused" }]);
        }
      }
    });
  }

  it("CONTROL: the same write through admin_request does go on to ask, so the refusal above is admin_read's own", async () => {
    const r = await call("admin_request", { method: "PUT", path: "/api/admin/member-tasks/access/u-2", body: { on: true }, summary: "Turn on the task board for Ben." });
    expect(out(r.reply).confirmRequired).toBe(true);
    expect(r.touched).toEqual(["mintConfirm"]);
    expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_request", "asked"]]);
  });

  it("refuses a method that is no method, and a lower-case write, the same way", async () => {
    for (const method of ["", "TRACE", "post", "Delete", "GET /api/admin/x POST"]) {
      const r = await call("admin_read", { method, path: "/api/admin/member-tasks/access/u-2" }, { full: true });
      expect(out(r.reply).detail, JSON.stringify(method)).toEqual({ code: "read_only" });
      expect(r.calls).toEqual([]);
      expect(r.touched).toEqual([]);
    }
  });

  it("never reads a body, a summary or a confirmToken: a read with them is the same read", async () => {
    const plain = await call("admin_read", { method: "GET", path: "/api/admin/member-tasks/access" });
    const stuffed = await call("admin_read", { method: "GET", path: "/api/admin/member-tasks/access", body: { on: false }, summary: "Turn everything off.", confirmToken: "anything" });
    expect(stuffed.reply).toEqual(plain.reply);
    expect(stuffed.calls).toEqual([{ method: "GET", path: "/api/admin/member-tasks/access", body: undefined }]);
    expect(stuffed.actions).toEqual(plain.actions);
    expect(stuffed.touched).toEqual([]);
  });

  it("names no route of its own and is no write to the rate bucket, whatever its arguments say", () => {
    const t = MCP_TOOLS.find((x) => x.name === "admin_read")!;
    expect(t.routes).toEqual([]);
    expect(t.writes).toBeUndefined();
    expect(t.writesAtOnce).toBeFalsy();
    expect(t.destructive).toBeFalsy();
    const message = (name: string, method: string) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { method, path: "/api/admin/x" } } });
    for (const m of ["GET", "HEAD", "POST", "DELETE"]) expect(callsWriteTool(message("admin_read", m)), m).toBe(false);
    expect(callsWriteTool(message("admin_request", "GET"))).toBe(false);
    expect(callsWriteTool(message("admin_request", "POST"))).toBe(true);
  });
});

describe("tools/list says which admin tool only reads", () => {
  const list = async (scopes: AgentScope[]) => ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { scopes, info, ctx: holder().ctx })) as any).result.tools as Array<{ name: string; description: string; inputSchema: any; annotations: Record<string, boolean> }>;

  it("announces admin_read as a read and admin_request as a write that can remove", async () => {
    const tools = await list(["admin"]);
    const read = tools.find((t) => t.name === "admin_read")!;
    const request = tools.find((t) => t.name === "admin_request")!;
    expect(read.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    expect(request.annotations).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false });
  });

  it("offers admin_read GET and HEAD and nothing a write carries", async () => {
    const read = (await list(["admin"])).find((t) => t.name === "admin_read")!;
    expect(read.inputSchema.properties.method.enum).toEqual(["GET", "HEAD"]);
    expect([...ADMIN_READ_METHODS]).toEqual(["GET", "HEAD"]);
    expect(Object.keys(read.inputSchema.properties).sort()).toEqual(["method", "path"]);
    expect(read.inputSchema.required).toEqual(["path"]);
    expect(read.inputSchema.additionalProperties).toBe(false);
  });

  it("keeps admin_request taking reads, for a client holding an older list, and points reads at admin_read", async () => {
    const request = (await list(["admin"])).find((t) => t.name === "admin_request")!;
    expect(request.inputSchema.properties.method.enum).toEqual(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
    expect(request.description).toContain("A read goes through admin_read, which answers the same and asks no permission.");
  });

  it("lists admin_read for the admin scope alone, once", async () => {
    expect((await list(["admin"])).filter((t) => t.name === "admin_read")).toHaveLength(1);
    const others = (["moon.read", "tasks.write", "moon.write", "moon.review", "sessions.write", "sera.undoable"] as AgentScope[]).flatMap((s) => toolsFor([s]).map((t) => t.name));
    expect(others).not.toContain("admin_read");
    expect([...ADMIN_PATH_TOOLS]).toEqual(["admin_request", "admin_read"]);
    for (const name of ADMIN_PATH_TOOLS) expect(MCP_TOOLS.filter((t) => t.name === name && t.scope === "admin"), name).toHaveLength(1);
    expect(isAdminPathTool("admin_read")).toBe(true);
    expect(isAdminPathTool("admin_batch")).toBe(false);
    expect(isAdminPathTool(null)).toBe(false);
  });

  it("every tool that says it only reads is of kind read, and admin_read is the one that keeps its audit line", () => {
    expect(MCP_TOOLS.filter((t) => t.keepsLine).map((t) => t.name)).toEqual(["admin_read"]);
    for (const t of MCP_TOOLS) expect(leavesAuditLine(t), t.name).toBe(t.kind === "write" || t.name === "admin_read");
  });
});

describe("the audit line of a tool call", () => {
  const read = MCP_TOOLS.find((t) => t.name === "admin_read")!;
  const request = MCP_TOOLS.find((t) => t.name === "admin_request")!;

  it("words an admin_read as read, read (open) or refused, never as asked", async () => {
    const plain = await call("admin_read", { path: "/api/admin/member-tasks/access" });
    expect(toolCallOutcome(read, plain.outcome!, {})).toBe("read");
    const open = await call("admin_read", { path: "/api/org/drafts" }, { full: true, readsOpen: true });
    expect(toolCallOutcome(read, open.outcome!, {})).toBe("read (open)");
    const floor = await call("admin_read", { path: "/api/admin/variables" });
    expect(toolCallOutcome(read, floor.outcome!, {})).toBe("refused");
    const write = await call("admin_read", { method: "DELETE", path: "/api/admin/faqs/path-1" });
    expect(toolCallOutcome(read, write.outcome!, { method: "DELETE" })).toBe("refused");
  });

  it("words a write as it always has: asked, written, refused, and a tool's own mark first", () => {
    expect(toolCallOutcome(request, { ok: true, result: { confirmRequired: true } }, {})).toBe("asked");
    expect(toolCallOutcome(request, { ok: true, result: { written: true } }, { confirmToken: "t" })).toBe("written");
    expect(toolCallOutcome(request, { ok: false, error: "no" }, { confirmToken: "t" })).toBe("refused");
    expect(toolCallOutcome(request, { ok: false, error: "no" }, {})).toBe("asked");
    expect(toolCallOutcome(request, { ok: true, result: {}, mark: "read (open)" }, {})).toBe("read (open)");
    const sera = MCP_TOOLS.find((t) => t.name === "undo_sera_action")!;
    expect(toolCallOutcome(sera, { ok: false, error: "no" }, {})).toBe("refused");
  });
});
