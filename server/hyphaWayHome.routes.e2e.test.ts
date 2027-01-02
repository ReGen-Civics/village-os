/**
 * A VILLAGE THAT DECIDES ON HYPHA CAN ALWAYS VOTE ITS WAY HOME, over HTTP against the built server.
 *
 * Its space there may be gone, its number wrong, Base silent or the Hypha module off. Nothing in this file answers
 * for Hypha: the space it names is nobody's and no chain is asked. What is held:
 *
 *   1. With the module on and with it off, a proposal to decide here again is voted here, lands, and takes effect.
 *   2. Nothing else can ride on that vote, and every other change is still voted there.
 *   3. A constitutional change is voted here even then, and no proposer takes one to Hypha. In a village that decides in
 *      both places nobody takes any change there for the vote.
 *   4. After the start, no admin moves the space's number or Hypha's three contracts. The village's vote does.
 *
 * Boots the BUILT `dist/index.js`. Run `pnpm build` first. The cases run in order: run the whole file.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asIfBeforeLaunch, provisionTestDb, testDbConfigured, testPool, waitForPortFree, type TestDb } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";

const configured = testDbConfigured();
// eslint-disable-next-line no-console
if (!configured) console.warn("[hyphaWayHome.routes] TEST_DATABASE_URL not set. The way home from Hypha is UNCHECKED here.");

const DIST = path.resolve(process.cwd(), "dist/index.js");
const PORT = 1700 + (process.pid % 4);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "way-home-admin";
const PASSWORD = "WayHome-12345!";

let child: ChildProcess | undefined;
let db: TestDb | undefined;
let pool: mysql.Pool;
let dataDir = "";
let founder = "";
const logs: string[] = [];
const tokens: string[] = [];

async function call(method: string, route: string, body?: unknown, token: string | null = founder) {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* an HTML answer is no JSON */ }
  return { status: res.status, text, json };
}

const dial = async (key: string): Promise<string> =>
  (await call("GET", "/api/admin/variables")).json.categories.flatMap((c: any) => c.variables).find((v: any) => v.key === key).value;
const method = () => dial("governance.default_method");
const moduleAt = async (id: string, lifecycle: string) => {
  const r = await call("PUT", `/api/admin/modules/${id}/lifecycle`, { lifecycle, examples: false });
  expect(r.status, r.text).toBe(200);
};
const propose = async (title: string, changes: Array<{ key: string; to: string }>): Promise<string> => {
  const made = await call("POST", "/api/game/mechanics/proposals", { title, rationale: "Nobody answers in our space on Hypha, so we cannot decide anything there.", changes });
  expect(made.status, made.text).toBe(200);
  return String(made.json.id);
};
const openVote = (id: string) => call("POST", `/api/governance/mechanics/${id}/open-ballot`, { purposeAlignment: "It lets the village decide at all." });

/** Voted by everybody, closed, and landed once the steward's window has run out. */
async function carry(ballotId: string): Promise<void> {
  for (const t of [founder, ...tokens]) {
    const v = await call("POST", `/api/governance/ballots/${ballotId}/vote`, { choice: "yes" }, t);
    expect(v.status, v.text).toBe(200);
  }
  await pool.query("UPDATE ballots SET closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ?", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema: the window running out
  const closed = await call("POST", `/api/governance/ballots/${ballotId}/close`, { outcomeNote: "Everybody said yes." });
  expect(closed.status, closed.text).toBe(200);
  await pool.query("UPDATE ballots SET lands_at = DATE_SUB(NOW(), INTERVAL 1 HOUR), veto_closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ? AND lands_at IS NOT NULL", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema: the steward's window running out
  const landed = await call("POST", "/api/admin/governance/land-due", {});
  expect(landed.status, landed.text).toBe(200);
}

describe.skipIf(!configured)("the way home from Hypha", () => {
  beforeAll(async () => {
    if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` first.`);
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-way-home-"));
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the e2e harness against the scratch schema, as every e2e suite holds
    await waitForPortFree(PORT);
    child = spawn(process.execPath, [DIST], {
      env: {
        ...process.env, NODE_ENV: "production", PORT: String(PORT), SCHEDULER_ENABLED: "0", DATA_DIR: dataDir, DATABASE_URL: db.url,
        ADMIN_PASSWORD: ADMIN, AUTH_TOKEN_SECRET: "way-home-secret", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "", BASE_RPC_URL: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (d) => logs.push(String(d)));
    child.stderr?.on("data", (d) => logs.push(String(d)));
    await waitForHealth({ base: BASE, logs, child });

    const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Way Founder" }, null);
    const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
    founder = String((await call("POST", "/api/auth/set-password", { token: claim, password: PASSWORD }, null)).json?.token ?? "");
    expect(founder).toBeTruthy();
    for (const name of ["Anna Vale", "Ben Orr", "Cara Lin"]) {
      const r = await call("POST", "/api/auth/register", { name, email: `${name.slice(0, 3).toLowerCase()}-${PORT}@example.test`, password: PASSWORD, paths: ["resident"] }, null);
      expect(r.status, r.text).toBe(200);
      expect((await call("PUT", `/api/admin/players/${r.json.user.id}/stage`, { stageId: "member" })).status).toBe(200);
      tokens.push(String(r.json.token));
    }
    await moduleAt("governance", "members");
    // The longest wait between two changes of one dial, which must not lock the way home either.
    for (const [key, value] of [["governance.change_cooldown_days", "365"], ["governance.proposals_per_member_per_cycle", "12"], ["governance.default_method", "hypha"], ["hypha.org_url", "https://app.hypha.earth/en/dho/river"], ["hypha.space_id", "41"]]) {
      const set = await asIfBeforeLaunch(pool, () => call("PUT", `/api/admin/variables/${key}`, { value }));
      expect(set.status, set.text).toBe(200);
    }
  }, 240_000);

  afterAll(async () => {
    child?.kill();
    await pool?.end();
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
    await db?.drop();
  });

  it("no admin moves the space or Hypha's contracts once the Game has started, and a proposal is the way named", async () => {
    for (const [key, value] of [
      ["hypha.space_id", "42"], ["hypha.proposals_address", "0x" + "1".repeat(40)], ["hypha.space_factory_address", "0x" + "2".repeat(40)], ["hypha.agreements_address", "0x" + "3".repeat(40)],
    ]) {
      const r = await call("PUT", `/api/admin/variables/${key}`, { value });
      expect(r.status, `${key}: ${r.text}`).toBe(409);
      expect(r.json).toMatchObject({ code: "vote_rule_dial_closed_at_launch", proposeInstead: true });
      expect(r.json.error).toContain("which space on Hypha it listens to");
    }
  });

  it("every other change is still voted there, alone or riding on the way home", async () => {
    const other = await openVote(await propose("A longer vote", [{ key: "governance.vote_days", to: "9" }]));
    expect([other.status, other.json?.code], other.text).toEqual([409, "governance.villageDecidesMechanicsHyphaUse"]);
    const riding = await openVote(await propose("Home, and a longer vote", [{ key: "governance.default_method", to: "custom" }, { key: "governance.vote_days", to: "9" }]));
    expect(riding.status, riding.text).toBe(409);
    const there = await openVote(await propose("Only what waits", [{ key: "hypha.decisions_confirm", to: "all" }]));
    expect(there.status, there.text).toBe(409);
  });

  it("a constitutional change is voted here all the same, and the door to Hypha is shut to it", async () => {
    const id = await propose("A higher bar for the rules", [{ key: "governance.tier_structural_unity_pct", to: "85" }]);
    expect((await call("GET", "/api/game/mechanics/proposals")).json.find((p: any) => p.id === id)).toMatchObject({ votedHere: true });
    const there = await call("POST", `/api/game/mechanics/proposals/${id}/to-hypha`, {});
    expect([there.status, there.json?.code], there.text).toEqual([409, "hypha.voteIsHereConstitutional"]);
    const here = await openVote(id);
    expect(here.status, here.text).toBe(200);
    expect([here.json.ballot.unityPct, here.json.ballot.quorumPct]).toEqual([97, 97]);
  });

  it.each(["members", "off"])("with the Hypha module %s, the village votes here to decide here again, and it takes effect", async (lifecycle) => {
    await moduleAt("hypha", lifecycle);
    if ((await method()) !== "hypha") {
      const back = await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/governance.default_method", { value: "hypha" }));
      expect(back.status, back.text).toBe(200);
    }
    expect((await call("PUT", "/api/admin/variables/governance.default_method", { value: "custom" })).status, "nobody's press does it").toBe(409);

    const id = await propose(`Decide here again, module ${lifecycle}`, [{ key: "governance.default_method", to: "custom" }]);
    const facts = (await call("GET", "/api/game/mechanics", undefined, null)).json.governance;
    expect(facts, "the page offers the vote by the same rule").toMatchObject({ decidesBy: "hypha", votesHere: true });
    const opened = await openVote(id);
    expect(opened.status, opened.text).toBe(200);
    await carry(String(opened.json.ballot.id));
    expect(await method(), logs.slice(-5).join("")).toBe("custom");
  });

  it("once it decides here, or in both places, nobody takes a change past that vote, and going back asks 97 and 97", async () => {
    const id = await propose("Nine days to vote", [{ key: "governance.vote_days", to: "9" }]);
    for (const home of ["village", "both"]) {
      expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/hypha.decisions_home", { value: home }))).status).toBe(200);
      const there = await call("POST", `/api/game/mechanics/proposals/${id}/to-hypha`, {});
      expect([there.status, there.json?.code], there.text).toEqual([409, "hypha.voteIsHere"]);
    }
    const back = await call("POST", "/api/game/mechanics/proposals/dry-run", { changeSet: [{ key: "governance.default_method", to: "hypha" }] });
    expect(back.json?.price, back.text).toMatchObject({ criticality: "constitutional", unityPct: 97, quorumPct: 97 });
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/hypha.decisions_home", { value: "village" }))).status).toBe(200);
  });

  it("a carried change that waits for Hypha is called off or stopped here, and never after it has landed", async () => {
    for (const [key, value] of [["hypha.decisions_home", "both"]]) expect((await asIfBeforeLaunch(pool, () => call("PUT", `/api/admin/variables/${key}`, { value }))).status).toBe(200);
    await moduleAt("hypha", "members");
    const id = await propose("A longer vote", [{ key: "governance.vote_days", to: "10" }]);
    const opened = await openVote(id);
    expect(opened.status, opened.text).toBe(200);
    const ballot = String(opened.json.ballot.id);
    await carry(ballot);
    expect(await dial("governance.vote_days"), "its own instant came, and it waits").not.toBe("10");
    expect((await call("GET", `/api/governance/ballots/${ballot}/landing`)).json.notYetInEffect).toContain("Hypha");
    const off = await call("POST", `/api/governance/ballots/${ballot}/withdraw`, { reason: "We picked the wrong number." });
    expect(off.status, off.text).toBe(200);
    expect(off.json.ballot).toMatchObject({ status: "withdrawn" });
    expect((await call("GET", "/api/game/mechanics/proposals")).json.find((p: any) => p.id === id).status).toBe("open");
    expect((await call("POST", `/api/governance/ballots/${ballot}/withdraw`, { reason: "Once more for luck." })).status).toBe(409);
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/hypha.decisions_home", { value: "village" }))).status).toBe(200);
  });

  it("and once it decides here, its vote changes the space it listens to", async () => {
    const id = await propose("Our new space", [{ key: "hypha.space_id", to: "77" }]);
    const opened = await openVote(id);
    expect(opened.status, opened.text).toBe(200);
    await carry(String(opened.json.ballot.id));
    expect(await dial("hypha.space_id")).toBe("77");
  });
});
