/**
 * THE GARDEN'S ONE VITALS READ, held against a fake village whose routes answer per person (the review inbox's harness).
 *
 * For EVERY vital the one read answers:
 *   - a read that failed is said as "unknown", never a number;
 *   - a person the room is closed to (the route refuses them) gets "refused", never the number;
 *   - the reader's own sign-in is what each route is read with (visibility delegated, never re-decided).
 * And: an agent account (its sign-in or its token) gets no applicant number; a person's own agent through the connector
 * gets it once the village has approved AI agents, and not before (Rye, 30 Nov 2026).
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { register } from "./gardenVitals";
import { ADMIN_PLACES } from "../../shared/adminTabs";
import { FALLBACK_READS, GARDEN_VITALS, VITAL_ROUTES, type ServerVitalId, type VitalRoute } from "../../shared/gardenVitals";

type Answer = { status: number; body: unknown };
const REFUSED: Answer = { status: 403, body: { error: "forbidden" } };
const BROKEN: Answer = { status: 500, body: { error: "boom" } };

/** Every route answered well: the steward who may open every room. */
const HAPPY: Record<VitalRoute, Answer> = {
  inbox: { status: 200, body: { sections: [], items: [], counts: { decisions: 3, applications: 2, blocked: 1, unknown: [], waiting: 6 }, byPlace: { hall: 2, store: 1, gate: 1 }, failedSources: [], towerWaits: 2 } },
  waiting: { status: 200, body: { applications: [{ id: "a1", seats: ["Cook"], circles: [], applicant: "Ana", appliedOn: "2026-11-21", href: "/x" }], drafts: [], openProposals: [{ id: "o1", roles: ["Gardener"], circles: [], proposer: "Bo", ask: "adopt", closesOn: null, confirmedOn: "2026-11-20", href: "/y" }] } },
  desk: { status: 200, body: { proposals: [{ id: "op1", stage: { key: "review" } }, { id: "op2", stage: { key: "received" } }, { id: "op3", stage: null }] } },
  memberApplications: { status: 200, body: { applications: [{ id: "sa1", status: "voting" }, { id: "sa2", status: "withdrawn" }] } },
  budgets: { status: 200, body: { figure: { plannedMinor: 50000, committedMinor: 12000, leftMinor: 38000, currency: "USD" } } },
  seasons: { status: 200, body: { seasons: [{ id: "s1", name: "Dry Season", endsOn: "2027-01-31" }], currentId: "s1" } },
  road: { status: 200, body: { walked: 5, total: 14, blocking: 3, vote: { carried: false } } },
  comms: { status: 200, body: { checklist: [], settings: { paused: false }, lifecycle: "members", sender: { line: "V <v@example.org>" }, testEmail: null } },
  agentActs: { status: 200, body: { actions: [{ state: "done" }, { state: "refused" }, { state: "done" }] } },
  cashQueue: { status: 200, body: { unpaid: [{ id: "c1", userId: "u1", amountMinor: 42000, currency: "USD" }, { id: "c2", userId: "u1", amountMinor: 20000, currency: "usd" }, { id: "c3", userId: "u2", amountMinor: 5000, currency: "EUR" }], paid: [] } },
  moonQueue: { status: 200, body: { rows: [{ recapId: "r1", userId: "u1", invoice: { id: "i1", status: "waiting" } }, { recapId: "r2", userId: "u2", invoice: { id: "i2", status: "approved" } }, { recapId: "r3", userId: "u3", invoice: { id: "i3", status: "waiting" } }] } },
  payBoard: { status: 200, body: { launched: false, members: [{ tokenTotals: [{ token: "seeds", waiting: 10, approved: 22, issued: 5 }, { token: "thanks", waiting: 0, approved: 0, issued: 9 }] }, { tokenTotals: [{ token: "seeds", waiting: 0, approved: 8, issued: 0 }] }] } },
  moonFlow: { status: 200, body: { moon: { id: "lunar-000999", startsAt: "2026-11-20T06:00:00.000Z", endsAt: "2026-12-20T03:00:00.000Z" }, in: [{ currency: "USD", minor: 125000, count: 3 }], returned: [], out: [{ currency: "USD", minor: 221000, count: 7 }], readAt: "2026-11-30T12:00:00.000Z" } },
  investorInterest: { status: 200, body: [
    { id: "a", type: "investor-interest", status: "accepted", userId: "u7", data: {} },
    { id: "b", type: "investor-interest", status: "accepted", data: { identity: "visitor", provenEmail: "p@x.test" } },
    { id: "c", type: "investor-interest", status: "accepted", data: { identity: "unverified" } },
    { id: "d", type: "investor-interest", status: "new", userId: "u8", data: {} },
    { id: "e", type: "visit", status: "accepted", userId: "u9", data: {} },
  ] },
  investorKeys: { status: 200, body: { keys: [
    { key: "user:u7", kind: "account", userId: "u7", emailKey: null, submissionId: "a", grantedAt: "2026-11-10T00:00:00Z", name: "A" },
    { key: "visitor:p@x.test", kind: "visitor", userId: null, emailKey: "p@x.test", submissionId: "b", grantedAt: "2026-11-11T00:00:00Z", name: "B" },
  ] } },
};

const pathOf = (r: VitalRoute) => VITAL_ROUTES[r].split("?")[0];
const routeOfPath = Object.fromEntries((Object.keys(VITAL_ROUTES) as VitalRoute[]).map((r) => [pathOf(r), r])) as Record<string, VitalRoute>;

/** Who answers what: a person name in the bearer token, and per test an override of one route. */
let override: Partial<Record<VitalRoute, Answer>> = {};
const seen: Array<{ who: string; path: string }> = [];
const agents = new Set(["agent-account"]);
let aiApproved = false;
/** What the platform answers to "who holds this power" (GET /api/village/powers). */
const HELD: Answer = { status: 200, body: { powers: [
  { capability: "cash.pay", holders: [{ role: "Treasury", people: ["Rick"], byDefault: false }] },
  { capability: "comms.manage", holders: [{ role: "Steward Circle", people: ["Sam"], byDefault: true }] },
] } };
let powers: Answer = HELD;

let rooms: http.Server;
let app: http.Server;
let base = "";

beforeAll(async () => {
  const fake = express();
  fake.use((req, res) => {
    const who = String(req.headers.authorization ?? "").replace("Bearer ", "");
    seen.push({ who, path: req.path });
    if (req.path === "/api/village/powers") return void res.status(powers.status).json(powers.body);
    const r = routeOfPath[req.path];
    // "closed" is a person every room refuses; the applicant doors refuse an agent account themselves too.
    const a = !r ? REFUSED : who === "closed" ? REFUSED : (override[r] ?? HAPPY[r]);
    res.status(a.status).json(a.body);
  });
  rooms = await new Promise<http.Server>((ok) => {
    const s = fake.listen(0, () => ok(s));
  });
  const roomsPort = (rooms.address() as { port: number }).port;

  const vitals = express();
  // An agent token, as resolveAgent in server/index.ts stamps one on the request.
  vitals.use((req: any, _res, next) => {
    if (req.headers["x-test-agent-token"]) req.agentToken = { id: "vat1", prefix: "vat_" };
    next();
  });
  register(vitals, {
    authedUser: async (req: any) => {
      const who = String(req.headers.authorization ?? "").replace("Bearer ", "");
      return who ? { id: who } : null;
    },
    overLimit: async () => false,
    clientIp: () => null,
    port: () => roomsPort,
    isAgent: async (id: string) => {
      if (id === "flag-unreadable") throw new Error("db down");
      return agents.has(id);
    },
    applicantDataOpen: async () => aiApproved,
    readsNames: async (u: { id: unknown }) => u.id !== "newcomer",
  } as any);
  app = await new Promise<http.Server>((ok) => {
    const s = vitals.listen(0, () => ok(s));
  });
  base = `http://127.0.0.1:${(app.address() as { port: number }).port}`;
});

afterAll(async () => {
  await new Promise((ok) => rooms.close(ok));
  await new Promise((ok) => app.close(ok));
});

async function vitalsAs(who: string, headers: Record<string, string> = {}, query = ""): Promise<{ status: number; body: any }> {
  const r = await fetch(`${base}/api/admin/garden/vitals${query}`, { headers: { ...(who ? { authorization: `Bearer ${who}` } : {}), ...headers } }); // module-review-ok: a test calling its own local server, never an outside host
  return { status: r.status, body: await r.json() };
}

const SERVER_VITALS = GARDEN_VITALS.filter((v) => v.answeredBy === "server");

describe("the one vitals read", () => {
  it("asks who is reading first", async () => {
    expect((await vitalsAs("")).status).toBe(401);
  });

  it("answers every declared vital with a number or a state, each from its room's own route, read as the reader", async () => {
    override = {};
    seen.length = 0;
    const { status, body } = await vitalsAs("steward");
    expect(status).toBe(200);
    expect(typeof body.at).toBe("string");
    expect(Object.keys(body.vitals).sort()).toEqual(SERVER_VITALS.map((v) => v.id).sort());
    for (const v of SERVER_VITALS) expect(body.vitals[v.id].state, v.id).toBe("known");
    expect(body.vitals["fire.needs"].fact).toMatchObject({ decisions: 3, blocked: 1, applications: 2 });
    expect(body.vitals["hall.waiting"].fact).toEqual({ count: 2, atLeast: false });
    expect(body.vitals["fire.waiting"].fact).toEqual({ count: 0, atLeast: false });
    // The Gate board's total: two desk applications at a step, one member application open; the stage-less row and the withdrawn one are not in the process.
    expect(body.vitals["gate.applicants"].fact).toEqual({ count: 3, atLeast: false });
    expect(body.vitals["gate.yourMove"].fact).toEqual({ waits: true, count: 2, oldestOn: "2026-11-20" });
    expect(body.vitals["store.purse"].fact).toEqual({ moon: true, leftMinor: 38000, plannedMinor: 50000, currency: "USD" });
    expect(body.vitals["tower.mail"].fact).toEqual({ kind: "live" });
    expect(body.vitals["tower.troubles"].fact).toEqual({ count: 2, atLeast: false });
    expect(body.vitals["greenhouse.season"].fact).toEqual({ running: true, name: "Dry Season", endsOn: "2027-01-31" });
    expect(body.vitals["ceiba.road"].fact).toEqual({ walked: 5, total: 14, blocking: 3, carried: false });
    expect(body.vitals["nest.agents"].fact).toEqual({ acts: 3, refused: 1 });
    // Each route read once, as the steward, however many vitals share it.
    const paths = seen.map((s) => s.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(seen.every((s) => s.who === "steward")).toBe(true);
  });

  it("reads only the vitals named, and only their routes", async () => {
    override = {};
    seen.length = 0;
    const { body } = await vitalsAs("steward", {}, "?ids=ceiba.road,store.purse,not.a.vital");
    expect(Object.keys(body.vitals).sort()).toEqual(["ceiba.road", "store.purse"]);
    expect(seen.map((s) => s.path).sort()).toEqual([pathOf("budgets"), pathOf("road")].sort());
  });

  describe.each(SERVER_VITALS.map((v) => [v.id, v] as const))("%s", (id, v) => {
    // A read the vital falls back from (FALLBACK_READS) is held to its fallback in its own test below.
    const strict = v.reads.filter((r) => !(FALLBACK_READS[v.id] ?? []).includes(r));
    it("says a failed read as unknown, never a number", async () => {
      for (const r of strict) {
        override = { [r]: BROKEN };
        const { body } = await vitalsAs("steward", {}, `?ids=${id}`);
        expect(body.vitals[id as ServerVitalId], `${id} with ${r} failing`).toEqual({ state: "unknown" });
      }
    });

    it("says an answer out of shape as unknown", async () => {
      for (const r of strict) {
        override = { [r]: { status: 200, body: "not the shape" } };
        const { body } = await vitalsAs("steward", {}, `?ids=${id}`);
        expect(body.vitals[id as ServerVitalId], `${id} with ${r} out of shape`).toEqual({ state: "unknown" });
      }
    });

    it("gives a person the room is closed to no number", async () => {
      override = {};
      const { body } = await vitalsAs("closed", {}, `?ids=${id}`);
      expect(body.vitals[id as ServerVitalId]).toEqual({ state: "refused" });
    });
  });

  it("says mail with the messages module off as off, the Tower's own state", async () => {
    override = { comms: { status: 404, body: { error: "module_disabled" } } };
    const { body } = await vitalsAs("steward", {}, "?ids=tower.mail");
    expect(body.vitals["tower.mail"]).toEqual({ state: "known", fact: { kind: "module-off" } });
  });

  it("marks a lantern a floor when one of its place's queues did not load", async () => {
    override = { inbox: { status: 200, body: { ...(HAPPY.inbox.body as object), failedSources: ["cash"] } } };
    const { body } = await vitalsAs("steward", {}, "?ids=store.waiting,hall.waiting");
    expect(body.vitals["store.waiting"].fact).toEqual({ count: 1, atLeast: true });
    expect(body.vitals["hall.waiting"].fact).toEqual({ count: 2, atLeast: false });
  });

  it("says mail troubles as closed to a person who may not look at the mail (towerWaits null)", async () => {
    override = { inbox: { status: 200, body: { ...(HAPPY.inbox.body as object), towerWaits: null } } };
    const { body } = await vitalsAs("steward", {}, "?ids=tower.troubles");
    expect(body.vitals["tower.troubles"]).toEqual({ state: "refused" });
  });
});

describe("an applicant number is never an agent account's, and a person's own agent reads it once AI agents are approved", () => {
  const applicant = SERVER_VITALS.filter((v) => v.applicant).map((v) => v.id);
  const others = SERVER_VITALS.filter((v) => !v.applicant).map((v) => v.id);

  it("declares the applicant vitals: the board's total, your move and the Gate's lantern", () => {
    expect(applicant.sort()).toEqual(["gate.applicants", "gate.waiting", "gate.yourMove"]);
  });

  it.each([
    ["an agent account, approval or not", "agent-account", {}, true],
    ["an agent token, approval or not", "steward", { "x-test-agent-token": "1", "x-village-connector": "1" }, true],
    ["the connector before the village approves AI agents", "steward", { "x-village-connector": "1" }, false],
  ])("refuses %s every applicant vital, without reading the applicant routes, and still answers the rest", async (_n, who, headers, approved) => {
    override = {};
    aiApproved = approved;
    seen.length = 0;
    const { body } = await vitalsAs(who, headers);
    for (const id of applicant) expect(body.vitals[id], id).toEqual({ state: "refused" });
    for (const id of others) expect(body.vitals[id].state, id).toBe("known");
    expect(seen.map((s) => s.path)).not.toContain(pathOf("desk"));
    expect(seen.map((s) => s.path)).not.toContain(pathOf("waiting"));
    aiApproved = false;
  });

  it("gives a person's own agent, through the connector, the applicant numbers once AI agents are approved (Rye: \"the can have the number\")", async () => {
    override = {};
    aiApproved = true;
    const { body } = await vitalsAs("steward", { "x-village-connector": "1" });
    for (const id of applicant) expect(body.vitals[id].state, id).toBe("known");
    aiApproved = false;
  });

  it("gives a person the applicant numbers, approval or not", async () => {
    override = {};
    const { body } = await vitalsAs("steward");
    for (const id of applicant) expect(body.vitals[id].state, id).toBe("known");
  });

  it("steps aside when the agent flag cannot be read, as the applicant doors' guard does (Rye: \"Let it through\")", async () => {
    override = {};
    const { body } = await vitalsAs("flag-unreadable", {}, "?ids=gate.applicants");
    expect(body.vitals["gate.applicants"].state).toBe("known");
  });
});

describe("the Store's vitals (the command centre, Rye 30 Nov 2026: \"That's an acceptable v1\")", () => {
  it("payouts waiting: people, lines, and an amount per currency, never added across currencies", async () => {
    const { body } = await vitalsAs("steward", {}, "?ids=store.owed");
    expect(body.vitals["store.owed"].fact).toEqual({ people: 2, lines: 3, amounts: [{ currency: "EUR", minor: 5000 }, { currency: "USD", minor: 62000 }] });
  });
  it("invoices waiting: those the queue says wait, and a floor when it withholds one", async () => {
    expect((await vitalsAs("steward", {}, "?ids=store.invoices")).body.vitals["store.invoices"].fact).toEqual({ count: 2, atLeast: false });
    override = { moonQueue: { status: 200, body: { rows: [{ recapId: "r1", userId: "u1", invoice: null, invoiceApprovers: ["Fay"] }] } } };
    try {
      expect((await vitalsAs("steward", {}, "?ids=store.invoices")).body.vitals["store.invoices"].fact).toEqual({ count: 0, atLeast: true });
    } finally {
      override = {};
    }
  });
  it("outstanding: token lines not yet issued, per token, an empty token left out", async () => {
    const { body } = await vitalsAs("steward", {}, "?ids=store.outstanding");
    expect(body.vitals["store.outstanding"].fact).toEqual({ tokens: [{ token: "seeds", amount: 40 }], issuesAtLaunch: true });
  });
  it("this moon in and out: the moon-flow read's rows, as they came", async () => {
    const { body } = await vitalsAs("steward", {}, "?ids=store.flow");
    expect(body.vitals["store.flow"].fact).toEqual({ in: [{ currency: "USD", minor: 125000, count: 3 }], returned: [], out: [{ currency: "USD", minor: 221000, count: 7 }] });
  });
  it("investors: an account or a proven address accepted holds a key; an unproven yes, an open ask or another form does not", async () => {
    const { body } = await vitalsAs("steward", {}, "?ids=store.investors");
    expect(body.vitals["store.investors"].fact).toEqual({ holders: 2, fromKeys: true, waiting: 1 });
  });
  it("investors is not an applicant vital: an agent account is refused by the room's own read, not by the vital", async () => {
    const v = GARDEN_VITALS.find((x) => x.id === "store.investors")!;
    expect(v.applicant).toBeUndefined();
  });
});

describe("investors: the keys decide, the answers when the keys cannot be read (the Stage's rule, #2029)", () => {
  it("a closed key drops out of the count, though its accepted answer stays", async () => {
    override = { investorKeys: { status: 200, body: { keys: [(HAPPY.investorKeys.body as { keys: unknown[] }).keys[0]] } } };
    try {
      const { body } = await vitalsAs("steward", {}, "?ids=store.investors");
      expect(body.vitals["store.investors"]).toEqual({ state: "known", fact: { holders: 1, fromKeys: true, waiting: 1 } });
    } finally {
      override = {};
    }
  });
  it("names its fallback reads, and each is a read of the vital", () => {
    for (const [id, routes] of Object.entries(FALLBACK_READS)) {
      const v = GARDEN_VITALS.find((x) => x.id === id)!;
      for (const r of routes ?? []) expect(v.reads).toContain(r);
    }
  });
  it.each([
    ["refused (an admin's read, to someone who is not)", { status: 403, body: { error: "forbidden" } }],
    ["failed", { status: 500, body: { error: "boom" } }],
    ["out of shape", { status: 200, body: "not the shape" }],
  ])("keys %s: counted from the answers, and it says so", async (_why, keys) => {
    override = { investorKeys: keys };
    try {
      const { body } = await vitalsAs("steward", {}, "?ids=store.investors");
      expect(body.vitals["store.investors"]).toEqual({ state: "known", fact: { holders: 2, fromKeys: false, waiting: 1 } });
    } finally {
      override = {};
    }
  });
});

describe("who holds each building", () => {
  const holdersAs = async (who: string) => {
    const r = await fetch(`${base}/api/garden/holders`, { headers: who ? { authorization: `Bearer ${who}` } : {} }); // module-review-ok: a test calling its own local server, never an outside host
    return { status: r.status, body: await r.json() };
  };

  it("names every place's roles and people to a member, from the platform's own answer read as that member", async () => {
    powers = HELD;
    seen.length = 0;
    const { status, body } = await holdersAs("ana");
    expect(status).toBe(200);
    expect(seen).toEqual([{ who: "ana", path: "/api/village/powers" }]);
    expect(Object.keys(body.places).sort()).toEqual([...ADMIN_PLACES].sort());
    expect(body.places.store).toEqual({ roles: [{ role: "Treasury", people: ["Rick"], byDefault: false }], byDefaultOnly: false });
    // The gap: only a founding group looks after it.
    expect(body.places.tower).toEqual({ roles: [{ role: "Steward Circle", people: ["Sam"], byDefault: true }], byDefaultOnly: true });
  });

  it("names nobody to a person who may not read the holders' names, and answers no visitor", async () => {
    powers = HELD;
    const { status, body } = await holdersAs("newcomer");
    expect(status).toBe(200);
    expect(body.places.store.roles).toEqual([{ role: "Treasury", people: [], byDefault: false }]);
    expect(JSON.stringify(body)).not.toMatch(/Rick|Sam/);
    seen.length = 0;
    expect((await holdersAs("")).status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("never says a building is held by nobody when the answer did not arrive", async () => {
    for (const a of [BROKEN, REFUSED, { status: 200, body: {} }]) {
      powers = a;
      expect(await holdersAs("ana")).toEqual({ status: 502, body: { error: "unreadable" } });
    }
    powers = HELD;
  });
});
