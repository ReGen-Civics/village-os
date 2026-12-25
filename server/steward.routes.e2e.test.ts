/**
 * A VILLAGE VOTES A ROLE INTO EXISTENCE AND GIVES IT A POWER (R90).
 *
 * R90, in the founder's words: "eventually a village will be able to vote the
 * 'Game Steward' role or choose to not vote for this role at all ... After
 * that they can optionally vote in a steward role and give various powers to
 * this steward to immediately act, and when the game is mature enough they may
 * not even need to vote this role in."
 *
 * The harm metric for this file is one sentence, and every clause of it is
 * driven over HTTP against the built server:
 *
 *   A village with no steward works completely; the same village can vote a
 *   role into existence, vote it a power, vote somebody into it, watch them
 *   act on that power with no further vote, and vote the seat back again,
 *   with NO ADMIN ANYWHERE IN THE CHAIN.
 *
 * `library.keep` is the power on purpose, and for the reason
 * `powerRunway.routes.e2e.test.ts` gives: it is a real, wired, movable power
 * that no seeded role carries, so a role that has just been declared is the
 * only way anybody in this village can reach it.
 *
 * THE FIRST DESCRIBE IS NOT A WARM-UP. R90 says a village may choose never to
 * have a steward and a mature one may not need the role at all, so "a village
 * that never opens any of these votes behaves exactly as it does today" is a
 * property of the design and not an assumption about it. It is driven first,
 * before anything in this file has voted for anything.
 *
 * THE CASES RUN IN ORDER: one role is declared, armed, filled and emptied. Run
 * the whole file, never a `-t` slice. Boots the BUILT `dist/index.js` against
 * a throwaway schema, so run `pnpm build` first or you are testing stale code.
 * Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { civilDayWords } from "../shared/civilDay";
import { LUNAR_CLOCK } from "../shared/cycleClock";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { runTermWatch } from "./lib/stewardship";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  console.warn("[steward.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");

/**
 * This suite's port window. It is checked, not asserted.
 *
 * A hand-written survey used to live here, ending with RE-GREP BEFORE
 * TRUSTING THIS. Nobody re-grepped, the tree moved, and the paragraph went on
 * claiming the window was clear when it had not been for over a week. Worse,
 * every one of those surveys grepped for `process.pid %` and so never saw the
 * stub ports (GOOGLE_PORT, BARE_PORT, STUB_PORT) or the fixed 8127 that
 * actually caused a failure.
 *
 * `scripts/check-e2e-ports.mjs` is that survey, executable, run in CI. It
 * refuses any two windows in different files that overlap at all, any fixed
 * port, and anything reaching into Linux's ephemeral range. Change the number
 * below and it will tell you.
 */
const PORT = 27602 + (process.pid % 400);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "steward-admin";
const PASSWORD = "StewardTest123!";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

/** The operator's account. It opens nothing in this file after the setup. */
let founderToken = "";
let founderId = "";
/** Rhoda reached co-creator, so she holds proposal.open as a MEMBER. */
let rhodaToken = "";
let rhodaId = "";
/** Sol is the person the village votes into the role, and acts on the power. */
let solToken = "";
let solId = "";
/** Tam holds nothing anybody appointed. The control. */
let tamToken = "";
let tamId = "";

interface Answer { status: number; json: any }

async function call(
  method: string,
  route: string,
  opts: { body?: unknown; token?: string | null } = {},
): Promise<Answer> {
  const token = opts.token === undefined ? founderToken : opts.token;
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function register(name: string, slug: string): Promise<{ token: string; id: string }> {
  const r = await call("POST", "/api/auth/register", {
    token: "",
    body: { name, email: `${slug}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] },
  });
  expect(r.status, `${name} must register`).toBe(200);
  return { token: String(r.json?.token ?? ""), id: String(r.json?.user?.id ?? "") };
}

/** Push a ballot's window into the past: the clock, never a status change. */
const expire = async (ballotId: string) => {
  await pool.query("UPDATE ballots SET closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ?", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
};

/** The roles table exactly as it stands, read raw and never off a payload. */
const roleRow = async (roleId: string): Promise<any | null> => {
  const [rows] = await pool.query<any[]>("SELECT * FROM roles WHERE id = ?", [roleId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows[0] ?? null;
};

/** What a role carries, read from the table and never from a payload. */
const roleCapabilities = async (roleId: string): Promise<string[]> => {
  const row = await roleRow(roleId);
  if (!row) return [];
  const raw = row.capabilities;
  try {
    return Array.isArray(raw) ? raw.map(String) : JSON.parse(String(raw ?? "[]")).map(String);
  } catch {
    return [];
  }
};

/** Who sits in a role, read raw. */
const seatedIn = async (roleId: string): Promise<Array<{ userId: string; grantedBy: string }>> => {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT user_id, granted_by FROM role_holders WHERE role_id = ? ORDER BY user_id",
    [roleId],
  );
  return rows.map((r) => ({ userId: String(r.user_id), grantedBy: String(r.granted_by ?? "") }));
};

/** Every line the VILLAGE can read. Audience public, examples out. */
const publicPulse = async (): Promise<string[]> => {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT text FROM health_events WHERE audience = 'public' AND is_example = 0 ORDER BY at DESC, id DESC LIMIT 100",
  );
  return rows.map((r) => String(r.text));
};

/**
 * Everybody says yes, the clock runs out, a MEMBER closes it, AND IT LANDS.
 *
 * The closer is Rhoda throughout this file and never the founder, because a
 * chain with an admin closing the ballot is a chain with an admin in it.
 *
 * THE LANDING STEP IS NEW, and it is here because declaring a role changes
 * the Game. Such a decision is stamped with a landing instant at the close
 * rather than executed there, and a steward may stop it until that instant.
 * Nothing in this file is about the window, so the fixture runs the clock out
 * and calls the landing path, which is what the five-minute job does on its
 * own in a running village. Seating and unseating carry no window at all and
 * take effect at the close, so for those this step finds nothing due.
 */
async function carry(ballotId: string, outcomeNote: string): Promise<Answer> {
  for (const t of [founderToken, rhodaToken, solToken, tamToken]) {
    const r = await call("POST", `/api/governance/ballots/${ballotId}/vote`, { token: t, body: { choice: "yes" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  }
  await expire(ballotId);
  const closed = await call("POST", `/api/governance/ballots/${ballotId}/close`, {
    token: rhodaToken,
    body: { outcomeNote },
  });
  await land(ballotId);
  return closed;
}

/** The window runs out with nobody stopping it, and the landing path runs. */
async function land(ballotId: string): Promise<void> {
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "UPDATE ballots SET lands_at = DATE_SUB(NOW(), INTERVAL 1 HOUR), veto_closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) " +
      "WHERE id = ? AND lands_at IS NOT NULL",
    [ballotId],
  );
  await call("POST", "/api/admin/cycles/close", { body: {} });
}

const ROLE_ID = "game-steward";

async function startServer(scheduler: "0" | "1" = "0"): Promise<void> {
  // Refuse a port a stranger is already holding, and wait out the previous
  // suite's server if it has not let go yet. The boot poll below breaks on ANY
  // 200 on this port, so without this an orphan answers it and the whole
  // scenario runs against the wrong server. See waitForPortFree in ./db/testDb.
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      // No background scheduler. It arms `setTimeout(tick, 15s)` at boot, and on
      // that first tick every job with no scheduled_jobs row is due, so 28 jobs run
      // in series against the scratch schema this suite is asserting on. Every e2e
      // file in the suite outlives 15 seconds of server uptime under load and none
      // under it alone, which is an unrecorded wall-clock deadline on 40 suites.
      // server/synthesisBatch.routes.e2e.test.ts leaves it armed, because the tick
      // is its subject, and one boot below arms it for the daily term watch.
      SCHEDULER_ENABLED: scheduler,
      DATA_DIR: dataDir,
      DATABASE_URL: testDb!.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "steward-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));

  // Reports the last /health answer and when the server logged that it was
  // listening, and stops at once if the child died. See ./db/e2eBoot.ts.
  await waitForHealth({ base: BASE, logs, child });
}

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) {
    throw new Error(`${DIST} is missing. Run \`pnpm build\` before the steward route test.`);
  }
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-steward-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  await startServer();

  const boot = await call("POST", "/api/admin/bootstrap", {
    token: "",
    body: { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Steward Founder" },
  });
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: "", body: { token: claim, password: PASSWORD } });
  founderToken = String(setPw.json?.token ?? "");
  founderId = String(setPw.json?.user?.id ?? "");
  expect(founderToken, "founder must hold a session").toBeTruthy();

  const on = await call("PUT", "/api/admin/modules/governance/lifecycle", {
    body: { lifecycle: "members", examples: false },
  });
  expect(on.status, "governance must be on for this suite").toBe(200);
  await call("PUT", "/api/admin/modules/library/lifecycle", { body: { lifecycle: "public", examples: false } });
  /*
   * NO PROGRESSION EXAMPLES ARE ARRANGED HERE, and the reason belongs beside
   * the attempt. The declaring executor stands the platform's example roles
   * down the way the admin route does, and there is no case for it in this
   * file because `progression` is a CORE module: its lifecycle cannot be set,
   * its examples seed at boot, and every village this harness provisions comes
   * up with none of them standing. An assertion over an empty set reads green
   * and proves nothing.
   */

  const rhoda = await register("Rhoda Vane", "rhoda");
  rhodaToken = rhoda.token; rhodaId = rhoda.id;
  const sol = await register("Sol Amery", "sol");
  solToken = sol.token; solId = sol.id;
  const tam = await register("Tam Orr", "tam");
  tamToken = tam.token; tamId = tam.id;

  /*
   * Everybody reaches member so `ballot.vote` unlocks and the roll is real.
   * Rhoda goes to co-creator, the rung `proposal.open` unlocks at, so she
   * holds it as a MEMBER of this village rather than as its operator. The
   * FOUNDER is pinned at member on purpose, so a refusal is the design working
   * and never an accident of where a bootstrap account starts.
   */
  for (const [id, stage] of [
    [founderId, "member"],
    [rhodaId, "co-creator"],
    [solId, "member"],
    [tamId, "member"],
  ] as const) {
    const r = await call("PUT", `/api/admin/players/${id}/stage`, { body: { stageId: stage } });
    expect(r.status, `${id} reaches ${stage}`).toBe(200);
  }
}, 180_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("a village with no steward works completely", () => {
  it("has no such role, and nothing in the product asks after one", async () => {
    /*
     * THE RULING'S FIRST PROPERTY, DRIVEN. "A village may choose to not vote
     * for this role at all", and a mature one "may not even need to vote this
     * role in". So a village that never opens any of the three votes in this
     * file has to be a whole village, and nothing may be seeded, flagged or
     * named after a steward.
     */
    expect(await roleRow(ROLE_ID)).toBeNull();
    const roles = await call("GET", "/api/roles", { token: rhodaToken });
    expect(roles.status).toBe(200);
    const names = (roles.json ?? []).map((r: any) => String(r.name).toLowerCase());
    expect(names.some((n: string) => n.includes("steward circle")), "the seeded roles are here").toBe(true);
    expect(names.some((n: string) => n === "game steward")).toBe(false);
  });

  it("governs, decides and reads its own powers with no steward anywhere", async () => {
    // The ordinary surfaces of a village, driven by a member on a village that
    // has voted no role into existence. Each of these is a whole feature.
    expect((await call("GET", "/api/governance/ballots", { token: rhodaToken })).status).toBe(200);
    expect((await call("GET", "/api/village/powers", { token: rhodaToken })).status).toBe(200);
    expect((await call("GET", "/api/game/pulse", { token: null })).status).toBe(200);

    // And a member can open an ordinary vote, which is the thing a village
    // needs most and needs no role at all to do.
    const ordinary = await call("POST", "/api/governance/power-grants", {
      token: rhodaToken,
      body: {
        capability: "library.keep",
        roleId: "steward-circle",
        reason: "A control: the runway a village already had, opened on a seeded role with no steward in this village.",
      },
    });
    expect(ordinary.status, JSON.stringify(ordinary.json)).toBe(200);
    // Withdrawn again so the seeded role's capabilities stay where this file
    // found them, and every later assertion is about the declared role alone.
    const id = String(ordinary.json?.ballot?.id ?? "");
    expect((await call("POST", `/api/governance/ballots/${id}/withdraw`, {
      token: rhodaToken,
      body: { reason: "A control, withdrawn." },
    })).status).toBe(200);
  });
});

describe.skipIf(!DB_CONFIGURED)("the village votes a role into existence", () => {
  let ballotId = "";

  it("refuses an administrator, whose only path to proposal.open is being one", async () => {
    const refused = await call("POST", "/api/governance/role-declarations", {
      body: { name: "Game Steward", purpose: "Looks after the library between gatherings and keeps the lending honest." },
    });
    expect(refused.status, JSON.stringify(refused.json)).toBe(403);
    expect(refused.json?.adminOnly).toBe(true);
    expect(String(refused.json?.error)).toContain("Declaring a role");
  });

  it("refuses a member who holds proposal.open nowhere at all", async () => {
    const refused = await call("POST", "/api/governance/role-declarations", {
      token: tamToken,
      body: { name: "Game Steward", purpose: "Looks after the library between gatherings and keeps the lending honest." },
    });
    expect(refused.status).toBe(403);
    expect(await roleRow(ROLE_ID)).toBeNull();
  });

  it("asks the whole village, and says the role would carry nothing", async () => {
    const opened = await call("POST", "/api/governance/role-declarations", {
      token: rhodaToken,
      body: {
        name: "Game Steward",
        purpose: "Looks after the library between gatherings, keeps the lending honest, and answers for it at the gathering.",
      },
    });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    ballotId = String(opened.json?.ballot?.id ?? "");
    expect(ballotId).toMatch(/^bal-/);
    expect(opened.json?.ballot?.subjectType).toBe("role_declare");
    expect(opened.json?.ballot?.subjectRef).toBe(ROLE_ID);
    // A vote that BINDS, derived off the closer table and never asserted by
    // the route, so "this decides something" cannot drift from what closing
    // actually does.
    expect(opened.json?.ballot?.binding).toBe(true);
    expect(String(opened.json?.ballot?.docMarkdown)).toContain("carries no powers at all");

    // Nothing exists yet. A vote is a question.
    expect(await roleRow(ROLE_ID)).toBeNull();
  });

  it("creates the role on carrying, and it carries nothing", async () => {
    const closed = await carry(ballotId, "We want somebody looking after the library, and this names the job.");
    expect(closed.status, JSON.stringify(closed.json)).toBe(200);
    expect(closed.json?.outcome).toBe("passed");
    /*
     * `applied` STAYS EMPTY. The outcome card renders each applied key as
     * "<key> now holds the value the village voted for", which is written for
     * a mechanics amendment and would be false about a role coming into
     * existence.
     */
    expect(closed.json?.applied).toEqual([]);

    const row = await roleRow(ROLE_ID);
    expect(row, "the role exists now").toBeTruthy();
    expect(String(row.name)).toBe("Game Steward");
    expect(String(row.description)).toContain("keeps the lending honest");
    expect(await roleCapabilities(ROLE_ID), "a declared role carries nothing").toEqual([]);
    expect(await seatedIn(ROLE_ID), "and nobody sits in it").toEqual([]);

    // The village's own record of it, on the PUBLIC pulse.
    const pulse = await publicPulse();
    expect(pulse.some((t) => t.includes("Game Steward is one of this village's roles now"))).toBe(true);
  });

  /*
   * NOT ASSERTED HERE, AND SAID RATHER THAN LEFT OUT: the executor also calls
   * `onRealItemPublished(pool, "progression")`, so a village declaring its own
   * role stands the platform's example roles down exactly as an admin editing
   * one into existence does. It has no case in this file because the premise
   * could not be arranged: `progression` is a CORE module, so its lifecycle
   * cannot be set and its examples seed at boot, and every village this
   * harness provisions comes up with zero example roles standing. An assertion
   * over an empty set would have read green while proving nothing, which is
   * the exact shape this round keeps paying for.
   */

  it("refuses a second declaration of a role that now exists", async () => {
    const again = await call("POST", "/api/governance/role-declarations", {
      token: rhodaToken,
      body: { name: "Game Steward", purpose: "The same role again, which this village already has and does not need twice." },
    });
    expect(again.status).toBe(409);
    expect(String(again.json?.error)).toContain("already has a role by that name");
  });
});

describe.skipIf(!DB_CONFIGURED)("the village gives it a power, and seats somebody in it", () => {
  it("cannot do the work before any of it, which is the state this exists for", async () => {
    const early = await call("POST", "/api/admin/library/adjust", {
      token: solToken,
      body: { userId: "nobody-at-all", credits: 1 },
    });
    expect(early.status).toBe(401);
  });

  it("votes library.keep onto the declared role, through the runway that already existed", async () => {
    const opened = await call("POST", "/api/governance/power-grants", {
      token: rhodaToken,
      body: {
        capability: "library.keep",
        roleId: ROLE_ID,
        reason: "The role the village just declared is the one that should be able to work the library it looks after.",
      },
    });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    const closed = await carry(String(opened.json.ballot.id), "The role we made should be able to do the job we made it for.");
    expect(closed.status, JSON.stringify(closed.json)).toBe(200);
    expect(closed.json?.outcome).toBe("passed");
    expect(await roleCapabilities(ROLE_ID)).toContain("library.keep");

    // A power on an empty role is still nobody's power.
    const stillNobody = await call("POST", "/api/admin/library/adjust", {
      token: solToken,
      body: { userId: "nobody-at-all", credits: 1 },
    });
    expect(stillNobody.status).toBe(401);
  });

  it("names in the document exactly what the person would be able to do", async () => {
    const opened = await call("POST", "/api/governance/role-seats", {
      token: rhodaToken,
      body: {
        userId: solId,
        roleId: ROLE_ID,
        reason: "Sol has been carrying the lending book by hand all season and everybody already asks them.",
      },
    });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    expect(opened.json?.ballot?.subjectType).toBe("role_seat");
    expect(opened.json?.ballot?.subjectRef).toBe(`${solId}@${ROLE_ID}`);
    expect(opened.json?.ballot?.binding).toBe(true);
    const doc = String(opened.json?.ballot?.docMarkdown);
    expect(doc).toContain("with no further vote");
    expect(doc).toContain("The village can vote this role back at any time");

    const closed = await carry(String(opened.json.ballot.id), "Sol already does this. This makes it the village's decision.");
    expect(closed.status, JSON.stringify(closed.json)).toBe(200);
    expect(closed.json?.outcome).toBe("passed");

    const seats = await seatedIn(ROLE_ID);
    expect(seats.map((s) => s.userId)).toEqual([solId]);
    // The BALLOT is the grantor, because the village seated them. Naming the
    // person who closed the vote would say somebody appointed what a vote
    // decided.
    expect(seats[0].grantedBy).toMatch(/^bal-/);

    const pulse = await publicPulse();
    expect(pulse.some((t) => t.includes("sits in Game Steward, by a vote of the whole village"))).toBe(true);
    // The line records who it names, so an erasure finds it by them (server/repos/pulseLines.ts).
    const [line] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT entity_type, entity_ref FROM health_events WHERE audience = 'public' AND text LIKE '% sits in Game Steward, by a vote of the whole village.' AND text NOT LIKE '% no longer %'",
    );
    expect(line.map((r) => ({ ...r }))).toEqual([{ entity_type: "user", entity_ref: solId }]);
  });

  it("ACTS IMMEDIATELY on the power it was given, with no further vote and nobody to ask", async () => {
    /*
     * THE PROPERTY R90 NAMES: "give various powers to this steward to
     * immediately act". Nothing extra makes this true. The one gate reads the
     * holder rows and the role's capability list on every request with no
     * cache in between, so the seat landing IS the power arriving.
     */
    const acted = await call("POST", "/api/admin/library/adjust", {
      token: solToken,
      body: { userId: tamId, credits: 2 },
    });
    expect(acted.status, JSON.stringify(acted.json)).toBe(200);

    // And it is the SEAT and not the person. Tam, who was never seated, still
    // cannot, which is the control that makes the line above mean something.
    const tamTries = await call("POST", "/api/admin/library/adjust", {
      token: tamToken,
      body: { userId: solId, credits: 2 },
    });
    expect(tamTries.status).toBe(401);
  });

});

/*
 * THE VILLAGE SEATS SOMEBODY AGAIN (the lead, 23 and 24 Dec 2026). The notice a holder gets before their place ends says
 * that the village can vote to seat them again, and by which day. Both were refused while the row stood, and a vote that
 * carried wrote nothing. The rule is an appointment's (server/lib/appointToGroup.ts): a place that still runs gets the
 * later end the village decided, one that has ended is given again, and there is one row all the while.
 *
 * The ends are set by hand, far from or close to today, so that no test depends on the season or the moon it runs in: a
 * vote opened now takes effect in ten days at the earliest and in some forty at the latest.
 */
describe.skipIf(!DB_CONFIGURED)("the village seats somebody again", () => {
  const START = Date.now();
  const dayFromNow = (days: number) => new Date(START + days * 864e5).toISOString().slice(0, 10);
  /** Noon UTC falls on the same day in the village's zone, whichever it keeps. */
  const noonIn = (days: number) => new Date(`${dayFromNow(days)}T12:00:00Z`);
  const [FIRST, SECOND, THIRD] = [dayFromNow(200), dayFromNow(300), dayFromNow(400)];
  const reason = "Sol has carried the lending book through two seasons, and nobody has had to ask twice.";

  const askFor = (termEndsOn: string) => call("POST", "/api/governance/role-seats", { token: rhodaToken, body: { userId: solId, roleId: ROLE_ID, reason, termEndsOn } });
  /** What the form says before the vote is opened. */
  const asked = (termEndsOn: string, token = rhodaToken) => call("GET", `/api/governance/role-seats/asked?${new URLSearchParams({ userId: solId, roleId: ROLE_ID, termEndsOn })}`, { token });
  const sitsUntil = async () => (await asked("")).json?.again?.sitsUntil;
  /** The power itself, used by the one who sits there. */
  const solActs = async () => (await call("POST", "/api/admin/library/adjust", { token: solToken, body: { userId: tamId, credits: 1 } })).status;
  const terms = async (): Promise<Array<{ closed: boolean; by: string | null }>> => {
    const [rows] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT ended_at, ended_by FROM role_holder_terms WHERE role_id = ? AND user_id = ? ORDER BY term_started_at, id",
      [ROLE_ID, solId],
    );
    return rows.map((r) => ({ closed: r.ended_at !== null, by: r.ended_by === null ? null : String(r.ended_by) }));
  };
  const noticesOf = async (userId: string, key: string): Promise<Array<{ title: string; body: string | null; link: string | null; words: any }>> => {
    const [rows] = await pool.query<any[]>("SELECT title, body, link, words FROM notifications WHERE user_id = ? AND dedupe_key LIKE ? ORDER BY created_at, id", [userId, key]); // module-review-ok: a readback on the scratch schema this suite provisioned
    return rows.map((r) => ({ title: r.title, body: r.body, link: r.link, words: typeof r.words === "string" ? JSON.parse(r.words) : r.words }));
  };
  /** The day of an end comes, or the calendar moves: their place gets another end while the server is down, which reads it as it boots. */
  const placeEnds = async (at: Date, scheduler: "0" | "1" = "0", capabilities = ["library.keep"]) => {
    await new Promise((gone) => { child!.once("exit", gone); child!.kill(); });
    await pool.query("UPDATE role_holders SET term_ends_at = ? WHERE role_id = ? AND user_id = ?", [at, ROLE_ID, solId]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await pool.query("UPDATE roles SET capabilities = ? WHERE id = ?", [JSON.stringify(capabilities), ROLE_ID]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await startServer(scheduler);
  };
  /** The daily watch over this village's own tables, for somebody only a vote can carry on, with what it would send. */
  const warned = async (): Promise<string[]> => {
    const said: string[] = [];
    await runTermWatch({
      pool, clock: LUNAR_CLOCK, season: { current: { id: "s" } }, seatings: [],
      notify: async (n) => { if (n.userId === solId) said.push(n.dedupeKey); return { fresh: false }; },
      notifyAdmins: async () => {},
      seatVotes: { timezone: "UTC", mayOpen: () => true, onlyByVote: () => true, landsAt: (at) => new Date(at.getTime() + 20 * 864e5) },
    });
    return said;
  };
  it("while their place runs: the form, the ballot and everybody's bell say so, and the vote gives them the later day", async () => {
    await placeEnds(noonIn(100));
    const days = { name: "Sol", roleName: "Game Steward", sitsUntil: dayFromNow(100), endedOn: null, from: dayFromNow(100), until: FIRST, gap: false };
    expect((await asked(FIRST)).json).toEqual({ again: days, underWay: null, problem: null });
    expect((await asked(FIRST, tamToken)).status, "who may not open such a vote is told nothing").toBe(403);
    expect((await asked(FIRST, "")).status).toBe(401);
    expect((await call("GET", `/api/governance/role-seats/asked?${new URLSearchParams({ userId: tamId, roleId: ROLE_ID, termEndsOn: "" })}`, { token: rhodaToken })).json, "somebody who never sat there").toMatchObject({ again: null, underWay: null });

    const opened = await askFor(FIRST);
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    const id = String(opened.json.ballot.id);
    expect(String(opened.json.ballot.title)).toBe("Game Steward: the village asks Sol to stay in it");
    expect(String(opened.json.ballot.docMarkdown)).toContain(`Sol sits in it now, until ${dayFromNow(100)}. This vote is about the time after that.`);
    expect((await call("GET", `/api/governance/ballots/${id}`, { token: tamToken })).json.again, "the ballot, to whoever votes on it").toEqual(days);
    const stranger = (await call("GET", `/api/governance/ballots/${id}`, { token: "" })).json;
    expect([stranger.viewerTier, stranger.again], "and nothing about a person to somebody who is not signed in").toEqual(["stranger", null]);
    expect((await asked(FIRST)).json.underWay, "the form says that the village is asked already").toBe(id);
    await expect.poll(async () => (await noticesOf(tamId, `bal:${id}:%`))[0]?.title).toBe("The village is asked whether Sol sits in Game Steward again");
    expect(await solActs(), "they keep the power while the vote runs").toBe(200);

    const closed = await carry(id, "The book is in good hands.");
    expect(closed.json?.outcome, JSON.stringify(closed.json)).toBe("passed");
    expect(await sitsUntil()).toBe(FIRST);
    expect(await seatedIn(ROLE_ID), "one row, held now by this vote").toEqual([{ userId: solId, grantedBy: id }]);
    expect(await solActs()).toBe(200);
    expect(await terms(), "the first term gave way to this vote's, which is open").toEqual([{ closed: true, by: id }, { closed: false, by: null }]);
    expect((await call("GET", `/api/governance/ballots/${id}`, { token: tamToken })).json.again, "once it has taken effect there is nothing to wait for").toBeNull();
    expect((await noticesOf(solId, "role:%")).map((n) => n.title)).toContain(`The village voted you back into the Game Steward, until ${civilDayWords(FIRST)}`);
  });

  it("a day that is no later leaves the village nothing to decide, and the refusal names the day they have", async () => {
    for (const day of [FIRST, dayFromNow(150)]) {
      const no = await askFor(day);
      expect(no.status, day).toBe(409);
      expect(no.json).toMatchObject({ code: "power.sitsUntilNameLaterEnd", endsOn: FIRST });
      expect(String(no.json.error)).toBe(`Sol sits in Game Steward until ${FIRST}. Name an end date later than that, and the village decides on the time after it.`);
    }
    expect(await sitsUntil()).toBe(FIRST);
  });

  it("the daily watch tells a steward whose day has passed from when a vote would carry them on", async () => {
    // The group carries the steward's veto for this one boot, so nobody but the village can seat anybody in it.
    await placeEnds(noonIn(3), "1", ["library.keep", "steward.veto"]);
    await expect.poll(async () => (await noticesOf(solId, "perm-term-%")).length, { timeout: 150_000, interval: 1000 }).toBeGreaterThan(0);
    const told = await noticesOf(solId, "perm-term-%");
    expect(told).toHaveLength(1);
    expect(told[0].link).toBe("/propose?type=role_seat&role=game-steward&member=me");
    const words = /^Only a vote of the village can carry this on\. A vote opened now takes effect on (.+)\. From (.+) until then nobody holds this place\.$/.exec(String(told[0].body));
    expect(words?.[2]).toBe(civilDayWords(dayFromNow(3)));
    expect(told[0].title, "both days in the title: a daily email lists titles alone").toBe(`Your term as Game Steward ends on ${words?.[2]}. A vote opened now takes effect on ${words?.[1]}`);
    expect(told[0].words, "with its key and its instants, for the bell in Spanish").toMatchObject({ key: "term.voteTooLate", params: { roleName: "Game Steward", endsOn: noonIn(3).toISOString() } });
    expect(new Date(told[0].words.params.landsOn).getTime(), "a vote lasts seven days here, and waits three more at the least").toBeGreaterThan(noonIn(9).getTime());
  }, 240_000);

  it("their place ends before the vote takes effect: everybody reads that nobody holds it in between, and the vote brings it back", async () => {
    await placeEnds(noonIn(3));
    const form = (await asked(SECOND)).json.again;
    expect(form).toMatchObject({ sitsUntil: dayFromNow(3), endedOn: null, until: SECOND, gap: true });
    expect(form.from >= dayFromNow(9), form.from).toBe(true);
    expect(await warned(), "nobody has asked the village yet").toEqual([`perm-term-gap:${(await placeId())}:${dayFromNow(3)}`]);

    const opened = await askFor(SECOND);
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    const id = String(opened.json.ballot.id);
    expect(String(opened.json.ballot.docMarkdown)).toMatch(new RegExp(`Sol sits in it now, until ${dayFromNow(3)}\\. If this carries it takes effect on \\d{4}-\\d{2}-\\d{2}, and in between nobody holds this place\\.`));
    expect(await warned(), "and once somebody has, there is nothing to warn about").toEqual([]);

    await placeEnds(noonIn(-1));
    expect(await solActs(), "the day comes while the vote runs, and the place gives nothing any more").toBe(401);
    expect((await call("GET", `/api/governance/ballots/${id}`, { token: tamToken })).json.again).toMatchObject({ sitsUntil: null, endedOn: dayFromNow(-1), until: SECOND, gap: false });
    const closed = await carry(id, "Sol goes on.");
    expect(closed.json?.outcome, JSON.stringify(closed.json)).toBe("passed");
    expect(await solActs(), "seated again, the power really works").toBe(200);
    expect(await sitsUntil()).toBe(SECOND);
    expect(await seatedIn(ROLE_ID)).toEqual([{ userId: solId, grantedBy: id }]);
  }, 120_000);

  it("after their place has ended: the vote is asked again by its own name, and brings the power back", async () => {
    await placeEnds(noonIn(-1));
    expect(await solActs(), "control: past its end the place gives nothing").toBe(401);
    expect((await asked(THIRD)).json.again).toMatchObject({ sitsUntil: null, endedOn: dayFromNow(-1), until: THIRD, gap: false });

    const opened = await askFor(THIRD);
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    const id = String(opened.json.ballot.id);
    expect(String(opened.json.ballot.title)).toBe("Game Steward: the village asks Sol to sit in it again");
    expect(String(opened.json.ballot.docMarkdown)).toContain(`Sol sat in it until ${dayFromNow(-1)}. If this carries it takes effect on `);
    const closed = await carry(id, "Sol goes on once more.");
    expect(closed.json?.outcome, JSON.stringify(closed.json)).toBe("passed");

    expect(await solActs()).toBe(200);
    expect(await sitsUntil()).toBe(THIRD);
    expect(await seatedIn(ROLE_ID)).toEqual([{ userId: solId, grantedBy: id }]);
    const kept = await terms();
    expect(kept.map((x) => x.closed), "each term is kept, and only the last is open").toEqual([true, true, true, false]);
    expect(kept.slice(1).map((x) => x.by), "their day ended the second and the third, and nobody did").toEqual([null, null, null]);
  }, 120_000);

  async function placeId(): Promise<string> {
    const [rows] = await pool.query<any[]>("SELECT id FROM role_holders WHERE role_id = ? AND user_id = ?", [ROLE_ID, solId]); // module-review-ok: a readback on the scratch schema this suite provisioned
    return String(rows[0]?.id);
  }
});

describe.skipIf(!DB_CONFIGURED)("voted in means voteable out", () => {
  it("asks the village, and says what the person would stop being able to do", async () => {
    const opened = await call("POST", "/api/governance/role-unseats", {
      token: rhodaToken,
      body: {
        userId: solId,
        roleId: ROLE_ID,
        reason: "Sol is away for the winter and asked the village to take this back until they return.",
      },
    });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    expect(opened.json?.ballot?.subjectType).toBe("role_unseat");
    expect(opened.json?.ballot?.binding).toBe(true);
    const doc = String(opened.json?.ballot?.docMarkdown);
    expect(doc).toContain("stops sitting in Game Steward");
    // R55: a village handing something back is being honest about its
    // capacity. Nothing here reads as a failure or a dismissal.
    expect(doc.toLowerCase()).not.toContain("failed");
    expect(doc).toContain("keeps everything it carries");

    const closed = await carry(String(opened.json.ballot.id), "Sol asked for this and the village agrees.");
    expect(closed.status, JSON.stringify(closed.json)).toBe(200);
    expect(closed.json?.outcome).toBe("passed");
    expect(await seatedIn(ROLE_ID)).toEqual([]);
    const [terms] = await pool.query<any[]>( // module-review-ok: a readback on the scratch schema this suite provisioned
      "SELECT ended_by, ended_at IS NOT NULL AS closed FROM role_holder_terms WHERE role_id = ? AND user_id = ? ORDER BY term_started_at, id",
      [ROLE_ID, solId],
    );
    expect(terms.map((t) => [Number(t.closed), t.ended_by]).at(-1), "the history of terms says that this vote ended the last one").toEqual([1, String(opened.json.ballot.id)]);
    expect(terms.every((t) => Number(t.closed) === 1), "and none reads as running").toBe(true);
    // The pulse line records who it names, as the seating's line does.
    const [line] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "SELECT entity_type, entity_ref FROM health_events WHERE audience = 'public' AND text LIKE '% no longer sits in Game Steward, by a vote of the whole village.'",
    );
    expect(line.map((r) => ({ ...r }))).toEqual([{ entity_type: "user", entity_ref: solId }]);
  });

  it("and the power goes with the seat, on the very next request", async () => {
    const refused = await call("POST", "/api/admin/library/adjust", {
      token: solToken,
      body: { userId: tamId, credits: 1 },
    });
    expect(refused.status).toBe(401);

    // The ROLE keeps what the village voted onto it. Taking a seat back is not
    // taking a power back, and a village that wants that votes for that.
    expect(await roleCapabilities(ROLE_ID)).toContain("library.keep");
  });

  it("refuses to take back a seat nobody is sitting in", async () => {
    const again = await call("POST", "/api/governance/role-unseats", {
      token: rhodaToken,
      body: { userId: solId, roleId: ROLE_ID, reason: "A second ask about a seat this village has already emptied by vote." },
    });
    expect(again.status).toBe(409);
    expect(String(again.json?.error)).toContain("no role to take back");
  });
});

describe.skipIf(!DB_CONFIGURED)("what these votes deliberately cannot do", () => {
  it("will not seat anybody into a role that carries the vote itself", async () => {
    /*
     * `power_grant` refuses to put `ballot.vote` or `member.vouch` ON a role,
     * because a role is a set of people through its seats. This route is the
     * seating half of the same path, and it is fenced for the same reason.
     * Nothing a village can do reaches this today, so the FIXTURE puts the key
     * there through the admin route that writes a role's capability list. That
     * route writes through the repo, so the running server sees it, which a
     * raw UPDATE would not: role capabilities are a memory-cached collection
     * and a hand-written row is invisible until reboot.
     */
    const armed = await call("PUT", `/api/admin/roles/${ROLE_ID}/capabilities`, {
      body: { capabilities: ["library.keep", "ballot.vote"], grantedEscalations: ["ballot.vote"] },
    });
    expect(armed.status, JSON.stringify(armed.json)).toBe(200);
    expect(await roleCapabilities(ROLE_ID), "the fixture landed").toContain("ballot.vote");

    const refused = await call("POST", "/api/governance/role-seats", {
      token: rhodaToken,
      body: { userId: tamId, roleId: ROLE_ID, reason: "A seating into a role that carries the vote, which must never be votable." },
    });
    expect(refused.status).toBe(409);
    expect(String(refused.json?.error)).toContain("choosing who else gets a say");
    expect(await seatedIn(ROLE_ID)).toEqual([]);

    // Put the role back the way the village left it.
    const restored = await call("PUT", `/api/admin/roles/${ROLE_ID}/capabilities`, {
      body: { capabilities: ["library.keep"], grantedEscalations: [] },
    });
    expect(restored.status, JSON.stringify(restored.json)).toBe(200);
    expect(await roleCapabilities(ROLE_ID)).toEqual(["library.keep"]);
  });

  it("will not declare a role whose name is the seat the launch fills (R159)", async () => {
    // A role named "Steward" takes the id `steward`, and the launch adopts a
    // row with that id as the founding seat, its holders and all.
    const refused = await call("POST", "/api/governance/role-declarations", {
      token: rhodaToken,
      body: { name: "Steward", purpose: "Keeps the village's founding agreements and answers for them at the gathering." },
    });
    expect(refused.status, JSON.stringify(refused.json)).toBe(409);
    expect(String(refused.json?.error)).toContain("another name");
    expect(await roleRow("steward")).toBeNull();
  });

  it("will not declare a role out of a name with nothing in it", async () => {
    const refused = await call("POST", "/api/governance/role-declarations", {
      token: rhodaToken,
      body: { name: "!!!", purpose: "A name with no letters or numbers in it, which cannot become a role id at all." },
    });
    expect(refused.status).toBe(400);
    expect(String(refused.json?.error)).toContain("no letters or numbers");
  });

  it("will not open any of the three without the village being told why", async () => {
    // The whole roll reads the document before voting, so every one of these
    // asks for a reason in the opener's own words.
    const thin = await call("POST", "/api/governance/role-seats", {
      token: rhodaToken,
      body: { userId: tamId, roleId: ROLE_ID, reason: "because" },
    });
    expect(thin.status).toBe(400);
    expect(String(thin.json?.error)).toContain("The whole roll reads this");
  });
});

/*
 * THE PERSON A SEAT VOTE NAMES LEAVES BEFORE IT LANDS (adversarial round 2,
 * finding 10).
 *
 * An erasure keeps the member row as a tombstone, "A departed member", so the
 * closer's "no such member" hold never fired: a vote that carried after its
 * subject was erased pushed a holding for the tombstone, recorded a term, and
 * wrote "A sits in Game Steward" to the public pulse. The role-holdings step
 * had already run, so the holding stood, and every count of seated holders
 * counted it. The role here was declared by vote, so it has no stage floor,
 * which is the shape every village-declared role has.
 *
 * LAST IN THE FILE ON PURPOSE: Tam is erased here, and every case above signs
 * in as Tam.
 */
describe.skipIf(!DB_CONFIGURED)("the person a seat vote names leaves before it lands", () => {
  let ballotId = "";

  it("carries, seats nobody, and says why", async () => {
    const opened = await call("POST", "/api/governance/role-seats", {
      token: rhodaToken,
      body: { userId: tamId, roleId: ROLE_ID, reason: "Tam has kept the lending shelf in order all season and offered to carry it on." },
    });
    expect(opened.status, JSON.stringify(opened.json)).toBe(200);
    ballotId = String(opened.json?.ballot?.id ?? "");
    for (const t of [founderToken, rhodaToken, solToken, tamToken]) {
      const r = await call("POST", `/api/governance/ballots/${ballotId}/vote`, { token: t, body: { choice: "yes" } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    }
    // Tam leaves while the vote runs.
    const erased = await call("DELETE", `/api/admin/players/${tamId}`);
    expect(erased.status, JSON.stringify(erased.json)).toBe(200);

    await expire(ballotId);
    const closed = await call("POST", `/api/governance/ballots/${ballotId}/close`, {
      token: rhodaToken,
      body: { outcomeNote: "The village wanted Tam, and Tam has gone." },
    });
    expect(closed.status, JSON.stringify(closed.json)).toBe(200);
    await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      "UPDATE ballots SET lands_at = DATE_SUB(NOW(), INTERVAL 1 HOUR), veto_closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) " +
        "WHERE id = ? AND lands_at IS NOT NULL",
      [ballotId],
    );
    const landed = await call("POST", "/api/admin/cycles/close", { body: {} });

    expect(await seatedIn(ROLE_ID), "nobody sits in the role for a member who has gone").toEqual([]);
    expect(
      JSON.stringify([closed.json, landed.json]),
      "the village is told why its vote seated nobody",
    ).toContain("left the village while the vote was running");
    const pulse = await publicPulse();
    expect(pulse.some((t) => t.includes("sits in Game Steward") && t.startsWith("A ")), "and the pulse never says a departed member sits in it").toBe(false);
  });

  it("will not open a seat vote for an account that has left", async () => {
    const refused = await call("POST", "/api/governance/role-seats", {
      token: rhodaToken,
      body: { userId: tamId, roleId: ROLE_ID, reason: "A seat vote naming an account that has already left the village." },
    });
    expect(refused.status, JSON.stringify(refused.json)).toBe(404);
    expect(String(refused.json?.error)).toContain("There is no member by that id");
  });

  it("will not let an administrator appoint an account that has left", async () => {
    const refused = await call("POST", `/api/admin/roles/${ROLE_ID}/holders`, {
      body: { userId: tamId, action: "add" },
    });
    expect(refused.status, JSON.stringify(refused.json)).toBe(404);
    expect(await seatedIn(ROLE_ID)).toEqual([]);
  });
});
