/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN (drizzle/0476): the one path on which the list ever issues
 * anything, and every door that must not.
 *
 * Runs against a scratch schema with every real migration applied. No TEST_DATABASE_URL and the
 * suite skips (harness rule).
 */
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LAUNCH_SUBJECT_REF, VILLAGE_LAUNCH } from "../../shared/ballotSubjects";
import { LAUNCH_CONTRIBUTION_SOURCE } from "../../shared/launchContributions";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register, sendAndTell } from "../routes/launchContributions";
import { usersRepo } from "../repos/users";
import { openBallot } from "./ballots";
import { toLedgerUnits } from "./economy";
import { recordGameStart } from "./gameStart";
import { recordLaunchCarried } from "./launch";
import {
  addLine,
  answerNone,
  CARRIED,
  CHANGED,
  contributionsForVote,
  ContributionsMoved,
  editLine,
  founderView,
  importSheet,
  LOCKED,
  sendLaunchContributions,
  stampForVote,
  type Deps,
} from "./launchContributions";
import { balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer } from "./ledger";
import { readCycleIssuance } from "./mintCap";

const TOKEN = "credits";
let db: TestDb;
let pool: mysql.Pool;
let server: Server;
let base = "";
let notices: any[] = [];

const deps = (): Deps & { notify: (n: any) => Promise<any> } => ({
  getPool: () => pool,
  members: { all: () => usersRepo(pool).all() as any, byId: (id: string) => usersRepo(pool).byId(id) as any },
  notify: async (n: any) => void notices.push(n),
});

const held = (id: string) => balanceOf(pool, memberAccount(id), TOKEN);
const units = (n: number) => toLedgerUnits(TOKEN, n);
const line = (userId: string, total: number, extra: Record<string, unknown> = {}) => ({ userId, tokenSlug: TOKEN, total, reason: "Built the water line.", ...extra });
const q = async (sql: string, p: unknown[] = []) => (await pool.query<any[]>(sql, p))[0]; // module-review-ok: seeding and reading back the scratch schema this suite provisioned

/** Open the launch vote the way the propose route does: count, then stamp inside the ballot's transaction. */
async function openVote(counted?: string): Promise<string> {
  const c = await contributionsForVote(pool);
  const r = await openBallot(pool, {
    subjectType: VILLAGE_LAUNCH,
    subjectRef: LAUNCH_SUBJECT_REF,
    title: "Start the Game",
    docMarkdown: "doc",
    method: "majority",
    weightMode: "equal",
    weightToken: null,
    unityPct: 100,
    quorumPct: 100,
    durationDays: 7,
    openedBy: "f1",
    electorate: ["f1", "f2", "f3"].map((userId) => ({ userId, weight: 1 })),
    onOpen: (conn, ballotId) => stampForVote(conn, ballotId, counted ?? c.fingerprint),
  });
  if (!r.ok) throw new Error(r.error);
  return r.ballot.id;
}
const closeVote = (id: string, status: "passed" | "failed") => q("UPDATE ballots SET status = ?, open_key = CONCAT(open_key, ':', id) WHERE id = ?", [status, id]);
async function carry(ballotId: string): Promise<void> {
  await closeVote(ballotId, "passed");
  await recordGameStart(pool, { ballotId, startedBy: "f1", note: "test" });
  await recordLaunchCarried(pool, { ballotId, closedBy: "f1" });
}

describe.skipIf(!testDbConfigured())("what people gave before the Game began", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db);
    await loadTokenRegistry(pool);
    const app = express();
    app.use(express.json());
    register(app, {
      ...(deps() as any),
      authedUser: async (req: express.Request) => (req.headers["x-user"] ? ((await usersRepo(pool).byId(String(req.headers["x-user"]))) as any) : null),
      overLimit: async () => false,
    });
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 180_000);

  afterAll(async () => {
    server?.close();
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    notices = [];
    for (const t of ["launch_contributions", "quest_owed_postings", "ballot_electorate", "ballots", "token_ledger", "token_balances", "users"]) await q(`DELETE FROM ${t}`);
    await q("DELETE FROM app_config WHERE config_key IN ('launch-contributions', 'launch-state', 'game-start')");
    for (const [id, role] of [["f1", "founder"], ["f2", "founder"], ["f3", "founder"], ["a1", "admin"], ["m1", "member"], ["m2", "member"]]) {
      await usersRepo(pool).add({ id, name: `Person ${id}`, email: `${id}@example.test`, passwordHash: "x", paths: [] } as any);
      await q("UPDATE users SET role = ? WHERE id = ?", [role, id]);
    }
  });

  it("sends nothing until a launch vote has carried, and then each line once, a half run finished", async () => {
    await addLine(deps(), "f1", line("m1", 40, { given: 5 }));
    await addLine(deps(), "f2", line("m2", 10));
    const ballotId = await openVote();
    expect(await sendLaunchContributions(pool)).toEqual([]);
    expect(await held("m1")).toBe(0);
    await carry(ballotId);

    await sendAndTell(deps() as any);
    await sendAndTell(deps() as any);
    expect(await held("m1")).toBe(units(35));
    expect(await held("m2")).toBe(units(10));
    const ledger = await q("SELECT source, source_ref, description FROM token_ledger");
    expect(ledger).toHaveLength(2);
    expect(ledger[0]).toMatchObject({ source: LAUNCH_CONTRIBUTION_SOURCE, source_ref: ballotId, description: "Built the water line." });
    // One notice per member however often it runs: the dedupe key is the line.
    expect(new Set(notices.map((n) => n.dedupeKey)).size).toBe(2);
    expect(await checkLedgerInvariants(pool)).toMatchObject({ ok: true });
  });

  it("finishes a run that stopped with one line recorded and unsent", async () => {
    await addLine(deps(), "f1", line("m1", 7));
    await addLine(deps(), "f1", line("m2", 8));
    const ballotId = await openVote();
    await carry(ballotId);
    await sendLaunchContributions(pool);
    await q("UPDATE quest_owed_postings SET state = 'owed' WHERE to_user_id = 'm2'");
    await q("DELETE FROM token_ledger WHERE to_account = ?", [memberAccount("m2")]); // module-review-ok: undoing one posting in the scratch schema, to stand where a half run stopped
    await q("DELETE FROM token_balances WHERE account_id = ?", [memberAccount("m2")]); // module-review-ok: the balance that posting made, in the same scratch schema
    await sendLaunchContributions(pool);
    expect(await held("m1")).toBe(units(7));
    expect(await held("m2")).toBe(units(8));
  });

  it("keeps a line it cannot send with its reason, tells the founders, and sends the rest", async () => {
    await addLine(deps(), "f1", line("m1", 7));
    await addLine(deps(), "f1", line("m2", 8));
    const ballotId = await openVote();
    await q("UPDATE users SET password_hash = '', email = 'deleted-m2@anonymized.invalid' WHERE id = 'm2'");
    await carry(ballotId);
    await sendAndTell(deps() as any);
    expect(await held("m1")).toBe(units(7));
    expect(await held("m2")).toBe(0);
    const [kept] = await q("SELECT state, last_error FROM quest_owed_postings WHERE to_user_id = 'm2'");
    expect(kept.state).toBe("refused");
    expect(kept.last_error).toBeTruthy();
    expect(notices.filter((n) => n.type === "governance").map((n) => n.userId).sort()).toEqual(["f1", "f2", "f3"]);
  });

  it("shuts the list while the vote is open, opens it after a miss, and shuts it for good once carried", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const missed = await openVote();
    expect(await addLine(deps(), "f1", line("m2", 5))).toEqual(LOCKED);
    expect(await answerNone(deps(), "f1", true)).toEqual(LOCKED);
    await closeVote(missed, "failed");
    expect(await addLine(deps(), "f1", line("m2", 5))).toHaveProperty("id");
    const second = await openVote();
    expect((await q("SELECT ballot_id FROM launch_contributions")).map((r: any) => r.ballot_id)).toEqual([second, second]);
    await carry(second);
    expect(await addLine(deps(), "f1", line("m1", 1, { tokenSlug: TOKEN }))).toEqual(CARRIED);
  });

  it("opens no vote when the list moved after the document counted it", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const counted = (await contributionsForVote(pool)).fingerprint;
    await addLine(deps(), "f2", line("m2", 5));
    await expect(openVote(counted)).rejects.toThrow(ContributionsMoved);
    expect(await q("SELECT id FROM ballots")).toHaveLength(0);
  });

  it("never loses one founder's change to another's, and reads a sheet against the list it previewed", async () => {
    const made = (await addLine(deps(), "f1", line("m1", 5))) as { id: string };
    expect(await addLine(deps(), "f2", line("m1", 9))).toMatchObject({ code: "launch.contributionsAlreadyListed" });
    expect(await editLine(deps(), "f2", made.id, 1, line("m1", 6))).toHaveProperty("id");
    expect(await editLine(deps(), "f1", made.id, 1, line("m1", 7))).toEqual(CHANGED);
    const sheet = [{ member: "Person m2", token: TOKEN, amount: "3", reason: "Cooked." }, { member: "nobody", token: TOKEN, amount: 1, reason: "x" }];
    const preview = (await importSheet(deps(), "f1", { rows: sheet })) as any;
    expect(preview).toMatchObject({ dryRun: true, added: 1, refused: [{ row: 2, cell: "member" }] });
    expect(await q("SELECT id FROM launch_contributions")).toHaveLength(1);
    await editLine(deps(), "f2", made.id, 2, line("m1", 8));
    expect(await importSheet(deps(), "f1", { rows: sheet, dryRun: false, revision: preview.revision })).toEqual(CHANGED);
  });

  it("refuses what a hand mint refuses", async () => {
    expect(await addLine(deps(), "f1", line("m1", 5, { tokenSlug: "gratitude" }))).toMatchObject({ code: "launch.contributionsThanksToken" });
    expect(await addLine(deps(), "f1", line("m1", 0.000001))).toMatchObject({ code: "launch.contributionsTooFine" });
    expect(await addLine(deps(), "f1", line("m1", 5, { given: 5 }))).toMatchObject({ code: "launch.contributionsAllGiven" });
    expect(await addLine(deps(), "f1", line("nobody", 5))).toMatchObject({ code: "common.memberNotFound" });
  });

  it("leaves these lines, and nothing else, out of the moon's issuance count", async () => {
    await addLine(deps(), "f1", line("m1", 500));
    await carry(await openVote());
    await sendLaunchContributions(pool);
    const since = new Date(Date.now() - 86_400_000);
    expect((await readCycleIssuance(pool, TOKEN, since)).issued).toBe(0);
    for (const source of ["admin_mint", "moon_invoice_reward"]) {
      await postTransfer(pool, { from: "sys:mint", to: memberAccount("m2"), tokenType: TOKEN, amount: units(2), source, idempotencyKey: `count:${source}` });
    }
    expect((await readCycleIssuance(pool, TOKEN, since)).issued).toBe(units(4));
  });

  it("gives the whole list to a founder alone, and a member only their own", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await addLine(deps(), "f1", line("m2", 6));
    const as = (who: string, path: string, init: RequestInit = {}) =>
      fetch(`${base}${path}`, { ...init, headers: { "x-user": who, "Content-Type": "application/json" } }); // module-review-ok: a request to this suite's own server
    expect((await as("", "/api/launch/contributions")).status).toBe(401);
    for (const who of ["a1", "m1"]) {
      expect((await as(who, "/api/launch/contributions")).status).toBe(403);
      expect((await as(who, "/api/launch/contributions", { method: "POST", body: JSON.stringify(line("m1", 1)) })).status).toBe(403);
    }
    const mine = (await (await as("m1", "/api/launch/contributions/mine")).json()) as any;
    expect(mine.lines).toEqual([{ tokenSlug: TOKEN, tokenName: expect.any(String), amount: 5, reason: "Built the water line.", state: "before" }]);
    const whole = await founderView(deps());
    expect(whole.lines.map((l) => l.name).sort()).toEqual(["Person m1", "Person m2"]);
    expect(whole.summary.people).toBe(2);
  });
});
