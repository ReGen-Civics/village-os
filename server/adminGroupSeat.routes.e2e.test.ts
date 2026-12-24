/**
 * ADMIN ACCESS IS A POWER THE SEATER MUST HOLD, against the built server.
 *
 * `POST /api/admin/roles/:id/holders` lets a holder of `proposal.decide` seat
 * somebody into a group whose every capability the decider already holds.
 * Admin access is not a capability, it is the group's own switch, so a group
 * that opens the admin panel and carries nothing else passed that check: a
 * decider who could not open the panel could hand somebody else the panel.
 * `adminAccessBeyondSeater` (server/lib/groupAdmin.ts) closes it.
 *
 * Fixture, said once: three groups written before boot so the role cache
 * loads them. `ags-deciders` carries `proposal.decide`; `ags-panel` carries
 * nothing and opens the panel; `ags-plain` carries nothing and opens nothing.
 *
 * APPOINTING SOMEBODY WHO HAS A PLACE THERE ALREADY (the lead, 23 Dec 2026) is the
 * second half: the same door, once the end of a place has passed. The clock
 * moves while the server is down, and the power is asked for by using it.
 *
 * Boots the BUILT server: run `pnpm build` first. The cases run IN ORDER.
 * Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type { Pool } from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { ADMIN_ACCESS_NOT_HELD } from "./lib/groupAdmin";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  console.warn("[adminGroupSeat.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, never claimed by hand here.
const PORT = 5050 + (process.pid % 10);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "ags-admin";
const PASSWORD = "AdminGroupSeat123!";
const DECIDERS = "ags-deciders";
const PANEL = "ags-panel";
const PLAIN = "ags-plain";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: Pool;
let founderToken = "";
const people = { decider: { token: "", id: "" }, eve: { token: "", id: "" }, fay: { token: "", id: "" } };

async function call(
  method: string,
  route: string,
  body?: unknown,
  token = founderToken,
): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* non-JSON stays visible through text */ }
  return { status: res.status, json, text };
}

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", {
    name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"],
  }, "");
  expect(r.status, `${name} must register: ${r.text}`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

const serverLogs: string[] = [];

async function bootServer(): Promise<void> {
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb!.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "ags-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child!.stdout?.on("data", (d) => serverLogs.push(String(d)));
  child!.stderr?.on("data", (d) => serverLogs.push(String(d)));
  await waitForHealth({ base: BASE, logs: serverLogs, child });
}

const seat = (group: string, userId: string, action: "add" | "remove", token = founderToken) =>
  call("POST", `/api/admin/roles/${group}/holders`, { userId, action }, token);
const seatUntil = (group: string, userId: string, day: { termEndsOn: string; insteadOf?: string | null }, token = founderToken) =>
  call("POST", `/api/admin/roles/${group}/holders`, { userId, action: "add", ...day }, token);
const dayFromNow = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) {
    throw new Error(`${DIST} is missing. Run \`pnpm build\` before the admin group seat test.`);
  }
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-ags-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  for (const [id, name, caps, grantsAdmin, order] of [
    [DECIDERS, "Deciders", ["proposal.decide"], 0, 90],
    [PANEL, "Panel Keys", [], 1, 91],
    [PLAIN, "Plain Keys", [], 0, 92],
  ] as const) {
    await pool.query( // module-review-ok: a fixture on the scratch schema this suite provisioned
      "INSERT INTO roles (id, name, description, capabilities, sort_order, grants_admin) VALUES (?,?,?,?,?,?)",
      [id, name, `${name}, a fixture group.`, JSON.stringify(caps), order, grantsAdmin],
    );
  }
  await bootServer();

  const boot = await call("POST", "/api/admin/bootstrap", {
    password: ADMIN, email: `founder-${PORT}@example.test`, name: "Seat Founder",
  }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken, "the founder must hold a session").toBeTruthy();

  people.decider = await register("Dee Marsh", "ags-dee");
  people.eve = await register("Eve Linden", "ags-eve");
  people.fay = await register("Fay Rowan", "ags-fay");
  for (const who of [people.decider, people.eve, people.fay]) {
    const staged = await call("PUT", `/api/admin/players/${who.id}/stage`, { stageId: "member" });
    expect(staged.status, staged.text).toBe(200);
  }
  const seated = await seat(DECIDERS, people.decider.id, "add");
  expect(seated.status, seated.text).toBe(200);
}, 300_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.skipIf(!DB_CONFIGURED)("admin access is a power the seater must hold", () => {
  it("control: the decider cannot open the admin panel", async () => {
    expect((await call("GET", "/api/admin/players", undefined, people.decider.token)).status).not.toBe(200);
  });

  it("control: the decider seats somebody into a group that opens nothing", async () => {
    const r = await seat(PLAIN, people.eve.id, "add", people.decider.token);
    expect(r.status, r.text).toBe(200);
  });

  it("the decider is refused a group that opens the panel, and nobody gains access", async () => {
    const r = await seat(PANEL, people.eve.id, "add", people.decider.token);
    expect(r.status, r.text).toBe(403);
    expect(r.json?.code).toBe("admin_access_not_held");
    expect(r.json?.error).toBe(ADMIN_ACCESS_NOT_HELD);
    expect((await call("GET", "/api/admin/players", undefined, people.eve.token)).status, "Eve was not handed the panel").not.toBe(200);
  });

  it("the founder, who can open the panel, seats the same person into the same group", async () => {
    const r = await seat(PANEL, people.eve.id, "add");
    expect(r.status, r.text).toBe(200);
    expect((await call("GET", "/api/admin/players", undefined, people.eve.token)).status).toBe(200);
  });
});

describe.skipIf(!DB_CONFIGURED)("appointing somebody whose place has ended, or still runs", () => {
  const SOON = dayFromNow(40);
  const LATER = dayFromNow(80);
  const LAST = dayFromNow(120);
  const ended = new Date(Math.floor((Date.now() - 864e5) / 1000) * 1000);

  /** The rows of one person in one group, as the table holds them. */
  const placesOf = async (group: string, userId: string): Promise<any[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT id, granted_by, granted_at, term_ends_at, season_id, term_follows_season FROM role_holders WHERE role_id = ? AND user_id = ?",
      [group, userId],
    );
    return rows;
  };
  const termsOf = async (group: string, userId: string): Promise<any[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT term_ends_at, ended_at, ended_by FROM role_holder_terms WHERE role_id = ? AND user_id = ? ORDER BY term_started_at, id",
      [group, userId],
    );
    return rows;
  };
  const audited = async (like: string): Promise<any[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT text, actor_user_id, audience FROM health_events WHERE kind = 'audit' AND text LIKE ?",
      [like],
    );
    return rows;
  };
  const noticesTo = async (userId: string, type: string): Promise<string[]> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT title FROM notifications WHERE user_id = ? AND type = ?",
      [userId, type],
    );
    return rows.map((r) => String(r.title));
  };
  /** Who the group's page lists. */
  const shownIn = async (group: string): Promise<string[]> => {
    const roles = (await call("GET", "/api/roles")).json as any[];
    return (roles.find((r) => r.id === group)?.holders ?? []).map((h: any) => String(h.userId));
  };
  /** The power itself: a holder of Deciders may appoint into a group that carries nothing. Eve is in it, so a holder is told that, and anybody else is refused (401). */
  const usesThePower = (token: string) => seat(PLAIN, people.eve.id, "add", token);
  let founderId = "";

  beforeAll(async () => {
    const seated = await seat(DECIDERS, people.fay.id, "add");
    expect(seated.status, seated.text).toBe(200);
    const [founder] = await pool.query<any[]>("SELECT id FROM users WHERE name = 'Seat Founder'"); // module-review-ok: a readback on the scratch schema this suite provisioned
    founderId = String(founder[0].id);
    await new Promise((gone) => { child!.once("exit", gone); child!.kill(); });
    await pool.query( // module-review-ok: the clock passes the end of two places, on the scratch schema this suite provisioned
      "UPDATE role_holders SET term_ends_at = ? WHERE role_id = ? AND user_id IN (?,?)",
      [ended, DECIDERS, people.decider.id, people.fay.id],
    );
    await bootServer();
  }, 300_000);

  it("control: past its end the place gives no power, and its holder is off the group's page", async () => {
    const r = await usesThePower(people.decider.token);
    expect(r.status, r.text).toBe(401);
    expect(await shownIn(DECIDERS)).not.toContain(people.decider.id);
    expect(await placesOf(DECIDERS, people.decider.id), "the ended row is still there, which is what used to stop the new one").toHaveLength(1);
  });

  it("appointed again, the power really works, until the day that was named", async () => {
    const [old] = await placesOf(DECIDERS, people.decider.id);
    const r = await seatUntil(DECIDERS, people.decider.id, { termEndsOn: SOON });
    expect(r.status, r.text).toBe(200);
    expect(r.json).toMatchObject({ did: "again", endsOn: SOON });

    const used = await seat(PLAIN, people.fay.id, "add", people.decider.token);
    expect(used.status, used.text).toBe(200);
    expect(used.json?.did).toBe("appointed");
    expect(await shownIn(PLAIN), "Fay is really in the group that Dee appointed her to").toContain(people.fay.id);
    expect(await shownIn(DECIDERS)).toContain(people.decider.id);

    const rows = await placesOf(DECIDERS, people.decider.id);
    expect(rows, "one row for each person and group").toHaveLength(1);
    expect(rows[0].id, "an id of its own: the notices about an end are sent once for each").not.toBe(old.id);
    expect(rows[0].granted_by).toBe(founderId);
    expect(new Date(rows[0].term_ends_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("keeps the ended term in the history, tells the person, and the audit says what was done", async () => {
    const terms = await termsOf(DECIDERS, people.decider.id);
    expect(terms).toHaveLength(2);
    expect(new Date(terms[0].ended_at).getTime(), "closed on the day it reached").toBe(ended.getTime());
    expect(terms[0].ended_by, "its day ended it, and nobody did").toBeNull();
    expect(terms[1].ended_at, "the new term is open").toBeNull();

    expect(await noticesTo(people.decider.id, "role_appointed")).toEqual(["You were appointed to the Deciders", "You were appointed to the Deciders"]);
    const lines = await audited(`group:appointed-again:${DECIDERS}:${people.decider.id}:%`);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toContain(`:until:${SOON}`);
    expect(lines[0]).toMatchObject({ actor_user_id: founderId, audience: "admin" });
  });

  it("a place that still runs: says until when, and writes nothing without a yes to that very day", async () => {
    const before = await placesOf(DECIDERS, people.decider.id);
    const plain = await seat(DECIDERS, people.decider.id, "add");
    expect(plain.status, plain.text).toBe(409);
    expect(plain.json).toMatchObject({ did: "holds", endsOn: SOON, code: "role.alreadyHoldsPlacePickEnd" });

    const asked = await seatUntil(DECIDERS, people.decider.id, { termEndsOn: LATER });
    expect(asked.status, asked.text).toBe(409);
    expect(asked.json).toMatchObject({ did: "ask", endsOn: SOON, confirmWith: "insteadOf", code: "role.alreadyHoldsPlace" });
    expect(asked.json.error).toBe(`Dee already holds Deciders, until ${SOON}. Nothing has changed.`);

    // A yes to a day the place does not end on any more is no yes: somebody else moved it meanwhile.
    for (const insteadOf of [LAST, null]) {
      const stale = await seatUntil(DECIDERS, people.decider.id, { termEndsOn: LATER, insteadOf });
      expect(stale.status, stale.text).toBe(409);
      expect(stale.json).toMatchObject({ did: "ask", endsOn: SOON });
    }
    expect(await placesOf(DECIDERS, people.decider.id)).toEqual(before);
  });

  it("the end moves on a yes, and the person keeps the power through every moment of it", async () => {
    const [before] = await placesOf(DECIDERS, people.decider.id);
    const use = () => usesThePower(people.decider.token);
    const [a, b, c, moved, d, e, f] = await Promise.all([use(), use(), use(), seatUntil(DECIDERS, people.decider.id, { termEndsOn: LATER, insteadOf: SOON }), use(), use(), use()]);
    expect(moved.status, moved.text).toBe(200);
    expect(moved.json).toMatchObject({ did: "moved", endsOn: LATER });
    expect([a, b, c, d, e, f].map((r) => r.json?.did), "let in each time, and told that Eve is there already").toEqual(Array(6).fill("holds"));

    const rows = await placesOf(DECIDERS, people.decider.id);
    expect(rows).toHaveLength(1);
    expect(rows[0], "still given by the same person, on the same day").toMatchObject({ granted_by: before.granted_by, granted_at: before.granted_at });
    expect(rows[0].id, "an id of its own, so its holder is warned before this end too").not.toBe(before.id);
    expect(new Date(rows[0].term_ends_at).getTime()).toBeGreaterThan(new Date(before.term_ends_at).getTime());
    expect(await noticesTo(people.decider.id, "term_expiring")).toEqual([`Your term as Deciders now ends on ${LATER}`]);
    expect(await audited(`group:end-moved:${DECIDERS}:${people.decider.id}:from:${SOON}:to:${LATER}`)).toHaveLength(1);
    expect(await termsOf(DECIDERS, people.decider.id), "the open term moved, and none was added").toHaveLength(2);
  });

  it("two people who press at once leave one row, and the second is told the first one's day", async () => {
    // Eve is given the power to appoint as well: opening the panel, which her other group does, gives none.
    expect((await seat(DECIDERS, people.eve.id, "add")).status).toBe(200);
    const both = await Promise.all([
      seatUntil(DECIDERS, people.fay.id, { termEndsOn: SOON }),
      seatUntil(DECIDERS, people.fay.id, { termEndsOn: LATER }, people.eve.token),
    ]);
    const won = both.find((r) => r.status === 200);
    const told = both.find((r) => r.status === 409);
    expect(won?.json?.did, both.map((r) => r.text).join(" ")).toBe("again");
    expect(told?.json, both.map((r) => r.text).join(" ")).toMatchObject({ did: "ask", endsOn: won!.json.endsOn });
    expect(await placesOf(DECIDERS, people.fay.id)).toHaveLength(1);
    expect((await seat(DECIDERS, people.fay.id, "add")).json).toMatchObject({ did: "holds", endsOn: won!.json.endsOn });
  });

  it("who may do what is unchanged: a decider who is no admin moves an end later, and never sooner", async () => {
    const now = (await seat(PLAIN, people.eve.id, "add")).json.endsOn as string;
    expect((await seatUntil(PLAIN, people.eve.id, { termEndsOn: LATER, insteadOf: now })).json).toMatchObject({ did: "moved", endsOn: LATER });

    const sooner = await seatUntil(PLAIN, people.eve.id, { termEndsOn: SOON, insteadOf: LATER }, people.decider.token);
    expect(sooner.status, sooner.text).toBe(403);
    expect(sooner.json).toMatchObject({ did: "adminOnly", endsOn: LATER, code: "role.endingPlaceSoonerAdminAct" });
    const later = await seatUntil(PLAIN, people.eve.id, { termEndsOn: LAST, insteadOf: LATER }, people.decider.token);
    expect(later.status, later.text).toBe(200);
    // And nobody but an admin appoints themselves, an end included.
    expect((await seatUntil(DECIDERS, people.decider.id, { termEndsOn: LAST, insteadOf: LATER }, people.decider.token)).status).toBe(403);
  });

  it("taking somebody out closes the term it opened, and names who did it", async () => {
    const r = await seat(DECIDERS, people.decider.id, "remove");
    expect(r.status, r.text).toBe(200);
    expect((await usesThePower(people.decider.token)).status).toBe(401);
    const terms = await termsOf(DECIDERS, people.decider.id);
    expect(terms.map((t) => t.ended_by)).toEqual([null, founderId]);
    expect(await audited(`group:removed:${DECIDERS}:${people.decider.id}`)).toHaveLength(1);
    // Taking out somebody who is not there is still answered, and no line says that anybody was taken out.
    expect((await seat(DECIDERS, people.decider.id, "remove")).status).toBe(200);
    expect(await audited(`group:removed:${DECIDERS}:${people.decider.id}`)).toHaveLength(1);
  });
});
