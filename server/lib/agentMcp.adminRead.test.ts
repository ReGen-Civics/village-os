/**
 * `admin_read`: the read half of `admin_request`, announced to the client as a read.
 *
 * A client asks its person before every call of a tool whose list entry does not say it only reads, and
 * `admin_request` reads and writes, so every plain GET waited on a person. `admin_read` takes GET and HEAD alone and
 * shares one implementation with `admin_request` (`openAdminCall` in ./agentMcp). It asks nobody, so it is the stricter
 * of the two: a read kept for a person's yes is never made through it. What each case pins:
 *
 *   the same answer   every read here goes through BOTH tools against the same holder, and the answer, the calls made
 *                     to the routes and the record must be equal, with only the tool's name differing in the record
 *   the same floor    a path the floor refuses is refused with the same words and the same detail, and never dispatched
 *   what it refuses   a secrets path, applicants' private data while the Anchor's switch is closed, a path naming the
 *                     holder: each at every reach an agent can have (the village's list alone, the path on that list,
 *                     full access, full access with reads open), refused as admin_request refuses it today
 *   a standing yes    admin_read answers only the reads a village has named: a path on its own list, or a shipped read.
 *                     A read that passes on full access alone, with reads open or closed, is REFUSED in words naming
 *                     admin_request, and recorded
 *   the stricter one  a read kept for a person's yes is REFUSED by admin_read at every reach, even on the village's
 *                     list, in words naming admin_request, and recorded: whatever the read floor keeps, and whatever
 *                     the admin live view never reads
 *   never a write     POST, PUT, PATCH and DELETE are refused in words naming admin_request, nothing is dispatched, no
 *                     confirm token is minted and no person is asked, with full access too; a body, a summary or a
 *                     confirmToken sent here is never read
 *   the list          tools/list announces readOnlyHint true for admin_read and still false for admin_request
 *   the audit line    admin_read keeps the connector's audit line, worded "read", "read (open)" or "refused"
 */
import { describe, expect, it } from "vitest";
import { adminReadKept, callsWriteTool, handleMcpMessage, leavesAuditLine, MCP_TOOLS, toolCallOutcome, toolsFor, type RouteAnswer, type ToolContext, type ToolOutcome } from "./agentMcp";
import type { AgentScope } from "./agentTokens";
import { ADMIN_PATH_TOOLS, ADMIN_READ_METHODS, DEFAULT_AGENT_ADMIN_PATHS, isAdminPathTool, READ_FLOOR, readFloor, SHIPPED_AGENT_READS, type AgentAdminPathsDoc } from "../../shared/agentAdmin";
import { LIVE_VIEW_ADMIN_REFUSED, REFUSED_TO_AN_AGENT, refusedForAdminView, SET_UP_PAGES_REFUSED_TO_EVERY_AGENT } from "./liveViewAdmin";
import { FULL_ACCESS_KEPT, FULL_ACCESS_WORDS, READS_OPEN_KEPT, recordedPath } from "../../shared/agentFullAccess";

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
  /** The route tries to write as it answers, so a read-only call of it comes back refused. */
  writes?: boolean;
  /** Every call breaks, as one that takes too long does. */
  breaks?: boolean;
}

/** The routes a holder answers with. A read of the roster carries an email, so the strip of contact data shows. */
/** Every route a kept-read case sends: the fourteen, the live view's list, and the made-up paths one per floor category. */
const KEPT_ROUTE_ANSWERS = /^\/api\/(admin\/(backup|email-config|identity|applicants-export|letter-drafts|comms\/(people|settings)|map\/contact-log|org-redemptions|redemptions|recordings|voice-transcription|export|entrance|member-tasks\/x1\/export|submission|integrations|agent-accounts|a-new)|agent\/|canvas\/exports|cash-owed|governance\/village-export|hidden-map|journal|me\/cash-owed|profile\/export|visitor\/me|saberra)/;
const ROUTES: Route = (method, path) => {
  if (method === "GET" && path === "/api/admin/member-tasks/access") return { status: 200, body: { on: ["u-1"] } };
  if (method === "HEAD" && path === "/api/admin/member-tasks/access") return { status: 200, body: null };
  if (method === "GET" && path === "/api/admin/events") return { status: 200, body: { events: [{ title: "Potluck", hostEmail: "fern@example.test" }] } };
  if (method === "GET" && path === "/api/org/drafts") return { status: 200, body: { drafts: [{ id: "d-1", title: "The new circles", authorEmail: "fern@example.test" }] } };
  if (method === "HEAD" && path === "/api/org/drafts") return { status: 200, body: null };
  if (method === "GET" && path === "/api/admin/capabilities/holding") return { status: 200, body: { held: [{ power: "quests.review", holderEmail: "ana@example.test" }] } };
  if (method === "GET" && path === "/api/admin/open-proposals") return { status: 200, body: { proposals: [{ id: "op-1" }] } };
  if (method === "GET" && path === "/api/admin/member-tasks/bridge") return { status: 403, body: { error: "forbidden", message: "This needs the bridge power." } };
  // A read kept for a person's yes: the route WOULD answer, so a refusal of one is the connector's and never a 404.
  if (KEPT_ROUTE_ANSWERS.test(path)) return { status: 200, body: method === "HEAD" ? null : { kept: "a person's to read" } };
  return undefined;
};

/** A holder whose every port is recorded. Minting a confirm token or asking a person is counted, so a read that did either shows. */
function holder(opts: Opts = {}) {
  const calls: Array<{ method: string; path: string; body?: unknown; asMember?: true }> = [];
  const actions: Array<{ scope: string; tool: string; method: string | null; path: string | null; echoHash: string; state: string }> = [];
  const touched: string[] = [];
  /** Whether each call was made where no write can be, in the order of `calls`. */
  const readOnly: boolean[] = [];
  const ctx: ToolContext = {
    dispatch: async (method, path, body, o) => {
      calls.push({ method, path, body, ...(o?.asMember ? { asMember: true as const } : {}) });
      readOnly.push(o?.readOnly === true);
      if (opts.breaks) throw new Error("timeout");
      if (opts.writes && o?.readOnly === true) return { status: 409, body: null, writeRefused: true };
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
  return { ctx, calls, actions, touched, readOnly };
}

/** The village's list with one more read on it, saved by a person: the events an admin sees. */
const EVENTS_LISTED: AgentAdminPathsDoc = { paths: [...DEFAULT_AGENT_ADMIN_PATHS.paths, { method: "GET", path: "/api/admin/events", confirm: "agent", label: "The events an admin sees" }] };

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
  // Every read admin_read makes runs where no write can be made. admin_request's runs as it always has.
  expect(read.readOnly, "admin_read reads read-only").toEqual(read.calls.map(() => true));
  expect(request.readOnly, "admin_request is unchanged").toEqual(request.calls.map(() => false));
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

  it("reads a path the village named, with full access, as the holder, without contact data, and HEAD as HEAD", async () => {
    const get = await both({ method: "GET", path: "/api/admin/events" }, { full: true, doc: EVENTS_LISTED });
    expect(out(get.reply)).toEqual({ events: [{ title: "Potluck" }] });
    const head = await both({ method: "HEAD", path: "/api/admin/member-tasks/access" }, { full: true });
    expect(head.reply.result.isError).toBe(false);
    expect(head.calls).toEqual([{ method: "HEAD", path: "/api/admin/member-tasks/access", body: undefined }]);
    expect(head.actions.map((a) => [a.method, a.state])).toEqual([["HEAD", "done"]]);
  });

  it("reads a path the village named with reads open too, marked read (open), as the holder", async () => {
    const r = await both({ method: "GET", path: "/api/admin/events" }, { full: true, readsOpen: true, doc: EVENTS_LISTED });
    expect(out(r.reply)).toEqual({ events: [{ title: "Potluck" }] });
    expect(r.calls).toEqual([{ method: "GET", path: "/api/admin/events", body: undefined }]);
    expect(r.mark).toBe("read (open)");
    const head = await both({ method: "HEAD", path: "/api/admin/member-tasks/access" }, { full: true, readsOpen: true });
    expect(head.calls).toEqual([{ method: "HEAD", path: "/api/admin/member-tasks/access", body: undefined }]);
    expect(head.mark).toBe("read (open)");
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

/**
 * One read that passes on full access alone, through both tools. `admin_read` must refuse it as not named, reach no
 * route and record the refusal. `admin_request`'s own answer comes back and is not judged.
 */
async function unnamedAt(method: string, path: string, opts: Opts, where: string): Promise<string> {
  const at = `${method} ${path}, ${where}`;
  const request = await call("admin_request", { method, path }, opts);
  const read = await call("admin_read", { method, path }, opts);
  expect(read.reply.result.isError, at).toBe(true);
  expect(out(read.reply).detail, at).toEqual({ code: "not_named_for_reading" });
  expect(out(read.reply).error, at).toContain("not on the village's list of paths an agent may read");
  expect(out(read.reply).error, at).toContain("Ask for it through admin_request with the same path");
  expect(out(read.reply).error, at).toContain("Nothing was read.");
  expect(read.calls, at).toEqual([]);
  expect(read.touched, at).toEqual([]);
  expect(read.actions.map((a) => [a.tool, a.method, a.path, a.state]), at).toEqual([["admin_read", method, path, "refused"]]);
  return request.reply.result.isError ? String(out(request.reply).detail?.code ?? "refused") : "answers";
}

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

describe("a read that breaks or takes too long", () => {
  it.each(["admin_read", "admin_request"])("%s records it with its path", async (tool) => {
    const path = "/api/admin/member-tasks/access";
    for (const reach of reaches(path)) {
      const r = await call(tool, { method: "GET", path }, { ...reach.opts, breaks: true }).catch(() => null);
      if (r) expect(r.actions.map((a) => [a.tool, a.method, a.path, a.state]), reach.name).toEqual([[tool, "GET", path, "refused"]]);
      else throw new Error("the call answered nothing");
    }
  });
});

describe("admin_read never makes a read that writes", () => {
  it("refuses a path that writes as it answers, drops the answer and records the refusal, at every reach that names it", async () => {
    const path = "/api/admin/member-tasks/access";
    for (const reach of reaches(path)) {
      const r = await call("admin_read", { method: "GET", path }, { ...reach.opts, writes: true });
      expect(r.reply.result.isError, reach.name).toBe(true);
      expect(out(r.reply).detail, reach.name).toEqual({ code: "writes_when_read" });
      expect(out(r.reply).error).toContain("Ask for it through admin_request with the same path");
      expect(out(r.reply).on).toBeUndefined();
      expect(r.readOnly).toEqual([true]);
      expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
      // The person's own yes is asked for admin_request, which reads the same path as it always has.
      const asked = await call("admin_request", { method: "GET", path }, { ...reach.opts, writes: true });
      expect(out(asked.reply), reach.name).toEqual({ on: ["u-1"] });
    }
  });

  it("reads the shipped reads read-only too", async () => {
    for (const e of SHIPPED_AGENT_READS) {
      const r = await call("admin_read", { path: e.path.replace(/:[A-Za-z]+/g, "x1") });
      expect(r.readOnly, e.path).toEqual([true]);
    }
  });
});

describe("the named set of reads a person makes for themselves (server/lib/liveViewAdmin.ts)", () => {
  const plain = (p: string) => p.replace(/:[A-Za-z]+/g, "x1");

  it("refuses each of them through admin_read as admin_request does, in the same words, with full access, listed or not", async () => {
    for (const pattern of REFUSED_TO_AN_AGENT) {
      const path = plain(pattern);
      for (const method of ["GET", "HEAD"]) {
        for (const reach of reaches(path, { applicantDataOpen: true }).filter((x) => x.opts.full)) {
          const r = await both({ method, path }, reach.opts);
          expect(r.reply.result.isError, `${method} ${path}, ${reach.name}`).toBe(true);
          expect(r.calls, `${method} ${path}, ${reach.name}`).toEqual([]);
          expect(r.actions.map((a) => a.state)).toEqual(["refused"]);
        }
      }
    }
    const said = await both({ method: "GET", path: "/api/admin/comms/settings" }, { full: true });
    expect(out(said.reply).error).toBe(FULL_ACCESS_WORDS.neverRead);
    expect(out(said.reply).detail).toEqual({ code: "always_a_person", stillAPersons: FULL_ACCESS_KEPT });
  });

  it("refuses the set-up pages of a key to every agent, and the rest of the set through admin_read whatever a village lists", async () => {
    for (const pattern of REFUSED_TO_AN_AGENT) {
      const path = plain(pattern);
      const listed = reaches(path, { applicantDataOpen: true })[1]!;
      expect(listed.opts.full).toBeUndefined();
      const read = SET_UP_PAGES_REFUSED_TO_EVERY_AGENT.includes(pattern)
        ? await both({ method: "GET", path }, listed.opts)
        : await call("admin_read", { method: "GET", path }, listed.opts);
      expect(read.reply.result.isError, path).toBe(true);
      expect(read.calls, path).toEqual([]);
    }
  });
});

describe("admin_read is the stricter of the two: a read kept for a person's yes is refused at every reach", () => {
  /**
   * Fourteen real routes the read floor keeps for a person (`readFloor`: secrets, applicants, contact, money, voice),
   * written out so the rule is held on real paths. The RULE is the floor's own list (`adminReadKept` calls
   * `readFloor`), which the cases below hold without naming a path.
   */
  const FOURTEEN = [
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
  /** The village's list with this one path named on it by a person. */
  const named = (path: string): AgentAdminPathsDoc => ({ paths: [...DEFAULT_AGENT_ADMIN_PATHS.paths, { method: "GET", path, confirm: "agent", label: "Named by the village" }] });
  /** A listed path with each :param filled in, the way a caller would send it. */
  const concrete = (p: string) => p.replace(/:[A-Za-z_]+/g, "x1");

  /**
   * One kept read at one reach, through both tools. `admin_read` must refuse, reach no route and record the refusal.
   * Where `admin_request` refuses too, both must refuse alike. Otherwise the refusal must be admin_read's own, in words
   * that name admin_request. `admin_request`'s own answer is not judged here.
   */
  async function keptAt(method: string, path: string, reach: { name: string; opts: Opts }): Promise<string> {
    const where = `${method} ${path}, ${reach.name}`;
    const request = await call("admin_request", { method, path }, reach.opts);
    const read = await call("admin_read", { method, path }, reach.opts);
    expect(read.reply.result.isError, where).toBe(true);
    expect(read.calls, where).toEqual([]);
    expect(read.touched, where).toEqual([]);
    // The action log keeps a path as every record does (`recordedPath`): one of the camp's own is kept as the camp's.
    expect(read.actions.map((a) => [a.tool, a.method, a.path, a.state]), where).toEqual([["admin_read", method, recordedPath(path), "refused"]]);
    if (request.reply.result.isError) {
      expect(read.reply, where).toEqual(request.reply);
      return String(out(request.reply).detail?.code ?? "refused");
    }
    expect(out(read.reply).detail.code, where).toBe("kept_for_a_person");
    expect(out(read.reply).error, where).toContain("admin_read leaves this read for a person's yes");
    expect(out(read.reply).error, where).toContain("Ask for it through admin_request with the same path");
    expect(out(read.reply).error, where).toContain("Nothing was read.");
    return "answers";
  }

  it("refuses each of the fourteen the read floor keeps, at all five reaches, for GET and for HEAD", async () => {
    // admin_request's own answer at each reach is gathered beside it, and deliberately not asserted.
    const gathered: Record<string, Record<string, string>> = {};
    for (const path of FOURTEEN) {
      gathered[path] = {};
      for (const reach of reaches(path, { applicantDataOpen: false })) {
        gathered[path]![reach.name] = await keptAt("GET", path, reach);
        await keptAt("HEAD", path, reach);
      }
    }
    expect(Object.keys(gathered)).toEqual(FOURTEEN);
    for (const row of Object.values(gathered)) expect(Object.keys(row)).toHaveLength(5);
  });

  it("says which rule kept the read, in the read floor's own words", async () => {
    for (const path of FOURTEEN) {
      const kept = readFloor(path, { applicantDataOpen: false })!;
      const r = await call("admin_read", { method: "GET", path }, { doc: named(path), applicantDataOpen: false });
      // A key's set-up page is refused to every agent by both tools, before admin_read's own rule is asked.
      if (SET_UP_PAGES_REFUSED_TO_EVERY_AGENT.includes(path)) {
        expect([path, out(r.reply).error, out(r.reply).detail]).toEqual([path, FULL_ACCESS_WORDS.neverRead, { code: "always_a_person" }]);
        continue;
      }
      expect(out(r.reply).detail, path).toEqual({ code: "kept_for_a_person", kept: kept.key });
      expect(out(r.reply).error.startsWith(kept.words), path).toBe(true);
    }
  });

  it("keeps whatever the read floor keeps, with no list of its own: every category of the floor, by the floor's own test", async () => {
    // One path per category, made from nothing but the floor: a path the category's own test accepts.
    const samples: Record<string, string> = {
      secrets: "/api/admin/a-new-vault",
      applicants: "/api/admin/a-new-interviews-page",
      money: "/api/admin/a-new-wallet",
      hypha: "/api/admin/hypha/a-new-page",
      contact: "/api/admin/a-new-phone-list",
      signin: "/api/admin/a-new-passkey",
      agent_paths: "/api/admin/a-new/agent-proposals",
      voice: "/api/admin/a-new-recording",
      erasure: "/api/admin/a-new-forget",
    };
    expect(Object.keys(samples).sort()).toEqual(READ_FLOOR.map((r) => r.key).sort());
    for (const rule of READ_FLOOR) {
      const path = samples[rule.key]!;
      expect(rule.test(path), `${rule.key} accepts ${path}`).toBe(true);
      expect(adminReadKept(path, { applicantDataOpen: false }), path).toEqual(readFloor(path, { applicantDataOpen: false }));
      for (const reach of reaches(path, { applicantDataOpen: false })) await keptAt("GET", path, reach);
    }
    // And the floor's fail-closed words: a path no category was written for.
    for (const reach of reaches("/api/admin/a-new-payout", { applicantDataOpen: false })) await keptAt("GET", "/api/admin/a-new-payout", reach);
  });

  it("follows the Anchor's switch exactly as the read floor does: applicant data opens with it, and nothing else does", async () => {
    for (const path of FOURTEEN) {
      const floor = readFloor(path, { applicantDataOpen: true });
      const listed = refusedForAdminView(path);
      for (const reach of reaches(path, { applicantDataOpen: true })) {
        if (floor || listed) await keptAt("GET", path, reach);
        // No longer kept, so it is read where the village named it, and only there.
        else if (reach.opts.doc) await both({ method: "GET", path }, reach.opts);
        else if (reach.opts.full) await unnamedAt("GET", path, reach.opts, reach.name);
        else await both({ method: "GET", path }, reach.opts);
      }
    }
    // The one of the fourteen the Anchor's switch opens: the letters waiting to go to applicants.
    expect(FOURTEEN.filter((p) => !readFloor(p, { applicantDataOpen: true }) && !refusedForAdminView(p))).toEqual(["/api/admin/letter-drafts"]);
  });

  it("refuses a whole export, a download, key state and agent tokens: every path the admin live view never reads", async () => {
    const listed = Object.keys(LIVE_VIEW_ADMIN_REFUSED);
    expect(listed.length).toBeGreaterThan(20);
    for (const pattern of listed) {
      const path = concrete(pattern);
      expect(adminReadKept(path, { applicantDataOpen: true }), path).not.toBeNull();
      for (const applicantDataOpen of [true, false]) {
        for (const reach of reaches(path, { applicantDataOpen })) await keptAt("GET", path, reach);
      }
    }
    // A path kept by the live view's list says so, in that list's own words, where the village named it.
    for (const path of ["/api/admin/export/database", "/api/admin/backup/uploads-archive", "/api/admin/comms/people-export"]) {
      const r = await call("admin_read", { method: "GET", path }, { doc: named(path), applicantDataOpen: true });
      expect(out(r.reply).detail.code, path).toBe("kept_for_a_person");
      expect(out(r.reply).error, path).toContain(LIVE_VIEW_ADMIN_REFUSED[path]!);
    }
  });

  it("records a camp's path as the camp's, from both tools, and never the name a caller typed into it", async () => {
    for (const tool of ["admin_read", "admin_request"] as const) {
      for (const opts of [{}, { full: true }, { full: true, readsOpen: true }] as Opts[]) {
        const r = await call(tool, { method: "GET", path: "/api/camp/desk/people/Gale-Winds" }, opts);
        const where = `${tool} ${JSON.stringify(opts)}`;
        expect(r.reply.result.isError, where).toBe(true);
        expect(r.calls, where).toEqual([]);
        expect(r.actions.map((x) => [x.tool, x.path, x.state]), where).toEqual([[tool, "/api/camp", "refused"]]);
      }
    }
  });

  it("the kept rule wins over the village's list: a kept path a village names is still refused as kept", async () => {
    for (const path of ["/api/admin/comms/people", "/api/admin/recordings/r-1", "/api/admin/comms/people-export"]) {
      for (const opts of [{}, { full: true }, { full: true, readsOpen: true }] as Opts[]) {
        const r = await call("admin_read", { method: "GET", path }, { ...opts, doc: named(path), applicantDataOpen: true });
        expect(r.reply.result.isError, path).toBe(true);
        expect(out(r.reply).detail.code, path).toMatch(/^(kept_for_a_person|always_a_person)$/);
        expect(r.calls, path).toEqual([]);
        expect(r.actions.map((a) => [a.tool, a.state])).toEqual([["admin_read", "refused"]]);
      }
      const plain = await call("admin_read", { method: "GET", path }, { doc: named(path), applicantDataOpen: true });
      expect(out(plain.reply).detail.code, path).toBe("kept_for_a_person");
    }
  });

  it("CONTROL: keeps nothing the village's own list or the shipped reads open", async () => {
    const open = [...DEFAULT_AGENT_ADMIN_PATHS.paths.filter((e) => e.method === "GET"), ...SHIPPED_AGENT_READS].map((e) => concrete(e.path));
    expect(open.length).toBeGreaterThan(5);
    for (const path of open) for (const applicantDataOpen of [true, false]) expect(adminReadKept(path, { applicantDataOpen }), path).toBeNull();
  });
});

describe("admin_read answers only the reads a village has named", () => {
  /** Admin reads no list names. Only full access reaches them. */
  const NOT_NAMED = ["/api/admin/events", "/api/admin/faqs", "/api/admin/a-page-no-list-names"];

  it("refuses a read that passes on full access alone, with reads closed and with reads open, for GET and for HEAD", async () => {
    // admin_request's own answer is gathered beside it, and deliberately not asserted.
    const gathered: Record<string, string[]> = {};
    for (const path of NOT_NAMED) {
      gathered[path] = [];
      for (const applicantDataOpen of [true, false]) {
        for (const opts of [{ full: true }, { full: true, readsOpen: true }] as Opts[]) {
          gathered[path]!.push(await unnamedAt("GET", path, { ...opts, applicantDataOpen }, JSON.stringify(opts)));
          await unnamedAt("HEAD", path, { ...opts, applicantDataOpen }, JSON.stringify(opts));
        }
      }
    }
    expect(Object.keys(gathered)).toEqual(NOT_NAMED);
  });

  it("does not take \"Reads open\" as cover: a read outside /api/admin/ that no list names is refused too", async () => {
    for (const method of ["GET", "HEAD"]) await unnamedAt(method, "/api/org/drafts", { full: true, readsOpen: true }, "reads open");
  });

  it("answers a path on the village's list and a shipped read, for an agent with and without full access, reads open or closed", async () => {
    for (const opts of [{}, { full: true }, { full: true, readsOpen: true }] as Opts[]) {
      const listed = await both({ method: "GET", path: "/api/admin/member-tasks/access" }, opts);
      expect(listed.reply.result.isError, JSON.stringify(opts)).toBe(false);
      expect(out(listed.reply)).toEqual({ on: ["u-1"] });
      const shipped = await both({ method: "GET", path: "/api/admin/capabilities/holding" }, opts);
      expect(shipped.reply.result.isError, JSON.stringify(opts)).toBe(false);
      expect(out(shipped.reply)).toEqual({ held: [{ power: "quests.review" }] });
      expect(shipped.calls.map((c) => [c.method, c.path])).toEqual([["GET", "/api/admin/capabilities/holding"]]);
    }
  });

  it("answers a read once a person names it on the village's list, with and without full access", async () => {
    for (const opts of [{ doc: EVENTS_LISTED }, { doc: EVENTS_LISTED, full: true }, { doc: EVENTS_LISTED, full: true, readsOpen: true }] as Opts[]) {
      const r = await both({ method: "GET", path: "/api/admin/events" }, opts);
      expect(r.reply.result.isError).toBe(false);
      expect(r.calls.map((c) => c.path)).toEqual(["/api/admin/events"]);
    }
  });

  it("CONTROL: without full access the same reads are refused by the floor, in admin_request's own words", async () => {
    for (const path of NOT_NAMED) {
      const r = await both({ method: "GET", path });
      expect(out(r.reply).detail, path).toEqual({ code: "not_allowed" });
      expect(r.calls).toEqual([]);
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
    expect(request.description).toContain("A read goes through admin_read, which asks no permission and answers the same for a path on the village's list, and leaves every other read to this tool.");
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
    const open = await call("admin_read", { path: "/api/admin/member-tasks/access" }, { full: true, readsOpen: true });
    expect(toolCallOutcome(read, open.outcome!, {})).toBe("read (open)");
    const unnamed = await call("admin_read", { path: "/api/org/drafts" }, { full: true, readsOpen: true });
    expect(toolCallOutcome(read, unnamed.outcome!, {})).toBe("refused");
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
