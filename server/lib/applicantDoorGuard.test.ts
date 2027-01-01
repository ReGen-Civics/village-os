/**
 * THE APPLICANT DOORS' ONE GUARD, on fake requests (QA pass 3: P3-5 S1, P3-3 S2).
 *
 * Rye's two rules, as the guard holds them:
 *   - "Actually 2 is no": an agent ACCOUNT reads no application and acts on none, on any method.
 *   - "Agents can read applications if their role tells them to and has the power": a person's own agent, through the
 *     connector, may READ for its holder (the route's own gates still decide); every WRITE is a person's.
 * When the agent flag cannot be read the guard steps aside and the route's own gates answer.
 *
 * The second half registers each of the eight modules on a stub app that records its calls, and holds that each one
 * mounts the guard on its own prefixes before it registers any route.
 */
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const GUARD = Symbol.for("applicantDoorGuard.test");

vi.mock("./applicantDoorGuard", async (importOriginal) => {
  const real = await importOriginal<typeof import("./applicantDoorGuard")>();
  return {
    ...real,
    applicantDoorGuard: (deps: Parameters<typeof real.applicantDoorGuard>[0]) => Object.assign(real.applicantDoorGuard(deps), { [GUARD]: true }),
  };
});

import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "./applicantDoorGuard";

const PERSON = "u-person";
const AGENT = "u-agent";

/** A pool that answers `isAgentAccount` from a set, or throws when the flag cannot be read. */
const poolOf = (agents: Set<string> | "unreadable") =>
  ({
    query: async (_sql: string, params: unknown[]) => {
      if (agents === "unreadable") throw new Error("ECONNREFUSED");
      return [[{ is_agent: agents.has(String(params[0])) ? 1 : null }], []];
    },
  }) as any;

async function knock(opts: { method: string; viewer: string | null; connector?: boolean; agents?: Set<string> | "unreadable"; url?: string; body?: unknown; type?: string }) {
  const guard = applicantDoorGuard({
    getPool: () => poolOf(opts.agents ?? new Set([AGENT])),
    authedUser: async () => (opts.viewer ? { id: opts.viewer } : null),
  });
  const headers: Record<string, string> = opts.connector ? { "x-village-connector": "1" } : {};
  if (opts.type ?? (opts.body !== undefined ? "application/json" : undefined)) headers["content-type"] = opts.type ?? "application/json";
  const req = { method: opts.method, headers, originalUrl: opts.url ?? "/api/governance/applications/op-0123456789abcdef0123/shortlist", body: opts.body } as any;
  const out = { status: 0, body: null as any, passed: false };
  const res = {
    status(code: number) {
      out.status = code;
      return this;
    },
    json(body: unknown) {
      out.body = body;
      return this;
    },
  } as any;
  await guard(req, res, () => {
    out.passed = true;
  });
  return out;
}

describe("the one named opening: three writes on the person's quoted approval (the lead, 15 Dec 2026, item 116, and 24 Dec 2026)", () => {
  const REF = "op-0123456789abcdef0123";
  const MOVE = `/api/governance/applications/${REF}/move-on`;
  const NOTES = `/api/governance/applications/${REF}/interviews/12/notes`;
  const LETTERS = [`/api/governance/applications/${REF}/agent-letter`, "/api/governance/applications/sub-1700000000000-work1/agent-letter"];
  const approval = { approvedBy: "Ana", approvalNote: "Yes, move Rowan to references." };

  it("lets a person's own agent make exactly these three writes when it quotes the person's approval", async () => {
    for (const url of [MOVE, `${MOVE}?x=1`, NOTES, ...LETTERS]) {
      const r = await knock({ method: "POST", viewer: PERSON, connector: true, url, body: { to: "references", ...approval } });
      expect(r.passed, url).toBe(true);
    }
  });

  it("refuses them without the quoted approval, or with half of it, or an empty or overlong one", async () => {
    for (const body of [{ to: "references" }, { approvedBy: "Ana" }, { approvalNote: "yes" }, { approvedBy: " ", approvalNote: "yes" }, { approvedBy: "Ana", approvalNote: "   " }, { approvedBy: "Ana", approvalNote: "y".repeat(1201) }]) {
      for (const url of [MOVE, ...LETTERS]) {
        const r = await knock({ method: "POST", viewer: PERSON, connector: true, url, body });
        expect(r.passed, `${url} ${JSON.stringify(body)}`).toBe(false);
        expect(r.body).toMatchObject({ error: "person_only" });
      }
    }
  });

  it("refuses every other write, even quoting an approval: another door, another method, another kind of reference, a file", async () => {
    for (const [method, url, type] of [
      ["POST", `/api/governance/applications/${REF}/shortlist`, undefined],
      ["POST", `/api/governance/applications/${REF}/references/ask`, undefined],
      ["POST", `/api/governance/applications/${REF}/move-on/extra`, undefined],
      ["DELETE", `/api/governance/applications/${REF}/conversation-notes/3`, undefined],
      ["PATCH", MOVE, undefined],
      ["POST", "/api/governance/applications/sa-0123456789abcdef0123/move-on", undefined],
      ["POST", NOTES, "multipart/form-data; boundary=x"],
      // The letter's door is its own: the doors a person presses to reply, write and decline stay shut, and so do forms and investors.
      ["POST", `/api/governance/applications/${REF}/write`, undefined],
      ["POST", `/api/governance/applications/${REF}/first-reply`, undefined],
      ["POST", `/api/governance/open-proposals/${REF}/decline`, undefined],
      ["POST", `/api/governance/open-proposals/${REF}/not-invited`, undefined],
      ["POST", `/api/governance/open-proposals/${REF}/agent-letter`, undefined],
      ["POST", "/api/admin/letter-drafts/prop_1/send", undefined],
      ["POST", "/api/governance/applications/sa-0123456789abcdef/agent-letter", undefined],
      ["POST", "/api/governance/applications/sub-x/agent-letter", undefined],
      ["POST", "/api/admin/submissions/1700000000000-work1/write", undefined],
      ["PUT", "/api/admin/submissions/1700000000000-work1/status", undefined],
      ["POST", "/api/admin/investor-access/agent-letter", undefined],
      ["POST", `${LETTERS[0]}/extra`, undefined],
      ["PUT", LETTERS[0]!, undefined],
      ["POST", LETTERS[0]!, "multipart/form-data; boundary=x"],
    ] as const) {
      const r = await knock({ method, viewer: PERSON, connector: true, url, body: approval, type });
      expect(r.passed, `${method} ${url}`).toBe(false);
    }
  });

  it("still refuses an agent ACCOUNT, quoting or not", async () => {
    for (const url of [MOVE, ...LETTERS]) {
      const r = await knock({ method: "POST", viewer: AGENT, connector: true, url, body: approval });
      expect(r.passed, url).toBe(false);
      expect(r.body).toMatchObject({ error: "agent_account" });
    }
  });
});

describe("the applicant doors' guard", () => {
  it("(a) refuses an agent account on a read and on a write, by name", async () => {
    for (const method of ["GET", "POST"]) {
      const r = await knock({ method, viewer: AGENT });
      expect(r.passed, method).toBe(false);
      expect(r.status, method).toBe(403);
      expect(r.body, method).toMatchObject({ error: "agent_account" });
    }
  });

  it("(b) lets a person's own agent READ through the connector, for the route's own gates to answer", async () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const r = await knock({ method, viewer: PERSON, connector: true });
      expect(r.passed, method).toBe(true);
      expect(r.status, method).toBe(0);
    }
  });

  it("(c) refuses every WRITE through the connector, even a person's own: person_only", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const r = await knock({ method, viewer: PERSON, connector: true });
      expect(r.passed, method).toBe(false);
      expect(r.status, method).toBe(403);
      expect(r.body, method).toMatchObject({ error: "person_only" });
    }
  });

  it("(d) lets a person's own session through, reading and writing", async () => {
    for (const method of ["GET", "POST"]) expect((await knock({ method, viewer: PERSON })).passed, method).toBe(true);
    // Signed out is the route's to answer too.
    expect((await knock({ method: "GET", viewer: null })).passed).toBe(true);
  });

  it("(e) steps aside when the agent flag cannot be read", async () => {
    const r = await knock({ method: "POST", viewer: AGENT, agents: "unreadable" });
    expect(r.passed).toBe(true);
    expect(r.status).toBe(0);
  });
});

/** A recursive stand-in for any deps a register function reads at registration: every property and call is itself. */
function anything(given: Record<string, unknown> = {}): any {
  const fn = function () {};
  const proxy: any = new Proxy(fn, {
    get: (_t, key) => (typeof key === "string" && key in given ? given[key] : key === "then" ? undefined : key === Symbol.toPrimitive ? () => "" : proxy),
    apply: () => proxy,
  });
  return proxy;
}

/** The folders two modules name at registration: paths only, nothing is written there. */
const FOLDERS = { proposalFileDir: path.join(os.tmpdir(), "applicant-door-guard-test", "proposals"), noteFilesDir: path.join(os.tmpdir(), "applicant-door-guard-test", "notes") };

const ROUTE_METHODS = new Set(["get", "post", "put", "patch", "delete", "all", "head", "options"]);

/** An app that records every `use` and route registration in order. */
function recordingApp() {
  const calls: { kind: "use" | "route"; method: string; paths: unknown; guard: boolean }[] = [];
  const app: any = new Proxy(
    {},
    {
      get: (_t, key) => (...args: any[]) => {
        const method = String(key);
        if (method === "use") calls.push({ kind: "use", method, paths: args[0], guard: args.some((a) => typeof a === "function" && a[GUARD] === true) });
        else if (ROUTE_METHODS.has(method)) calls.push({ kind: "route", method, paths: args[0], guard: false });
        return app;
      },
    },
  );
  return { app, calls };
}

const MODULES: { key: keyof typeof APPLICANT_DOOR_PREFIXES; load: () => Promise<(app: any, deps: any) => void> }[] = [
  { key: "openProposals", load: async () => (await import("../routes/openProposals")).register },
  { key: "proposalCompare", load: async () => (await import("../routes/proposalCompare")).registerProposalCompare },
  { key: "letterDrafts", load: async () => (await import("../routes/letterDrafts")).register },
  { key: "openProposalDecide", load: async () => (await import("../routes/openProposalDecide")).registerOpenProposalDecide },
  { key: "applicationReview", load: async () => (await import("../routes/applicationReview")).registerApplicationReview },
  { key: "agentLetters", load: async () => (await import("../routes/agentApplicantLetters")).registerAgentApplicantLetters },
  { key: "applicantOnboarding", load: async () => (await import("../routes/applicantOnboarding")).registerApplicantOnboarding },
  { key: "seatApplications", load: async () => (await import("../routes/seatApplications")).register },
  { key: "applicationCard", load: async () => (await import("../routes/applicationCard")).register },
  { key: "submissions", load: async () => (await import("../routes/formLetters")).register as any },
  { key: "investorAccess", load: async () => (await import("../routes/investorAccess")).register as any },
];

describe("each applicant door's module mounts the guard first", () => {
  it.each(MODULES.map((m) => [m.key, m] as const))("%s mounts the guard on its own prefixes before its first route", async (_key, m) => {
    const register = await m.load();
    const { app, calls } = recordingApp();
    register(app, anything(FOLDERS));
    const firstRoute = calls.findIndex((c) => c.kind === "route");
    expect(firstRoute, "the module registers routes").toBeGreaterThanOrEqual(0);
    const mount = calls.findIndex((c) => c.kind === "use" && c.guard);
    expect(mount, "the guard is mounted").toBeGreaterThanOrEqual(0);
    expect(mount, "before any route").toBeLessThan(firstRoute);
    expect(calls[mount].paths).toEqual([...APPLICANT_DOOR_PREFIXES[m.key]]);
    // Every route it registers under one of its prefixes is behind the mount.
    const prefixes = APPLICANT_DOOR_PREFIXES[m.key] as readonly string[];
    const guarded = calls.filter((c) => c.kind === "route" && typeof c.paths === "string" && prefixes.some((p) => (c.paths as string).startsWith(p)));
    expect(guarded.length, "it serves something under its prefixes").toBeGreaterThan(0);
  });

  it("guards what waits on a reader too: waiting-on-me carries applicants' names (train 155's composed review)", async () => {
    const { WAITING_URL } = await import("../../shared/waitingOnYou");
    const all = Object.values(APPLICANT_DOOR_PREFIXES).flat() as string[];
    expect(all.some((p) => WAITING_URL.startsWith(p))).toBe(true);
    const register = (await import("../routes/seatApplications")).register;
    const { app, calls } = recordingApp();
    register(app, anything(FOLDERS));
    expect(calls.some((c) => c.kind === "route" && c.paths === WAITING_URL), "seatApplications serves waiting-on-me").toBe(true);
  });
});
