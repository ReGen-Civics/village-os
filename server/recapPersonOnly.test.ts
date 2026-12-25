/**
 * SENDING A RECAP AND TAKING ONE BACK ARE A PERSON'S PRESSES (server/lib/agentPersonPresses.ts), and so is a member's
 * answer to a change in their token pay.
 *
 * The connector's `admin_request` reaches a village's agent paths list. The server holds these presses off it, and
 * holds them at their own doors:
 *
 *   - a list is refused when it is saved with a press's path, or with a pattern that would open one, in the parser's
 *     own words for a rule;
 *   - a stored list that names one reads without it, keeps every other path it has, and never reads as more than the
 *     shared reading gives;
 *   - `admin_request` refuses each path before any decision, so no token is minted and no route runs, and
 *     `admin_batch` refuses the whole batch;
 *   - each door refuses a request that came through an agent before it asks who it is, and a person's own press goes
 *     on to the door's own checks. The three doors are the moon's, and each holds it in its own handler
 *     (server/routes/moonRecaps.ts, which asks `personPressRefused` in server/lib/personPressDoors.ts).
 *
 * The presses are the server's own list, beside the shared rules (`ALWAYS_A_PERSON`, which the admin panel also
 * runs), and every server file reads a stored list through `agentAdminPathsAsRead`.
 *
 * The same through the built server, with a stored list, a person's save and a person's own press:
 * server/agentMcp.routes.e2e.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { alwaysAPerson, DEFAULT_AGENT_ADMIN_PATHS, effectiveAgentAdminPaths, parseAgentAdminPaths } from "../shared/agentAdmin";
import { MOON_ROUTES } from "../shared/moonRecap";
import { PAY_BOARD_ROUTES } from "../shared/moonRewardReview";
import { fakePersonYes } from "./db/personYesFixture";
import { handleMcpMessage, MCP_TOOLS, type ToolContext } from "./lib/agentMcp";
import { agentAdminPathsAsRead, parseAgentAdminPathsForSave, PAY_REPLY_PRESS_WORDS, PERSON_PRESSES, personPress, pressAListOpens, RECAP_PRESS_WORDS } from "./lib/agentPersonPresses";
import { CONFIRM_REASON_SENTENCE, mintConfirmToken, verifyConfirmToken } from "./lib/agentTokens";
import { register as registerMoonDoors } from "./routes/moonRecaps";

const WORDS = "Sending a recap and taking one back are always a person's act.";
const REPLY_WORDS = "A member's answer to a change in their token pay is always a person's act.";
const PRESSES: string[] = [MOON_ROUTES.sendRecap, MOON_ROUTES.takeBack];
/** Every press: its key, its sentence, and its routes as Express registers them. */
const HELD: ReadonlyArray<{ key: string; words: string; routes: string[] }> = [
  { key: "recap", words: WORDS, routes: PRESSES },
  { key: "pay_reply", words: REPLY_WORDS, routes: [PAY_BOARD_ROUTES.reply] },
];
const EVERY_ROUTE: string[] = HELD.flatMap((h) => h.routes);
const at = (route: string, cycle: string) => route.replace(":cycle", cycle);
const SECRET = "test-secret-for-the-recap-presses"; // module-review-ok: a throwaway confirm-token key for a fake holder
const NEUTRAL = { method: "GET", path: "/api/admin/member-tasks/access", confirm: "agent", label: "Who has a task board" };
const GATHERING = { method: "PUT", path: "/api/admin/events/:id", confirm: "person", label: "Change a gathering" };
const pressEntry = (route: string, confirm = "agent") => ({ method: "POST", path: route, confirm, label: "A person's press" });
const shown = (doc: { paths: Array<{ method: string; path: string }> }) => doc.paths.map((e) => `${e.method} ${e.path}`);
/** Patterns that name no press and would open one, each of which the shared parser takes, with the sentence a save answers. */
const BROAD: ReadonlyArray<{ pattern: string; words: string }> = [
  { pattern: "/api/me/moon/:cycle/:act", words: WORDS },
  { pattern: "/api/me/:thing/:cycle/send-recap", words: WORDS },
  { pattern: "/api/me/:thing/:cycle/take-back", words: WORDS },
  { pattern: "/api/me/moon/rewards/:act", words: REPLY_WORDS },
];

describe("the presses are named, and nothing beside them", () => {
  it("names each press's own routes, for any moon, in any case, with or without a closing slash", () => {
    for (const h of HELD) for (const route of h.routes) for (const cycle of ["open", "moon-2026-11", ":cycle"]) {
      const p = at(route, cycle);
      for (const asked of [p, p.toUpperCase(), `${p}/`, p.replace("/moon/", "/Moon/")]) expect(personPress(asked), asked).toEqual({ key: h.key, words: h.words });
    }
    expect(PERSON_PRESSES.map((r) => r.key)).toEqual(HELD.map((h) => h.key));
    expect([RECAP_PRESS_WORDS, PAY_REPLY_PRESS_WORDS]).toEqual([WORDS, REPLY_WORDS]);
    for (const r of PERSON_PRESSES) expect(r.words, r.key).toMatch(/ always a person's act\.$/);
    // The plain paths a list's pattern is asked about are the routes themselves.
    HELD.forEach((h, i) => expect(PERSON_PRESSES[i]!.examples, h.key).toEqual(h.routes.map((r) => at(r, "x"))));
  });

  it("names no other door of the moon or the pay board, and no other route that sends or answers", () => {
    for (const [name, route] of Object.entries(MOON_ROUTES)) {
      if (PRESSES.includes(route)) continue;
      expect(personPress(route.replace(/:[A-Za-z]+/g, "x")), name).toBeNull();
      expect(pressAListOpens(route), name).toBeNull();
    }
    for (const [name, route] of Object.entries(PAY_BOARD_ROUTES)) {
      if (route === PAY_BOARD_ROUTES.reply) continue;
      expect(personPress(route), name).toBeNull();
      expect(pressAListOpens(route), name).toBeNull();
    }
    const beside = [
      "/api/profile/alignments/a-1/endings/e-1/take-back", "/api/events/e-1/recap/send", "/api/me/moon/open/send-recap-later", "/api/me/moon/send-recap",
      "/api/me/moon/rewards/reply-later", "/api/feed/threads/t-1/reply",
      "", null, 7,
    ];
    for (const p of beside) expect(personPress(p), String(p)).toBeNull();
    // Sending an invoice is the shared money rule's, as it is.
    expect(alwaysAPerson("POST", at(MOON_ROUTES.sendInvoice, "open"))).toMatchObject({ key: "money" });
  });
});

describe("a list is refused when it is saved with a press", () => {
  it("answers Path N and the press's sentence, whoever would confirm", () => {
    for (const h of HELD) for (const route of h.routes) for (const cycle of [":cycle", "open"]) for (const confirm of ["agent", "person"]) {
      const out = parseAgentAdminPathsForSave({ paths: [NEUTRAL, pressEntry(at(route, cycle), confirm)] });
      expect(out, `${route} ${cycle} ${confirm}`).toEqual({ ok: false, error: `Path 2: ${h.words}` });
    }
  });

  it("answers the same for a pattern that names no press and would open one", () => {
    for (const { pattern, words } of BROAD) {
      // The shared parser takes it, and the shared rules name nothing in it.
      expect(parseAgentAdminPaths({ paths: [pressEntry(pattern)] }).ok, pattern).toBe(true);
      expect(pressAListOpens(pattern)?.words, pattern).toBe(words);
      expect(parseAgentAdminPathsForSave({ paths: [NEUTRAL, pressEntry(pattern)] }), pattern).toEqual({ ok: false, error: `Path 2: ${words}` });
    }
  });

  it("saves a list without them exactly as the shared parser reads it, the shipped list among them", () => {
    const beside = { paths: [NEUTRAL, GATHERING, { method: "POST", path: "/api/me/moon/:cycle/items", confirm: "person", label: "Add an item to a moon" }] };
    for (const list of [DEFAULT_AGENT_ADMIN_PATHS, { paths: [NEUTRAL, GATHERING] }, beside, { paths: [] }]) {
      expect(parseAgentAdminPathsForSave(list)).toEqual(parseAgentAdminPaths(list));
      expect(parseAgentAdminPathsForSave(list).ok).toBe(true);
    }
  });

  it("gives the shared parser's own refusal first", () => {
    const list = { paths: [{ method: "FETCH", path: "/api/admin/events", label: "Not a method" }, pressEntry(MOON_ROUTES.takeBack)] };
    expect(parseAgentAdminPathsForSave(list)).toEqual(parseAgentAdminPaths(list));
    expect(parseAgentAdminPathsForSave(list)).toMatchObject({ ok: false, error: expect.stringMatching(/^Path 1: method is one of /) });
  });
});

describe("a stored list that holds one keeps loading", () => {
  it("reads without the press and keeps every other path it has", () => {
    for (const route of EVERY_ROUTE) for (const confirm of ["agent", "person"]) {
      const read = shown(agentAdminPathsAsRead({ paths: [NEUTRAL, pressEntry(route, confirm), GATHERING] }));
      expect(read, `${route} ${confirm}`).toEqual(["GET /api/admin/member-tasks/access", "PUT /api/admin/events/:id"]);
      // A path this village's list does not hold stays closed.
      expect(read).not.toContain("PUT /api/moon-review/rhythm");
    }
  });

  it("reads a list that held nothing else as an empty list", () => {
    for (const route of EVERY_ROUTE) expect(agentAdminPathsAsRead({ paths: [pressEntry(route)] }), route).toEqual({ paths: [] });
    expect(agentAdminPathsAsRead({ paths: EVERY_ROUTE.map((route) => pressEntry(route)) })).toEqual({ paths: [] });
  });

  it("keeps a stored pattern that opens other doors beside a press: the call and the doors refuse the press", () => {
    for (const { pattern } of BROAD) expect(shown(agentAdminPathsAsRead({ paths: [NEUTRAL, pressEntry(pattern)] })), pattern).toEqual(["GET /api/admin/member-tasks/access", `POST ${pattern}`]);
  });

  it("reads a list without them, no list at all, and a list that does not parse, as the shared reading does", () => {
    const stored: unknown[] = [{ paths: [NEUTRAL, GATHERING] }, { paths: [] }, null, undefined, "text", {}, { paths: [{ method: "FETCH", path: "/api/admin/events", label: "Not a method" }] }];
    for (const s of stored) expect(agentAdminPathsAsRead(s), String(JSON.stringify(s))).toEqual(effectiveAgentAdminPaths(s));
    expect(agentAdminPathsAsRead(null)).toEqual(DEFAULT_AGENT_ADMIN_PATHS);
  });

  it("reads the shared reading first: a list whose press entry the shared parser refuses reads as the shipped list", () => {
    for (const route of EVERY_ROUTE) {
      // The entry that names the press is the one the shared parser refuses, so the whole list reads as the shipped one.
      const stored = { paths: [{ method: "FETCH", path: route, label: "Not a method" }, NEUTRAL] };
      expect(effectiveAgentAdminPaths(stored), route).toEqual(DEFAULT_AGENT_ADMIN_PATHS);
      expect(agentAdminPathsAsRead(stored), route).toEqual(DEFAULT_AGENT_ADMIN_PATHS);
    }
  });

  it("never reads more than the shared reading gives, whatever is stored", () => {
    const stored: unknown[] = [
      { paths: [NEUTRAL, pressEntry(MOON_ROUTES.takeBack), GATHERING] },
      { paths: [NEUTRAL, ...EVERY_ROUTE.map((route) => pressEntry(route)), GATHERING] },
      { paths: [{ method: "FETCH", path: MOON_ROUTES.sendRecap, label: "Not a method" }, NEUTRAL] },
      { paths: [{ method: "POST", path: MOON_ROUTES.sendRecap, label: "" }, NEUTRAL] },
      { paths: [{ method: "POST", path: PAY_BOARD_ROUTES.reply, label: "" }, NEUTRAL] },
      { paths: [NEUTRAL, { method: "DELETE", path: "/api/admin/players/:id", confirm: "agent", label: "A rule refuses this one" }, pressEntry(MOON_ROUTES.sendRecap)] },
      { paths: [NEUTRAL, { method: "DELETE", path: "/api/admin/players/:id", confirm: "agent", label: "A rule refuses this one" }, pressEntry(PAY_BOARD_ROUTES.reply)] },
    ];
    for (const s of stored) {
      const shared = shown(effectiveAgentAdminPaths(s));
      const read = shown(agentAdminPathsAsRead(s));
      for (const p of read) expect(shared, JSON.stringify(s)).toContain(p);
      expect(read.filter((p) => personPress(p.split(" ")[1]) !== null)).toEqual([]);
    }
  });
});

describe("admin_request refuses each press before anything else", () => {
  function agent(opts: { full?: boolean; lead?: boolean; confirm?: "agent" | "person"; listed?: readonly string[] } = {}) {
    const routeCalls: Array<{ method: string; path: string }> = [];
    const actions: string[] = [];
    const minted: string[] = [];
    const ctx: ToolContext = {
      dispatch: async (method, path) => {
        routeCalls.push({ method, path });
        return { status: 200, body: { ok: true } };
      },
      mintConfirm: (tool, echo) => {
        minted.push(tool);
        return mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-admin", echo });
      },
      verifyConfirm: (tool, token, echo) => {
        const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-admin", echo });
        return c.ok ? { ok: true } : { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
      },
      holderId: "u-admin",
      // The list as a person might have saved it, handed over unread, so the call's own refusal is what answers.
      adminPaths: async () => ({ paths: (opts.listed ?? EVERY_ROUTE).map((route) => ({ method: "POST" as const, path: route, confirm: opts.confirm ?? "agent", label: "A person's press" })) }),
      applicantDataOpen: async () => true,
      recordAction: async (a) => {
        actions.push(a.state);
      },
      leadApproved: { on: async () => opts.lead === true, seat: async () => null, recorded: async () => undefined, settled: async () => undefined },
      fullAccess: { on: async () => opts.full === true, readsOpen: async () => opts.full === true, recorded: async () => undefined },
    };
    return { ctx, routeCalls, actions, minted };
  }
  const ask = (name: string, args: Record<string, unknown>, ctx: ToolContext) =>
    handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { scopes: ["admin"], info: { name: "Example Village", version: "1.0.0" }, ctx }) as Promise<any>;
  const broad = BROAD.map((b) => b.pattern);

  it("with the path on the list, under every switch and every method: the sentence, no token, no route", async () => {
    for (const opts of [{}, { confirm: "person" as const }, { lead: true }, { full: true }, { full: true, lead: true }, { listed: broad }, { listed: broad, full: true }]) for (const h of HELD) for (const route of h.routes) for (const method of ["POST", "PUT", "GET"]) {
      const a = agent(opts);
      const r = await ask("admin_request", { method, path: at(route, "open"), summary: "Make this press for the member.", body: {} }, a.ctx);
      const what = `${method} ${route} ${JSON.stringify(opts)}`;
      expect(r.result.isError, what).toBe(true);
      expect(r.result.structuredContent, what).toEqual({ error: h.words, detail: { code: "always_a_person" } });
      expect(a.routeCalls, what).toEqual([]);
      expect(a.minted, what).toEqual([]);
      expect(a.actions, what).toEqual(["refused"]);
    }
  });

  it("admin_batch refuses the whole batch, and nobody is asked", async () => {
    const approval = { approvedBy: "The lead", approvalNote: "Yes, replace the questions on these pathways." };
    const faq = (n: number) => ({ summary: `Replace the questions on pathway ${n}.`, method: "PUT", path: `/api/admin/faqs/path-${n}`, body: { faqs: [{ q: `Question ${n}?`, a: "The circle decides." }], ...approval } });
    for (const h of HELD) for (const route of h.routes) {
      const a = agent({ full: true });
      const yes = fakePersonYes("waiting");
      a.ctx.personYes = yes.personYes;
      const press = { summary: "Make this press for the member.", method: "POST", path: at(route, "open"), body: { ...approval } };
      const r = await ask("admin_batch", { summary: "Replace the questions on two pathways.", writes: [faq(1), press, faq(3)] }, a.ctx);
      expect(r.result.structuredContent.detail, route).toMatchObject({ code: "batch_refused", index: 1 });
      expect(r.result.structuredContent.error, route).toContain("Write 2 of 3");
      expect(r.result.structuredContent.error, route).toContain(h.words);
      expect(yes.rows, route).toEqual([]);
      expect(a.routeCalls, route).toEqual([]);
    }
  });

  it("no tool with routes of its own names a press among them", () => {
    const named = MCP_TOOLS.flatMap((t) => t.routes.filter((r) => personPress(r.slice(r.indexOf(" ") + 1).replace(/:[A-Za-z][A-Za-z0-9]*/g, "x")) !== null).map((r) => `${t.name}: ${r}`));
    expect(named).toEqual([]);
  });
});

describe("the moon's three doors refuse a request that came through an agent", () => {
  type Handler = (req: any, res: any) => Promise<unknown> | unknown;
  const MOON_DOORS: ReadonlyArray<{ route: string; words: string }> = [
    { route: MOON_ROUTES.sendRecap, words: WORDS },
    { route: MOON_ROUTES.takeBack, words: WORDS },
    { route: PAY_BOARD_ROUTES.reply, words: REPLY_WORDS },
  ];
  /** The member doors as the server registers them, on a made-up app, with nobody signed in and no database. */
  function doors() {
    const handlers = new Map<string, Handler>();
    const record = (method: string) => (p: string, handler: Handler) => handlers.set(`${method} ${p}`, handler);
    const asked: string[] = [];
    const app = { get: record("GET"), post: record("POST"), put: record("PUT"), patch: record("PATCH"), delete: record("DELETE"), use: () => undefined } as any;
    registerMoonDoors(app, {
      authedUser: async () => {
        asked.push("who");
        return null;
      },
      getPool: () => null,
      overLimit: async () => false,
      seasonState: () => ({ current: null, seasons: [], timezone: "UTC" }),
      lapseContext: () => ({ currentSeasonId: null, cadence: "never" }),
      members: { byId: async (id: string) => ({ id, name: id }) },
      notify: async () => ({}),
      cashKeyHolders: async () => [],
      keyHolders: async () => [],
      mayAct: async () => ({ ok: false }),
    } as any);
    const press = async (route: string, req: Record<string, unknown>) => {
      const out: { status: number; body: unknown } = { status: 200, body: undefined };
      const res: any = {
        status(code: number) {
          out.status = code;
          return res;
        },
        json(body: unknown) {
          out.body = body;
          return res;
        },
      };
      await handlers.get(`POST ${route}`)!({ params: { cycle: "open" }, body: {}, query: {}, headers: {}, ...req }, res);
      return out;
    };
    return { press, asked };
  }

  it("answers person_only with the sentence, before the door asks who is there", async () => {
    for (const { route, words } of MOON_DOORS) for (const req of [{ headers: { "x-village-connector": "1" } }, { agentToken: { id: "at-0000000000000001" } }]) {
      const d = doors();
      expect(await d.press(route, req), `${route} ${JSON.stringify(req)}`).toEqual({ status: 403, body: { error: "person_only", message: words } });
      expect(d.asked).toEqual([]);
    }
  });

  it("lets a person's own press through to the door's own checks", async () => {
    for (const { route } of MOON_DOORS) {
      const d = doors();
      // Nobody is signed in here, so the door's own first answer comes back.
      expect(await d.press(route, {}), route).toEqual({ status: 401, body: { error: "auth_required" } });
      expect(d.asked).toEqual(["who"]);
    }
  });
});

describe("the presses are the server's own list, and every reader goes through it", () => {
  const ROOT = path.resolve(__dirname, "..");
  /** Every .ts or .tsx file under `dir` that is not a test, as a repository path with forward slashes. */
  function sources(dir: string): string[] {
    const out: string[] = [];
    const walk = (d: string): void => {
      for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        const rel = `${d}/${e.name}`;
        if (e.isDirectory()) walk(rel);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(rel);
      }
    };
    walk(dir);
    return out.sort();
  }
  const text = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");

  it("every server file that reads a stored list reads it through agentAdminPathsAsRead", () => {
    const server = sources("server");
    expect(server.length).toBeGreaterThan(500);
    expect(server.filter((f) => /\beffectiveAgentAdminPaths\(/.test(text(f)))).toEqual(["server/lib/agentPersonPresses.ts"]);
    expect(server.filter((f) => /\bagentAdminPathsAsRead\(/.test(text(f)))).toEqual(["server/lib/agentPersonPresses.ts", "server/routes/agentAccounts.ts", "server/routes/agentMcp.ts", "server/routes/reviewInbox.ts"]);
    // A file that names the stored document and reads a document itself hands what it read to agentAdminPathsAsRead.
    const readers = server.filter((f) => /\bAGENT_ADMIN_PATHS_DOC\b/.test(text(f)) && /\breadConfigDocument\(/.test(text(f)));
    expect(readers).toEqual(["server/routes/agentAccounts.ts", "server/routes/agentMcp.ts", "server/routes/reviewInbox.ts"]);
    expect(readers.filter((f) => !/\bagentAdminPathsAsRead\(/.test(text(f)))).toEqual([]);
  });

  it("the one save of the list goes through parseAgentAdminPathsForSave", () => {
    const savers = sources("server").filter((f) => /writeConfigDocument\(.*AGENT_ADMIN_PATHS_DOC/.test(text(f)));
    expect(savers).toEqual(["server/routes/agentAccounts.ts"]);
    expect(text("server/routes/agentAccounts.ts")).toMatch(/parseAgentAdminPathsForSave\(/);
    expect(text("server/routes/agentAccounts.ts")).not.toMatch(/[^A-Za-z]parseAgentAdminPaths\(/);
  });

  it("no file under client/src or shared/ names the server's files, and the list itself leans only on the shared rules", () => {
    const files = [...sources("client/src"), ...sources("shared")];
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter((f) => /agentPersonPresses|personPressDoors/.test(text(f)))).toEqual([]);
    expect(text("server/lib/agentPersonPresses.ts").match(/ from "[^"]+";/g)).toEqual([' from "../../shared/agentAdmin";']);
  });
});
