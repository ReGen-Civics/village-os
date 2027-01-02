/**
 * NOTHING MOVES VALUE WITHOUT A PERSON'S PRESS, held over every route the server registers (security fix,
 * 28 Nov 2026). The interim Rye ruled closes the six uncovered routes now; every other route that moves value is
 * named in a list until the recorded-instruction check covers it, and a new one fails here (shared/valueRoutes.ts).
 *
 * The connector's money rule (ALWAYS_A_PERSON, shared/agentAdmin.ts) was a pattern on a route's PATH. A path does not
 * always say that value moves behind it, and six admin routes reached the ledger under paths the pattern never
 * named: an admin could put them on the agent path list, and the list's own check let them through. The rule now
 * also names every route whose HANDLER can reach a ledger posting (shared/valueRoutes.ts).
 *
 * This file is what keeps that true as routes arrive. It reads every route's handler again
 * (server/testkit/valueRoutes.ts), and it FAILS CLOSED:
 *
 *   - a route whose path the reader cannot read fails here;
 *   - a route the scan cannot decide (a call it cannot follow names a function that reaches the ledger) fails here
 *     until a person reads it and lists it in VALUE_DECIDED_BY_HAND, either way, with the line that decides it;
 *   - a new route that reaches the ledger fails here until the table is written again, and from then on every agent
 *     is refused it;
 *   - every route in the table is asked of the connector under EVERY setting (listed on the village's path list,
 *     confirmed by the agent, the lead-approved writes on, full access on, reads open, the Anchor's approval
 *     recorded), and a single answer that is not a refusal fails here.
 *
 * The only routes that move value and stay open to an agent are the ones a dated ruling opened, each with its
 * ruling's words and the lead-approved check that keeps its value branch shut (OPENED_BY_RULING).
 *
 * Reads files and needs no database. The permission matrix (server/permissionMatrix.routes.e2e.test.ts) holds
 * what people may do; nothing here changes it.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { describe, expect, it } from "vitest";
import { AWAITING_INSTRUCTION_CHECK, CLOSED_NOW, OPENED_BY_RULING, VALUE_DECIDED_BY_HAND, VALUE_ROUTES_DERIVED, namesValueRoute, valueRoutesFound, valueRoutesNamed } from "../shared/valueRoutes";
import {
  ALWAYS_A_PERSON,
  DEFAULT_AGENT_ADMIN_PATHS,
  LEAD_APPROVED_WRITES,
  SHIPPED_AGENT_READS,
  adminRequestDecision,
  alwaysAPerson,
  effectiveAgentAdminPaths,
  leadApprovedEntry,
  parseAgentAdminPaths,
  type AgentAdminPathsDoc,
} from "../shared/agentAdmin";
import { fullAccessDecision } from "../shared/agentFullAccess";
import { MCP_TOOLS } from "./lib/agentMcp";
import { derivedTableSource, scanValueRoutes } from "./testkit/valueRoutes";

const ROOT = process.cwd();
const scan = scanValueRoutes(ROOT);
const HOW = "Run `npx tsx scripts/value-routes.ts --write` and commit shared/valueRoutesDerived.ts.";

/** A concrete path for a pattern: every `:name` filled the way a real call fills it. */
const concrete = (pattern: string) => pattern.replace(/:[A-Za-z][A-Za-z0-9]*/g, "r1");
const split = (route: string) => ({ method: route.slice(0, route.indexOf(" ")), path: route.slice(route.indexOf(" ") + 1) });
const key = (method: string, p: string) => `${method} ${p}`;

/** The six admin routes the path pattern missed, found on 28 Nov 2026. */
const FOUND_ON_28_NOV = [
  "POST /api/admin/library/adjust",
  "POST /api/admin/library/sweep",
  "POST /api/admin/stays/adjust",
  "POST /api/admin/stays/post-nights",
  "POST /api/admin/org-redemptions/:id/confirm",
  "POST /api/admin/org-redemptions/:id/refuse",
];

describe("the scan reads every route, and says when it cannot decide one", () => {
  it("reads the path of every route the server registers", () => {
    expect(scan.routes).toBeGreaterThan(1000);
    expect(scan.unreadPaths, "A route whose path the reader cannot read cannot be held to the money rule. Give it a path the reader reads (server/testkit/getRoutes.ts).").toEqual([]);
  });

  it("starts from the ledger's own posting functions, the two every movement goes through among them", () => {
    expect(scan.posts).toEqual(expect.arrayContaining(["postTransfer", "postTransferPair"]));
  });

  it("finds the routes it was written for, each with the chain of names that leads to the ledger", () => {
    const found = new Map(scan.moves.map((m) => [key(m.method, m.path), m.via]));
    expect(found.get("POST /api/admin/library/adjust")).toEqual(["postTransfer"]);
    for (const r of FOUND_ON_28_NOV) expect(found.has(r), r).toBe(true);
    // A route that moves nothing is not in it.
    expect(found.has("GET /api/admin/variables")).toBe(false);
  });

  it("fails on a route it could not decide until a person has read it and listed it", () => {
    const listed = new Set(VALUE_DECIDED_BY_HAND.map((d) => d.route));
    const open = scan.undecided.filter((u) => !listed.has(key(u.method, u.path))).map((u) => `${key(u.method, u.path)} (${u.file}:${u.line}) calls ${Object.entries(u.where).map(([n, w]) => `${n}: ${w}`).join("; ")}`);
    expect(open, "Read each handler, then list it in VALUE_DECIDED_BY_HAND (shared/valueRoutes.ts) with the line that decides it. Listing it as moving value is always safe.").toEqual([]);
  });

  it("keeps no decision for a route the scan now decides by itself, or that is gone", () => {
    const undecided = new Set(scan.undecided.map((u) => key(u.method, u.path)));
    expect(VALUE_DECIDED_BY_HAND.filter((d) => !undecided.has(d.route)).map((d) => d.route)).toEqual([]);
  });

  it("holds a route decided as moving nothing to what its call can be: none of them reaches the ledger", () => {
    for (const d of VALUE_DECIDED_BY_HAND.filter((x) => !x.moves)) {
      expect(d.onlyCalls?.length, d.route).toBeGreaterThan(0);
      for (const name of d.onlyCalls ?? []) expect(scan.reach(name), `${d.route}: ${name}`).toBe("does not");
    }
  });

  it("may decide a call inside shared/ without following it, because shared/ never imports server code", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && /from\s+["'][^"']*\bserver\//.test(fs.readFileSync(full, "utf8"))) offenders.push(path.relative(ROOT, full));
      }
    };
    walk(path.join(ROOT, "shared"));
    expect(offenders).toEqual([]);
  });

  it("is the table the money rule reads, written from this scan", () => {
    const committed = fs.readFileSync(path.join(ROOT, "shared", "valueRoutesDerived.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(committed, HOW).toBe(derivedTableSource(scan.moves));
    expect(Object.keys(VALUE_ROUTES_DERIVED).length).toBe(scan.moves.length);
  });
});

describe("every route that can move value has a place, and a new one cannot arrive open", () => {
  it("puts each in exactly one list: closed now, awaiting the instruction check, or opened by a ruling", () => {
    const lists = [CLOSED_NOW, AWAITING_INSTRUCTION_CHECK, OPENED_BY_RULING.map((o) => o.route)];
    const found = valueRoutesFound();
    const nowhere = found.filter((r) => !lists.some((l) => l.includes(r)));
    expect(nowhere, "A route that moves value arrived. Put it in CLOSED_NOW unless a person decides otherwise (shared/valueRoutes.ts).").toEqual([]);
    const twice = found.filter((r) => lists.filter((l) => l.includes(r)).length > 1);
    expect(twice).toEqual([]);
    // And no list keeps a route that no longer moves value, or is gone.
    for (const l of lists) expect(l.filter((r) => !found.includes(r))).toEqual([]);
  });

  it("closes the six now, as Rye ruled (28 Nov 2026), and a ballot's vote, and names nothing else", () => {
    // The vote was found in composition with train 150: voting is a person's own act, and no ruling lets an agent vote.
    // Thanks for fixes (4 Dec 2026) was born closed: it exists only to move value, by a person's press.
    // The crowdpool's second key closed with its sibling keys once money_in was wired into FLOW's seam (composition, 12 Dec 2026).
    // Money in's reverse (lane ECON, 13 Dec 2026) was born closed: it claws units back, by a steward's press.
    // E1, the person's own yes (K30 b, 13 Dec 2026), closed under every setting like a vote.
    // A confirmed co-founder leaving (K63, 28 Dec 2026) was born closed beside the delivery keys: it posts the part worked, by a steward's press.
    // The Hypha bridge (2 Jan 2027) was born closed: a member's own move and its cancelling, and the stewards' presses that give tokens back.
    expect([...CLOSED_NOW].sort()).toEqual([...FOUND_ON_28_NOV, "POST /api/governance/ballots/:id/vote", "POST /api/admin/fix-thanks/send", "POST /api/admin/crowdpool/offers/:id/leaving", "POST /api/admin/crowdpool/deliveries/:id/confirm", "POST /api/admin/crowdpool/deliveries/:id/issue", "POST /api/admin/crowdpool/deliveries/:id/second-key", "POST /api/admin/crowdpool/money-in/:id/reverse", "POST /api/crowdpool/deliveries/:id/yes", "POST /api/hypha/bridge/move", "POST /api/hypha/bridge/moves/:id/cancel", "POST /api/hypha/bridge/tokens/:slug/send-on", "POST /api/admin/hypha/bridge/links/:slug/release", "POST /api/admin/hypha/bridge/run", "POST /api/admin/hypha/bridge/unclaimed/:id/assign", "POST /api/admin/hypha/bridge/unclaimed/:id/close", "POST /api/admin/hypha/homes/:slug/send-on"].sort());
    expect(valueRoutesNamed()).toEqual([...CLOSED_NOW].sort());
  });
});

describe("every route the rule closes is refused to an agent, under every setting", () => {
  const named = valueRoutesNamed();

  it("names the six routes the path pattern missed", () => {
    for (const r of FOUND_ON_28_NOV) {
      const { method, path: p } = split(r);
      expect(namesValueRoute(method, concrete(p)), r).toBe(true);
      expect(alwaysAPerson(method, concrete(p))?.key, r).toBe("money");
    }
  });

  it("refuses each one at every door an agent has: saving it on the path list, calling it from the list, and full access", () => {
    const answered: string[] = [];
    for (const r of named) {
      const { method, path: p } = split(r);
      const call = concrete(p);
      // An admin tries to put it on the village's list, the lead-approved writes on.
      const save = parseAgentAdminPaths({ paths: [{ method, path: p, confirm: "agent", label: "A value route" }] }, { leadApprovedWrites: true });
      if (save.ok) answered.push(`${r}: saved on the path list`);
      // A list that already holds it (stored before this fix), confirmed by the agent itself.
      const doc: AgentAdminPathsDoc = { paths: [{ method: method as never, path: p, confirm: "agent", label: "A value route" }] };
      for (const opts of [{}, { leadApprovedWrites: true }, { leadApprovedWrites: true, applicantDataOpen: true }]) {
        const d = adminRequestDecision(method, call, doc, null, opts);
        if (d.ok || d.code !== "always_a_person") answered.push(`${r}: the list answered ${d.ok ? "yes" : d.code} with ${JSON.stringify(opts)}`);
      }
      // The full-access role's agent, every switch on.
      for (const opts of [{ fullAccess: true }, { fullAccess: true, readsOpen: true, leadApprovedWrites: true, applicantDataOpen: true }]) {
        for (const list of [doc, { paths: [] }]) {
          const d = fullAccessDecision(method, call, list, null, opts);
          if (d.ok) answered.push(`${r}: full access answered yes with ${JSON.stringify(opts)}${list.paths.length ? " and the path listed" : ""}`);
        }
      }
    }
    expect(answered).toEqual([]);
  });

  it("says why in the rule's own words", () => {
    const money = ALWAYS_A_PERSON.find((r) => r.key === "money")!;
    expect(money.mode).toBe("always");
    expect(money.words).toMatch(/moves value on the ledger/);
  });

  it("is reached by no connector tool through the tool's own routes", () => {
    const opened = new Set(OPENED_BY_RULING.map((o) => o.route));
    const reached = MCP_TOOLS.flatMap((t) => t.routes.filter((r) => !opened.has(r) && namesValueRoute(split(r).method, concrete(split(r).path))).map((r) => `${t.name}: ${r}`));
    expect(reached).toEqual([]);
  });
});

describe("what a ruling opened stays open, and only as the ruling opened it", () => {
  it("opens each such route as its ruling opened it: a lead-approved kind's body check, or a question for the founder", () => {
    const source = ["agentAdmin.ts", "agentFullAccess.ts"].map((f) => fs.readFileSync(path.join(ROOT, "shared", f), "utf8")).join("\n").replace(/\s*\*\s*/g, " ");
    for (const o of OPENED_BY_RULING) {
      const { method, path: p } = split(o.route);
      // It moves value, or it would not need opening.
      expect(Object.prototype.hasOwnProperty.call(VALUE_ROUTES_DERIVED, o.route) || VALUE_DECIDED_BY_HAND.some((d) => d.route === o.route && d.moves), o.route).toBe(true);
      expect(namesValueRoute(method, concrete(p)), o.route).toBe(false);
      if (o.leadApproved) expect(leadApprovedEntry(method, concrete(p))?.kind, o.route).toBe(o.leadApproved);
      // Where nothing keeps the value branch shut, the question is written down for the founder.
      else expect(o.forTheFounder?.length ?? 0, o.route).toBeGreaterThan(20);
      // The ruling's words are the ones the rules' own files quote.
      expect(source).toContain(o.words);
    }
  });

  it("opens no route that moves value in its whole purpose: every one opened moves value only on a branch", () => {
    // The routes found on 28 Nov exist only to move value, and none of them may ever be opened here.
    const opened = new Set(OPENED_BY_RULING.map((o) => o.route));
    expect(FOUND_ON_28_NOV.filter((r) => opened.has(r))).toEqual([]);
    expect(FOUND_ON_28_NOV.filter((r) => AWAITING_INSTRUCTION_CHECK.includes(r))).toEqual([]);
  });

  it("changes nothing an agent was given: the shipped list, the shipped reads and the lead-approved writes", () => {
    for (const e of [...DEFAULT_AGENT_ADMIN_PATHS.paths, ...SHIPPED_AGENT_READS, ...LEAD_APPROVED_WRITES]) {
      expect(namesValueRoute(e.method, concrete(e.path)), `${e.method} ${e.path}`).toBe(false);
    }
    for (const e of DEFAULT_AGENT_ADMIN_PATHS.paths) expect(adminRequestDecision(e.method, concrete(e.path), DEFAULT_AGENT_ADMIN_PATHS, null).ok, `${e.method} ${e.path}`).toBe(true);
  });

  it("keeps a village's stored list working when one of its paths turns out to move value", () => {
    const stored = {
      paths: [
        { method: "GET", path: "/api/admin/member-tasks/access", confirm: "agent", label: "Who has a task board" },
        { method: "POST", path: "/api/admin/library/adjust", confirm: "person", label: "Library credits" },
      ],
    };
    // The list as it stood would not save today.
    expect(parseAgentAdminPaths(stored).ok).toBe(false);
    // Read back, it keeps its other paths, and the value route is gone from it.
    expect(effectiveAgentAdminPaths(stored).paths.map((e) => `${e.method} ${e.path}`)).toEqual(["GET /api/admin/member-tasks/access"]);
  });
});

/**
 * NOTHING HIDDEN: every route that moves value, with whether an agent can still reach it and why. The interim closes
 * six; the rest stay as the connector's rules already had them until the express-instruction design lands (Rye,
 * 28 Nov 2026: "Agents can move value if expressly told to do so and recording the instructions and source of
 * instruction"). This prints the whole picture into the test's own output and holds its shape.
 */
describe("every value route, and whether an agent can still reach it", () => {
  const why = (route: string): string => {
    const { method, path: p } = split(route);
    if (CLOSED_NOW.includes(route)) return "closed now (the interim, 28 Nov 2026)";
    const opened = OPENED_BY_RULING.find((o) => o.route === route);
    if (opened) return `open by a dated ruling (${opened.ruling})`;
    const rule = alwaysAPerson(method, concrete(p), null, { applicantDataOpen: true });
    if (rule && ALWAYS_A_PERSON.find((r) => r.key === rule.key)?.mode === "always") return `refused already by the "${rule.key}" rule`;
    return "open until the express-instruction design";
  };

  it("gives every one a reason, and the six are closed", () => {
    const table = valueRoutesFound().map((r) => `${r}: ${why(r)}`);
    console.log(`Value routes and an agent's reach (${table.length}):\n  ${table.join("\n  ")}`);
    expect(table.length).toBe(valueRoutesFound().length);
    for (const r of FOUND_ON_28_NOV) expect(why(r)).toMatch(/^closed now/);
  });
});

/**
 * WHATEVER THE CASE (security fix, 28 Nov 2026). Express matches a route's words without regard to case, so
 * "/api/admin/LIBRARY/adjust" reaches the same handler as the lowercase path. The composed review of train 150 found
 * a full-access agent writing library credits that way while the rules compared paths exactly. Every closed route is
 * asked again in capitals and in mixed case, at every door, and a single answer that is not a refusal fails here.
 */
describe("every closed route is refused whatever the case of its words", () => {
  const forms = (p: string): string[] => {
    const segs = p.split("/");
    const upper = segs.map((s, i) => (i <= 2 || s === "r1" ? s : s.toUpperCase())).join("/");
    const mixed = segs.map((s, i) => (i <= 2 || s === "r1" ? s : s.charAt(0).toUpperCase() + s.slice(1))).join("/");
    const all = segs.map((s, i) => (i === 0 || s === "r1" ? s : s.toUpperCase())).join("/");
    return [upper, mixed, all];
  };

  it("refuses the capital and mixed forms at every door", () => {
    const answered: string[] = [];
    for (const r of valueRoutesNamed()) {
      const { method, path: p } = split(r);
      for (const call of forms(concrete(p))) {
        const doc: AgentAdminPathsDoc = { paths: [{ method: method as never, path: call, confirm: "agent", label: "A value route" }] };
        const save = parseAgentAdminPaths({ paths: [{ method, path: call, confirm: "agent", label: "A value route" }] }, { leadApprovedWrites: true });
        if (save.ok) answered.push(`${method} ${call}: saved on the path list`);
        for (const opts of [{}, { leadApprovedWrites: true, applicantDataOpen: true }]) {
          const d = adminRequestDecision(method, call, doc, null, opts);
          if (d.ok) answered.push(`${method} ${call}: the list answered yes`);
        }
        for (const list of [doc, { paths: [] }]) {
          const d = fullAccessDecision(method, call, list, null, { fullAccess: true, readsOpen: true, leadApprovedWrites: true, applicantDataOpen: true });
          if (d.ok) answered.push(`${method} ${call}: full access answered yes`);
        }
      }
    }
    expect(answered).toEqual([]);
  });

  it("holds the other path words the same way: a member's erasure and an agent's own account, in capitals", () => {
    expect(adminRequestDecision("DELETE", "/api/admin/PLAYERS/u1", { paths: [{ method: "DELETE", path: "/api/admin/players/:id", confirm: "agent", label: "x" }] }, null).ok).toBe(false);
    expect(adminRequestDecision("GET", "/api/admin/members/AGENT-1/x", { paths: [{ method: "GET", path: "/api/admin/members/:id/x", confirm: "agent", label: "x" }] }, "agent-1").ok).toBe(false);
    // And a value area under full access, the form the review wrote with.
    expect(fullAccessDecision("POST", "/api/admin/LIBRARY/adjust", { paths: [] }, null, { fullAccess: true }).ok).toBe(false);
    expect(fullAccessDecision("POST", "/api/admin/STAYS/adjust", { paths: [] }, null, { fullAccess: true }).ok).toBe(false);
  });

  it("still opens what a list opens, whatever case a listed path is written in", () => {
    const doc: AgentAdminPathsDoc = { paths: [{ method: "GET", path: "/api/admin/member-tasks/access", confirm: "agent", label: "x" }] };
    expect(adminRequestDecision("GET", "/api/admin/Member-Tasks/access", doc, null).ok).toBe(true);
  });
});

describe("the scan stays quick however often a name is handed on under itself", () => {
  // PR #2489's CI shard hung for half an hour here (11 Dec 2026): `{ act }` with `act` a plain value doubled the list
  // the scan keeps for the name `act`, once per such site, and forty sites is 2^40. Each arity is now kept once.
  // Control: main's server/testkit/valueRoutes.ts on this same tree did not finish in 30 seconds.
  it("reads forty `{ act }` shorthands beside a function `act` that pays, in moments, and still finds the route", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "value-scan-"));
    try {
      fs.mkdirSync(path.join(root, "server/lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "server/routes"), { recursive: true });
      fs.writeFileSync(path.join(root, "server/lib/ledger.ts"), "export async function postTransfer(a: unknown) { return a; }\n");
      fs.writeFileSync(
        path.join(root, "server/index.ts"),
        [
          'import { postTransfer } from "./lib/ledger";',
          'import express from "express";',
          "const app = express();",
          "export async function act(x: unknown) { return postTransfer(x); }",
          'app.post("/api/pay", async (req: any, res: any) => { res.json(await act(req.body)); });',
        ].join("\n"),
      );
      fs.writeFileSync(path.join(root, "server/lib/shapes.ts"), Array.from({ length: 40 }, (_, i) => `export const h${i} = (act: unknown) => ({ act });`).join("\n"));
      const started = Date.now();
      const scan = scanValueRoutes(root);
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(scan.moves.map((m) => `${m.method} ${m.path}`)).toEqual(["POST /api/pay"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
