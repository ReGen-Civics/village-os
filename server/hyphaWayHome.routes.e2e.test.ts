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
 *   4. After the start, no admin moves the space's number or Hypha's three contracts. The village's vote does. And no
 *      admin alone changes the node that answers for Base, to another chain or to any other.
 *   5. What carried and waits for Hypha is stopped by a steward's veto and by no other press, inside a veto's limits.
 *   6. Whatever the modules say, a change that is always voted here finds its door, or the answer names what opens it.
 *   7. What a page hands over for Hypha is the record's own words, with nobody named, and the code there can be checked.
 *
 * Boots the BUILT `dist/index.js`. Run `pnpm build` first. The cases run in order: run the whole file.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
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

/** A node that says one chain and one settled block. Two with the same `hash` read the same chain. It knows nothing of Hypha. */
async function node(hash: string): Promise<{ url: string; server: http.Server }> {
  const word = `0x${"1".repeat(64)}`;
  const block = {
    number: "0x64", timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}`, hash: `0x${hash.repeat(64)}`, parentHash: word, transactions: [], baseFeePerGas: "0x1", gasLimit: "0x1", gasUsed: "0x1",
    size: "0x1", difficulty: "0x0", totalDifficulty: "0x0", nonce: "0x0000000000000000", logsBloom: "0x", extraData: "0x", miner: `0x${"1".repeat(40)}`, mixHash: word, receiptsRoot: word, sha3Uncles: word, stateRoot: word, transactionsRoot: word, uncles: [],
  };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const q = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id: q.id, result: q.method === "eth_chainId" ? "0x2105" : q.method === "eth_getBlockByNumber" ? block : null }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
const nodes: Record<string, { url: string; server: http.Server }> = {};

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

/** Voted by everybody and closed. Everybody says yes, but for the one who abstains. */
async function carryOnly(ballotId: string, abstains?: string): Promise<void> {
  for (const t of [founder, ...tokens]) {
    const v = await call("POST", `/api/governance/ballots/${ballotId}/vote`, { choice: t === abstains ? "abstain" : "yes" }, t);
    expect(v.status, v.text).toBe(200);
  }
  await pool.query("UPDATE ballots SET closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ?", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema: the window running out
  const closed = await call("POST", `/api/governance/ballots/${ballotId}/close`, { outcomeNote: "Everybody said yes." });
  expect(closed.status, closed.text).toBe(200);
}

/** And landed, once the steward's window has run out. */
async function carry(ballotId: string): Promise<void> {
  await carryOnly(ballotId);
  await pool.query("UPDATE ballots SET lands_at = DATE_SUB(NOW(), INTERVAL 1 HOUR), veto_closes_at = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = ? AND lands_at IS NOT NULL", [ballotId]); // module-review-ok: fixture SQL against the S5 scratch schema: the steward's window running out
  const landed = await call("POST", "/api/admin/governance/land-due", {});
  expect(landed.status, landed.text).toBe(200);
}

/** The built server over this file's schema. Who holds which role is read at boot, so a seat written by hand needs another start. */
async function start(): Promise<void> {
  child?.kill();
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env, NODE_ENV: "production", PORT: String(PORT), SCHEDULER_ENABLED: "0", DATA_DIR: dataDir, DATABASE_URL: db!.url,
      ADMIN_PASSWORD: ADMIN, AUTH_TOKEN_SECRET: "way-home-secret", RESEND_API_KEY: "", ANTHROPIC_API_KEY: "", BASE_RPC_URL: nodes.ours.url, GOVERNANCE_HUB_SECRET: "h".repeat(40), VILLAGE_E2E_LOOPBACK_RPC: "1", VILLAGE_SECRETS_KEY: "ab".repeat(32),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });
}

describe.skipIf(!configured)("the way home from Hypha", () => {
  beforeAll(async () => {
    if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` first.`);
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-way-home-"));
    db = await provisionTestDb();
    for (const [name, hash] of [["ours", "a"], ["same", "a"], ["other", "b"]]) nodes[name] = await node(hash);
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the e2e harness against the scratch schema, as every e2e suite holds
    await start();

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
    for (const [key, value] of [["governance.change_cooldown_days", "365"], ["governance.proposals_per_member_per_cycle", "30"], ["governance.default_method", "hypha"], ["hypha.org_url", "https://app.hypha.earth/en/dho/river"], ["hypha.space_id", "41"]]) {
      const set = await asIfBeforeLaunch(pool, () => call("PUT", `/api/admin/variables/${key}`, { value }));
      expect(set.status, set.text).toBe(200);
    }
  }, 240_000);

  afterAll(async () => {
    child?.kill();
    for (const n of Object.values(nodes)) n.server.close();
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

  it("what waits for Hypha is stopped by a steward's veto and by nothing else, and never past the limits of a veto", async () => {
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/hypha.decisions_home", { value: "both" }))).status).toBe(200);
    await moduleAt("hypha", "members");
    // Anna holds the steward's seat, as a carried vote leaves it.
    const [[anna]] = await pool.query<any[]>("SELECT id FROM users WHERE name = 'Anna Vale'") as any; // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("INSERT INTO roles (id, name, description, capabilities, sort_order) VALUES ('way-steward','Steward','Can stop a carried decision inside its window.',?,0)", [JSON.stringify(["steward.veto"])]); // module-review-ok: fixture SQL standing in for a carried role_seat ballot
    await pool.query("INSERT INTO role_holders (id, role_id, user_id, granted_by, term_ends_at) VALUES ('rh-way-steward','way-steward',?,'bal-role-seat',DATE_ADD(NOW(), INTERVAL 30 DAY))", [anna.id]); // module-review-ok: the same
    await start();
    const steward = tokens[0];

    const vote = async (title: string, key: string, to: string, abstains?: string) => {
      const id = await propose(title, [{ key, to }]);
      const opened = await openVote(id);
      expect(opened.status, opened.text).toBe(200);
      await carryOnly(String(opened.json.ballot.id), abstains);
      return { id, ballot: String(opened.json.ballot.id) };
    };
    const landing = async (ballot: string, token: string) => (await call("GET", `/api/governance/ballots/${ballot}/landing`, undefined, token)).json;
    const press = (ballot: string, what: "veto" | "withdraw", token: string) => call("POST", `/api/governance/ballots/${ballot}/${what}`, { reason: "I would like to keep this power." }, token);
    const standing = async (ballot: string) => ((await pool.query<any[]>("SELECT status, landing_status FROM ballots WHERE id = ?", [ballot]))[0][0]); // module-review-ok: reading the raw row IS the evidence

    const locked = await vote("What a steward may stop", "governance.steward_subjects", "gratitude", steward);
    const small = await vote("Longer before a small change", "governance.vote_days", "10", steward); // outside the sizes this village lets a steward stop
    const agreed = await vote("A lower bar, and every steward said yes", "governance.tier_routine_unity_pct", "55");
    const reached = await vote("A higher bar", "governance.tier_structural_unity_pct", "86", steward);
    const past = [locked, small, agreed];
    for (const v of [...past, reached]) {
      expect((await landing(v.ballot, steward)).notYetInEffect).toContain("Hypha");
      for (const token of [founder, steward]) {
        const off = await press(v.ballot, "withdraw", token);
        expect([403, 409], off.text).toContain(off.status);
      }
      expect((await press(v.ballot, "withdraw", founder)).json.code).toBe("hypha.callOffIsAVeto");
      expect((await landing(v.ballot, founder)).mayStop, "an admin with no steward's seat is offered nothing").toBe(false);
    }
    for (const v of past) {
      expect((await landing(v.ballot, steward)).mayStop).toBe(false);
      const veto = await press(v.ballot, "veto", steward);
      expect(veto.status === 409 || veto.json.stopped === false, veto.text).toBe(true);
      expect(await standing(v.ballot)).toMatchObject({ status: "passed", landing_status: "pending" });
    }

    expect((await landing(reached.ballot, steward)).mayStop).toBe(true);
    const stopped = await press(reached.ballot, "veto", steward);
    expect(stopped.json, stopped.text).toMatchObject({ stopped: true });
    expect((await call("GET", "/api/game/mechanics/proposals")).json.find((p: any) => p.id === reached.id).status).toBe("open");
    expect((await landing(reached.ballot, steward)).mayStop).toBe(false);

    // The village's own vote ends what a veto cannot: it decides in one place again, and what waited goes back.
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/hypha.decisions_home", { value: "village" }))).status).toBe(200);
    expect((await call("POST", "/api/admin/hypha/decisions/run", {})).status).toBe(200);
    for (const v of past) expect(await standing(v.ballot)).toMatchObject({ landing_status: "expired" });
  }, 60_000);

  it("no admin alone changes the node that answers for Base, and a node on another chain is never taken", async () => {
    const put = (key: string, value: string) => call("PUT", `/api/admin/integrations/${key}`, { value });
    const held = async () => (await call("GET", "/api/admin/integrations")).json.secrets.find((x: any) => x.key === "base_rpc_url");
    await pool.query("UPDATE users SET role = 'admin' WHERE name = 'Ben Orr'"); // module-review-ok: fixture SQL: a second admin made before the start
    expect(await put("base_rpc_url", nodes.other.url)).toMatchObject({ status: 409, json: { code: "hypha.nodeDiffers" } });
    const asked = await put("base_rpc_url", nodes.same.url);
    expect(asked, asked.text).toMatchObject({ status: 202, json: { asked: true, mode: "cosign" } });
    expect((await held()).source, "nothing changed yet").toBe("env");
    const sign = (token: string, id = asked.json.id) => call("POST", `/api/admin/planting-requests/${id}/cosign`, {}, token);
    expect((await sign(founder)).status, "the one who asked does not sign").toBe(409);
    expect((await sign(tokens[2])).status, "a member does not sign").toBe(403);
    const signed = await sign(tokens[1]);
    expect(signed.status, signed.text).toBe(200);
    expect(await held()).toMatchObject({ source: "admin", last4: nodes.same.url.slice(-4) });
    // Clearing it changes who answers as well.
    const clear = await put("base_rpc_url", "");
    expect(clear.status, clear.text).toBe(202);
    expect((await held()).source).toBe("admin");
    expect((await sign(tokens[1], clear.json.id)).status).toBe(200);
    expect((await held()).source).toBe("env");
    expect((await put("governance_hub_secret", "c".repeat(40))).status, "who may say a vote on Hypha passed").toBe(202);
  });

  it("hands over the record's own words once it is taken to Hypha, nobody named, and its code is made from the text beside it", async () => {
    await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/governance.default_method", { value: "hypha" }));
    const id = await propose("A kinder gratitude for Cara", [{ key: "gratitude.base_budget", to: "130" }]);
    const at = (what: string) => call("GET", `/api/game/mechanics/proposals/${id}/${what}`, undefined, null);
    expect(await at("handoff")).toMatchObject({ status: 409, json: { code: "hypha.takeItFirst" } });
    expect((await at("document")).text).not.toMatch(/Proposed by|Way|Cara/);
    expect((await call("POST", `/api/game/mechanics/proposals/${id}/to-hypha`, {})).status).toBe(200);
    const record = (await call("GET", "/api/admin/hypha/decisions")).json.records.find((r: any) => r.kind === "proposal" && r.state === "prepared");
    const handed = (await at("handoff")).json;
    expect(handed).toMatchObject({ recorded: true, title: record.title, markdown: record.text, url: "https://app.hypha.earth/en/dho/river/agreements/create" });
    expect(JSON.stringify(handed)).not.toMatch(/Proposed by|Way|Cara/);
    const text = (await at("document")).json;
    expect(createHash("sha256").update(text.markdown).digest("hex")).toBe(text.digest);
    expect(record.text.endsWith(text.digest)).toBe(true);
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/governance.default_method", { value: "custom" }))).status).toBe(200);
  });

  it.each(["members", "off"])("with the Governance module %s, what is always voted here has a door, or the answer names what opens it", async (lifecycle) => {
    const id = await propose(`Always here, voting ${lifecycle}`, [{ key: "governance.tier_routine_quorum_pct", to: "12" }]);
    await moduleAt("hypha", "off");
    await moduleAt("governance", lifecycle);
    const [there, here] = [await call("POST", `/api/game/mechanics/proposals/${id}/to-hypha`, {}), await openVote(id)];
    if (lifecycle === "members") {
      expect(here.status, here.text).toBe(200);
      expect(there.json.code).toBe("hypha.voteIsHere");
    } else {
      expect([there.status, there.json.code, here.status]).toEqual([409, "hypha.voteIsHereSwitchOn", 404]);
      expect(there.json.error).toContain("Governance module");
      expect((await call("GET", `/api/game/mechanics/proposals/${id}/handoff`)).json.code).toBe("hypha.voteIsHereSwitchOn");
      await moduleAt("governance", "members");
      expect((await openVote(id)).status, "and that opens it").toBe(200);
    }
  });

  it("and once it decides here, its vote changes the space it listens to", async () => {
    const id = await propose("Our new space", [{ key: "hypha.space_id", to: "77" }]);
    const opened = await openVote(id);
    expect(opened.status, opened.text).toBe(200);
    await carry(String(opened.json.ballot.id));
    expect(await dial("hypha.space_id")).toBe("77");
  });

  // ── What one person's hand cannot do beside a vote ─────────────────────────

  const rows = async (sql: string, values: unknown[] = []) => (await pool.query<any[]>(sql, values))[0]; // module-review-ok: fixture SQL against the S5 scratch schema

  it("a module lowered to preview while the vote runs does not let a change past the confirmation it was opened with", async () => {
    await moduleAt("hypha", "members");
    for (const [key, value] of [["governance.default_method", "custom"], ["hypha.decisions_home", "both"], ["hypha.decisions_confirm", "structural"]]) {
      expect((await asIfBeforeLaunch(pool, () => call("PUT", `/api/admin/variables/${key}`, { value }))).status).toBe(200);
    }
    const key = "governance.tier_structural_quorum_pct";
    const was = await dial(key);
    const id = await propose("A little more of the village", [{ key, to: String(Number(was) + 1) }]);
    const opened = await openVote(id);
    expect(opened.status, opened.text).toBe(200);
    const ballotId = String(opened.json.ballot.id);
    const off = await call("PUT", "/api/admin/modules/hypha/lifecycle", { lifecycle: "off", examples: false });
    expect(off.status, "switching it off waits for the vote").not.toBe(200);
    await moduleAt("hypha", "preview");
    await carry(ballotId);
    expect(await dial(key)).toBe(was);
    expect((await rows("SELECT waits, state FROM hypha_decisions WHERE ref = ?", [ballotId]))[0]).toMatchObject({ waits: 1, state: "prepared" });
  });

  it("no proposer ties a change to a number that passed for something else, whatever the module is at", async () => {
    expect((await asIfBeforeLaunch(pool, () => call("PUT", "/api/admin/variables/governance.default_method", { value: "hypha" }))).status).toBe(200);
    const space = await dial("hypha.space_id");
    const key = "gratitude.base_budget";
    const was = await dial(key);
    const mine = tokens[2]; // an ordinary member
    const take = async (number: string) => {
      const made = await call("POST", "/api/game/mechanics/proposals", { title: "More gratitude", rationale: "I would like this to be larger than it is now.", changes: [{ key, to: String(Number(was) + 50) }] }, mine);
      const id = String(made.json?.id);
      if ((await call("GET", "/api/game/mechanics/proposals")).json.find((p: any) => p.id === id)?.status === "draft") await call("POST", `/api/game/mechanics/proposals/${id}/sponsor`, {}, founder);
      expect((await call("POST", `/api/game/mechanics/proposals/${id}/to-hypha`, {}, mine)).status).toBe(200);
      return { id, linked: await call("POST", `/api/game/mechanics/proposals/${id}/link-hypha`, { url: number }, mine) };
    };
    const hub = async (number: string) => {
      const res = await fetch(`${BASE}/api/webhooks/mechanics-governance`, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
        method: "POST", headers: { "content-type": "application/json", "x-governance-hub-secret": "h".repeat(40) },
        body: JSON.stringify({ agreementId: number, outcome: "passed", spaceId: space, txHash: "0x1", title: "Plant oaks by the river" }),
      });
      return (await res.json()) as any;
    };
    const first = await take("501");
    expect(first.linked.status, first.linked.text).toBe(200);
    expect(await hub("501")).toMatchObject({ status: "passed_verified", held: expect.stringContaining("somebody linked") });
    expect(await dial(key)).toBe(was);
    const second = await take("501");
    expect(second.linked, "a number another change has").toMatchObject({ status: 409, json: { code: "game.hyphaNumberTaken" } });
  });

  it("nothing goes sooner to a wallet an admin typed, whatever the dial says afterwards, and not before its member has spoken", async () => {
    await moduleAt("hypha", "members");
    const [ben] = await rows("SELECT id FROM users WHERE name = 'Ben Orr'");
    const { MINT_FAUCET, balanceOf, loadTokenRegistry, memberAccount, postTransfer, registerToken } = await import("./lib/ledger");
    await loadTokenRegistry(pool);
    await registerToken(pool, { slug: "sunf", name: "Sunflower", kind: "credit", governance: "platform", transferable: true, decimals: 2 });
    expect((await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(ben.id), tokenType: "sunf", amount: 500_000, source: "stay_comp", idempotencyKey: "fund-ben" })).ok).toBe(true);
    await rows(
      "INSERT INTO hypha_links (token_slug, contract_address, chain_id, space_id, bridge_address, can_move, state, scan_block, home, home_starts_at) VALUES ('sunf', ?, 8453, '41', ?, 1, 'linked', 100, 'hypha', DATE_SUB(NOW(), INTERVAL 30 DAY))",
      [`0x${"c".repeat(40)}`, `0x${"e".repeat(40)}`],
    );
    await start();
    expect((await call("PUT", "/api/admin/variables/hypha.bridge_mode", { value: "live" })).status).toBe(200);
    // Nor does one person tie the token to a space of their own, before anything has crossed with the link it has.
    const other = await call("POST", "/api/admin/hypha/bridge/links", { slug: "sunf", contract: `0x${"d".repeat(40)}`, spaceId: "999" });
    expect(other).toMatchObject({ status: 409, json: { code: "hypha.spaceIsTheVillages" } });
    expect((await rows("SELECT space_id, contract_address FROM hypha_links WHERE token_slug = 'sunf'"))[0]).toEqual({ space_id: "41", contract_address: `0x${"c".repeat(40)}` });
    const typed = `0x${"9".repeat(40)}`;
    expect((await call("POST", "/api/admin/hypha/bridge/wallets", { userId: ben.id, address: typed, confirmAddress: typed })).status).toBe(200);
    const held = async () => {
      expect((await call("POST", "/api/admin/hypha/bridge/run", {})).status).toBe(200);
      return balanceOf(pool, memberAccount(ben.id), "sunf");
    };
    expect(await held()).toBe(500_000);
    expect((await call("PUT", "/api/admin/variables/hypha.home_notice_days", { value: "0" })).status).toBe(200);
    expect(await held(), "nobody but Ben has said that it is his").toBe(500_000);
    expect((await call("POST", "/api/hypha/people/mine", { address: typed }, tokens[1])).status).toBe(200);
    expect(await held(), "and the three days are the ones it was linked with").toBe(500_000);
  });
});
