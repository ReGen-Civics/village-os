/**
 * THANKS FOR FIXES, ON A REAL SCHEMA (docs/FIX_DESK_SPEC.md section 7a; server/routes/fixThanks.ts, server/lib/fixThanks.ts).
 *
 * Over real HTTP against the Store's thanks routes and `GET /api/feedback/mine`, the migrations applied, the token
 * registry loaded, the Game started, the dials held in a map, a stand-in for the notification spine. Each of the ten
 * rules of the send has a case here, and the brief's controls name these cases.
 *
 *   1  who may press: a person holding token.mint; an agent's account, the connector, a stranger and a non-holder refused
 *   2  nothing about amount, size or token is taken from the body
 *   3  no token, an unknown, recognition-kind, example or Hypha token refuses the whole press in a sentence
 *   4  value moves only through the two doors, one posting per (report, person), under fix_thanks:<report>:<user>
 *   5  the mint's caps and co-sign line, by calling the hand-mint's own decision; never thanked by one's own press
 *   6  before the launch vote, the ledger's refusal in plain words
 *   7  paying twice is impossible: a second press, Send all after one, two at once, the row deleted, the selector switched
 *   8  a partial send leaves a true record, and says both halves
 *   9  Skip needs a sentence, moves nothing, and can be undone
 *  10  the reporter is told, and their own list shows what they were thanked
 *
 * And the named exception: the Game Builder's Gratitude counts in the moon's split, spends nobody's allowance, is
 * bounded by its own limit on the mint's clock, and every other door that refuses Gratitude still refuses it.
 */
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dials = new Map<string, string>();
vi.mock("./lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./lib/variables")>();
  return {
    ...real,
    boolVar: (key: string) => (dials.has(key) ? dials.get(key) === "true" : real.boolVar(key)),
    numberVar: (key: string) => (dials.has(key) ? Number(dials.get(key)) : real.numberVar(key)),
    stringVar: (key: string) => (dials.has(key) ? String(dials.get(key)) : real.stringVar(key)),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { register as registerThanks } from "./routes/fixThanks";
import { register as registerFeedback } from "./routes/feedback";
import { register as registerVoices } from "./routes/gratitudeVoices";
import { loadGratitude } from "./lib/profile";
import { snapshotCycle } from "./lib/health";
import { markLive } from "./repos/fixDesk";
import { balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, registerToken, RECOGNITION_FAUCET } from "./lib/ledger";
import { allowanceFor, HEARTS, villageId } from "./lib/economy";
import { recordGameStart } from "./lib/gameStart";
import { handMint } from "./lib/handMint";
import { approveMintRequest } from "./lib/mintRequests";
import { settleCycle } from "./lib/gratitude-cycles";
import { shareOf } from "./lib/cycleSettlement";
import { mintCycleStart } from "./lib/mintCap";
import { gratitudeLogRepo } from "./repos/gratitude";
import { setJudgeSize } from "./repos/fixThanks";
import { GRATITUDE_ONLY_SENT } from "../shared/workValue";
import { GAME_BUILDER, GAME_BUILDER_ID, thanksKey } from "../shared/fixThanks";

const configured = testDbConfigured();
if (!configured) console.warn("[fixThanks.db] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const COIN = "thanks-coin";
/** Each case's own report ids: the ledger keeps every posting, so a thanks key is never reused across cases. */
let T = 0;
const R = (id: string) => `${id}-t${T}`;

describe.skipIf(!configured)("thanks for fixes, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: ReturnType<express.Express["listen"]>;
  let base = "";
  const notices: any[] = [];
  /** Who holds token.mint in this suite: the gate stand-in reads it. */
  const holders = new Set<string>(["m-founder", "m-treasurer", "m-second"]);
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table

  const userOf = async (req: any) => {
    const m = /^Bearer member-([\w-]+)$/.exec(String(req.headers.authorization ?? ""));
    if (!m) return null;
    return (await q("SELECT `id`, `name`, `role` FROM `users` WHERE `id` = ?", [m[1]]))[0] ?? null;
  };
  const members = {
    byId: async (id: string) => {
      const r = (await q("SELECT * FROM `users` WHERE `id` = ?", [id]))[0];
      return r ? { ...r, isExample: Number(r.is_example) === 1 } : null;
    },
    update: async () => null,
  };

  function call(p: string, init: { method?: string; as?: string; json?: unknown; connector?: boolean } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.as) headers.authorization = `Bearer member-${init.as}`;
    if (init.connector) headers["x-village-connector"] = "1";
    if (init.json !== undefined) headers["content-type"] = "application/json";
    return fetch(`${base}${p}`, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined }); // module-review-ok: the suite's own in-process server on 127.0.0.1, never an outbound call
  }
  const send = (as: string, json: unknown) => call("/api/admin/fix-thanks/send", { method: "POST", as, json });
  const list = async (as = "m-founder") => (await call("/api/admin/fix-thanks", { as })).json();

  async function person(id: string, role = "member", agent = 0) {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_agent`) VALUES (?,?,?,'x',?,?)", [id, `Name ${id}`, `${id}@village.test`, role, agent]);
  }
  /** A report. A root is live and its reporter said fixed unless told otherwise. */
  async function report(id: string, by: string | null, o: { root?: string; status?: string; verdict?: string | null; brief?: string | null; size?: string | null; sizeBy?: string | null } = {}) {
    await q(
      "INSERT INTO `feedback_items` (`id`, `kind`, `title`, `detail`, `submitted_by`, `fingerprint`, `status`, `duplicate_of`, `reporter_verdict`, `work_brief`, `size`, `size_by`, `live_at`, `page_url`) " +
        "VALUES (?, 'bug', 'My own words about it', 'A reporter wrote this, never to be repeated in a thanks.', ?, ?, ?, ?, ?, ?, ?, ?, NOW(), 'https://village.example/wall')",
      [id, by, `fp-${id}`, o.root ? "new" : o.status ?? "done", o.root ?? null, o.verdict === undefined ? (o.root ? null : "fixed") : o.verdict, o.brief === undefined ? `Fix ${id}\nWhat is wrong.` : o.brief, o.size ?? null, o.sizeBy ?? null],
    );
  }
  const bal = (user: string, token = HEARTS) => balanceOf(pool, memberAccount(user), token);
  const postings = async (key: string) => q("SELECT `token_type`, `amount`, `source`, `from_account` FROM `token_ledger` WHERE `idempotency_key` = ?", [key]);

  beforeAll(async () => {
    process.env.FRONTEND_URL = "https://village.example";
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    for (const [id, role, agent] of [
      ["m-founder", "founder", 0], ["m-treasurer", "admin", 0], ["m-second", "admin", 0], ["m-admin", "admin", 0],
      ["m-ana", "member", 0], ["m-ben", "member", 0], ["m-cy", "member", 0], ["m-bot", "founder", 1],
    ] as const) await person(id, role, agent);
    await loadTokenRegistry(pool);
    await registerToken(pool, { slug: COIN, name: "Thanks Coin", kind: "credit", governance: "platform", transferable: false });
    await registerToken(pool, { slug: "honour", name: "Honour", kind: "recognition", governance: "platform", transferable: false });
    await registerToken(pool, { slug: "outside", name: "Outside", kind: "credit", governance: "hypha", transferable: false });
    await registerToken(pool, { slug: "sample", name: "Sample", kind: "credit", governance: "platform", transferable: false });
    await q("UPDATE `tokens` SET `is_example` = 1 WHERE `slug` = 'sample'");
    await loadTokenRegistry(pool);
    if (Number((await q("SELECT COUNT(*) AS n FROM `mint_rules` WHERE `enabled` = 1"))[0].n) === 0) {
      await q("INSERT INTO `mint_rules` (`id`, `village_id`, `trigger`, `token_slug`, `amount`, `ceiling`, `recipient`, `enabled`, `effective_from_cycle`) VALUES ('ft-rule', ?, 'quest.consented', 'credits', 1, 10, 'claimant', 1, 0)", [villageId()]);
    }
    await recordGameStart(pool, { ballotId: "b-launch", startedBy: "m-founder", note: "launched for the suite" });
    const app = express();
    app.use(express.json());
    const deps = {
      isAdmin: async (req: any) => {
        const u = await userOf(req);
        return !!u && ["admin", "founder"].includes(String(u.role));
      },
      authedUser: userOf,
      getPool: () => pool,
      notify: async (n: any) => {
        notices.push(n);
        return { inserted: true };
      },
      overLimit: async () => false,
      clientIp: () => "203.0.113.9",
      projectName: () => "Hollow Oak",
      uploadsDir: path.join(os.tmpdir(), "fix-thanks-uploads"),
      mayAct: async (req: any) => ({ ok: holders.has(String((await userOf(req))?.id)) }),
      guardCapability: async (req: any, res: any) => {
        const u = await userOf(req);
        if (u && holders.has(String(u.id))) return true;
        res.status(u ? 403 : 401).json({ error: u ? "This needs the power to mint tokens." : "auth_required" });
        return false;
      },
      members,
    };
    registerThanks(app, deps as never);
    registerFeedback(app, deps as never);
    registerVoices(app, { ...deps, gratitudeLog: () => gratitudeLogRepo(pool).all(), hidingFirstName: async () => new Set<string>() } as never);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    delete process.env.FRONTEND_URL;
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    T++;
    notices.length = 0;
    // Every posting earlier cases made moves to before this moon, so each case starts with this moon's limits unspent.
    await q("UPDATE `token_ledger` SET `at` = ? WHERE `id` IS NOT NULL", [new Date(mintCycleStart().getTime() - 120_000)]); // module-review-ok: fixture SQL that moves only the time of this suite's own postings on its S5 scratch schema, never a production table
    dials.clear();
    dials.set("feedback.thanks_token", "gratitude");
    dials.set("feedback.thanks_small", "1");
    dials.set("feedback.thanks_medium", "5");
    dials.set("feedback.thanks_large", "10");
    dials.set("feedback.thanks_gratitude_moon_cap", "200");
    dials.set("ledger.admin_mint_cycle_cap", "100000");
    dials.set("ledger.admin_mint_cosign_over", "0");
    await q("DELETE FROM `feedback_thanks` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
  });

  describe("what is owed", () => {
    it("lists a live, confirmed root and its repeats; a repeat is owed the small amount; nothing unconfirmed, unsigned or by an agent", async () => {
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "judge" });
      await report(R("r1b"), "m-ben", { root: R("r1") });
      await report(R("r1c"), "m-bot", { root: R("r1") });
      await report(R("r1d"), null, { root: R("r1") });
      await report(R("r2"), "m-cy", { verdict: null });
      await report(R("r3"), "m-cy", { status: "planned" });
      const v = await list();
      const owed = Object.fromEntries(v.accounts.map((a: any) => [a.userId, a.owed]));
      // The judge alone never makes a fix large (the review, 4 Dec 2026): its "large" counts as medium.
      expect(owed).toEqual({ "m-ana": 5, "m-ben": 1 });
      expect(v.waiting.map((w: any) => w.rootId)).toEqual([R("r2")]);
      expect(v.accounts.find((a: any) => a.userId === "m-ana").items[0]).toMatchObject({ title: `Fix ${R("r1")}`, role: "reported", size: "medium", sizeBy: "judge", state: "owed" });
    });

    it("a root nobody sized counts as small and says so; a person's size beats the judge, and the judge never writes over it", async () => {
      await report(R("r1"), "m-ana");
      let item = (await list()).accounts[0].items[0];
      expect([item.size, item.sizeBy, item.amount]).toEqual(["small", "none", 1]);
      expect((await call("/api/admin/fix-thanks/size", { method: "POST", as: "m-founder", json: { rootId: R("r1"), size: "medium" } })).status).toBe(200);
      expect(await setJudgeSize(pool, R("r1"), "large")).toBe(false);
      item = (await list()).accounts[0].items[0];
      expect([item.size, item.sizeBy, item.amount]).toEqual(["medium", "person", 5]);
    });

    it("a founder confirms a live root nobody answered about; it moves nothing; nobody else may", async () => {
      await report(R("r2"), "m-cy", { verdict: null });
      expect((await call("/api/admin/fix-thanks/confirm", { method: "POST", as: "m-admin", json: { rootId: R("r2") } })).status).toBe(403);
      expect((await call("/api/admin/fix-thanks/confirm", { method: "POST", as: "m-bot", json: { rootId: R("r2") } })).status).toBe(403);
      expect((await call("/api/admin/fix-thanks/confirm", { method: "POST", as: "m-founder", json: { rootId: R("r2") } })).status).toBe(200);
      const v = await list();
      expect(v.waiting).toEqual([]);
      expect(v.accounts[0].items[0].confirmedHow).toBe("founder");
      expect((await call("/api/admin/fix-thanks/confirm", { method: "POST", as: "m-founder", json: { rootId: R("r2") } })).status).toBe(409);
      expect(await postings(thanksKey(R("r2"), "m-cy"))).toEqual([]);
    });
  });

  describe("rule 1: who may press", () => {
    it("refuses a stranger, the connector, an agent's account and a person without the mint power, and moves nothing", async () => {
      await report(R("r1"), "m-ana");
      expect((await call("/api/admin/fix-thanks/send", { method: "POST", json: { userId: "m-ana" } })).status).toBe(401);
      expect((await call("/api/admin/fix-thanks/send", { method: "POST", as: "m-founder", connector: true, json: { userId: "m-ana" } })).status).toBe(403);
      const bot = await send("m-bot", { userId: "m-ana" });
      expect(bot.status).toBe(403);
      expect((await bot.json()).reason).toBe("agent_account");
      expect((await send("m-admin", { userId: "m-ana" })).status).toBe(403);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
      // The list tells a reader without the power who may send, and draws no press for them.
      const v = await list("m-admin");
      expect(v.maySend).toBe(false);
      expect(v.whoMaySend).toContain("token.mint");
    });
  });

  describe("rules 2, 4 and 10: the Game Builder's thanks in Gratitude", () => {
    it("moves Gratitude from the pool to the helper with the Game Builder's sentence, ignores what the body says, tells the helper, and shows on their own list", async () => {
      await report(R("r1"), "m-ana", { size: "medium", sizeBy: "person" });
      await report(R("r1b"), "m-ben", { root: R("r1") });
      const allowanceBefore = await allowanceFor(pool, "m-founder", 1);
      const before = await bal("m-ana");
      const res = await send("m-founder", { userId: "m-ana", amount: 999, size: "large", token: COIN, tokenSlug: COIN });
      expect(res.status).toBe(200);
      const a = await res.json();
      expect(a.sent).toBe(1);
      expect(await bal("m-ana")).toBe(before + 5);
      const posted = await postings(thanksKey(R("r1"), "m-ana"));
      expect(posted).toEqual([{ token_type: HEARTS, amount: 5, source: "gratitude_received", from_account: RECOGNITION_FAUCET }]);
      const [note] = await q("SELECT `from_id`, `from_name`, `to_id`, `amount`, `message` FROM `gratitude_log` WHERE `context_ref` = ?", [R("r1")]);
      expect(note).toMatchObject({ from_id: GAME_BUILDER_ID, from_name: GAME_BUILDER, to_id: "m-ana", amount: 5 });
      // The public record names nothing of the work (the review, 4 Dec 2026); the posting, which only the helper and
      // admins read, says what it was for.
      expect(note.message).toBe("Game Builder thanks you for helping improve the village.");
      expect(note.message).not.toContain("never to be repeated");
      const [desc] = await q("SELECT `description` FROM `token_ledger` WHERE `idempotency_key` = ?", [thanksKey(R("r1"), "m-ana")]);
      expect(desc.description).toBe(`Game Builder thanks you for your feedback: Fix ${R("r1")}.`);
      // Nobody's allowance was spent: the presser's is exactly what it was.
      expect((await allowanceFor(pool, "m-founder", 1)).remaining).toBe(allowanceBefore.remaining);
      expect(notices.map((n) => [n.userId, n.type, n.title])).toEqual([["m-ana", "feedback", `Game Builder thanks you for your feedback: Fix ${R("r1")}.`]]);
      // The repeat's reporter reads the "also reporting" words when they are sent.
      await send("m-founder", { userId: "m-ben" });
      const [also] = await q("SELECT `message` FROM `gratitude_log` WHERE `context_ref` = ?", [R("r1b")]);
      expect(also.message).toBe("Game Builder thanks you for helping improve the village.");
      // Rule 10: their own list says what they were thanked, and nothing else about it.
      const mine = await (await call("/api/feedback/mine", { as: "m-ana" })).json();
      expect(mine.items.find((i: any) => i.id === R("r1")).thanked).toEqual({ amount: 5, tokenName: "Gratitude" });
      expect((await checkLedgerInvariants(pool)).ok).toBe(true);
    });

    it("counts as gratitude received in the moon's split, and the Game Builder is never a sender or a share", async () => {
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person" });
      await send("m-founder", { userId: "m-ana" });
      const entries = await gratitudeLogRepo(pool).all();
      const cycleId = entries.find((e) => e.fromId === GAME_BUILDER_ID)!.cycleId;
      // The Sybil roll holds people only; m-ben stands for a member who received nothing.
      const split = settleCycle(entries, cycleId, new Set(["m-founder", "m-ben"]));
      const ana = split.find((s) => s.userId === "m-ana")!;
      expect(ana.receivedEligible).toBeGreaterThanOrEqual(10);
      expect(ana.distinctSenders).toBe(0);
      expect(split.some((s) => s.userId === GAME_BUILDER_ID)).toBe(false);
      const total = split.reduce((n, s) => n + s.receivedEligible, 0);
      expect(shareOf(ana.receivedEligible, total, 100)).toBeGreaterThan(0);
    });

    it("the moon's limit leaves the rest owed in plain words, sending what fits oldest first; 0 means none", async () => {
      dials.set("feedback.thanks_gratitude_moon_cap", "0");
      await report(R("r1"), "m-ana", { size: "medium", sizeBy: "person" });
      let a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.sent).toBe(0);
      expect(a.items[0].outcome).toBe("still_owed");
      expect(a.items[0].said).toContain("while its limit for a moon is 0");
      dials.set("feedback.thanks_gratitude_moon_cap", "6");
      await report(R("r2"), "m-ana", { size: "medium", sizeBy: "person" });
      a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect([a.sent, a.stillOwed]).toEqual([1, 1]);
      expect(a.items.find((i: any) => i.outcome === "still_owed").said).toContain("has 1 Gratitude left to give this moon and this would take 5");
      expect((await list()).accounts[0].owed).toBe(5);
    });

    it("the limit counts on the mint's own clock: a thanks given before this moon began no longer counts", async () => {
      dials.set("feedback.thanks_gratitude_moon_cap", "5");
      await report(R("r1"), "m-ana", { size: "medium", sizeBy: "person" });
      await report(R("r2"), "m-ana", { size: "medium", sizeBy: "person" });
      let a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect([a.sent, a.stillOwed]).toEqual([1, 1]);
      await q("UPDATE `token_ledger` SET `at` = ? WHERE `idempotency_key` LIKE 'fix\\_thanks:%'", [new Date(mintCycleStart().getTime() - 60_000)]); // module-review-ok: fixture SQL that moves only the time of this suite's own postings on its S5 scratch schema, never a production table
      a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.sent).toBe(1);
    });
  });

  describe("rule 3: the token", () => {
    it.each([
      ["", "No token is chosen"],
      ["nothing-here", "no token called"],
      ["honour", "recognition token"],
      ["sample", "example token"],
      ["outside", "issued on Hypha"],
    ])("refuses the whole press for %j, in a sentence that says what to do", async (token, words) => {
      await report(R("r1"), "m-ana");
      dials.set("feedback.thanks_token", token);
      const res = await send("m-founder", { userId: "m-ana" });
      expect(res.status).toBe(409);
      const said = (await res.json()).error;
      expect(said).toContain(words);
      expect(said).toContain("Choose which token thanks are paid in, in the Store's settings, then send again.");
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
    });
  });

  describe("rules 4 and 5: a minted token goes through the hand-mint's own decision", () => {
    it("mints fix_thanks from sys:mint under the thanks key, within the cap, and says the cap in plain words when it is full", async () => {
      dials.set("feedback.thanks_token", COIN);
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person" });
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.sent).toBe(1);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([{ token_type: COIN, amount: 10, source: "fix_thanks", from_account: "sys:mint" }]);
      dials.set("ledger.admin_mint_cycle_cap", "12");
      await report(R("r2"), "m-ana", { size: "large", sizeBy: "person" });
      const b = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(b.items[0].outcome).toBe("still_owed");
      expect(b.items[0].said).toContain("reached its limit for minting Thanks Coin this moon");
      expect(await postings(thanksKey(R("r2"), "m-ana"))).toEqual([]);
    });

    it("over the co-sign line waits for a second holder, through the existing approval, and posts once under the thanks key", async () => {
      dials.set("feedback.thanks_token", COIN);
      dials.set("ledger.admin_mint_cosign_over", "3");
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person" });
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.pending).toBe(1);
      const requestId = a.items[0].requestId;
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
      // A second press finds it waiting and raises nothing new.
      await send("m-founder", { userId: "m-ana", reportIds: [R("r1")] });
      expect((await q("SELECT COUNT(*) AS n FROM `admin_mint_requests` WHERE `ledger_key` = ?", [thanksKey(R("r1"), "m-ana")]))[0].n).toBe(1);
      // The asker cannot sign it; a second holder can.
      const deps = { pool, members, notify: async () => ({}) };
      expect((await approveMintRequest(deps as never, { requestId, decidedBy: "m-founder", signer: "m-founder" })).ok).toBe(false);
      expect((await approveMintRequest(deps as never, { requestId, decidedBy: "m-second", signer: "m-second" })).ok).toBe(true);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([{ token_type: COIN, amount: 10, source: "fix_thanks", from_account: "sys:mint" }]);
      const v = await list();
      expect(v.accounts[0].items[0].state).toBe("sent");
      expect(notices.some((n) => n.userId === "m-ana" && n.dedupeKey === `fix-thanks:${R("r1")}:m-ana`)).toBe(true);
    });

    it("nobody is thanked by their own press: a presser's own reports stay owed for another holder", async () => {
      await report(R("r1"), "m-treasurer");
      const a = await (await send("m-treasurer", { userId: "m-treasurer" })).json();
      expect(a.items[0].outcome).toBe("still_owed");
      expect(a.items[0].said).toContain("Nobody sends thanks to themselves");
      expect(await postings(thanksKey(R("r1"), "m-treasurer"))).toEqual([]);
      expect((await (await send("m-founder", { userId: "m-treasurer" })).json()).sent).toBe(1);
    });
  });

  describe("rule 6: before the launch vote", () => {
    it("refuses in the ledger's own plain words and moves nothing", async () => {
      await report(R("r1"), "m-ana");
      const [row] = await q("SELECT `value` FROM `app_config` WHERE `config_key` = 'game-start'");
      await q("DELETE FROM `app_config` WHERE `config_key` = 'game-start'");
      try {
        const res = await send("m-founder", { userId: "m-ana" });
        expect(res.status).toBe(409);
        expect((await res.json()).error).toContain("has not started its Game yet");
        expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
      } finally {
        await q("INSERT INTO `app_config` (`config_key`, `value`) VALUES ('game-start', ?)", [typeof row.value === "string" ? row.value : JSON.stringify(row.value)]);
      }
    });
  });

  describe("rule 7: paying twice is impossible", () => {
    it("a second press and a Send all after a piecemeal send move nothing more", async () => {
      await report(R("r1"), "m-ana");
      await report(R("r2"), "m-ana");
      expect((await (await send("m-founder", { userId: "m-ana", reportIds: [R("r1")] })).json()).sent).toBe(1);
      const after = await bal("m-ana");
      const all = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(all.sent).toBe(1);
      expect(await bal("m-ana")).toBe(after + 1);
      const again = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(again.sent).toBe(0);
      expect(again.summary).toBe("Nothing was owed to this person, so nothing was sent.");
      expect(await bal("m-ana")).toBe(after + 1);
    });

    it("two presses at once send once", async () => {
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person" });
      const before = await bal("m-ana");
      const both = await Promise.all([send("m-founder", { userId: "m-ana" }), send("m-second", { userId: "m-ana" })]);
      const answers = await Promise.all(both.map((r) => r.json()));
      expect(answers.reduce((n, a) => n + a.sent, 0)).toBe(1);
      expect(await bal("m-ana")).toBe(before + 10);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toHaveLength(1);
    });

    it("deleting the row and pressing again moves nothing, and records what had moved", async () => {
      await report(R("r1"), "m-ana", { size: "medium", sizeBy: "person" });
      await send("m-founder", { userId: "m-ana" });
      const after = await bal("m-ana");
      await q("DELETE FROM `feedback_thanks` WHERE `feedback_id` = ?", [R("r1")]);
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.items[0].outcome).toBe("already_sent");
      expect(await bal("m-ana")).toBe(after);
      expect((await q("SELECT `status`, `amount`, `token_slug` FROM `feedback_thanks` WHERE `feedback_id` = ?", [R("r1")]))[0]).toEqual({ status: "sent", amount: 5, token_slug: HEARTS });
    });

    it("switching the selector between presses never pays an item already paid the other way", async () => {
      await report(R("r1"), "m-ana", { size: "medium", sizeBy: "person" });
      await send("m-founder", { userId: "m-ana" });
      await q("DELETE FROM `feedback_thanks` WHERE `feedback_id` = ?", [R("r1")]);
      dials.set("feedback.thanks_token", COIN);
      const coinBefore = await bal("m-ana", COIN);
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect(a.items[0].outcome).toBe("already_sent");
      expect(await bal("m-ana", COIN)).toBe(coinBefore);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toHaveLength(1);
    });
  });

  describe("rules 8 and 9: a true record, and Skip", () => {
    it("Skip needs a sentence, moves nothing, is no longer owed, and Un-skip owes it again", async () => {
      await report(R("r1"), "m-ana");
      const skip = (why: string) => call("/api/admin/fix-thanks/skip", { method: "POST", as: "m-founder", json: { reportId: R("r1"), userId: "m-ana", why } });
      expect((await skip("  ")).status).toBe(400);
      expect((await skip("They asked not to be thanked.")).status).toBe(200);
      let v = await list();
      expect([v.accounts[0].owed, v.accounts[0].items[0].state, v.accounts[0].items[0].note]).toEqual([0, "skipped", "They asked not to be thanked."]);
      expect((await (await send("m-founder", { userId: "m-ana" })).json()).sent).toBe(0);
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
      expect((await call("/api/admin/fix-thanks/unskip", { method: "POST", as: "m-founder", json: { reportId: R("r1"), userId: "m-ana" } })).status).toBe(200);
      v = await list();
      expect(v.accounts[0].owed).toBe(1);
    });

    it("a send that stopped part way is shown, and checking it against the ledger settles it", async () => {
      await report(R("r1"), "m-ana");
      await q("INSERT INTO `feedback_thanks` (`id`, `feedback_id`, `user_id`, `root_id`, `role`, `size`, `amount`, `token_slug`, `status`, `by_user_id`) VALUES (?, ?, 'm-ana', ?, 'reported', 'small', 1, 'gratitude', 'sending', 'm-founder')", [`fth-${R("r1")}`, R("r1"), R("r1")]);
      await q("UPDATE `feedback_thanks` SET `at` = NOW() - INTERVAL 10 MINUTE WHERE `feedback_id` = ?", [R("r1")]);
      expect((await list()).accounts[0].items[0].state).toBe("sending");
      const r = await call("/api/admin/fix-thanks/resolve", { method: "POST", as: "m-founder", json: { reportId: R("r1"), userId: "m-ana" } });
      expect(await r.json()).toEqual({ success: true, now: "owed" });
      expect((await list()).accounts[0].items[0].state).toBe("owed");
    });
  });

  describe("the exception is narrow: every other door still refuses Gratitude", () => {
    it("the hand-mint refuses it, and so does a waiting grant's approval", async () => {
      const out = await handMint({ pool, members } as never, { slug: HEARTS, toUserId: "m-ana", amount: 1, reason: "try", contribution: "other", actingId: "m-founder" });
      expect([out.status, out.body.error]).toEqual([400, GRATITUDE_ONLY_SENT]);
      await q("INSERT INTO `admin_mint_requests` (`id`, `token_slug`, `to_user_id`, `amount`, `reason`, `requested_by`, `status`, `contribution_kind`) VALUES ('amr-grat', ?, 'm-ana', 1, 'try', 'm-founder', 'pending', 'other')", [HEARTS]);
      const approved = await approveMintRequest({ pool, members, notify: async () => ({}) } as never, { requestId: "amr-grat", decidedBy: "m-second", signer: "m-second" });
      expect(approved.ok).toBe(false);
      expect((approved as any).body.error).toBe(GRATITUDE_ONLY_SENT);
      // And a waiting grant that names a posting no door writes is refused, so the new columns open nothing.
      await q("INSERT INTO `admin_mint_requests` (`id`, `token_slug`, `to_user_id`, `amount`, `reason`, `requested_by`, `status`, `contribution_kind`, `ledger_source`, `ledger_key`) VALUES ('amr-odd', ?, 'm-ana', 1, 'try', 'm-founder', 'pending', 'other', 'reversal', 'reversal:local:x')", [COIN]);
      const odd = await approveMintRequest({ pool, members, notify: async () => ({}) } as never, { requestId: "amr-odd", decidedBy: "m-second", signer: "m-second" });
      expect(odd.ok).toBe(false);
      expect((await q("SELECT `status` FROM `admin_mint_requests` WHERE `id` = 'amr-odd'"))[0].status).toBe("pending");
    });
  });
  describe("the review of 4 Dec 2026", () => {
    it("finding 1: the co-sign line binds the Gratitude door too; above it the item stays owed, nothing posted, no claim left", async () => {
      dials.set("ledger.admin_mint_cosign_over", "3");
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person" });
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      expect([a.sent, a.items[0].outcome]).toEqual([0, "still_owed"]);
      expect(a.items[0].said).toContain("more than one person may send alone (3)");
      expect(a.items[0].said).toContain("lower");
      expect(await postings(thanksKey(R("r1"), "m-ana"))).toEqual([]);
      expect(await q("SELECT `id` FROM `feedback_thanks` WHERE `feedback_id` = ?", [R("r1")])).toEqual([]);
      // At or under the line it goes.
      dials.set("ledger.admin_mint_cosign_over", "10");
      expect((await (await send("m-founder", { userId: "m-ana" })).json()).sent).toBe(1);
    });

    it("finding 2: nobody gives the second signature on a thanks that pays them", async () => {
      dials.set("feedback.thanks_token", COIN);
      dials.set("ledger.admin_mint_cosign_over", "3");
      await report(R("r1"), "m-second", { size: "large", sizeBy: "person" });
      const a = await (await send("m-founder", { userId: "m-second" })).json();
      const requestId = a.items[0].requestId;
      const deps = { pool, members, notify: async () => ({}) };
      const own = await approveMintRequest(deps as never, { requestId, decidedBy: "m-second", signer: "m-second" });
      expect(own.ok).toBe(false);
      expect((own as any).body.error).toContain("This thanks pays you, so someone else signs it.");
      expect(await postings(thanksKey(R("r1"), "m-second"))).toEqual([]);
      expect((await approveMintRequest(deps as never, { requestId, decidedBy: "m-treasurer", signer: "m-treasurer" })).ok).toBe(true);
    });

    it("finding 3: the public wall and the hero, signed out, carry no part of the work order's title", async () => {
      await report(R("r1"), "m-ana", { brief: `Zebra crossing ${R("r1")} broken\nDetails.` });
      expect((await (await send("m-founder", { userId: "m-ana" })).json()).sent).toBe(1);
      const wall = await (await call("/api/game/gratitude/wall")).text();
      const voices = await (await call("/api/game/gratitude/voices")).text();
      expect(wall).toContain("Game Builder thanks you for helping improve the village.");
      // A stranger reads first names only, and the Game Builder is no person with a first name: it reads whole.
      const row = (JSON.parse(wall) as any[]).find((e) => e.message === "Game Builder thanks you for helping improve the village.");
      expect(row.from.name).toBe("Game Builder");
      for (const body of [wall, voices]) {
        expect(body).not.toContain("Zebra");
        expect(body).not.toContain(R("r1"));
      }
    });

    it("finding 3: a grant waiting for a second signer can be put to the whole village, so its reason names nothing of the work", async () => {
      dials.set("feedback.thanks_token", COIN);
      dials.set("ledger.admin_mint_cosign_over", "3");
      await report(R("r1"), "m-ana", { size: "large", sizeBy: "person", brief: `Zebra crossing ${R("r1")} broken
Details.` });
      const a = await (await send("m-founder", { userId: "m-ana" })).json();
      const [row] = await q("SELECT `reason` FROM `admin_mint_requests` WHERE `id` = ?", [a.items[0].requestId]);
      expect(row.reason).toBe("Thanks for helping improve the village's app.");
      // The helper's own notice, which only they read, still says what it was for once it is sent.
      await approveMintRequest({ pool, members, notify: async () => ({}) } as never, { requestId: a.items[0].requestId, decidedBy: "m-treasurer", signer: "m-treasurer" });
      await list();
      expect(notices.find((n) => n.userId === "m-ana")?.title).toContain("Zebra crossing");
    });

    it("finding 4: the Game Builder is never a distinct giver, in the split with or without the roll, the profile or the snapshot; its amount still counts", async () => {
      await report(R("r1"), "m-cy", { size: "large", sizeBy: "person" });
      await send("m-founder", { userId: "m-cy" });
      const entries = await gratitudeLogRepo(pool).all();
      const cycleId = entries.find((e) => e.fromId === GAME_BUILDER_ID && e.toId === "m-cy")!.cycleId;
      const open = settleCycle(entries, cycleId).find((s) => s.userId === "m-cy")!;
      expect(open.distinctSenders).toBe(0);
      expect(open.receivedEligible).toBeGreaterThanOrEqual(10);
      const g = await loadGratitude(pool, villageId(), "m-cy", new Date(0));
      expect(g.receivedThisSeason).toBe(0);
      const n = 900000 + T;
      await snapshotCycle(pool, { id: cycleId, cycleNumber: n, startsAt: new Date(0).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString() }, new Set());
      const [snap] = await q("SELECT `meta` FROM `health_snapshots` WHERE `cycle_number` = ? AND `metric_key` = 'gratitude_senders_distinct'", [n]);
      const meta = typeof snap.meta === "string" ? JSON.parse(snap.meta) : snap.meta;
      const people = (await q("SELECT DISTINCT `from_id` FROM `gratitude_log` WHERE `cycle_id` = ? AND `from_id` <> ?", [cycleId, GAME_BUILDER_ID])).length;
      expect(meta.rawSenders).toBe(people);
    });

    it("finding 5: sizing is a mint-power holder's press, never by someone who reported that fix", async () => {
      await report(R("r1"), "m-ana");
      await report(R("r1b"), "m-second", { root: R("r1") });
      const size = (as: string) => call("/api/admin/fix-thanks/size", { method: "POST", as, json: { rootId: R("r1"), size: "large" } });
      expect((await size("m-admin")).status).toBe(403);
      expect((await size("m-bot")).status).toBe(403);
      const mine = await size("m-second");
      expect(mine.status).toBe(409);
      expect((await mine.json()).error).toContain("you reported this fix");
      expect((await size("m-founder")).status).toBe(200);
      const item = (await list()).accounts.find((a: any) => a.userId === "m-ana").items[0];
      expect([item.size, item.sizeBy]).toEqual(["large", "person"]);
    });

    it("finding 7: a fix that comes back and goes live again must be confirmed again; who was thanked stays thanked", async () => {
      await report(R("r1"), "m-ana", { verdict: null });
      await report(R("r1b"), "m-ben", { root: R("r1") });
      await call("/api/admin/fix-thanks/confirm", { method: "POST", as: "m-founder", json: { rootId: R("r1") } });
      await send("m-founder", { userId: "m-ana" });
      await q("UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'reopened', `reopen_count` = 1 WHERE `id` = ?", [R("r1")]);
      expect(await markLive(pool, R("r1"))).toBe(true);
      const [root] = await q("SELECT `confirmed_at`, `confirmed_by` FROM `feedback_items` WHERE `id` = ?", [R("r1")]);
      expect(root).toEqual({ confirmed_at: null, confirmed_by: null });
      const v = await list();
      expect(v.waiting.map((w: any) => w.rootId)).toContain(R("r1"));
      expect(v.accounts.find((a: any) => a.userId === "m-ben")).toBeUndefined();
      expect((await q("SELECT `status` FROM `feedback_thanks` WHERE `feedback_id` = ?", [R("r1")]))[0].status).toBe("sent");
    });

    it("finding 8: Check it never lets go of a send younger than five minutes", async () => {
      await report(R("r1"), "m-ana");
      await q("INSERT INTO `feedback_thanks` (`id`, `feedback_id`, `user_id`, `root_id`, `role`, `size`, `amount`, `token_slug`, `status`, `by_user_id`) VALUES (?, ?, 'm-ana', ?, 'reported', 'small', 1, 'gratitude', 'sending', 'm-founder')", [`fth-y-${R("r1")}`, R("r1"), R("r1")]);
      const young = await call("/api/admin/fix-thanks/resolve", { method: "POST", as: "m-founder", json: { reportId: R("r1"), userId: "m-ana" } });
      expect(young.status).toBe(409);
      expect((await young.json()).error).toContain("in progress");
      expect((await list()).accounts[0].items[0].state).toBe("sending");
      await q("UPDATE `feedback_thanks` SET `at` = NOW() - INTERVAL 6 MINUTE WHERE `feedback_id` = ?", [R("r1")]);
      expect(await (await call("/api/admin/fix-thanks/resolve", { method: "POST", as: "m-founder", json: { reportId: R("r1"), userId: "m-ana" } })).json()).toEqual({ success: true, now: "owed" });
    });
  });
});
