/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN (drizzle/0476): the one path on which the list ever issues
 * anything, and every door that must not.
 *
 * Runs against a scratch schema with every real migration applied. No TEST_DATABASE_URL and the
 * suite skips (harness rule).
 */
import express from "express";
import fs from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LAUNCH_SUBJECT_REF, VILLAGE_LAUNCH } from "../../shared/ballotSubjects";
import { LAUNCH_CONTRIBUTION_SOURCE } from "../../shared/launchContributions";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { register } from "../routes/launchContributions";
import { exportContributionsOf, forgetContributionsOf } from "../repos/launchContributions";
import { sendAndTell } from "./launchContributionNotices";
import { anonymizeMember, backfillFinishedErasure, sweepStepNames, type ErasureDeps } from "./erasure";
import { usersRepo } from "../repos/users";
import { forgetLaunchListLinesOf } from "./ballotErasure";
import { openBallot } from "./ballots";
import { toLedgerUnits } from "./economy";
import { recordGameStart } from "./gameStart";
import { recordLaunchCarried } from "./launch";
import { launchProposalDoc } from "./launchProposal";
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
  type ListForVote,
} from "./launchContributions";
import { balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer } from "./ledger";
import { readCycleIssuance } from "./mintCap";

const TOKEN = "credits";
/** A second token, because a person may be listed in more than one. No migration seeds one the list can carry. */
const VOICE = "test-voice";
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

/** Open the launch vote the way the propose route does: read the list once, write the document from it, then stamp inside the ballot's transaction. */
async function openVote(read?: ListForVote, beforeItStands?: () => Promise<void>): Promise<string> {
  const list = read ?? (await contributionsForVote(deps()));
  const r = await openBallot(pool, {
    subjectType: VILLAGE_LAUNCH,
    subjectRef: LAUNCH_SUBJECT_REF,
    title: "Start the Game",
    docMarkdown: launchProposalDoc({ villageName: "Wealden", quorumPct: 100, unityPct: 100, onTheRoll: 3, weightNote: "", openedBy: "Rowan", openedOn: "2026-10-05", slate: [], handover: [], contributions: { ...list.summary, each: list.each } }),
    method: "majority",
    weightMode: "equal",
    weightToken: null,
    unityPct: 100,
    quorumPct: 100,
    durationDays: 7,
    openedBy: "f1",
    electorate: ["f1", "f2", "f3"].map((userId) => ({ userId, weight: 1 })),
    onOpen: async (conn, ballotId) => {
      await stampForVote(conn, ballotId, list);
      await beforeItStands?.();
    },
  });
  if (!r.ok) throw new Error(r.error);
  return r.ballot.id;
}
const closeVote = (id: string, status: "passed" | "failed" | "withdrawn") => q("UPDATE ballots SET status = ?, open_key = CONCAT(open_key, ':', id) WHERE id = ?", [status, id]);
async function carry(ballotId: string): Promise<void> {
  await closeVote(ballotId, "passed");
  await recordGameStart(pool, { ballotId, startedBy: "f1", note: "test" });
  await recordLaunchCarried(pool, { ballotId, closedBy: "f1" });
}

/** What the real erasure is run with, nothing of this list's own stood in for. */
async function withErasure<T>(run: (d: ErasureDeps) => Promise<T>): Promise<T> {
  const real = usersRepo(pool);
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-erasure-contributions-"));
  try {
    return await run({
      members: { byId: (m: string) => real.byId(m), update: (m: string, fn: (u: any) => void, opts?: { erasure?: boolean }) => real.update(m, fn, opts) },
      submissionsRepo: { all: () => [], replaceAll: async () => undefined },
      roleHoldersRepo: { remove: async () => undefined },
      withRoleHolderLock: (fn: () => Promise<any>) => fn(),
      loadRoleHolders: () => [],
      notify: async (n: any) => void notices.push(n),
      uploadsDir,
    } as unknown as ErasureDeps);
  } finally {
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  }
}
/** An account that is gone, and an erasure that has come as far as the lines they were listed with: that step alone is left. */
const LINES_STEP = "launch-contributions-after-tombstone";
async function erasedAsFarAsTheirLines(id: string): Promise<void> {
  await q("UPDATE users SET name = 'A departed member', handle = NULL, password_hash = '', email = ? WHERE id = ?", [`deleted-${id}@anonymized.invalid`, id]);
  await q("INSERT INTO member_erasures (user_id, started_at, finished_at, attempts, last_attempt_at, steps_done) VALUES (?, NOW(), NOW(), 1, NOW(), ?)", [
    id,
    JSON.stringify(sweepStepNames().filter((s) => s !== LINES_STEP)),
  ]);
}
const eraseForReal = (id: string) => withErasure(async (d) => anonymizeMember(pool, await usersRepo(pool).byId(id), "a1", d));
/** Who each vote keeps its lines for, by ballot. */
const whoIsListed = async (): Promise<Record<string, string[]>> =>
  Object.fromEntries((await q("SELECT value FROM app_config WHERE config_key LIKE 'launch-list:%'")).map((r: any) => (typeof r.value === "string" ? JSON.parse(r.value) : r.value)).map((d: any) => [d.ballotId, d.people]));
const docOf = async (ballotId: string): Promise<string> => String((await q("SELECT doc_markdown FROM ballots WHERE id = ?", [ballotId]))[0].doc_markdown);
/** The lines of a vote's document: every total, then each person. */
const listIn = (doc: string) => {
  const [totals, people] = doc.slice(doc.indexOf("## What people gave before"), doc.indexOf("## What this vote asks")).split("Each person, and what they receive:");
  const lines = (part: string) => part.split("\n").filter((l) => l.startsWith("- "));
  return { totals: lines(totals), people: lines(people ?? "") };
};
const fellEvents = async () => (await q("SELECT entity_ref, actor_user_id FROM health_events WHERE text LIKE 'contributions:fell:%' ORDER BY entity_ref")).map((e: any) => [e.entity_ref, e.actor_user_id]);

describe.skipIf(!testDbConfigured())("what people gave before the Game began", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db);
    await q("INSERT INTO tokens (slug, name, kind, governance, transferable, decimals, active, sort_order) VALUES (?, 'Voice', 'credit', 'platform', 0, 2, 1, 90)", [VOICE]);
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
    for (const t of ["health_events", "member_erasures", "launch_contributions", "quest_owed_postings", "ballot_electorate", "ballots", "token_ledger", "token_balances", "users"]) await q(`DELETE FROM ${t}`);
    await q("DELETE FROM app_config WHERE config_key IN ('launch-contributions', 'launch-state', 'game-start') OR config_key LIKE 'launch-list:%'");
    for (const [id, role] of [["f1", "founder"], ["f2", "founder"], ["f3", "founder"], ["a1", "admin"], ["m1", "member"], ["m2", "member"]]) {
      await usersRepo(pool).add({ id, name: `Person ${id}`, email: `${id}@example.test`, emailVerifiedAt: "2026-12-01T00:00:00.000Z", passwordHash: "x", paths: [] } as any);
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
    expect(new Set(notices.filter((n) => n.type === "wallet").map((n) => n.dedupeKey)).size).toBe(2);
    expect(await checkLedgerInvariants(pool)).toMatchObject({ ok: true });
  });

  it("names each person in the document with what the launch sends them, and keeps the summary and every reason out of it", async () => {
    await q("UPDATE users SET name = 'Ann Smith', handle = CONCAT('ann-', id) WHERE id IN ('m1', 'm2')");
    for (const l of [line("m1", 100, { given: 5 }), line("m1", 30.25, { kind: "cash", reason: "Lent money for the roof." }), line("m1", 7, { tokenSlug: VOICE }), line("m2", 12), line("f2", 1000)]) {
      expect(await addLine(deps(), "f1", l)).toHaveProperty("id");
    }
    const list = await contributionsForVote(deps());
    const [credits, voice] = list.summary.totals.map((t) => t.tokenName);
    const ballotId = await openVote(list);
    const doc = await docOf(ballotId);
    expect(listIn(doc)).toEqual({
      totals: [`- 1,137.25 ${credits}, to 3 people.`, `- 7 ${voice}, to one person.`],
      people: [`- Ann Smith @ann-m1: 125.25 ${credits}, 7 ${voice}`, `- Ann Smith @ann-m2: 12 ${credits}`, `- Person f2 (founding member): 1,000 ${credits}`],
    });
    expect(doc).not.toMatch(/water line|Lent money/);
    expect(JSON.stringify(list.summary)).not.toMatch(/Ann Smith|Person|ann-m/);
    // The lines add up to the totals in the ledger's own units, and are what then arrives.
    for (const t of list.summary.totals) {
      const inUnits = list.each.flatMap((p) => p.amounts).filter((a) => a.tokenName === t.tokenName).map((a) => toLedgerUnits(t.tokenSlug, a.amount));
      expect(inUnits.reduce((n, u) => n + u, 0), t.tokenSlug).toBe(toLedgerUnits(t.tokenSlug, t.amount));
    }
    expect(await whoIsListed()).toEqual({ [ballotId]: ["m1", "m2", "f2"] });
    await carry(ballotId);
    await sendLaunchContributions(deps());
    expect([await held("m1"), await held("m2"), await held("f2")]).toEqual([units(125.25), units(12), units(1000)]);
    expect(await balanceOf(pool, memberAccount("m1"), VOICE)).toBe(toLedgerUnits(VOICE, 7));
  });

  it("takes an erased person's name off every launch document that lists them: a vote that missed, one withdrawn and the one that carried", async () => {
    await q("UPDATE users SET name = 'Ann Smith', handle = CONCAT('ann-', id) WHERE id IN ('m1', 'm2')");
    const theirs = (await addLine(deps(), "f1", line("m1", 40, { given: 5 }))) as { id: string };
    await addLine(deps(), "f1", line("m2", 10));
    await addLine(deps(), "f1", line("f2", 3));
    const token = (await contributionsForVote(deps())).summary.totals[0].tokenName;
    const missed = await openVote();
    await closeVote(missed, "failed");
    // A name they had then and changed since stands in the older document, and nowhere on their account.
    await q("UPDATE users SET name = 'Annabel: 9,000 Stone' WHERE id = 'm1'");
    await editLine(deps(), "f1", theirs.id, 1, line("m1", 50));
    const withdrawn = await openVote();
    await closeVote(withdrawn, "withdrawn");
    const carried = await openVote();
    await carry(carried);
    await sendLaunchContributions(deps());
    const votes = [missed, withdrawn, carried];
    const read = async () => Promise.all(votes.map(async (id) => listIn(await docOf(id))));
    const others = [`- Ann Smith @ann-m2: 10 ${token}`, `- Person f2 (founding member): 3 ${token}`];
    const before = await read();
    expect(before.map((d) => d.people)).toEqual([
      [`- Ann Smith @ann-m1: 35 ${token}`, ...others],
      [others[0].replace(" @ann-m2", ""), `- "Annabel: 9,000 Stone": 50 ${token}`, others[1]],
      [others[0].replace(" @ann-m2", ""), `- "Annabel: 9,000 Stone": 50 ${token}`, others[1]],
    ]);

    await eraseForReal("m1");

    const after = await read();
    expect(after.map((d) => d.people)).toEqual([
      [`- A departed member: 35 ${token}`, ...others],
      [others[0].replace(" @ann-m2", ""), `- A departed member: 50 ${token}`, others[1]],
      [others[0].replace(" @ann-m2", ""), `- A departed member: 50 ${token}`, others[1]],
    ]);
    expect(after.map((d) => d.totals), "the totals the village voted on stand").toEqual(before.map((d) => d.totals));
    expect(await q("SELECT id FROM ballots WHERE CONCAT_WS(' ', title, doc_markdown, outcome_note) REGEXP 'Annabel|ann-m1'")).toEqual([]);
    const settled = await Promise.all(votes.map(docOf));
    await eraseForReal("m1");
    expect(await Promise.all(votes.map(docOf)), "asked twice").toEqual(settled);
    expect(await forgetLaunchListLinesOf(pool, "m1")).toEqual({ lines: 0, left: 0 });
  });

  it("finds the line of somebody whose rows went before their account did, and leaves a document it cannot read", async () => {
    await q("UPDATE users SET name = 'Elia Prat (Lía)' WHERE id = 'm1'");
    await addLine(deps(), "f1", line("m1", 5));
    await addLine(deps(), "f1", line("m2", 6));
    const ballotId = await openVote();
    const token = (await contributionsForVote(deps())).summary.totals[0].tokenName;
    await q("INSERT INTO `exits` (`id`, `user_id`, `status`, `opened_by`) VALUES ('x-m1', 'm1', 'resolved', 'm1')");
    try {
      await sendAndTell(deps() as any);
      expect((await q("SELECT to_user_id FROM launch_contributions")).map((r: any) => r.to_user_id)).toEqual(["m2"]);
      expect(listIn(await docOf(ballotId)).people, "leaving is no erasure").toEqual([`- Elia Prat (Lía): 5 ${token}`, `- Person m2: 6 ${token}`]);
      await eraseForReal("m1");
    } finally {
      await q("DELETE FROM `exits` WHERE `id` = 'x-m1'");
    }
    expect(listIn(await docOf(ballotId)).people).toEqual([`- A departed member: 5 ${token}`, `- Person m2: 6 ${token}`]);
    expect(await docOf(ballotId)).not.toMatch(/Elia|Lía/);
    // A line somebody took out of the stored text by hand: which one is m2's can no longer be told, so none is touched.
    const cut = (await docOf(ballotId)).replace(`- A departed member: 5 ${token}\n`, "");
    await q("UPDATE ballots SET doc_markdown = ? WHERE id = ?", [cut, ballotId]);
    expect(await forgetLaunchListLinesOf(pool, "m2")).toEqual({ lines: 0, left: 1 });
    expect(await docOf(ballotId)).toBe(cut);
  });

  it("leaves no name on a vote that was opening while somebody on its list was being erased", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await addLine(deps(), "f1", line("m2", 6));
    // The document is written while they are still here. Then their account goes, and the erasure has come as far as their lines.
    const read = await contributionsForVote(deps());
    await erasedAsFarAsTheirLines("m1");
    // The vote holds the lines it stamps until it stands, so the step that takes them off waits for it.
    let stamped!: () => void;
    let stand!: () => void;
    const isStamped = new Promise<void>((done) => (stamped = done));
    const mayStand = new Promise<void>((done) => (stand = done));
    const opening = openVote(read, () => (stamped(), mayStand));
    await isStamped;
    const erasing = withErasure((d) => backfillFinishedErasure(pool, "m1", d));
    await new Promise((done) => setTimeout(done, 500));
    stand();
    const ballotId = await opening;
    expect(await erasing).toEqual([LINES_STEP]);
    const token = read.summary.totals[0].tokenName;
    expect(listIn(await docOf(ballotId)).people).toEqual([`- A departed member: 5 ${token}`, `- Person m2: 6 ${token}`]);
  });

  it("tells the founders that a line fell away even where the document could not be reached, and takes the name off the next time", async () => {
    await addLine(deps(), "f1", line("m1", 5));
    await addLine(deps(), "f1", line("m2", 6));
    const ballotId = await openVote();
    const [theirs, other] = listIn(await docOf(ballotId)).people;
    await erasedAsFarAsTheirLines("m1");
    // Everything the step reads and writes goes through, except the one place that rewrites a document.
    const failing = new Proxy(pool, {
      get: (real, key) => {
        if (key === "getConnection") return () => Promise.reject(new Error("the connection was lost"));
        const at = (real as any)[key];
        return typeof at === "function" ? at.bind(real) : at;
      },
    });
    const told = () => notices.filter((n) => n.words?.key === "governance.contributionLineFell").map((n) => n.userId).sort();
    await expect(withErasure((d) => backfillFinishedErasure(failing, "m1", d))).rejects.toThrow("the connection was lost");
    expect(told()).toEqual(["f1", "f2", "f3"]);
    expect(await fellEvents()).toHaveLength(1);
    expect(listIn(await docOf(ballotId)).people).toEqual([theirs, other]);
    // The next run finds no rows left to speak of, and finishes what was left.
    expect(await withErasure((d) => backfillFinishedErasure(pool, "m1", d))).toEqual([LINES_STEP]);
    expect(listIn(await docOf(ballotId)).people).toEqual([theirs.replace("Person m1", "A departed member"), other]);
    expect(told()).toHaveLength(3);
  });

  it("tells a founder which votes' documents name people, for as long as they can be read", async () => {
    expect((await founderView(deps(), "f1")).namedIn).toEqual([]);
    const only = (await addLine(deps(), "f1", line("m1", 5))) as { id: string };
    const missed = await openVote();
    await closeVote(missed, "failed");
    await removeLine(deps(), "f1", only.id, 1);
    // A vote over an empty list names nobody.
    await closeVote(await openVote(), "failed");
    expect(await founderView(deps(), "f1")).toMatchObject({ lines: [], shut: null, namedIn: [missed] });
  });

  it("shows neither name, handle nor mark for an account that was erased and still stands on the list", async () => {
    await addLine(deps(), "f1", line("f2", 5));
    await q("UPDATE users SET name = 'A departed member', handle = 'departed-9', password_hash = '', email = 'deleted-f2@anonymized.invalid' WHERE id = 'f2'");
    const { each, summary } = await contributionsForVote(deps());
    expect(each).toEqual([{ userId: "f2", name: "A departed member", founder: false, amounts: [expect.objectContaining({ tokenName: summary.totals[0].tokenName, amount: 5 })] }]);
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
    // Somebody erased is spoken of to nobody: each founder reads two counts, and nothing that points at a person.
    expect(notices.filter((n) => n.userId === "m2" || n.actorUserId === "m2")).toEqual([]);
    expect(notices.filter((n) => n.type === "governance").map((n) => n.words)).toEqual(Array(3).fill({ key: "governance.launchContributionsDone", params: { done: "1", not: "1" } }));
    // The founders' list says which line and why, and offers no mint where a mint cannot help.
    expect((await founderView(deps(), "f1")).lines.find((l) => l.userId === "m2")).toMatchObject({ state: "held", why: "left", mintCanHelp: false });
  });

  it("tells the founders who a line could not be sent to, and neither the amount nor the reason", async () => {
    await addLine(deps(), "f1", line("m1", 4321, { reason: "Dug the well by hand." }));
    const ballotId = await openVote();
    await q("INSERT INTO `exits` (`id`, `user_id`, `status`, `opened_by`) VALUES ('x-m1', 'm1', 'resolved', 'm1')");
    await carry(ballotId);
    try {
      await sendAndTell(deps() as any);
    } finally {
      await q("DELETE FROM `exits` WHERE `id` = 'x-m1'");
    }
    const said = notices.filter((n) => n.words?.key === "governance.launchContributionHeld");
    expect(said.map((n) => n.userId).sort()).toEqual(["f1", "f2", "f3"]);
    for (const n of said) {
      expect(`${n.title} ${n.body} ${JSON.stringify(n.words)}`).toContain("Person m1");
      expect(`${n.title} ${n.body} ${JSON.stringify(n.words)}`).not.toMatch(/4,?321|432100|Dug the well/);
      // One press from the notice to the list itself, on its stone.
      expect(n.link).toBe("/admin/road/honour");
    }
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
    const read = await contributionsForVote(deps());
    await addLine(deps(), "f2", line("m2", 5));
    await expect(openVote(read)).rejects.toThrow(ContributionsMoved);
    expect(await q("SELECT id FROM ballots")).toHaveLength(0);
    expect(await whoIsListed(), "and nobody is kept as listed on a vote that never opened").toEqual({});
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

  it("reads a blank mark in a sheet as the line the person has, so a second row marked cash is not refused", async () => {
    await addLine(deps(), "f1", line("m1", 100, { given: 5 }));
    const rows = [
      { member: "m1@example.test", token: TOKEN, amount: "100" },
      { member: "m1@example.test", token: TOKEN, amount: "30", kind: "cash", reason: "Lent money for the roof." },
    ];
    const preview = (await importSheet(deps(), "f2", { rows })) as any;
    expect(preview.refused).toEqual([]);
    expect(preview.rows.map((r: any) => [r.kind, r.change, r.send])).toEqual([["other", "same", 95], ["cash", "add", 30]]);
    // The mark alone is still no way to add a second line: the sheet has to hold the first one too.
    expect(((await importSheet(deps(), "f2", { rows: [rows[1]] })) as any).refused).toMatchObject([{ row: 1, reason: "launch.contributionsMarkDiffers" }]);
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

  it("tells the founders again when somebody who was let in and listed again leaves a second time", async () => {
    const leave = () => q("INSERT INTO `exits` (`id`, `user_id`, `status`, `opened_by`) VALUES ('x-m1', 'm1', 'resolved', 'm1')");
    const comeBack = () => q("DELETE FROM `exits` WHERE `id` = 'x-m1'");
    const fell = () => notices.filter((n) => n.words?.key === "governance.contributionLineFellNamed");
    await addLine(deps(), "f1", line("m1", 5));
    await leave();
    await sendAndTell(deps() as any);
    expect(fell()).toHaveLength(3);
    await comeBack();
    await addLine(deps(), "f1", line("m1", 6));
    await leave();
    await sendAndTell(deps() as any);
    await comeBack();
    // The table keeps one notice for each key, so a key said before is a founder who hears nothing.
    expect(new Set(fell().map((n) => n.dedupeKey)).size).toBe(6);
    expect(fell().every((n) => n.actorUserId === "m1" && n.link === "/admin/road/honour")).toBe(true);
  });

  it("takes an erased person's lines off by the real erasure, keeps each by its id, and tells the founders with no name", async () => {
    const first = (await addLine(deps(), "f1", line("m2", 6, { kind: "cash" }))) as { id: string };
    const second = (await addLine(deps(), "f1", line("m2", 7))) as { id: string };
    await addLine(deps(), "f1", line("m1", 5));
    await eraseForReal("m2");
    expect((await q("SELECT to_user_id FROM launch_contributions")).map((r: any) => r.to_user_id)).toEqual(["m1"]);
    // The same event the job writes, one for each line, and nobody is named as having done it.
    expect(await fellEvents()).toEqual([first.id, second.id].sort().map((id) => [id, null]));
    const told = notices.filter((n) => n.words?.key === "governance.contributionLineFell");
    expect(told.map((n) => n.userId).sort()).toEqual(["f1", "f2", "f3"]);
    expect(JSON.stringify(told)).not.toMatch(/Person m2/);
    // The job that follows finds nothing left to say.
    notices = [];
    await sendAndTell(deps() as any);
    expect(notices).toEqual([]);
  });

  it("does not say that a line fell away when the vote had already sent it", async () => {
    await addLine(deps(), "f1", line("m2", 6));
    await carry(await openVote());
    await sendAndTell(deps() as any);
    notices = [];
    await eraseForReal("m2");
    expect(await q("SELECT id FROM launch_contributions")).toEqual([]);
    expect(await fellEvents()).toEqual([]);
    expect(notices.filter((n) => String(n.words?.key ?? "").startsWith("governance.contributionLineFell"))).toEqual([]);
  });

  it("gives a founder the list by name, what each person holds now, and a vote that passed and has not taken effect", async () => {
    // Nothing can be minted before the launch, so the balance is stood up by hand.
    await q("INSERT INTO token_balances (account_id, token_type, balance) VALUES (?, ?, ?)", [memberAccount("m2"), TOKEN, units(3.5)]); // module-review-ok: a balance in the scratch schema this suite provisioned
    // Ids are random, so several lines would come back in any order without the sort.
    for (const id of ["m2", "f3", "a1", "m1", "f1"]) await addLine(deps(), "f1", line(id, 5));
    const view = await founderView(deps(), "f1");
    expect(view.lines.map((l) => l.name)).toEqual(["Person a1", "Person f1", "Person f3", "Person m1", "Person m2"]);
    expect(view.lines.map((l) => l.held)).toEqual([0, 0, 0, 0, 3.5]);
    expect(view.lines.filter((l) => l.mine).map((l) => l.userId)).toEqual(["f1"]);
    expect(view.people.find((p) => p.id === "m2")!.holds).toEqual({ [TOKEN]: 3.5 });
    expect(view.people.find((p) => p.id === "m1")!.holds).toEqual({});
    const ballotId = await openVote();
    expect((await founderView(deps(), "f1")).shut).toEqual({ code: "open", ballotId });
    await closeVote(ballotId, "passed");
    expect((await founderView(deps(), "f1")).shut).toEqual({ code: "landing", ballotId });
    await carry(ballotId);
    expect((await founderView(deps(), "f1")).shut).toEqual({ code: "carried", ballotId });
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
