/**
 * THE SEALED BOOKS against a scratch schema and the real ledger.
 *
 *   1. Only a moon somebody closed is sealed, once, and every row from before its
 *      end is in exactly one seal, however late it reached the ledger.
 *   2. The file holds no member's id, no posting key and no salt that makes a code.
 *   3. A row changed, moved, deleted or added in the database afterwards is named.
 *   3b. The file never says which rows are one person's, and a row holds its day alone.
 *   4. A member checks their own lines against the ledger as it stands now, misses
 *      one that is kept back, and is handed nobody else's.
 *   5. Somebody who leaves takes their salts with them, and every seal still holds.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NO_SEAL_BEFORE, accountCode, checkChain, checkMine, readLine, type SealedFile } from "../shared/hyphaSeal";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import { MINT_FAUCET, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { loadModuleSettings, setModuleLifecycle } from "./lib/modules";
import { checkBooks, exportHyphaBooks, forgetHyphaBooksFor, myLines, sealFinishedMoons, sealLineForRecord, sealedFile, sealedMoonsOf, sealsToPublish } from "./lib/hypha/seal";
import { setVariable } from "./lib/variables";
import * as repo from "./repos/hyphaBooks";
import { usersRepo } from "./repos/users";
import { register } from "./routes/hyphaBooks";

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[hyphaBooks.db.test] TEST_DATABASE_URL not set. The sealed books are UNCHECKED here.");
}

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 0, 1);
const end = (moon: number) => new Date(START + moon * 30 * DAY);

describe.skipIf(!configured)("the sealed books", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  const sql = (q: string, v: unknown[] = []) => pool.query(q, v); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

  async function person(name: string): Promise<string> {
    const id = `bk-${++n}-${name}`;
    await sql("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [id, name, `${id}@example.test`, "h"]);
    return id;
  }
  /** One posting through the ledger, then dated on a day of a moon. */
  async function post(from: string, to: string, amount: number, moon: number, day = 3): Promise<string> {
    const key = `bk-key-${++n}:${to}`;
    const r = await postTransfer(pool, { from, to, tokenType: "beans", amount, source: "stay_comp", idempotencyKey: key });
    expect(r.ok, r.error).toBe(true);
    await sql("UPDATE token_ledger SET at = ? WHERE idempotency_key = ?", [new Date(end(moon - 1).getTime() + day * DAY), key]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const [[row]]: any = await sql("SELECT id FROM token_ledger WHERE idempotency_key = ?", [key]);
    return String(row.id);
  }
  const moon = (k: number, status: "closed" | "open" = "closed") =>
    sql("INSERT INTO gratitude_cycles (id, cycle_number, starts_at, ends_at, status, closed_at, clock) VALUES (?,?,?,?,?,?,'lunar') ON DUPLICATE KEY UPDATE status = VALUES(status)", [
      `lunar-${k}`, k, end(k - 1), end(k), status, status === "closed" ? end(k) : null,
    ]);
  const files = async (): Promise<SealedFile[]> => Promise.all((await repo.allSeals(pool)).map(async (s) => (await sealedFile(pool, s.id))!));

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
    await registerToken(pool, { slug: "beans", name: "Beans", kind: "credit", governance: "platform", transferable: true, decimals: 2 });
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    for (const t of ["hypha_seals", "hypha_seal_rows", "hypha_seal_codes", "gratitude_cycles", "token_ledger", "token_balances"]) await sql(`DELETE FROM ${t}`); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
  });

  it("seals a moon once somebody has closed it, oldest first, each naming the one before", async () => {
    const ana = await person("Ana");
    await post(MINT_FAUCET, memberAccount(ana), 500, 1);
    await post(MINT_FAUCET, memberAccount(ana), 700, 2);
    await post(MINT_FAUCET, memberAccount(ana), 900, 3);
    await moon(1, "open");
    await moon(2, "open");
    expect(await sealFinishedMoons(pool)).toEqual([]);

    await moon(1);
    await moon(2);
    expect(await sealFinishedMoons(pool)).toMatchObject([{ moon: "lunar-1", rows: 1, late: 0 }, { moon: "lunar-2", rows: 1, late: 0 }]);
    expect(await sealFinishedMoons(pool), "a second run").toEqual([]);
    const all = await files();
    expect(all[0].header).toContain(`previous: ${NO_SEAL_BEFORE}`);
    expect(all[1].header).toContain(`previous: ${all[0].seal}`);
    expect((await checkChain(all)).every((c) => c.ok)).toBe(true);
    expect(await checkBooks(pool)).toMatchObject({ ok: true, waiting: 0 });
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  });

  it("does not seal a moon that has not ended, whatever its row says", async () => {
    await moon(1);
    expect(await sealFinishedMoons(pool, new Date(end(1).getTime() - 1000))).toEqual([]);
  });

  it("seals an empty moon, so the chain has no gap", async () => {
    await moon(1);
    await moon(2);
    expect((await sealFinishedMoons(pool)).map((s) => s.rows)).toEqual([0, 0]);
    expect(await checkBooks(pool)).toMatchObject({ ok: true });
  });

  it("puts a row that arrived late in the next seal, with its own date, and seals nothing twice", async () => {
    const ana = await person("Ana");
    await post(MINT_FAUCET, memberAccount(ana), 500, 1);
    await moon(1);
    await sealFinishedMoons(pool);
    const late = await post(MINT_FAUCET, memberAccount(ana), 30, 1, 9);
    expect(await checkBooks(pool)).toMatchObject({ ok: true, waiting: 1 });
    await moon(2);
    expect(await sealFinishedMoons(pool)).toMatchObject([{ rows: 1, late: 1 }]);
    expect(readLine((await files())[1].rows[0][1])).toMatchObject({ day: new Date(end(0).getTime() + 9 * DAY).toISOString().slice(0, 10) });
    expect((await repo.frozenRows(pool, (await repo.allSeals(pool))[1].id)).map((r) => r.ledgerId)).toEqual([late]);
    // A moon closed out of order has its rows in a later seal, so it gets none of its own.
    await moon(3, "open");
    await moon(4);
    await sealFinishedMoons(pool);
    await moon(3);
    expect(await sealFinishedMoons(pool)).toEqual([]);
  });

  it("runs once when it is pressed four times at once", async () => {
    await post(MINT_FAUCET, memberAccount(await person("Ana")), 500, 1);
    await moon(1);
    const runs = await Promise.all([1, 2, 3, 4].map(() => sealFinishedMoons(pool)));
    expect(runs.flat()).toHaveLength(1);
    expect(await repo.allSeals(pool)).toHaveLength(1);
  });

  it("writes the village's accounts plainly, and a member as a code that is new on every row", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    await post(MINT_FAUCET, memberAccount(ana), 500, 1, 1);
    await post(memberAccount(ana), memberAccount(ben), 200, 1, 2);
    await post(memberAccount(ana), memberAccount(ben), 100, 2);
    await sql("INSERT INTO ledger_accounts (id, kind, label, faucet) VALUES ('sys:circle:secret-circle', 'system', 'c', 0)");
    await post(memberAccount(ben), "sys:circle:secret-circle", 50, 2, 4);
    await moon(1);
    await moon(2);
    await sealFinishedMoons(pool);
    const [one, two] = await files();
    const lines = [one, two].flatMap((f) => f.rows.map((r) => readLine(r[1])!));
    expect(lines[0].from).toBe("sys:mint");
    const codes = lines.flatMap((l) => [l.from, l.to]).filter((c) => !c.startsWith("sys:"));
    expect(codes, "seven sides that are not the village's own").toHaveLength(7);
    expect(new Set(codes).size, "no code twice, so no row leads to another").toBe(7);
    const out = JSON.stringify([one, two]);
    for (const never of [ana, ben, "mem:", "secret-circle", "bk-key", "@example.test", "led-", "stay_comp"]) expect(out, never).not.toContain(never);
    const [salts]: any = await sql("SELECT salt AS s FROM hypha_seal_codes UNION ALL SELECT key_salt FROM hypha_seal_rows UNION ALL SELECT row_salt FROM hypha_seal_rows");
    for (const { s } of salts) expect(out).not.toContain(s);
  });

  it("gives a reader who knows one payment that one row, and nothing else of the same person's", async () => {
    const ana = await person("Ana");
    await post(MINT_FAUCET, memberAccount(ana), 7, 1, 5);
    const noon = new Date(end(0).getTime() + 5 * DAY + 11 * 3600_000 + 654_000);
    await sql("UPDATE token_ledger SET at = ? WHERE to_account = ?", [noon, memberAccount(ana)]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    for (const [amount, day] of [[123_456, 5], [300, 6], [41, 5]]) await post(MINT_FAUCET, memberAccount(ana), amount, 1, day);
    await moon(1);
    await sealFinishedMoons(pool);
    const [file] = await files();
    const lines = file.rows.map((r) => readLine(r[1])!);
    const known = lines.filter((l) => l.amount === "7");
    expect(known).toHaveLength(1);
    expect(lines.filter((l) => l.to === known[0].to).map((l) => l.amount)).toEqual(["7"]);
    const said = JSON.stringify(file.rows);
    for (const hint of [noon.toISOString().slice(0, 16), String(noon.getTime()).slice(0, 8), "T11:"]) expect(said, hint).not.toContain(hint);
    expect(lines.map((l) => l.day)).toEqual([...lines.map((l) => l.day)].sort());
  });

  it("names a row that was changed, moved to somebody else, redated or deleted after it was sealed", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    const ids: string[] = [];
    for (let i = 1; i <= 6; i++) ids.push(await post(MINT_FAUCET, memberAccount(i % 2 ? ana : ben), 100 * i, 1, i));
    const extra: string[] = [];
    for (let i = 1; i <= 4; i++) extra.push(await post(MINT_FAUCET, memberAccount(ana), 7, 1, i));
    await moon(1);
    await sealFinishedMoons(pool);
    await sql("UPDATE token_ledger SET amount = 9999 WHERE id = ?", [ids[0]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET to_account = ? WHERE id = ?", [memberAccount(ana), ids[1]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET at = ? WHERE id = ?", [new Date(START), ids[2]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET idempotency_key = 'another' WHERE id = ?", [ids[3]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("DELETE FROM token_ledger WHERE id = ?", [ids[4]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    for (const [i, change] of ["description = 'For something else'", "source = 'admin_adjustment'", "at = DATE_ADD(at, INTERVAL 1 SECOND)", "source_ref = 'another'"].entries()) {
      await sql(`UPDATE token_ledger SET ${change} WHERE id = ?`, [extra[i]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    }
    const got = await checkBooks(pool);
    expect(got.ok).toBe(false);
    expect(got.moons[0].changed.sort()).toEqual([...ids.slice(0, 4), ...extra].sort());
    expect(got.moons[0].missing).toEqual([ids[4]]);
    expect(got.moons[0].file, "the sealed file itself is untouched").toEqual([]);
  });

  it("says so when the sealed file itself is changed in the database, or a seal is taken out of the middle", async () => {
    const ana = await person("Ana");
    for (const k of [1, 2, 3]) await post(MINT_FAUCET, memberAccount(ana), 100, k);
    for (const k of [1, 2, 3]) await moon(k);
    const made = await sealFinishedMoons(pool);
    await sql("UPDATE hypha_seal_rows SET line = REPLACE(line, '\"100\"', '\"900\"') WHERE seal_id = ?", [made[0].id]);
    expect((await checkBooks(pool)).moons[0]).toMatchObject({ file: ["root-differs"] });
    await sql("DELETE FROM hypha_seals WHERE id = ?", [made[1].id]);
    expect((await checkBooks(pool)).moons[1].file).toEqual(["chain-broken"]);
  });

  it("hands a member their own lines, which hold in their browser, and nobody else's", async () => {
    const [ana, ben, cat] = [await person("Ana"), await person("Ben"), await person("Cat")];
    const a1 = await post(MINT_FAUCET, memberAccount(ana), 500, 1, 1);
    const b1 = await post(MINT_FAUCET, memberAccount(ben), 800, 1, 2);
    const ab = await post(memberAccount(ana), memberAccount(ben), 200, 1, 3);
    const a2 = await post(MINT_FAUCET, memberAccount(ana), 50, 2);
    await moon(1);
    await moon(2);
    await sealFinishedMoons(pool);
    const mine = JSON.parse(JSON.stringify(await myLines(pool, ana)));
    const got = await checkMine(mine);
    expect(got).toMatchObject({ ok: true, lines: 3, missing: 0, count: { same: 3 } });
    expect(mine.moons.flatMap((m: any) => m.lines.map((l: any) => l.now.id)).sort()).toEqual([a1, a2, ab].sort());
    expect(got.rows.map((r) => [r.moon, r.amount, r.came])).toEqual([["lunar-2", "50", true], ["lunar-1", "500", true], ["lunar-1", "200", false]]);
    expect(JSON.stringify(mine)).not.toContain(b1);
    expect(JSON.stringify(mine)).not.toContain(ben);
    expect(JSON.stringify(mine), "a posting's key can hold somebody's id").not.toContain("bk-key");
    expect([await sealedMoonsOf(pool, ana), await sealedMoonsOf(pool, ben), await sealedMoonsOf(pool, cat)]).toEqual([2, 1, 0]);
    expect(await myLines(pool, cat)).toMatchObject({ moons: [], without: ["lunar-2", "lunar-1"] });
    expect(await myLines(pool, ben)).toMatchObject({ without: ["lunar-2"] });
    const copy = (await exportHyphaBooks(pool, ana)) as any[];
    expect(copy.map((c) => [c.moon, c.side, c.n, c.of])).toEqual([["lunar-2", "to", 1, 1], ["lunar-1", "to", 1, 2], ["lunar-1", "from", 2, 2]]);
    for (const c of copy) expect(readLine(c.line)![c.side as "from" | "to"]).toBe(await accountCode(c.salt, memberAccount(ana), c.n, c.of));
  });

  it("tells a member when the ledger behind their lines was changed, emptied or given to somebody else", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    const ids: string[] = [];
    for (let i = 1; i <= 6; i++) ids.push(await post(MINT_FAUCET, memberAccount(ana), 50_000 + i, 1, i));
    const sent = await post(memberAccount(ana), memberAccount(ben), 9, 1, 8);
    await moon(1);
    await sealFinishedMoons(pool);
    const look = async () => checkMine(JSON.parse(JSON.stringify(await myLines(pool, ana))));
    expect(await look()).toMatchObject({ ok: true, lines: 7 });
    await sql("UPDATE token_ledger SET amount = 1 WHERE id = ?", [ids[0]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("DELETE FROM token_ledger WHERE id = ?", [ids[1]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET to_account = ? WHERE id = ?", [memberAccount(ben), ids[2]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET description = 'For nothing' WHERE id = ?", [ids[3]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET source = 'admin_adjustment' WHERE id = ?", [ids[4]]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE token_ledger SET to_account = ? WHERE id = ?", [memberAccount(await person("Dov")), sent]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect(await look()).toMatchObject({ ok: false, missing: 0, count: { same: 1, changed: 5, gone: 1 } });
    // And when what says a line is theirs is taken away with it.
    await sql("DELETE FROM hypha_seal_codes WHERE account_id = ? AND line_no = 2", [memberAccount(ana)]);
    expect(await look()).toMatchObject({ ok: false, lines: 6, missing: 1 });
  });

  it("says which of a member's rows no seal holds, and where a seal stands outside the village", async () => {
    const ana = await person("Ana");
    for (const k of [1, 2, 3, 4]) await post(MINT_FAUCET, memberAccount(ana), 100, k);
    for (const k of [1, 2, 3]) await moon(k);
    const made = await sealFinishedMoons(pool);
    await post(MINT_FAUCET, memberAccount(ana), 30, 2, 9);
    await repo.setPublished(pool, made[1].id, "512");
    const mine = JSON.parse(JSON.stringify(await myLines(pool, ana)));
    expect(mine).toMatchObject({ older: 0, without: [], unsealed: { late: 1, since: 1 } });
    const on = { ref: "512", moon: "lunar-2", seal: made[1].seal };
    expect((await checkMine(mine)).seals).toEqual([{ moon: "lunar-3", onHypha: null }, { moon: "lunar-2", onHypha: on }, { moon: "lunar-1", onHypha: on }]);
  });

  it("keeps the seals and everybody's check good when a departure rewrites the words of a thank-you", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    const thanks = `gl-${n}`;
    await sql("INSERT INTO gratitude_log (id, from_id, from_name, to_id, to_name, amount, cycle_id) VALUES (?,?,?,?,?,?,?)", [thanks, ana, "Ana", ben, "Ben", 7, "lunar-1"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const row = await post(MINT_FAUCET, memberAccount(ben), 7, 1);
    await post(MINT_FAUCET, memberAccount(ben), 8, 1);
    await sql("UPDATE token_ledger SET source = 'gratitude_received', source_ref = ?, description = 'Gratitude from Ana' WHERE id = ?", [thanks, row]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await moon(1);
    await sealFinishedMoons(pool);
    await sql("UPDATE token_ledger SET description = 'Gratitude from a departed member' WHERE id = ?", [row]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await forgetHyphaBooksFor(pool, ana);
    expect(await checkBooks(pool)).toMatchObject({ ok: true });
    expect(await checkMine(await myLines(pool, ben))).toMatchObject({ ok: true, count: { same: 1, partly: 1 } });
  });

  it("lets somebody leave: their salts go, no byte of the file moves, and every seal and every other row still checks", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    await post(MINT_FAUCET, memberAccount(ana), 500, 1, 1);
    await post(MINT_FAUCET, memberAccount(ana), 5, 1, 2);
    const ab = await post(memberAccount(ana), memberAccount(ben), 200, 1, 3);
    await moon(1);
    await sealFinishedMoons(pool);
    const before = JSON.stringify(await files());

    // The sweep empties the account first (server/lib/erasure.ts).
    await sql("UPDATE users SET email = CONCAT(id, '@anonymized.invalid') WHERE id = ?", [ana]);
    await forgetHyphaBooksFor(pool, ana);
    await forgetHyphaBooksFor(pool, ana);
    expect(JSON.stringify(await files())).toBe(before);
    expect(await checkBooks(pool)).toMatchObject({ ok: true });
    expect(await sealedMoonsOf(pool, ana)).toBe(0);
    expect(await repo.sidesOfSeal(pool, (await repo.allSeals(pool))[0].id, memberAccount(ana))).toEqual([]);
    const [[left]]: any = await sql("SELECT COUNT(*) AS c FROM hypha_seal_rows WHERE key_salt IS NOT NULL");
    expect(Number(left.c), "every row here was part theirs").toBe(0);
    expect(await checkMine(await myLines(pool, ben)), "the person who stayed still checks their own").toMatchObject({ ok: true, lines: 1, count: { same: 1 } });

    // And a change to one of their rows is still caught, by the amount and by whose it says it is.
    await sql("UPDATE token_ledger SET from_account = ? WHERE id = ?", [memberAccount(ben), ab]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect((await checkBooks(pool)).moons[0].changed).toEqual([ab]);
    const dov = memberAccount(await person("Dov"));
    await sql("UPDATE token_ledger SET from_account = ? WHERE id = ?", [dov, ab]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    expect((await checkBooks(pool)).moons[0].changed).toEqual([ab]);
  });

  it("names a row handed to somebody who has no code in that moon", async () => {
    const ben = await person("Ben");
    const row = await post(MINT_FAUCET, memberAccount(ben), 500, 1);
    await moon(1);
    await sealFinishedMoons(pool);
    await sql("UPDATE token_ledger SET to_account = ? WHERE id = ?", [memberAccount(await person("Dov")), row]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await sql("UPDATE hypha_seal_rows SET key_salt = NULL");
    expect((await checkBooks(pool)).moons[0].changed).toEqual([row]);
  });

  it("keeps no salt for somebody who had already left when their moon was sealed", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    const hers = await post(MINT_FAUCET, memberAccount(ana), 500, 1, 1);
    const his = await post(MINT_FAUCET, memberAccount(ben), 500, 1, 2);
    await sql("UPDATE users SET email = CONCAT(id, '@anonymized.invalid') WHERE id = ?", [ana]);
    await moon(1);
    await sealFinishedMoons(pool);
    expect([await sealedMoonsOf(pool, ana), await sealedMoonsOf(pool, ben)]).toEqual([0, 1]);
    const [s] = await repo.allSeals(pool);
    const kept = new Map((await repo.frozenRows(pool, s.id)).map((r) => [r.ledgerId, r.keySalt !== null]));
    expect([kept.get(hers), kept.get(his)]).toEqual([false, true]);
    expect(await checkBooks(pool)).toMatchObject({ ok: true });
  });

  it("gives the line for Hypha until a steward says which agreement carries it", async () => {
    await moon(1);
    await moon(2);
    const made = await sealFinishedMoons(pool);
    expect(await sealLineForRecord(pool)).toBe(`Village books, lunar-2. Seal: ${made[1].seal}`);
    await repo.setPublished(pool, made[1].id, "512");
    expect(await sealLineForRecord(pool), "the newest one names every one before it").toBeNull();
    expect((await sealsToPublish(pool)).map((s) => s.moon)).toEqual(["lunar-1"]);
    await repo.setPublished(pool, made[1].id, null);
    expect(await sealLineForRecord(pool)).not.toBeNull();
  });

  it("opens each door to the right person, and refuses a link that could run something", async () => {
    const [ana, ben] = [await person("Ana"), await person("Ben")];
    await post(MINT_FAUCET, memberAccount(ana), 500, 1);
    await moon(1);
    const app = express();
    app.use(express.json());
    const recorded: string[] = [];
    const who = (req: express.Request) => String(req.headers["x-user"] ?? "");
    const gate = async (req: express.Request) => who(req) === "steward";
    register(app, {
      authedUser: async (req: any) => (who(req) ? { id: who(req) } : null),
      getPool: () => pool,
      guardCapability: async (req: any, res: any) => (await gate(req)) || (res.status(401).json({ error: "auth_required" }), false),
      isAdmin: gate,
      mayStillSee: async () => false,
      members: usersRepo(pool),
      notifyAdmins: async () => undefined,
      overLimit: async () => false,
      seasonState: () => ({ current: null, seasons: [], timezone: "UTC" }),
      origin: () => "",
      signalKey: () => "",
      recordSeal: async (s: { id: string }) => void recorded.push(s.id),
    } as any);
    const server = http.createServer(app);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const call = async (method: string, path: string, user: string, body?: unknown) => {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { // module-review-ok: the test's own server on loopback
        method, headers: { "Content-Type": "application/json", ...(user ? { "x-user": user } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    };
    try {
      for (const path of ["/api/admin/hypha/books", "/api/admin/hypha/books/check", "/api/admin/hypha/books/x/file", "/api/admin/hypha/signals"]) expect((await call("GET", path, ana)).status, path).toBe(401);
      for (const path of ["/api/admin/hypha/books/run", "/api/admin/hypha/books/x/published", "/api/admin/hypha/signals/x/again"]) expect((await call("POST", path, ana, {})).status, path).toBe(401);
      expect((await call("GET", "/api/hypha/books/me", "")).status).toBe(401);

      // Switched off, nothing is sealed by any door.
      expect(await call("POST", "/api/admin/hypha/books/run", "steward", {})).toMatchObject({ status: 409, body: { code: "hypha.sealOff" } });
      expect(await repo.allSeals(pool)).toEqual([]);

      await sealFinishedMoons(pool);
      const list = (await call("GET", "/api/admin/hypha/books", "steward")).body;
      const id = list.seals[0].id;
      const file = (await call("GET", `/api/admin/hypha/books/${id}/file`, "steward")).body;
      expect((await checkChain([file]))[0].ok).toBe(true);
      expect((await call("GET", "/api/admin/hypha/books/check", "steward")).body.ok).toBe(true);
      // With the module off a member still reads their own.
      expect((await call("GET", "/api/hypha/books/me", ana)).body).toEqual({ moons: 1 });
      expect(await checkMine((await call("GET", "/api/hypha/books/me/lines", ana)).body)).toMatchObject({ ok: true, lines: 1 });
      expect((await call("GET", "/api/hypha/books/me/lines", ben)).body).toEqual({ moons: [], without: ["lunar-1"], older: 0, unsealed: { late: 0, since: 0 }, tokens: {} });

      for (const ref of ["javascript:alert(1)", "http://app.hypha.earth/x", "0", "two words", `https://x.test/"onload=`, `https://x.test/${"a".repeat(400)}`]) {
        expect((await call("POST", `/api/admin/hypha/books/${id}/published`, "steward", { ref })).status, ref).toBe(400);
      }
      expect((await call("POST", `/api/admin/hypha/books/${id}/published`, "steward", { ref: "https://app.hypha.earth/en/dho/x/agreements/proposal/a-1" })).status).toBe(200);
      expect((await repo.sealById(pool, id))!.publishedRef).toMatch(/^https:/);
      expect((await call("POST", "/api/admin/hypha/books/none/published", "steward", { ref: "5" })).status).toBe(404);

      // Each new seal is offered to the decisions' own records, and the newest again until one is known to carry it.
      await setVariable(pool, "hypha.seal", "on");
      await loadModuleSettings(pool);
      expect(await setModuleLifecycle("hypha", "preview", null, { sharedPasswordPosture: () => false })).toMatchObject({ ok: true });
      expect((await call("POST", "/api/admin/hypha/books/run", "steward", {})).body).toEqual({ success: true, sealed: 0 });
      expect(recorded, "the only seal stands in an agreement already").toEqual([]);
      await post(MINT_FAUCET, memberAccount(ana), 5, 2);
      await moon(2);
      await moon(3);
      expect((await call("POST", "/api/admin/hypha/books/run", "steward", {})).body).toMatchObject({ sealed: 2 });
      const [, second, third] = (await repo.allSeals(pool)).map((x) => x.id);
      expect(recorded).toEqual([second, third]);
      await call("POST", "/api/admin/hypha/books/run", "steward", {});
      expect(recorded).toEqual([second, third, third]);
      await setVariable(pool, "hypha.seal", "off");
    } finally {
      await new Promise((done) => server.close(done));
    }
  });

  it("is off in a village that chose nothing", async () => {
    const { sealOn } = await import("./lib/hypha/seal");
    const { signalsOn } = await import("./lib/hypha/signals");
    expect([sealOn(), signalsOn()]).toEqual([false, false]);
    await setVariable(pool, "hypha.seal", "on");
    expect(sealOn()).toBe(true);
    await setVariable(pool, "hypha.seal", "off");
  });
});
