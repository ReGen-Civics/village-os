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
import { register } from "../routes/launchContributions";
import { exportContributionsOf, forgetContributionsOf } from "../repos/launchContributions";
import { sendAndTell } from "./launchContributionNotices";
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
  dropDepartedLines,
  editLine,
  founderView,
  importSheet,
  launchStillLanding,
  LOCKED,
  memberNamed,
  readAmount,
  removeLine,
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
  const c = await contributionsForVote(deps());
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
    // Stands for the live-view middleware: a QA token that reads Admin as its holder sets this mark.
    app.use((req, _res, next) => {
      if (req.headers["x-live-view"]) (req as any).liveView = { tokenId: "t", prefix: "p" };
      next();
    });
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
    for (const t of ["health_events", "launch_contributions", "quest_owed_postings", "ballot_electorate", "ballots", "token_ledger", "token_balances", "users"]) await q(`DELETE FROM ${t}`);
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
    expect(await sendLaunchContributions(deps())).toEqual({ lines: [], posted: 0, refused: 0, waiting: 0 });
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

  it("tells each founder once, in counts, when nothing is owed, and hands a member their line in their export", async () => {
    await addLine(deps(), "f1", line("m1", 40));
    await addLine(deps(), "f1", line("m2", 10));
    await carry(await openVote());
    await sendAndTell(deps() as any);
    const done = notices.filter((n) => n.words?.key === "governance.launchContributionsDone");
    expect(done.map((n) => n.userId).sort()).toEqual(["f1", "f2", "f3"]);
    expect(done[0].words.params).toEqual({ done: "2", not: "0" });
    await sendAndTell(deps() as any);
    const keys = notices.filter((n) => n.words?.key === "governance.launchContributionsDone").map((n) => n.dedupeKey);
    expect(new Set(keys).size).toBe(3);

    expect(await exportContributionsOf(pool, "m1")).toEqual([expect.objectContaining({ token: TOKEN, totalUnits: units(40), reason: "Built the water line." })]);
    await forgetContributionsOf(pool, "m1");
    expect(await q("SELECT description FROM quest_owed_postings WHERE to_user_id = 'm1'")).toEqual([{ description: "" }]);
    expect(await exportContributionsOf(pool, "m1")).toEqual([]);
  });

  it("finishes a run that stopped with one line recorded and unsent", async () => {
    await addLine(deps(), "f1", line("m1", 7));
    await addLine(deps(), "f1", line("m2", 8));
    const ballotId = await openVote();
    await carry(ballotId);
    await sendLaunchContributions(deps());
    await q("UPDATE quest_owed_postings SET state = 'owed' WHERE to_user_id = 'm2'");
    await q("DELETE FROM token_ledger WHERE to_account = ?", [memberAccount("m2")]); // module-review-ok: undoing one posting in the scratch schema, to stand where a half run stopped
    await q("DELETE FROM token_balances WHERE account_id = ?", [memberAccount("m2")]); // module-review-ok: the balance that posting made, in the same scratch schema
    await sendLaunchContributions(deps());
    expect(await held("m1")).toBe(units(7));
    expect(await held("m2")).toBe(units(8));
  });

  it("keeps a line it cannot send with its reason, and sends the rest", async () => {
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
    // Somebody erased is spoken of to nobody.
    expect(notices.filter((n) => n.userId === "m2" || n.type === "governance")).toEqual([]);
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
    const counted = (await contributionsForVote(deps())).fingerprint;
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

  it("reads amounts the way the village types them, and never guesses", () => {
    expect(memberNamed([{ id: "1", handle: "ana", name: "Bo" }, { id: "2", handle: "b", name: "Ana" }], "@ana")).toMatchObject({ id: "1" });
    expect([readAmount("12,50"), readAmount("12.5"), readAmount("1250"), readAmount(7)]).toEqual([12.5, 12.5, 1250, 7]);
    for (const no of ["1.000", "1,000", "1.250,50", "0x10", "1e3", "12,505", "", "1 250"]) expect(readAmount(no), no).toBeNull();
    const ana = { id: "1", handle: "ana", name: "Ana Solano" };
    const other = { id: "2", handle: "a2", name: "Ana" };
    expect(memberNamed([ana, other], "Ana")).toBe("several");
    expect(memberNamed([ana, other], "Ana Solano")).toBe(ana);
  });

  it("refuses a save that was asked for while the vote was open and reaches the list after it carried", async () => {
    const made = (await addLine(deps(), "f1", line("m1", 40))) as { id: string };
    const ballotId = await openVote();
    // Hold the gate, so the save waits behind it, then let the vote pass while it waits.
    const holder = await pool.getConnection();
    await holder.beginTransaction();
    await holder.query("SELECT * FROM app_config WHERE config_key = 'launch-contributions' LOCK IN SHARE MODE"); // module-review-ok: holding the gate in the scratch schema to order the two acts
    const save = editLine(deps(), "f1", made.id, 1, line("m1", 4000));
    await new Promise((done) => setTimeout(done, 200));
    await carry(ballotId);
    await holder.rollback();
    holder.release();
    expect(await save).toEqual(CARRIED);
    await sendLaunchContributions(deps());
    expect(await held("m1")).toBe(units(40));
  });

  it("sends no line that changed after the vote stamped it", async () => {
    await addLine(deps(), "f1", line("m1", 40));
    const ballotId = await openVote();
    await q("UPDATE launch_contributions SET total_units = ?, revision = revision + 1", [units(4000)]); // module-review-ok: a change that slipped past every door
    await carry(ballotId);
    await sendLaunchContributions(deps());
    expect(await held("m1")).toBe(0);
  });

  it("keeps what a sheet leaves out, writes nothing for a row that changes nothing, and says who and how much", async () => {
    await addLine(deps(), "f1", line("m1", 40, { given: 5, kind: "cash" }));
    const sheet = [{ member: "m1@example.test", token: TOKEN, amount: "40" }];
    const preview = (await importSheet(deps(), "f2", { rows: sheet })) as any;
    expect(preview).toMatchObject({ added: 0, changed: 0, unchanged: 1, rows: [{ userId: "m1", before: 40, after: 40, send: 35, change: "same" }] });
    const saved = (await importSheet(deps(), "f2", { rows: [{ ...sheet[0], amount: "50,5" }], dryRun: false, revision: preview.revision })) as any;
    expect(saved).toMatchObject({ changed: 1, rows: [{ before: 40, after: 50.5, send: 45.5 }] });
    const [row] = await q("SELECT kind, entered_by, changed_by FROM launch_contributions");
    expect(row).toEqual({ kind: "cash", entered_by: "f1", changed_by: "f2" });
  });

  it("shuts a change and a removal during the vote, and opens the list again when the vote is held", async () => {
    const made = (await addLine(deps(), "f1", line("m1", 5))) as { id: string };
    const ballotId = await openVote();
    expect(await editLine(deps(), "f1", made.id, 1, line("m1", 6))).toEqual(LOCKED);
    expect(await removeLine(deps(), "f1", made.id, 1)).toEqual(LOCKED);
    await closeVote(ballotId, "passed");
    await q("INSERT INTO app_config (config_key, value) VALUES (?, ?)", [`launch-held:${ballotId}`, JSON.stringify({ ballotId, sentence: "The season moved." })]);
    expect(await removeLine(deps(), "f1", made.id, 1)).toEqual({ id: made.id });
    await q("DELETE FROM app_config WHERE config_key = ?", [`launch-held:${ballotId}`]);
  });

  it("speaks of a line for a day and never again", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await carry(await openVote());
    await sendAndTell(deps() as any);
    expect(notices.filter((n) => n.type === "wallet")).toHaveLength(1);
    await q("UPDATE quest_owed_postings SET settled_at = settled_at - INTERVAL 2 DAY");
    notices = [];
    await sendAndTell(deps() as any);
    expect(notices).toEqual([]);
  });

  it("names it when a second vote would open over one that just passed, and takes none of its lines", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const first = await openVote();
    await q("UPDATE ballots SET status = 'passed', closed_at = NOW(), open_key = CONCAT(open_key, ':', id) WHERE id = ?", [first]);
    await expect(openVote()).rejects.toMatchObject({ refused: { code: "launch.contributionsStillLanding" } });
    expect((await q("SELECT ballot_id FROM launch_contributions"))[0].ballot_id).toBe(first);
  });

  it("refuses a second vote for as long as a passed one is waiting to land, however long ago it closed", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const first = await openVote();
    await q("UPDATE ballots SET status = 'passed', closed_at = DATE_SUB(NOW(), INTERVAL 12 MINUTE), open_key = CONCAT(open_key, ':', id) WHERE id = ?", [first]);
    for (const [landing, code] of [["pending", "launch.contributionsStillLanding"], ["stalled", "launch.contributionsStalled"]]) {
      await q("UPDATE ballots SET landing_status = ? WHERE id = ?", [landing, first]);
      expect(await launchStillLanding(pool)).toMatchObject({ code });
      await expect(openVote()).rejects.toMatchObject({ refused: { code } });
    }
    expect((await q("SELECT ballot_id FROM launch_contributions"))[0].ballot_id).toBe(first);
    // A landing that was cut off while applying is taken up by nothing, so the founders may ask again.
    await q("UPDATE ballots SET landing_status = 'applying' WHERE id = ?", [first]);
    expect(await launchStillLanding(pool)).toBeNull();
  });

  it("fails its job when the vote that carried did not stamp what is on the list", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const ballotId = await openVote();
    await q("UPDATE launch_contributions SET ballot_id = 'another-vote'"); // module-review-ok: the state a second vote would leave behind
    await carry(ballotId);
    await expect(sendAndTell(deps() as any)).rejects.toThrow("1 line(s) of the launch list were not stamped by the vote that carried");
    expect(await held("m1")).toBe(0);
  });

  it("will not let a sheet add a second line by correcting the cash mark, and says what a line would have sent before", async () => {
    await addLine(deps(), "f1", line("m1", 100, { given: 5 }));
    const marked = (await importSheet(deps(), "f2", { rows: [{ member: "m1@example.test", token: TOKEN, amount: "100", kind: "cash" }] })) as any;
    expect(marked.refused).toMatchObject([{ row: 1, reason: "launch.contributionsMarkDiffers" }]);
    expect(marked.added).toBe(0);
    const older = (await importSheet(deps(), "f2", { rows: [{ member: "m1@example.test", token: TOKEN, amount: "100", given: "0" }] })) as any;
    expect(older.rows[0]).toMatchObject({ sendBefore: 95, send: 100, givenDown: true });
    const saved = await importSheet(deps(), "f2", { rows: [{ member: "m1@example.test", token: TOKEN, amount: "90" }], dryRun: false, revision: older.revision });
    expect(saved).toMatchObject({ changed: 1 });
    await new Promise((done) => setTimeout(done, 200));
    const events = await q("SELECT entity_ref FROM health_events WHERE text LIKE 'contributions:changed:%'");
    expect(events.map((e: any) => e.entity_ref)).toEqual((await q("SELECT id FROM launch_contributions")).map((r: any) => r.id));
  });

  it("sends a line marked as cash outside the moon's issuance count", async () => {
    await addLine(deps(), "f1", line("m1", 500, { kind: "cash" }));
    await carry(await openVote());
    await sendLaunchContributions(deps());
    expect((await q("SELECT source FROM token_ledger"))[0].source).toBe("launch_contribution_cash");
    expect((await readCycleIssuance(pool, TOKEN, new Date(Date.now() - 86_400_000))).issued).toBe(0);
  });

  it("takes off an erased or departed person's line before the vote, once each, and leaves a carried one", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await addLine(deps(), "f1", line("m2", 6, { kind: "cash" }));
    await addLine(deps(), "f1", line("m2", 7));
    const erase = () => q("UPDATE users SET password_hash = '', email = 'deleted-m2@anonymized.invalid' WHERE id = 'm2'");
    const ballotId = await openVote();
    await erase();
    // During the open vote the lines go too: the document then counts more than will be sent.
    await sendAndTell(deps() as any);
    expect((await q("SELECT to_user_id FROM launch_contributions")).map((r: any) => r.to_user_id)).toEqual(["m1"]);
    const told = notices.filter((n) => n.dedupeKey.startsWith("launch-contribution-fell:m2:"));
    expect(told).toHaveLength(3);
    expect(told.every((n) => !/\d/.test(n.body))).toBe(true);
    await carry(ballotId);
    expect(await dropDepartedLines(deps())).toEqual([]);
  });

  it("fails its job while a line is owed and unsent, naming nobody and no amount", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await carry(await openVote());
    await q("DELETE FROM app_config WHERE config_key = 'game-start'");
    await expect(sendAndTell(deps() as any)).rejects.toThrow("1 line(s) of the launch list have not been sent yet and are tried again");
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
    await sendLaunchContributions(deps());
    const since = new Date(Date.now() - 86_400_000);
    expect((await readCycleIssuance(pool, TOKEN, since)).issued).toBe(0);
    for (const source of ["admin_mint", "moon_invoice_reward"]) {
      await postTransfer(pool, { from: "sys:mint", to: memberAccount("m2"), tokenType: TOKEN, amount: units(2), source, idempotencyKey: `count:${source}` });
    }
    expect((await readCycleIssuance(pool, TOKEN, since)).issued).toBe(units(4));
  });

  it("keeps the list from a founder's agent account and from a read marked as a plain member's", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    const read = async (headers: Record<string, string>) => (await fetch(`${base}/api/launch/contributions`, { headers })).status; // module-review-ok: a request to this suite's own server
    expect(await read({ "x-user": "f1" })).toBe(200);
    expect(await read({ "x-user": "f1", "x-village-read-as": "member" })).toBe(403);
    expect(await read({ "x-user": "f1", "x-live-view": "1" })).toBe(403);
    await q("UPDATE users SET is_agent = 1 WHERE id = 'f2'");
    expect(await read({ "x-user": "f2" })).toBe(403);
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
