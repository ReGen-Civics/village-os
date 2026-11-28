/**
 * THE CARRY DOES WHAT THE VOTE'S DOCUMENT SAID ABOUT THE SEASON, OR NOTHING.
 *
 * The composed review of train 149, finding B2, driven through real launch
 * votes on the built server. The founders vote on a frozen document that
 * names the season the launch begins and the end a steward holds it to. The
 * reviewer opened the vote two days before the queued season's own date,
 * held it with a no until that date passed, and withdrew the no: the carry
 * began the season AFTER the one the document named and seated the steward
 * three months past the end it gave.
 *
 * One village walks two votes:
 *
 *   1. A vote whose season's end is moved while it is open. When it carries
 *      the calendar can no longer give what its document said, so the carry
 *      is REFUSED before anything is recorded: the Game does not start, the
 *      season does not turn, nobody is seated, and the proposer is told the
 *      vote must be opened again.
 *   2. The vote opened again, on the reviewer's own sequence: opened before
 *      the named season's date, held by a no while that date passes, the no
 *      withdrawn. The carry follows the document: the named season is the one
 *      running, no date moves, and the steward holds it to the end it named.
 *
 * Making "the date passes" happen in a test: the named season's start is set
 * to yesterday through the Season tab while the vote is open, which leaves
 * the calendar in exactly the state a day passing leaves it (the season began
 * by its own date before the carry). Its end is untouched.
 *
 * The rule's cases and the control are in `server/lib/launchSeasonTurn.test.ts`.
 *
 * THE CASES RUN IN ORDER. Run the whole file, never a `-t` slice. Boots the
 * BUILT `dist/index.js` against a throwaway schema, so run `pnpm build` first.
 * Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { clearTheJourney, makeFounders } from "./db/launchGovernanceFixture";
import { civilDateInstant } from "../shared/seatTerms";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  console.warn("[launchSeasonNamed.routes] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");

/** This suite's port window. `scripts/check-e2e-ports.mjs` holds it apart from every other file's. */
const PORT = 12575 + (process.pid % 125); // the upper half of the season suite's window
const BASE = `http://localhost:${PORT}`;
const ADMIN = "launchnamed-admin";
const PASSWORD = "LaunchNamedTest123!";
/** A role with no powers, so seating somebody in it asks nothing of the gate. */
const KITCHEN = "road-kitchen";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

let founderToken = "";
let founderId = "";
let wrenToken = "";
let wrenId = "";
let idaToken = "";
let idaId = "";
let tamId = "";
let launchBallot = "";

/** The village's own today and zone, read off the server so the test and the server agree on the day. */
let today = "";
let zone = "";
let cadence = "";
/** The days this village's calendar is written in, all relative to today. */
let foundationsStart = "";
let foundationsFirstEnd = "";
let rootingWasToStart = "";
let rootingEnd = "";
let bloomEnd = "";
let firstBallot = "";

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

/** A civil date some days from another, in plain calendar arithmetic. */
const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const calendar = (foundationsEndsOn: string) => [
  { id: "foundations", name: "Season of Foundations", theme: "Lay the ground", focus: "", startsOn: foundationsStart, endsOn: foundationsEndsOn },
  { id: "rooting", name: "Season of Rooting", theme: "Take root", focus: "", startsOn: rootingWasToStart, endsOn: rootingEnd },
  { id: "bloom", name: "Season of Bloom", theme: "", focus: "", startsOn: rootingEnd, endsOn: bloomEnd },
];

/** The season document exactly as it is stored, read raw. */
const storedSeasons = async (): Promise<any[]> => {
  const [rows] = await pool.query<any[]>("SELECT value FROM app_config WHERE config_key = 'season'"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  const doc = typeof rows[0]?.value === "string" ? JSON.parse(rows[0].value) : rows[0]?.value;
  return Array.isArray(doc?.seasons) ? doc.seasons : [];
};

/** One role's holders as the table has them. */
const holdersOf = async (roleId: string): Promise<Array<{ userId: string; endsAt: number | null; seasonId: string | null; follows: boolean; grantedBy: string | null }>> => {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT user_id, UNIX_TIMESTAMP(term_ends_at) AS ends, season_id, term_follows_season, granted_by FROM role_holders WHERE role_id = ? ORDER BY user_id",
    [roleId],
  );
  return rows.map((r) => ({
    userId: String(r.user_id),
    endsAt: r.ends === null ? null : Number(r.ends) * 1000,
    seasonId: r.season_id === null ? null : String(r.season_id),
    follows: Number(r.term_follows_season) === 1,
    grantedBy: r.granted_by === null ? null : String(r.granted_by),
  }));
};

const auditLines = async (prefix: string): Promise<string[]> => {
  const [rows] = await pool.query<any[]>("SELECT text FROM health_events WHERE kind = 'audit' AND text LIKE ?", [`${prefix}%`]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows.map((r) => String(r.text));
};

const vote = (ballotId: string, token: string, body: Record<string, unknown>) =>
  call("POST", `/api/governance/ballots/${ballotId}/vote`, { token, body });

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) {
    throw new Error(`${DIST} is missing. Run \`pnpm build\` before the launch season turn route test.`);
  }
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-launchnamed-"));
  testDb = await provisionTestDb({ gameStarted: false });
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  // Before the server boots, so its role cache loads the row.
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "INSERT INTO roles (id, name, description, capabilities, sort_order, grants_admin) VALUES (?,?,?,?,?,?)",
    [KITCHEN, "Kitchen Keeper", "Keeps the shared kitchen stocked.", JSON.stringify([]), 80, 0],
  );

  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      // No background scheduler: the hourly and five-minute jobs are not this suite's subject.
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "launchnamed-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      FRONTEND_URL: BASE,
      VILLAGE_SECRETS_KEY: "3f".repeat(32), // module-review-ok: fixture sealing key, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", {
    token: "",
    body: { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Mara Fenn" },
  });
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const setPw = await call("POST", "/api/auth/set-password", { token: "", body: { token: claim, password: PASSWORD } });
  founderToken = String(setPw.json?.token ?? "");
  founderId = String(setPw.json?.user?.id ?? "");
  expect(founderToken, "founder must hold a session").toBeTruthy();

  await clearTheJourney(call, { name: "Wealden" });

  const wren = await register("Wren Ashby", "wren");
  wrenToken = wren.token; wrenId = wren.id;
  const ida = await register("Ida Kestrel", "ida");
  idaToken = ida.token; idaId = ida.id;
  const tam = await register("Tam Reyes", "tam");
  tamId = tam.id;
  for (const id of [founderId, wrenId, idaId, tamId]) {
    const r = await call("PUT", `/api/admin/players/${id}/stage`, { body: { stageId: "member" } });
    expect(r.status, `${id} reaches member`).toBe(200);
  }
  // Three founders, which is the rule as shipped. Tam is a member, and holds a role.
  await makeFounders(call, [wrenId, idaId]);
}, 240_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

const ballotRow = async (id: string) => {
  const [rows] = await pool.query<any[]>("SELECT status, doc_markdown FROM ballots WHERE id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows[0];
};
const launchBallotIds = async (): Promise<string[]> => {
  const [rows] = await pool.query<any[]>("SELECT id FROM ballots WHERE subject_type = 'village_launch' ORDER BY opens_at, id"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows.map((r) => String(r.id));
};
const noticesKeyed = async (key: string): Promise<string[]> => {
  const [rows] = await pool.query<any[]>("SELECT body FROM notifications WHERE dedupe_key LIKE ?", [`${key}%`]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  return rows.map((r) => String(r.body ?? ""));
};
const saveSeasons = async (seasons: unknown[]) => {
  const r = await call("PUT", "/api/admin/seasons", { body: { seasons, cadence, timezone: zone } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json;
};

describe.skipIf(!DB_CONFIGURED)("the calendar the votes are held on", () => {
  it("a founding season with no end, Rooting queued two days out, Bloom after it", async () => {
    const season = (await call("GET", "/api/season", { token: null })).json;
    today = String(season?.today ?? "");
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const admin = (await call("GET", "/api/admin/seasons")).json;
    zone = String(admin?.timezone ?? "");
    cadence = String(admin?.cadence ?? "");
    foundationsStart = addDays(today, -60);
    foundationsFirstEnd = "";
    rootingWasToStart = addDays(today, 2);
    rootingEnd = addDays(today, 90);
    bloomEnd = addDays(today, 180);
    const saved = await saveSeasons(calendar(""));
    expect(saved?.current?.id).toBe("foundations");
    expect(saved?.upcoming?.id).toBe("rooting");
    expect(foundationsFirstEnd).toBe("");
    expect(tamId).toBeTruthy();
  });
});

describe.skipIf(!DB_CONFIGURED)("a vote whose season moved while it was open is refused at the carry", () => {
  it("its document names Rooting and Rooting's end", async () => {
    const asked = await call("POST", "/api/admin/launch/propose", { body: { slate: [founderId] } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    [firstBallot] = await launchBallotIds();
    const doc = String((await ballotRow(firstBallot)).doc_markdown ?? "");
    expect(doc).toContain(`Whoever is seated as a steward by this vote holds the role for the whole of Season of Rooting, until ${rootingEnd}.`);
  });

  it("Rooting's end moves on the Season tab while the vote is open", async () => {
    const [f, r, b] = calendar("");
    await saveSeasons([f, { ...r, endsOn: addDays(today, 100) }, { ...b, startsOn: addDays(today, 100) }]);
  });

  it("THE CARRY IS REFUSED: the vote passed, and nothing was done the document did not say, because nothing was done", async () => {
    expect((await vote(firstBallot, founderToken, { choice: "yes", standsForSteward: true })).status).toBe(200);
    expect((await vote(firstBallot, wrenToken, { choice: "yes" })).status).toBe(200);
    const third = await vote(firstBallot, idaToken, { choice: "yes" });
    expect(third.status, JSON.stringify(third.json)).toBe(200);
    expect((await ballotRow(firstBallot)).status).toBe("passed");
    // No launch is on record and the Game has not started.
    const launch = (await call("GET", "/api/admin/launch")).json;
    expect(launch?.launchedAt).toBeNull();
    expect(launch?.launchedByBallotId ?? null).toBeNull();
    const facts = (await call("GET", "/api/admin/launch/facts")).json?.facts;
    expect(facts).toMatchObject({ issuing: false, voteCarried: false, checklistFrozen: false });
    // The season did not turn and nobody was seated.
    expect((await call("GET", "/api/season", { token: null })).json?.current?.id).toBe("foundations");
    expect(await holdersOf("steward")).toEqual([]);
    // The proposer is told why, and that the vote must be opened again.
    const told = await noticesKeyed(`bal:${firstBallot}:launch-season-held`);
    expect(
      told.some((b) => b.includes(`The vote's document named Season of Rooting, until ${rootingEnd}, and the calendar now ends it on ${addDays(today, 100)}`) && b.includes("Open the vote again")),
      JSON.stringify(told),
    ).toBe(true);
    const deadline = Date.now() + 10_000;
    let held: string[] = [];
    while (Date.now() < deadline && !held.length) {
      held = await auditLines(`launch:held-season:${firstBallot}`);
      if (!held.length) await new Promise((r) => setTimeout(r, 150));
    }
    expect(held).toEqual([`launch:held-season:${firstBallot}`]);
    // EVERY READER SAYS IT CARRIED AND THE GAME DID NOT START (train 150's recheck, polish 1 and 2).
    const served = (await call("GET", `/api/governance/ballots/${firstBallot}`)).json;
    expect(String(served?.ballot?.launchHeld ?? served?.launchHeld ?? "")).toContain("So the Game has not started");
    const past = (await call("GET", "/api/admin/launch")).json?.vote?.past ?? [];
    expect(String(past.find((p: any) => p.id === firstBallot)?.held ?? "")).toContain("So the Game has not started");
    const [members] = await pool.query<any[]>("SELECT title, body FROM notifications WHERE dedupe_key LIKE ?", [`bal:${firstBallot}:outcome%`]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    for (const n of members) {
      expect(String(n.title)).toMatch(/^Carried, and the Game has not started: /);
      expect(String(n.body)).toContain("Open the vote again");
    }
    // The admins and founders, once each, with the reason and the launch page. The proposer is not told twice.
    const [admins] = await pool.query<any[]>("SELECT user_id, body, link FROM notifications WHERE dedupe_key LIKE ?", [`bal:${firstBallot}:launch-season-held%`]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const toProposer = admins.filter((n) => String(n.user_id) === founderId);
    expect(toProposer).toHaveLength(1);
    for (const n of admins) {
      expect(String(n.body)).toContain("Open the vote again");
      expect(String(n.link)).toBe("/journey-to-launch");
    }
  });
});

describe.skipIf(!DB_CONFIGURED)("the vote opened again, on the reviewer's own sequence", () => {
  it("its new document names Rooting as the calendar holds it now", async () => {
    // Rooting back to its first end, so the steward's term is the one this case checks.
    await saveSeasons(calendar(""));
    const asked = await call("POST", "/api/admin/launch/propose", { body: { slate: [founderId] } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(200);
    launchBallot = (await launchBallotIds()).filter((id) => id !== firstBallot)[0];
    expect(launchBallot).toBeTruthy();
    const doc = String((await ballotRow(launchBallot)).doc_markdown ?? "");
    expect(doc).toContain("Season of Rooting begins that day, taking over from Season of Foundations.");
    expect(doc).toContain(`Whoever is seated as a steward by this vote holds the role for the whole of Season of Rooting, until ${rootingEnd}.`);
  });

  it("a no holds it, and Rooting's own date passes while it stands", async () => {
    expect((await vote(launchBallot, founderToken, { choice: "yes", standsForSteward: true })).status).toBe(200);
    expect((await vote(launchBallot, idaToken, { choice: "yes" })).status).toBe(200);
    const no = await vote(launchBallot, wrenToken, { choice: "no" });
    expect(no.status, JSON.stringify(no.json)).toBe(200);
    expect(no.json?.carried).toBe(false);
    // The day passes: Rooting begins by its own date, yesterday. Its end does not move.
    const [f, r, b] = calendar("");
    const passed = await saveSeasons([f, { ...r, startsOn: addDays(today, -1) }, b]);
    expect(passed?.current?.id).toBe("rooting");
    expect(passed?.upcoming?.id).toBe("bloom");
  });

  it("the no is withdrawn, and the vote carries in that request", async () => {
    const yes = await vote(launchBallot, wrenToken, { choice: "yes" });
    expect(yes.status, JSON.stringify(yes.json)).toBe(200);
    expect(yes.json?.carried).toBe(true);
    expect((await call("GET", "/api/admin/launch")).json?.launchedByBallotId).toBe(launchBallot);
  });

  it("THE CARRY BEGAN THE SEASON THE DOCUMENT NAMED: Rooting is running, Bloom is where it was, and no date moved", async () => {
    const deadline = Date.now() + 15_000;
    let said: string[] = [];
    while (Date.now() < deadline) {
      said = await auditLines("launch:season-");
      if (said.length) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    expect(said).toEqual(["launch:season-not-turned:began_before:rooting"]);
    const season = (await call("GET", "/api/season", { token: null })).json;
    expect(season?.current?.id).toBe("rooting");
    expect(season?.current?.endsOn).toBe(rootingEnd);
    expect(season?.upcoming?.id).toBe("bloom");
    expect((await storedSeasons()).map((s) => [s.id, s.startsOn, s.endsOn])).toEqual([
      ["foundations", foundationsStart, ""],
      ["rooting", addDays(today, -1), rootingEnd],
      ["bloom", rootingEnd, bloomEnd],
    ]);
  });

  it("THE STEWARD HOLDS ROOTING TO THE END THE DOCUMENT GAVE, never Bloom's", async () => {
    const seats = await holdersOf("steward");
    expect(seats.map((s) => s.userId)).toEqual([founderId]);
    expect(seats[0].grantedBy).toBe(launchBallot);
    expect(seats[0].seasonId).toBe("rooting");
    expect(seats[0].endsAt).toBe((civilDateInstant(rootingEnd, zone) as Date).getTime());
    expect(seats[0].endsAt).not.toBe((civilDateInstant(bloomEnd, zone) as Date).getTime());
  });
});
