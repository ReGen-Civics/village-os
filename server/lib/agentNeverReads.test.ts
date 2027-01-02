/**
 * WHAT A PERSON READS FOR THEMSELVES (server/lib/liveViewAdmin.ts `REFUSED_TO_AN_AGENT`, 30 Dec 2026).
 *
 * The reads the rule names are refused to the full-access role's agent through the connector, with "Reads open"
 * ticked and with it clear, and nothing is sent to the route. The named set-up pages of a key are refused there to
 * every agent. This file holds four things:
 *
 *   - `admin_request` refuses each named path, GET and HEAD, and every other read is as it was;
 *   - a write to a named path hands back only what the write says of itself;
 *   - the rule is the admin live view's own list, named row by row, names only routes the server still serves, and
 *     still names every read it began with;
 *   - two checks over the server's own code, which read each GET handler's own text and hold it to the rule. A new
 *     read of one of the rule's kinds is also named by hand.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { adminReadKept, handleMcpMessage, type RouteAnswer, type ToolContext } from "./agentMcp";
import { type AgentScope } from "./agentTokens";
import { DEFAULT_AGENT_ADMIN_PATHS, type AgentAdminPathsDoc } from "../../shared/agentAdmin";
import { FULL_ACCESS_KEPT, FULL_ACCESS_WORDS, READS_OPEN_KEPT, fullAccessDecision } from "../../shared/agentFullAccess";
import { fakePersonYes } from "../db/personYesFixture";
import { KEY_READS, LIVE_VIEW_ADMIN_REFUSED, REFUSED_TO_AN_AGENT, SET_UP_PAGES_REFUSED_TO_EVERY_AGENT, refusedForAdminView, refusedForAnAgent, setUpPageForAnAgent } from "./liveViewAdmin";

const SERVER = path.join(__dirname, "..");
const SELF = "u-ops";
const info = { name: "Example Village", version: "1.3.0" };
const rpc = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const out = (r: any) => r.result.structuredContent;

/** A route pattern as a request names it: each `:param` a plain id. */
const concrete = (pattern: string) => pattern.replace(/:[A-Za-z][A-Za-z0-9]*/g, "x1");

/** A holder whose every route answers, with what the connector sent recorded. */
function holder(opts: { full?: boolean; readsOpen?: boolean; doc?: AgentAdminPathsDoc } = {}) {
  const calls: Array<{ method: string; path: string }> = [];
  const recorded: string[] = [];
  const yes = fakePersonYes("yes");
  const tokens = new Map<string, string>();
  const ctx: ToolContext = {
    dispatch: async (method, p) => {
      calls.push({ method, path: p });
      // A write to the mail settings answers with what it did and, beside it, the page's own look.
      if (method !== "GET" && method !== "HEAD" && p === "/api/admin/comms/settings") return { status: 200, body: { changed: ["paused"], result: { status: "queued" }, secretsKeySet: true, key: { last4: "made" } } } as RouteAnswer;
      return { status: 200, body: { ok: true } } as RouteAnswer;
    },
    personYes: yes.personYes,
    mintConfirm: (_tool, echo) => {
      const token = `t-${tokens.size + 1}`;
      tokens.set(token, JSON.stringify(echo));
      return { token, expiresAt: "2026-12-30T00:00:00.000Z" };
    },
    verifyConfirm: (_tool, token, echo) => (tokens.get(String(token)) === JSON.stringify(echo) ? { ok: true } : { ok: false, reason: "expired", sentence: "unused" }),
    holderId: SELF,
    adminPaths: async () => opts.doc ?? DEFAULT_AGENT_ADMIN_PATHS,
    applicantDataOpen: async () => true,
    recordAction: async (a) => {
      recorded.push(String(a.state));
    },
    leadApproved: { on: async () => false, seat: async () => null, recorded: async () => undefined, settled: async () => undefined },
    fullAccess: { on: async () => opts.full === true, readsOpen: async () => opts.readsOpen === true, recorded: async () => undefined },
  };
  const ask = async (args: Record<string, unknown>) => out(await (handleMcpMessage(rpc("admin_request", args), { scopes: ["admin"] as AgentScope[], info, ctx }) as Promise<any>));
  const read = (method: string, p: string) => ask({ method, path: p });
  return { read, ask, calls, recorded };
}

function serverFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : serverFiles(p);
    return e.name.endsWith(".ts") && !e.name.includes(".test.") ? [p] : [];
  });
}

/**
 * Every `app.get(` the server registers, with the handler's own text and nothing after it. A path written as text is
 * kept as written; one built from a name is kept as its source, marked, so it can be held to the rule too.
 */
const BUILT = "built: ";
function getHandlers(): Array<{ path: string; body: string }> {
  const found: Array<{ path: string; body: string }> = [];
  for (const f of serverFiles(SERVER)) {
    const text = fs.readFileSync(f, "utf8");
    if (!text.includes("app.get(")) continue;
    const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "get" && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === "app" && n.arguments.length >= 2) {
        const first = n.arguments[0]!;
        const paths = ts.isStringLiteralLike(first) ? [first.text] : ts.isArrayLiteralExpression(first) ? first.elements.filter(ts.isStringLiteralLike).map((e) => e.text) : [];
        // Comments out, so a word in a comment is not a call.
        const body = n.arguments.slice(1).map((a) => a.getText(sf)).join("\n").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
        for (const p of paths) if (p.startsWith("/api/")) found.push({ path: p, body });
        if (paths.length === 0) found.push({ path: `${BUILT}${first.getText(sf)} in ${path.relative(SERVER, f)}`, body });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return found;
}

/** The calls a handler's own text is searched for. */
const WRITES_OR_TELLS = /\brecordEvent\(|\bnotify\w*\(/;

/** A read one of those calls sits in that an agent is refused another way, with the reason in words. */
const WAIVED: Readonly<Record<string, string>> = {
  "/api/admin/applicants-export": "its own route answers a person at the screen and no agent, before anything is read or written",
};

/** The reads the rule began with, written out, so one cannot leave the list quietly. The list may grow. */
const NAMED_FROM_THE_START: readonly string[] = [
  "/api/admin/backup/uploads-archive",
  "/api/admin/comms/people-export",
  "/api/admin/comms/settings",
  "/api/admin/comms/settings/domain",
  "/api/admin/entrance/entries.csv",
  "/api/admin/export/database",
  "/api/admin/identity/signing-key",
  "/api/admin/member-tasks/:userId/export",
  "/api/admin/submissions/export",
  "/api/governance/village-export/:ballotId/download",
  "/api/hidden-map/exports/:id/download",
  "/api/saberra/bridge",
  "/api/saberra/status",
];

describe("what a person reads for themselves, refused through the connector", () => {
  it("refuses each named read to the full-access role's agent, GET and HEAD, with reads open and with reads closed, and sends nothing", async () => {
    expect(REFUSED_TO_AN_AGENT.length).toBeGreaterThan(8);
    for (const pattern of REFUSED_TO_AN_AGENT) {
      for (const readsOpen of [false, true]) {
        for (const method of ["GET", "HEAD"]) {
          const h = holder({ full: true, readsOpen });
          const r = await h.read(method, concrete(pattern));
          const at = `${method} ${pattern} reads ${readsOpen ? "open" : "closed"}`;
          // With reads closed a read outside the admin's own was never this agent's, and stays so.
          expect([at, readsOpen ? r.detail?.code === "always_a_person" : ["always_a_person", "not_allowed"].includes(r.detail?.code)]).toEqual([at, true]);
          expect(h.calls, at).toEqual([]);
          expect(h.recorded, at).toEqual(["refused"]);
        }
      }
    }
  });

  it("says why in plain words, and says what else stays a person's", async () => {
    for (const readsOpen of [false, true]) {
      const h = holder({ full: true, readsOpen });
      const r = await h.read("GET", "/api/admin/comms/settings");
      expect(r.error).toBe(FULL_ACCESS_WORDS.neverRead);
      expect(r.detail).toEqual({ code: "always_a_person", stillAPersons: readsOpen ? [...FULL_ACCESS_KEPT, ...READS_OPEN_KEPT] : FULL_ACCESS_KEPT });
    }
    expect(FULL_ACCESS_KEPT.some((line) => /named set of reads/.test(line) && /download/.test(line) && /whole files/.test(line) && /set-up pages/.test(line))).toBe(true);
  });

  it("refuses what sits beneath a named path, a named path in capitals, and a path a village put on its own list", async () => {
    const listed: AgentAdminPathsDoc = { paths: [{ method: "GET", path: "/api/admin/comms/settings", confirm: "agent", label: "The mail settings" }] } as AgentAdminPathsDoc;
    for (const p of ["/api/admin/comms/settings", "/api/admin/comms/Settings", "/api/admin/comms/settings/domain", "/api/admin/member-tasks/u-7/export"]) {
      const h = holder({ full: true, readsOpen: true, doc: listed });
      const r = await h.read("GET", p);
      expect(r.detail?.code, p).toBe("always_a_person");
      expect(h.calls, p).toEqual([]);
    }
    expect(refusedForAnAgent("/API/Admin/Comms/Settings/")).toBe("/api/admin/comms/settings");
    expect(refusedForAnAgent("/api/saberra/status?x=1")).toBe("/api/saberra/status");
    expect(refusedForAnAgent("/api/admin/comms/overview")).toBeNull();
    expect(refusedForAnAgent("/api/admin/players")).toBeNull();
  });

  it("refuses each named set-up page of a key to every agent, GET and HEAD, also where a village put the path on its own list", async () => {
    expect(SET_UP_PAGES_REFUSED_TO_EVERY_AGENT.length).toBeGreaterThan(4);
    for (const pattern of SET_UP_PAGES_REFUSED_TO_EVERY_AGENT) {
      expect([pattern, REFUSED_TO_AN_AGENT.includes(pattern)]).toEqual([pattern, true]);
      expect([pattern, setUpPageForAnAgent(concrete(pattern))]).toEqual([pattern, pattern]);
      const listed = { paths: [{ method: "GET", path: pattern, confirm: "agent", label: "Put on the list by a person" }] } as AgentAdminPathsDoc;
      for (const method of ["GET", "HEAD"]) {
        const h = holder({ doc: listed });
        const r = await h.read(method, concrete(pattern));
        const at = `${method} ${pattern}`;
        // Without full access a HEAD is not a method the connector takes, so it never reaches a route either.
        if (method === "GET") expect([at, r.error, r.detail]).toEqual([at, FULL_ACCESS_WORDS.neverRead, { code: "always_a_person" }]);
        else expect([at, r.detail?.code]).toEqual([at, "bad_path"]);
        expect(h.calls, at).toEqual([]);
        expect(h.recorded, at).toEqual(["refused"]);
      }
    }
    // The other rows are not set-up pages of a key: for an agent without full access the village's own list decides those.
    for (const pattern of REFUSED_TO_AN_AGENT.filter((p) => !SET_UP_PAGES_REFUSED_TO_EVERY_AGENT.includes(p))) expect([pattern, setUpPageForAnAgent(concrete(pattern))]).toEqual([pattern, null]);
  });

  it("changes no other read of an agent without full access, and no other read of this one", async () => {
    // Without full access a path answers only when a person put it on the village's list, as before.
    const listed: AgentAdminPathsDoc = { paths: [{ method: "GET", path: "/api/admin/submissions/export", confirm: "agent", label: "The submissions file" }] } as AgentAdminPathsDoc;
    const named = holder({ doc: listed });
    expect((await named.read("GET", "/api/admin/submissions/export")).detail?.code).toBeUndefined();
    expect(named.calls).toEqual([{ method: "GET", path: "/api/admin/submissions/export" }]);
    const unnamed = holder();
    expect((await unnamed.read("GET", "/api/admin/comms/settings")).detail?.code).toBe("not_allowed");
    expect(unnamed.calls).toEqual([]);
    // The reads beside them answer the full-access role's agent as they did.
    for (const p of ["/api/admin/comms/overview", "/api/admin/modules"]) {
      const h = holder({ full: true, readsOpen: true });
      await h.read("GET", p);
      expect(h.calls, p).toEqual([{ method: "GET", path: p }]);
    }
  });

  it("hands back from a write to a named path only what the write says of itself", async () => {
    const approval = { approvedBy: "The lead", approvalNote: "Yes, save the mail settings as they are." };
    const own = { changed: ["paused"], result: { status: "queued" } };
    for (const [p, answered] of [["/api/admin/comms/settings", own], ["/api/admin/comms/settings/sender", null], ["/api/admin/faqs/steward", { ok: true }]] as const) {
      const h = holder({ full: true });
      const args = { summary: "Save this page once more, as it is.", method: "PUT", path: p, body: { paused: false, ...approval } };
      const first = await h.ask(args);
      expect([p, first.confirmRequired]).toEqual([p, true]);
      const second = await h.ask({ ...args, confirmToken: first.confirmToken });
      expect([p, second.written]).toEqual([p, true]);
      expect([p, second.answer]).toEqual([p, answered]);
      expect(h.calls, p).toEqual([{ method: "PUT", path: p }]);
    }
  });

  it("is the admin live view's own list, row by row, and names only routes the server still serves", () => {
    const served = new Set(getHandlers().map((h) => h.path));
    for (const p of REFUSED_TO_AN_AGENT) {
      expect([p, p in LIVE_VIEW_ADMIN_REFUSED]).toEqual([p, true]);
      expect([p, served.has(p)]).toEqual([p, true]);
      expect([p, refusedForAnAgent(concrete(p))]).toEqual([p, p]);
    }
    expect(new Set(REFUSED_TO_AN_AGENT).size).toBe(REFUSED_TO_AN_AGENT.length);
  });

  it("still names every read it began with", () => {
    expect(NAMED_FROM_THE_START.filter((p) => !REFUSED_TO_AN_AGENT.includes(p))).toEqual([]);
  });
});

describe("the rule, held to what the handlers call in their own text", () => {
  const all = getHandlers();
  const handlers = all.filter((h) => !h.path.startsWith(BUILT));
  const refusedInEveryState = (pattern: string) =>
    [false, true].every((readsOpen) => [false, true].every((applicantDataOpen) => !fullAccessDecision("GET", concrete(pattern), { paths: [] }, SELF, { fullAccess: true, readsOpen, applicantDataOpen }).ok));

  it("reads a real set of handlers", () => {
    expect(handlers.length).toBeGreaterThan(600);
    expect(handlers.filter((h) => WRITES_OR_TELLS.test(h.body)).length).toBeGreaterThan(3);
  });

  it("holds every GET handler whose own text calls recordEvent or a notify to the rule, or to a waiver with a reason", () => {
    const acting = handlers.filter((h) => WRITES_OR_TELLS.test(h.body));
    expect(acting.filter((h) => !refusedForAnAgent(concrete(h.path)) && !refusedInEveryState(h.path) && !(h.path in WAIVED)).map((h) => h.path)).toEqual([]);
  });

  it("keeps every such read from admin_read, which asks nobody, also where a village lists the path and the Anchor's switch is open", () => {
    const acting = handlers.filter((h) => WRITES_OR_TELLS.test(h.body));
    expect(acting.length).toBeGreaterThan(3);
    expect(acting.filter((h) => adminReadKept(concrete(h.path), { applicantDataOpen: true }) === null).map((h) => h.path)).toEqual([]);
  });

  it("writes the path of every such read as text, so the rule can name it", () => {
    expect(all.filter((h) => h.path.startsWith(BUILT)).length).toBeGreaterThan(20);
    expect(all.filter((h) => h.path.startsWith(BUILT) && WRITES_OR_TELLS.test(h.body)).map((h) => h.path)).toEqual([]);
  });

  it("waives only reads the server still serves, none refused anyway, each with a reason in words", () => {
    const served = new Set(handlers.map((h) => h.path));
    for (const [p, why] of Object.entries(WAIVED)) {
      expect([p, served.has(p)]).toEqual([p, true]);
      expect([p, refusedForAnAgent(concrete(p))]).toEqual([p, null]);
      expect([p, why.trim().length > 20]).toEqual([p, true]);
    }
  });

  it("holds every GET handler on the live view's list whose own text reads key state to the rule", () => {
    const keyReads = handlers.filter((h) => KEY_READS.test(h.body) && refusedForAdminView(concrete(h.path)) !== null);
    expect(keyReads.length).toBeGreaterThan(3);
    expect(keyReads.filter((h) => !refusedForAnAgent(concrete(h.path)) && !refusedInEveryState(h.path)).map((h) => h.path)).toEqual([]);
    // And each of those the rule names is one of the named set-up pages, refused to every agent.
    expect(keyReads.filter((h) => refusedForAnAgent(concrete(h.path)) && !setUpPageForAnAgent(concrete(h.path))).map((h) => h.path)).toEqual([]);
  });
});
