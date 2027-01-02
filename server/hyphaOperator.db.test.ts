/**
 * AUTOMATIC DELIVERY against a scratch schema and a small chain that counts
 * transactions the way a real one does.
 *
 * What it is held to:
 *   1. Nothing is signed unless the setting, the token, the contract, the key,
 *      the stewards' own limits and a typed sentence all say so.
 *   2. One move has one transaction number, through every crash, silence, lost
 *      transaction, undone block and second server.
 *   3. A move comes back only once it is proved it was never made.
 *   4. One token's trouble never stops another's deliveries.
 *   5. Where the chain knows more than the books, nothing is signed.
 *   6. What the contract made is matched by the move's own number, and anything
 *      else it made stops the token.
 */
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { parseTransaction, decodeFunctionData, keccak256, recoverTransactionAddress } from "viem";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { alwaysAPerson } from "../shared/agentAdmin";
import { HYPHA_BRIDGE_ACCOUNT, unitsToWei } from "../shared/hyphaBridge";
import { NO_REVIEW_WORDS } from "../shared/hyphaOperator";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import { MINT_FAUCET, balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { writeDial } from "./lib/dialWrite";
import { allowMoves, cancelMove, linkToken, linkWallet, makeList, requestMove } from "./lib/hypha/bridge";
import type { BridgeChain, ChainTransfer, MoveMint } from "./lib/hypha/bridgePort";
import { releaseToken, runBridge, verifyToken } from "./lib/hypha/bridgeVerify";
import { myBridge } from "./lib/hypha/bridgeViews";
import { addContract, adminDelivery, armToken, deliverOnce, disarmToken, keyChangeRefusal, newOperatorKey, operatorKeyWriteRefusal, type OperatorCtx } from "./lib/hypha/operator";
import { BRIDGE_ABI } from "./lib/hypha/operatorAbi";
import type { BridgeLimits, OperatorChain } from "./lib/hypha/operatorPort";
import { loadModuleSettings } from "./lib/modules";
import { loadSecrets, putSecret, secretValue } from "./lib/secrets";
import { setVariable } from "./lib/variables";
import * as bridgeRepo from "./repos/hyphaBridge";
import * as repo from "./repos/hyphaOperator";
import { register } from "./routes/hyphaOperator";

const ZERO = "0x" + "0".repeat(40);
const CHAIN = 84531;
const SPACE = "7";
const GWEI = BigInt("1000000000");
const ONE = BigInt(1);
const hex = (n: number, width = 40) => "0x" + n.toString(16).padStart(width, "0");

interface Tx { raw: string; hash: string; from: string; nonce: number; maxFee: bigint; to: string; data: `0x${string}` }

/** What two tokens on one chain have in common: its blocks, and the transactions no block has yet. */
interface Line { head: number; final: number; pool: Tx[]; blocks: Array<{ at: number; from: string; nonce: number }>; tokens: FakeBase[] }

/** One chain: a token, the village's contract, one line of transactions for each key, blocks that settle when told to. */
class FakeBase implements BridgeChain, OperatorChain {
  get head() { return this.line.head; }
  set head(v) { this.line.head = v; }
  get final() { return this.line.final; }
  set final(v) { this.line.final = v; }
  get pool() { return this.line.pool; }
  set pool(v) { this.line.pool = v; }
  get blocks() { return this.line.blocks; }
  set blocks(v) { this.line.blocks = v; }
  silent = false;
  mute = new Set<string>();
  /** What the node says to a transaction handed to it. `lose` takes it and forgets it. */
  node: "ok" | "lose" | "dead" | "refuse" = "ok";
  handed: string[] = [];
  /** Wallets the token will make nothing for. */
  shut = new Set<string>();
  log: ChainTransfer[] = [];
  made: Array<MoveMint & { block: number }> = [];
  minter = true;
  ours = true;
  deployed = true;
  money = BigInt("1000000000000000000");
  fee = GWEI;
  lim: BridgeLimits;
  private n = 0;
  constructor(readonly contract: string, readonly treasury: string, readonly bridge: string, operator: string, readonly line: Line = { head: 1_000, final: 1_000, pool: [], blocks: [], tokens: [] }) {
    line.tokens.push(this);
    this.lim = { token: contract, operator, paused: false, cap: BigInt("1000000000000000000000"), left: BigInt(0), periodSeconds: 86_400, threshold: 2, stewards: [hex(1), hex(2), hex(3)] };
    this.lim.left = this.lim.cap;
  }
  private say<T>(what: string, v: T): T | null { return this.silent || this.mute.has(what) ? null : v; }
  private heldAt(h: string, b: number): bigint { return this.log.filter((t) => t.block <= b).reduce((s, t) => s + (t.to === h ? t.wei : BigInt(0)) - (t.from === h ? t.wei : BigInt(0)), BigInt(0)); }
  async chainId() { return this.say("chainId", CHAIN); }
  async finalizedBlock() { return this.say("finalizedBlock", this.final); }
  async latestBlock() { return this.say("latestBlock", this.head); }
  async tokenFacts() { return this.say("tokenFacts", { name: "T", symbol: "T", decimals: 18, totalSupply: BigInt(0), transferable: true, autoMinting: false, regular: true, credit: false, selling: false, executor: this.treasury, spaceId: SPACE }); }
  async spaceExecutor() { return this.say("spaceExecutor", this.treasury); }
  async supply(_c: string, b: number) { return this.say("supply", -this.heldAt(ZERO, b)); }
  async balance(_c: string, h: string, b: number) { return this.say("balance", this.heldAt(h, b)); }
  async transfers(_c: string, a: number, b: number) { return this.say("transfers", this.log.filter((t) => t.block >= a && t.block <= b)); }
  async moveMints(c: string, a: number, b: number) { return this.say("moveMints", c === this.bridge ? this.made.filter((t) => t.block >= a && t.block <= b) : []); }
  async proposalsSince() { return this.say("proposalsSince", []); }
  async proposal() { return null; }

  async codeIsOurs() { return this.say("codeIsOurs", this.ours); }
  async deployIsOurs() { return this.say("deployIsOurs", this.deployed); }
  async limits() { return this.say("limits", { ...this.lim }); }
  async mayMint() { return this.say("mayMint", this.minter); }
  async moveDone(_c: string, no: number, at: number) { return this.say("moveDone", this.made.some((m) => m.moveNo === BigInt(no) && m.block <= at)); }
  async madeSince(c: string, from: number) { return this.say("madeSince", c === this.bridge ? this.made.filter((m) => m.block >= from).map((m) => m.moveNo) : []); }
  async sentCount(who: string, at?: number) { return this.say("sentCount", this.blocks.filter((b) => b.from === who && b.at <= (at ?? this.head)).length); }
  async gasMoney() { return this.say("gasMoney", this.money); }
  async fees() { return this.say("fees", { maxFee: this.fee, tip: ONE }); }
  private refusal(from: string, no: bigint, wei: bigint, to: string): string | null {
    if (from !== this.lim.operator) return "NotOperator";
    if (this.lim.paused) return "IsPaused";
    if (this.made.some((m) => m.moveNo === no)) return "MoveAlreadyMade";
    if (wei > this.lim.left) return "OverCap";
    return this.shut.has(to) ? "blacklisted" : this.minter ? null : "!executor";
  }
  async tryMove(m: { from: string; moveNo: number; to: string; wei: bigint }) {
    const why = this.refusal(m.from, BigInt(m.moveNo), m.wei, m.to);
    return this.say("tryMove", why ? { ok: false as const, why } : { ok: true as const, gas: BigInt(160_000) });
  }
  async send(raw: string) {
    this.handed.push(raw);
    if (this.node === "dead" || this.silent) return null;
    if (this.node === "refuse") return { taken: false, answer: "replacement transaction underpriced" };
    const hash = keccak256(raw as `0x${string}`);
    if (this.node === "lose") return { taken: true, answer: "taken" };
    if (this.pool.some((t) => t.hash === hash)) return { taken: true, answer: "already there" };
    const t = parseTransaction(raw as `0x02${string}`);
    const from = (await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` })).toLowerCase();
    if (t.chainId !== CHAIN) return { taken: false, answer: "invalid chain id" };
    if (Number(t.nonce ?? 0) < this.blocks.filter((b) => b.from === from).length) return { taken: false, answer: "nonce too low" };
    if (t.gas! * t.maxFeePerGas! > this.money) return { taken: false, answer: "insufficient funds for gas * price + value" };
    this.pool.push({ raw, hash, from, nonce: Number(t.nonce ?? 0), maxFee: t.maxFeePerGas!, to: t.to!.toLowerCase(), data: t.data! });
    if (this.auto) this.mine();
    return { taken: true, answer: "taken" };
  }
  /** A block the moment something is handed over. */
  auto = true;
  /** One block: for each key in turn, the best paid transaction with the next number. */
  mine() {
    this.head += 1;
    for (;;) {
      const next = this.pool.filter((t) => t.nonce === this.blocks.filter((b) => b.from === t.from).length).sort((a, b) => (b.maxFee > a.maxFee ? 1 : -1))[0];
      if (!next) return;
      this.pool = this.pool.filter((t) => !(t.from === next.from && t.nonce === next.nonce));
      this.blocks.push({ at: this.head, from: next.from, nonce: next.nonce });
      const on = this.line.tokens.find((x) => x.bridge === next.to);
      if (!on) continue;
      const [no, to, wei] = decodeFunctionData({ abi: BRIDGE_ABI, data: next.data }).args as [bigint, string, bigint];
      if (!on.refusal(next.from, no, wei, to.toLowerCase())) on.make(no, to.toLowerCase(), wei, next.hash);
    }
  }
  make(no: bigint, to: string, wei: bigint, hash = "0x" + "b".repeat(32) + hex(++this.n, 32).slice(2)) {
    this.lim.left -= wei;
    this.log.push({ from: ZERO, to, wei, txHash: hash, logIndex: ++this.n, block: this.head });
    this.made.push({ moveNo: no, to, wei, txHash: hash, logIndex: ++this.n, block: this.head });
  }
  /** Somebody used the key for something that is not ours. */
  spend(from: string) { this.head += 1; this.blocks.push({ at: this.head, from, nonce: this.blocks.filter((b) => b.from === from).length }); }
  mint(to: string, wei: bigint) { this.head += 1; this.log.push({ from: ZERO, to, wei, txHash: hex(++this.n, 64), logIndex: ++this.n, block: this.head }); }
  settle() { this.head += 1; this.final = this.head; }
  /** The newest block never happened. */
  undo() {
    const gone = this.blocks.filter((b) => b.at === this.head);
    this.blocks = this.blocks.filter((b) => b.at < this.head);
    this.log = this.log.filter((t) => t.block < this.head);
    this.made = this.made.filter((t) => t.block < this.head);
    this.head -= 1;
    return gone.length;
  }
}

/** Two tokens seen through one endpoint: a question that names the second's contract goes to the second. */
const both = (a: FakeBase, b: FakeBase): OperatorChain & BridgeChain =>
  new Proxy(a, {
    get: (_t, k) => (...args: any[]) => {
      const named = [...args, ...Object.values(args[0] ?? {})];
      const at: any = named.includes(b.bridge) || named.includes(b.contract) ? b : a;
      return at[k](...args);
    },
  }) as unknown as OperatorChain & BridgeChain;

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[hyphaOperator.db.test] TEST_DATABASE_URL not set. Automatic delivery is UNCHECKED here.");
}
const DEC = 2;
const wei = (units: number) => unitsToWei(units, DEC);

describe.skipIf(!configured)("automatic delivery to Hypha", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;

  async function world(people: string[], opts: { arm?: boolean; beside?: { chain: FakeBase; state: { key: string }; operator: string } } = {}) {
    const k = ++n;
    const slug = `ha-${k}`;
    // Beside another token: the same key and the same blocks.
    const made = opts.beside ? { key: opts.beside.state.key, address: opts.beside.operator } : await newOperatorKey();
    const chain = new FakeBase(hex(0xc0000 + k), hex(0xe0000 + k), hex(0xb0000 + k), made.address, opts.beside?.chain.line);
    const state = { key: made.key };
    const ctx: OperatorCtx = { pool, chain, operator: chain, moduleOn: true, key: () => state.key, patienceMs: 0 };
    await registerToken(pool, { slug, name: `Coin ${k}`, kind: "credit", governance: "platform", transferable: true, decimals: DEC });
    expect(await linkToken(ctx, { slug, contract: chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: true });
    expect(await allowMoves(ctx, { slug, canMove: true })).toMatchObject({ ok: true });
    const ids: Record<string, string> = {};
    const at: Record<string, string> = {};
    for (const [i, p] of people.entries()) {
      ids[p] = `ho${k}-${p}`;
      at[p] = hex(0xa1000000 + k * 1000 + i);
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [ids[p], p, `${ids[p]}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(ids[p]), tokenType: slug, amount: 100_000, source: "stay_comp", idempotencyKey: `fund:${ids[p]}` })).toMatchObject({ ok: true });
      expect(await linkWallet(ctx, { userId: ids[p], address: at[p], confirmAddress: at[p], by: "s" })).toMatchObject({ ok: true });
    }
    const add = (over: object = {}) => addContract(ctx, { slug, contract: chain.bridge, deployTx: hex(k, 64), by: "s", ...over });
    const arm = (words: unknown = NO_REVIEW_WORDS) => armToken(ctx, { slug, words, by: "s" });
    if (opts.arm !== false) {
      expect(await add()).toMatchObject({ ok: true });
      expect(await arm()).toMatchObject({ ok: true });
    }
    let presses = 0;
    const w = {
      slug, chain, ctx, state, ids, at, add, arm, operator: made.address,
      move: async (p: string, units: number) => {
        const r = await requestMove(ctx, { userId: ids[p], slug, units, nonce: `press-${k}-${++presses}-xx` });
        if (!r.ok) throw new Error(r.error);
        return r.move;
      },
      run: () => deliverOnce(ctx),
      tick: () => verifyToken(ctx, slug),
      of: async (id: string) => (await bridgeRepo.moveById(pool, id))!,
      sends: async () => (await repo.recentSends(pool, 100)).filter((s) => s.slug === slug).reverse(),
      here: (p: string) => balanceOf(pool, memberAccount(ids[p]), slug),
      out: () => balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, slug),
      link: async () => (await bridgeRepo.linkRow(pool, slug))!,
      older: (seconds: number) => pool.query("UPDATE hypha_operator_tries t JOIN hypha_operator_sends s ON s.id = t.send_id SET t.signed_at = t.signed_at - INTERVAL ? SECOND WHERE s.token_slug = ?", [seconds, slug]), // module-review-ok: fixture SQL against the S5 scratch schema
      onHypha: (p: string) => chain.balance("", at[p], chain.head),
    };
    return w;
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
    await setVariable(pool, "hypha.space_id", SPACE);
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.delivery", "automatic");
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  afterEach(async () => {
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.bridge_paused", "false");
    await setVariable(pool, "hypha.delivery", "automatic");
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
    // Whatever the case did: one transaction number for one move, and no number twice.
    const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) n, COUNT(DISTINCT move_id) m, COUNT(DISTINCT operator_address, nonce) x FROM hypha_operator_sends"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect([rows[0].m, rows[0].x]).toEqual([rows[0].n, rows[0].n]);
    // Later cases start with nothing left over.
    await pool.query("UPDATE hypha_operator_contracts SET state = 'retired'"); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("UPDATE hypha_operator_sends SET state = 'failed' WHERE state IN ('open','mined')"); // module-review-ok: fixture SQL against the S5 scratch schema
  });

  // ── Off, until everything says so ──────────────────────────────────────────

  it("does nothing while the setting says people, however ready everything is", async () => {
    await setVariable(pool, "hypha.delivery", "people");
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    expect(await w.run()).toEqual({ made: 0, trouble: [] });
    expect([(await w.of(m.id)).state, w.chain.handed.length]).toEqual(["held", 0]);
  });

  it("refuses the setting itself until a token is ready, whoever sets it, and always lets it go back", async () => {
    const deps = {
      mayAct: async () => ({ ok: true, source: "admin" }), overrideRefusal: () => null, authedUser: async () => null, adminActor: () => null, getPool: () => pool,
      recordMechanicsChange: async () => undefined, addActivity: async () => undefined, checkVoiceSecret: () => ({ ok: true }),
    } as never;
    await setVariable(pool, "hypha.delivery", "people");
    expect(await writeDial(deps, {} as never, "hypha.delivery", "automatic")).toMatchObject({ status: 409, body: { code: "hypha.nothingArmed" } });
    const w = await world([], { arm: false });
    await w.add();
    expect(await writeDial(deps, {} as never, "hypha.delivery", " automatic")).toMatchObject({ status: 409 });
    await w.arm();
    expect(await writeDial(deps, {} as never, "hypha.delivery", "automatic")).toMatchObject({ status: 200 });
    await disarmToken(w.ctx, { slug: w.slug, by: "s" });
    expect(await writeDial(deps, {} as never, "hypha.delivery", "people")).toMatchObject({ status: 200 });
  });

  it("takes only our contract, deployed from our bytes, for this token and this key", async () => {
    const w = await world([], { arm: false });
    const no = async (over: object, code: string, status = 409) => expect(await w.add(over)).toMatchObject({ ok: false, status, code });
    await no({ contract: "0x12" }, "hypha.contractShape", 400);
    await no({ deployTx: "0x12" }, "hypha.deployShape", 400);
    w.chain.ours = false; await no({}, "hypha.contractNotOurs"); w.chain.ours = true;
    // The right code with something else written by its constructor: a steward nobody lists.
    w.chain.deployed = false; await no({}, "hypha.contractNotOurs"); w.chain.deployed = true;
    w.chain.lim.token = hex(5); await no({}, "hypha.contractOtherToken"); w.chain.lim.token = w.chain.contract;
    w.chain.lim.operator = hex(6); await no({}, "hypha.contractOtherKey"); w.chain.lim.operator = w.operator;
    for (const quiet of ["chainId", "codeIsOurs", "deployIsOurs", "limits"]) { w.chain.mute = new Set([quiet]); await no({}, "hypha.chainSilent", 503); }
    w.chain.mute.clear();
    w.state.key = ""; await no({}, "hypha.noKey"); w.state.key = "0x" + "0".repeat(64); await no({}, "hypha.noKey");
    expect(await repo.contractsOf(pool, w.slug)).toEqual([]);
  });

  it("switches a token on only with the typed words and every check true at that moment", async () => {
    const w = await world([], { arm: false });
    expect(await w.arm()).toMatchObject({ ok: false, code: "hypha.noBridgeContract" });
    await w.add();
    for (const words of ["", "yes", "no review", null]) expect(await w.arm(words)).toMatchObject({ ok: false, status: 400, code: "hypha.typeNoReview" });
    const c = w.chain;
    const breaks: Array<[() => void, () => void]> = [
      [() => { c.ours = false; }, () => { c.ours = true; }],
      [() => { c.minter = false; }, () => { c.minter = true; }],
      [() => { c.lim.cap = BigInt(0); }, () => { c.lim.cap = BigInt("1000000000000000000000"); }],
      [() => { c.lim.paused = true; }, () => { c.lim.paused = false; }],
      [() => { c.lim.operator = hex(9); }, () => { c.lim.operator = w.operator; }],
    ];
    for (const [spoil, mend] of breaks) { spoil(); expect(await w.arm()).toMatchObject({ ok: false, status: 409, code: "hypha.checksFail" }); mend(); }
    c.mute = new Set(["mayMint"]); expect(await w.arm()).toMatchObject({ ok: false, status: 503 }); c.mute.clear();
    expect(await repo.anyArmed(pool)).toBe(false);
    expect(await w.arm("  No  Outside Review ")).toMatchObject({ ok: true });
    expect(await repo.anyArmed(pool)).toBe(true);
  });

  it("asks again before every run: a right taken away, a pause or another operator stops it with nothing signed", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    for (const [spoil, mend] of [
      [() => { w.chain.minter = false; }, () => { w.chain.minter = true; }],
      [() => { w.chain.lim.paused = true; }, () => { w.chain.lim.paused = false; }],
      [() => { w.chain.lim.operator = hex(9); }, () => { w.chain.lim.operator = w.operator; }],
    ]) {
      spoil();
      expect(await w.run()).toEqual({ made: 0, trouble: [{ slug: w.slug, why: "checks" }] });
      mend();
    }
    expect([(await w.of(m.id)).state, w.chain.handed.length]).toEqual(["held", 0]);
  });

  it("signs nothing new while the bridge is paused, in shadow, off, the module is off, the token is stopped or the reading is behind", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    const quiet = async (ctx = w.ctx) => { await deliverOnce(ctx); expect(w.chain.handed.length).toBe(0); };
    await setVariable(pool, "hypha.bridge_paused", "true"); await quiet(); await setVariable(pool, "hypha.bridge_paused", "false");
    for (const mode of ["shadow", "off"]) { await setVariable(pool, "hypha.bridge_mode", mode); await quiet(); }
    await setVariable(pool, "hypha.bridge_mode", "live");
    await quiet({ ...w.ctx, moduleOn: false });
    await pool.query("UPDATE hypha_links SET state = 'quarantined' WHERE token_slug = ?", [w.slug]); await quiet(); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("UPDATE hypha_links SET state = 'linked' WHERE token_slug = ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    w.chain.final = w.chain.head = 5_000; await quiet();
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "behind" }]);
    await w.tick();
    expect((await w.run()).made).toBe(1);
  });

  // ── The way through ────────────────────────────────────────────────────────

  it("makes waiting moves one after another, and each is matched by its own number", async () => {
    const w = await world(["ana", "ben", "cai"]);
    const moves = [await w.move("ana", 500), await w.move("ben", 500), await w.move("cai", 700)];
    expect(await w.run()).toEqual({ made: 3, trouble: [] });
    expect((await w.sends()).map((s) => [s.moveNo, s.nonce, s.state])).toEqual(moves.map((m, i) => [m.moveNo, i, "mined"]));
    // In a block and not settled: here it is still on its way, and nobody can cancel it or list it.
    expect((await w.of(moves[0].id)).state).toBe("listed");
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: moves[0].id })).toMatchObject({ ok: false });
    expect(await makeList(w.ctx, { slug: w.slug, by: "s" })).toMatchObject({ ok: false, code: "hypha.nothingWaiting" });
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 3 });
    expect(await w.run()).toEqual({ made: 0, trouble: [] });
    expect((await w.sends()).map((s) => s.state)).toEqual(["done", "done", "done"]);
    for (const m of moves) expect((await w.of(m.id)).state).toBe("confirmed");
    expect([await w.here("ana"), await w.out(), await w.onHypha("ana")]).toEqual([99_500, 1_700, wei(500)]);
  });

  it("never writes the key anywhere, shows only its address, and forgets the signed bytes once settled", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    await w.run(); w.chain.settle(); await w.tick(); await w.run();
    const view = JSON.stringify(await adminDelivery(w.ctx));
    const bare = w.state.key.slice(2);
    expect(view).toContain(w.operator);
    expect(view).not.toContain(bare);
    expect(view).not.toContain("0x02");
    for (const t of ["sends", "tries", "contracts", "lanes"]) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>(`SELECT * FROM hypha_operator_${t}`); // module-review-ok: fixture SQL against the S5 scratch schema
      expect(JSON.stringify(rows)).not.toContain(bare);
    }
    expect((await repo.triesOf(pool, (await w.sends())[0].id)).map((t) => t.raw)).toEqual([""]);
  });

  it("lets a small move pass one that the cap cannot hold, and says so", async () => {
    const w = await world(["ana", "ben"]);
    w.chain.lim.left = wei(1_000);
    const big = await w.move("ana", 50_000);
    const small = await w.move("ben", 900);
    expect(await w.run()).toEqual({ made: 1, trouble: [{ slug: w.slug, why: "refused" }] });
    expect([(await w.of(big.id)).state, (await w.of(small.id)).state]).toEqual(["held", "listed"]);
    // The big one can still go on a list and be voted on.
    expect(await makeList(w.ctx, { slug: w.slug, by: "s" })).toMatchObject({ ok: true });
  });

  it("signs nothing it cannot pay for, and nothing above its own ceiling on fees", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    w.chain.money = BigInt(1_000);
    // 208,000 gas at 1 gwei: the admins are told how much is missing.
    expect(await w.run()).toEqual({ made: 0, trouble: [{ slug: w.slug, why: "gas", need: "0.000208" }] });
    expect(await adminDelivery(w.ctx)).toMatchObject({ gasLow: true, gasNeeded: "0.00021" });
    w.chain.money = BigInt("1000000000000000000");
    w.chain.fee = BigInt(11) * GWEI;
    expect(await w.run()).toEqual({ made: 0, trouble: [{ slug: w.slug, why: "gas" }] });
    expect(w.chain.handed).toEqual([]);
  });

  // ── Crashes, silence and lost transactions ─────────────────────────────────

  it("knows what may be out there when the server stops between signing and sending", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    const dying = { ...w.ctx, operator: new Proxy(w.chain, { get: (t, k) => (k === "send" ? async () => { throw new Error("the process stopped here"); } : (t as any)[k]?.bind?.(t) ?? (t as any)[k]) }) } as OperatorCtx;
    await expect(deliverOnce(dying)).rejects.toThrow("the process stopped here");
    expect((await w.of(m.id)).state).toBe("listed");
    const [send] = await w.sends();
    const [signed] = await repo.triesOf(pool, send.id);
    expect(signed.raw).toMatch(/^0x02/);
    await w.run();
    expect(w.chain.handed).toEqual([signed.raw]);
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ arrived: 1 });
    expect(await w.sends()).toHaveLength(1);
    expect(await w.onHypha("ana")).toBe(wei(500));
  });

  it("writes neither the move nor the number when it stops before the commit", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    const dying = new Proxy(pool, {
      get(target, key) {
        if (key !== "getConnection") return (target as any)[key]?.bind?.(target) ?? (target as any)[key];
        return async () => {
          const conn = await pool.getConnection();
          return new Proxy(conn, { get: (c, k) => (k === "commit" ? async () => { throw new Error("the process stopped here"); } : typeof (c as any)[k] === "function" ? (c as any)[k].bind(c) : (c as any)[k]) });
        };
      },
    }) as mysql.Pool;
    await expect(deliverOnce({ ...w.ctx, pool: dying })).rejects.toThrow("the process stopped here");
    expect([(await w.of(m.id)).state, (await w.sends()).length, w.chain.handed.length]).toEqual(["held", 0, 0]);
    expect((await w.run()).made).toBe(1);
  });

  it("changes nothing while the chain is silent, at any question", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    for (const quiet of ["chainId", "finalizedBlock", "codeIsOurs", "limits", "mayMint", "tryMove", "fees", "sentCount", "gasMoney"]) {
      w.chain.mute = new Set([quiet]);
      expect(await w.run(), quiet).toEqual({ made: 0, trouble: [] });
      expect((await w.of(m.id)).state).toBe("held");
    }
    w.chain.mute.clear();
    w.chain.auto = false;
    await w.run();
    w.chain.pool = []; // it vanished, and the key's number was then used for something else
    w.chain.spend(w.operator); w.chain.settle();
    for (const quiet of ["sentCount", "moveDone", "chainId", "finalizedBlock"]) {
      w.chain.mute = new Set([quiet]);
      await w.run();
      expect((await w.of(m.id)).state, `${quiet}: no answer is not a no`).toBe("listed");
    }
  });

  it("sends a lost transaction again, then pays more for the same number, and one lands", async () => {
    const w = await world(["ana", "ben"]);
    const m = await w.move("ana", 500);
    await w.move("ben", 300);
    w.chain.auto = false;
    w.chain.node = "lose";
    expect((await w.run()).made).toBe(1); // the second waits: the first one's number is not used yet
    await w.run();
    expect(new Set(w.chain.handed).size).toBe(1);
    await w.older(200);
    await w.run();
    expect((await w.sends())[0].tries, "the chain asks for no more than was offered, so nothing more is offered").toBe(1);
    w.chain.node = "ok";
    w.chain.fee = GWEI + ONE;
    await w.run();
    const tries = await repo.triesOf(pool, (await w.sends())[0].id);
    expect(tries).toHaveLength(2);
    expect(tries[1].maxFee >= (tries[0].maxFee * BigInt(5)) / BigInt(4)).toBe(true);
    const both = tries.map((t) => parseTransaction(t.raw as `0x02${string}`));
    expect(new Set(both.map((t) => t.nonce)).size).toBe(1);
    expect(new Set(both.map((t) => t.data)).size).toBe(1);
    await w.chain.send(tries[0].raw); // the lost one turns up after all
    w.chain.mine(); w.chain.settle();
    expect(w.chain.made).toHaveLength(1);
    await w.tick();
    w.chain.auto = true;
    expect((await w.run()).made).toBe(1);
    expect((await w.of(m.id)).state).toBe("confirmed");
    expect((await w.sends()).map((s) => s.nonce)).toEqual([0, 1]);
  });

  it("does not raise past its ceiling, or with another key, and tells somebody when it is stuck", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    await w.older(2_000);
    const mine = w.state.key;
    w.state.key = (await newOperatorKey()).key;
    expect((await w.run()).trouble).toContainEqual({ slug: w.slug, why: "stuck" });
    expect((await w.sends())[0].tries).toBe(1);
    w.state.key = mine;
    w.chain.fee = BigInt(50) * GWEI;
    await w.run();
    expect((await w.sends())[0].tries).toBe(1);
    w.chain.fee = GWEI;
    for (let i = 0; i < 20; i++) { w.chain.fee = (w.chain.fee * BigInt(6)) / BigInt(5); await w.run(); await w.older(2_000); }
    const tries = await repo.triesOf(pool, (await w.sends())[0].id);
    expect(tries.length).toBeGreaterThan(5);
    expect(tries.every((t) => t.maxFee <= BigInt(10) * GWEI)).toBe(true);
  });

  it("gives a move back only when its number was settled without it, and never to the contract a second time", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.auto = false;
    await w.run();
    w.chain.pool = [];
    w.chain.spend(w.operator);
    await w.run();
    expect((await w.of(m.id)).state, "used, and not settled").toBe("listed");
    w.chain.settle();
    expect((await w.run()).trouble).toContainEqual({ slug: w.slug, why: "failed" });
    expect((await w.of(m.id)).state).toBe("held");
    expect((await w.sends())[0]).toMatchObject({ state: "failed", reason: "not-made" });
    w.chain.auto = true;
    expect((await w.run()).made).toBe(0);
    expect(w.chain.made).toEqual([]);
    // The member may have it back, or it goes on a list.
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: m.id })).toMatchObject({ ok: true });
    expect([await w.here("ana"), await w.out()]).toEqual([100_000, 0]);
  });

  it("gives back a move the contract refused after all: a steward paused it in between", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.auto = false;
    await w.run();
    w.chain.lim.paused = true;
    w.chain.mine(); w.chain.settle();
    await w.run();
    expect([(await w.of(m.id)).state, w.chain.made.length]).toEqual(["held", 0]);
  });

  it("sends it again when the block that held it is undone, under the same number", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    await w.run();
    expect((await w.sends())[0].state).toBe("mined");
    expect(w.chain.undo()).toBe(1);
    w.chain.auto = false;
    await w.run();
    expect((await w.sends())[0].state).toBe("open");
    w.chain.mine(); w.chain.settle();
    expect(await w.tick()).toMatchObject({ arrived: 1 });
    expect([(await w.of(m.id)).state, new Set(w.chain.handed).size]).toEqual(["confirmed", 1]);
  });

  it("follows what was signed to its end with the setting, the module and the bridge off", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    await setVariable(pool, "hypha.delivery", "people");
    await setVariable(pool, "hypha.bridge_mode", "off");
    w.chain.node = "ok";
    const off = { ...w.ctx, moduleOn: false };
    await deliverOnce(off);
    w.chain.settle();
    await w.tick();
    await deliverOnce(off);
    expect([(await w.of(m.id)).state, (await w.sends())[0].state]).toEqual(["confirmed", "done"]);
  });

  it("makes nothing of a stopped token that was signed before, and gives its number to an empty transaction", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    w.chain.mint(hex(0xdead), wei(1)); w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    const before = w.chain.handed.length;
    for (let i = 0; i < 2; i++) { w.chain.fee *= BigInt(2); await w.older(2_000); await w.run(); }
    const [first] = await repo.triesOf(pool, (await w.sends())[0].id);
    for (const raw of w.chain.handed.slice(before)) {
      const t = parseTransaction(raw as `0x02${string}`);
      expect([t.to?.toLowerCase(), t.nonce ?? 0, t.data ?? "0x", t.value ?? BigInt(0)]).toEqual([w.operator, 0, "0x", BigInt(0)]);
      expect(t.maxFeePerGas! >= (first.maxFee * BigInt(5)) / BigInt(4)).toBe(true);
    }
    // Started again in the meantime: the number stays given away, and the move is for a list.
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "looked" })).toMatchObject({ ok: false });
    w.chain.node = "ok";
    await w.run(); w.chain.settle(); await w.run();
    expect([w.chain.made.length, (await w.of(m.id)).state, (await w.sends())[0].state]).toEqual([0, "held", "failed"]);
  });

  it("keeps delivering one token when another is stopped with a signed move in no block", async () => {
    const a = await world(["ana"]);
    const b = await world(["ben"], { beside: a });
    const ctx = { ...a.ctx, operator: both(a.chain, b.chain) };
    const lost = await a.move("ana", 500);
    a.chain.node = "lose";
    await deliverOnce(ctx);
    a.chain.mint(hex(0xdead), wei(1)); a.chain.settle();
    expect(await a.tick()).toMatchObject({ result: "stopped" });
    const fine = await b.move("ben", 300);
    // No money for even an empty one: the token that waits behind it is named too, with what is missing.
    a.chain.node = "ok";
    a.chain.money = BigInt(1);
    const need = { why: "gas", need: "0.000027" };
    expect((await deliverOnce(ctx)).trouble).toEqual([{ slug: a.slug, ...need }, { slug: b.slug, ...need }]);
    a.chain.money = BigInt("1000000000000000000");
    await deliverOnce(ctx);
    expect((await deliverOnce(ctx)).made).toBe(1);
    expect([(await b.of(fine.id)).state, (await a.of(lost.id)).state]).toEqual(["listed", "listed"]);
    a.chain.settle();
    expect(await b.tick()).toMatchObject({ result: "read", arrived: 1 });
    expect((await deliverOnce(ctx)).trouble).toEqual([{ slug: a.slug, why: "failed" }]);
    expect([(await a.of(lost.id)).state, a.chain.made.length, b.chain.made.length]).toEqual(["held", 0, 1]);
  });

  it("pays no more because an endpoint was down, and sends an earlier signature when the key cannot pay for the newest", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.node = "dead";
    for (let i = 0; i < 10; i++) { await w.run(); await w.older(300); }
    expect((await w.sends())[0].tries).toBe(1);
    // The chain asks for more than the key holds: nothing is signed, the amount is named, and the first is still sent.
    w.chain.auto = false;
    w.chain.node = "ok";
    w.chain.fee = GWEI * BigInt(2);
    w.chain.money = BigInt("250000000000000");
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "gas", need: "0.000416" }]);
    expect([(await w.sends())[0].tries, w.chain.pool.length]).toEqual([1, 1]);
    // It could pay, and then it could not: the newest is refused and the one before it goes.
    w.chain.pool = [];
    w.chain.money = BigInt("1000000000000000000");
    w.chain.node = "lose";
    await w.run();
    expect((await w.sends())[0].tries).toBe(2);
    w.chain.money = BigInt("250000000000000");
    w.chain.node = "ok";
    await w.run();
    expect(w.chain.pool.map((t) => t.maxFee)).toEqual([GWEI]);
    w.chain.mine(); w.chain.settle();
    expect(await w.tick()).toMatchObject({ arrived: 1 });
    expect((await w.of(m.id)).state).toBe("confirmed");
  });

  it("goes past any number of moves the contract will not take, and asks about those again last", async () => {
    const people = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const w = await world([...people, "ben", "cai"]);
    w.chain.lim.left = wei(1_000);
    for (const p of people) { await w.move(p, 5_000); }
    const small = await w.move("ben", 900);
    expect(await w.run()).toEqual({ made: 1, trouble: [{ slug: w.slug, why: "refused" }] });
    expect((await w.of(small.id)).state).toBe("listed");
    // Refused by the token itself, which only asking shows. Whoever was never refused is ahead of them from then on.
    w.chain.lim.left = wei(1_000_000);
    for (const p of people) w.chain.shut.add(w.at[p]);
    await w.run();
    const late = await w.move("cai", 100);
    expect((await repo.movesToSend(pool, w.slug, 1))[0].id).toBe(late.id);
    // They are still anybody's to put on a list, and nobody's tokens are stuck.
    expect(await makeList(w.ctx, { slug: w.slug, by: "s" })).toMatchObject({ ok: true });
  });

  /** Two tokens, one key, one chain. */
  async function pair(as: string[], bs: string[]) {
    const a = await world(as);
    const b = await world(bs, { beside: a });
    const op = both(a.chain, b.chain);
    a.ctx.operator = op; b.ctx.operator = op;
    return { a, b, op };
  }

  /** The next number a move would get, and nothing of it is kept. */
  async function nextNo(): Promise<number> {
    const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT COALESCE(MAX(move_no), 0) + 1 AS n FROM hypha_moves"); // module-review-ok: fixture SQL against the S5 scratch schema
    return Number(rows[0].n);
  }

  /** The key made this many numbered moves for the treasury, and the books know nothing of them. */
  function spentElsewhere(w: { chain: FakeBase; operator: string }, from: number, count: number) {
    for (let i = 0; i < count; i++) {
      w.chain.spend(w.operator);
      w.chain.make(BigInt(from + i), w.chain.treasury, wei(100));
    }
  }

  /** The books go back to before this move was sent: the row, its bytes and its number, and the member has the tokens. */
  async function forgotten(w: Awaited<ReturnType<typeof world>>, p: string, id: string) {
    await pool.query("DELETE t FROM hypha_operator_tries t JOIN hypha_operator_sends s ON s.id = t.send_id WHERE s.move_id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("DELETE FROM hypha_operator_sends WHERE move_id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("UPDATE hypha_operator_lanes SET next_nonce = 0 WHERE operator_address = ?", [w.operator]); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("UPDATE hypha_moves SET state = 'held' WHERE id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema
    const kept = w.chain.log; w.chain.log = [];
    expect(await cancelMove(w.ctx, { userId: w.ids[p], id })).toMatchObject({ ok: true });
    w.chain.log = kept;
  }
  const isOn = async (slug: string) => (await repo.contractInUse(pool, slug))?.state === "armed";

  // ── The chain knows more than the books ────────────────────────────────────

  it("signs nothing and switches itself off when the key has sent more than is written here", async () => {
    const w = await world(["ana", "ben"]);
    const first = await w.move("ana", 500);
    await w.run();
    expect(w.chain.made).toHaveLength(1);
    // The books go back to the moment before that run, and the same people press again.
    await forgotten(w, "ana", first.id);
    await w.move("ana", 500);
    expect(await w.run()).toEqual({ made: 0, trouble: [{ slug: w.slug, why: "older" }] });
    expect([w.chain.handed.length, await w.onHypha("ana"), await repo.anyArmed(pool)]).toEqual([1, wei(500), false]);
    // Nobody switches it on again before the village has read what the key did, and the reading stops this token.
    expect(await w.arm()).toMatchObject({ ok: false, status: 409, code: "hypha.booksBehindKey" });
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await w.arm()).toMatchObject({ ok: false });
    await w.run();
    expect(w.chain.handed).toHaveLength(1);
  });

  it("goes on after the village has read those blocks and a person types the words again", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    w.chain.spend(w.operator); // a key somebody brought, or something of ours the books forgot
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "older" }]);
    w.chain.mute = new Set(["sentCount"]);
    expect(await w.arm()).toMatchObject({ ok: false, status: 503 });
    w.chain.mute.clear();
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "read" });
    expect(await w.arm()).toMatchObject({ ok: true });
    expect((await w.run()).made).toBe(1);
    expect((await w.sends()).map((x) => x.nonce)).toEqual([1]);
  });

  it("passes by a move whose number was spent in blocks the village has read, and every token stays on", async () => {
    const { a, b } = await pair(["ana", "ben", "cyd", "dee"], ["eve"]);
    spentElsewhere(a, await nextNo(), 3);
    const [ana, ben, cyd, dee] = [await a.move("ana", 100), await a.move("ben", 100), await a.move("cyd", 100), await a.move("dee", 100)];
    const eve = await b.move("eve", 100);
    expect((await a.run()).trouble).toEqual([{ slug: a.slug, why: "older" }]);
    a.chain.settle();
    expect(await a.tick()).toMatchObject({ result: "stopped" });
    // The other token has read the same blocks and found nothing of its own in them. It does not wait for the first.
    await b.tick();
    expect(await a.arm()).toMatchObject({ ok: false, code: "hypha.tokenStopped" });
    expect(await b.arm()).toMatchObject({ ok: true });
    expect((await a.run()).made).toBe(1);
    expect((await b.of(eve.id)).state).toBe("listed");

    expect(await releaseToken(a.ctx, { slug: a.slug, reason: "settled with everybody" })).toMatchObject({ ok: true });
    expect(await a.arm()).toMatchObject({ ok: true });
    for (let i = 0; i < 3; i++) {
      const seen = await a.run();
      expect(seen, `run ${i}`).toEqual({ made: i ? 0 : 1, trouble: [{ slug: a.slug, why: "refused" }] });
      expect([await isOn(a.slug), await isOn(b.slug)]).toEqual([true, true]);
      a.chain.settle(); await a.tick(); await b.tick();
    }
    expect((await a.of(dee.id)).state).toBe("confirmed");
    // The three are for a steward's list, or their members may have them back. Whoever presses again gets a number that is free.
    for (const m of [ana, ben, cyd]) expect((await a.of(m.id)).state).toBe("held");
    expect(await repo.notForTheContract(pool, [ana.id, ben.id, cyd.id])).toEqual(new Set([ana.id, ben.id, cyd.id]));
    expect(await cancelMove(a.ctx, { userId: a.ids.ana, id: ana.id })).toMatchObject({ ok: true });
    const again = await a.move("ana", 100);
    expect((await a.run()).made).toBe(1);
    expect((await a.of(again.id)).state).toBe("listed");
    expect(await makeList(a.ctx, { slug: a.slug, by: "s" })).toMatchObject({ ok: true });
  });

  it("never gives anybody a number it has read as spent, and a number far out of reach uses none of the others up", async () => {
    const w = await world(["ana", "ben"]);
    const from = await nextNo();
    spentElsewhere(w, from, 40);
    w.chain.make(BigInt(Number.MAX_SAFE_INTEGER - 5), w.chain.treasury, wei(100));
    w.chain.make(BigInt("0x" + "f".repeat(64)), w.chain.treasury, wei(100));
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "settled with everybody" })).toMatchObject({ ok: true });
    const m = await w.move("ana", 100);
    expect([m.moveNo >= from + 40, m.moveNo < from + 1_000]).toEqual([true, true]);
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "older" }]); // the key sent more than is written here: told once
    expect(await w.arm()).toMatchObject({ ok: true });
    expect((await w.run()).made).toBe(1);
  });

  it("switches a token on only once it has read the blocks itself, whatever another token has read", async () => {
    const { a, b } = await pair(["ana"], ["ben"]);
    const first = await b.move("ben", 10_000);
    expect((await b.run()).made).toBe(1);
    await forgotten(b, "ben", first.id);
    await b.move("ben", 10_000);
    expect((await b.run()).trouble).toEqual([{ slug: b.slug, why: "older" }]);
    a.chain.settle();
    expect(await a.tick()).toMatchObject({ result: "read" });
    b.chain.mute = new Set(["transfers"]); // this one's reading does not get through
    expect(await b.tick()).toMatchObject({ result: "unknown" });
    const unread = { ok: false, status: 409, code: "hypha.booksBehindKey" };
    expect(await b.arm()).toMatchObject(unread);
    expect(await a.arm()).toMatchObject({ ok: true });
    expect(await b.arm()).toMatchObject(unread);
    // The first token's own deliveries do not fill the gap in the second's reading.
    await a.move("ana", 100);
    expect((await a.run()).made).toBe(1);
    expect(await b.arm()).toMatchObject(unread);
    expect([await isOn(a.slug), await isOn(b.slug)]).toEqual([true, false]);
    a.chain.settle();
    expect(await b.arm()).toMatchObject(unread);
    expect(await b.onHypha("ben")).toBe(wei(10_000));
    // Once it has read, it finds what was made for Ben, and a person settles that first.
    b.chain.mute.clear();
    expect(await b.tick()).toMatchObject({ result: "stopped" });
  });

  it("lets a second token on in a busy village, though the first has moves in blocks nobody has read yet", async () => {
    const { a, b } = await pair(["ana", "ben"], ["cai"]);
    await disarmToken(b.ctx, { slug: b.slug, by: "s" });
    await a.move("ana", 100); await a.move("ben", 100);
    expect((await a.run()).made).toBe(2);
    expect(await b.arm()).toMatchObject({ ok: true });
    await b.move("cai", 100);
    expect((await b.run()).made).toBe(1);
  });

  it("switches off every token that was on in an older copy before it switches the first one on again", async () => {
    const { a, b } = await pair(["ana"], ["ben"]);
    const first = await b.move("ben", 500);
    await b.run();
    await forgotten(b, "ben", first.id);
    a.chain.settle();
    await a.tick();
    // Both stand as on, as they did in the copy, and nobody has pressed anything since.
    expect(await a.arm()).toMatchObject({ ok: false, code: "hypha.booksBehindKey", switchedOff: true });
    expect(await repo.anyArmed(pool)).toBe(false);
    expect(await a.arm()).toMatchObject({ ok: true });
    await b.move("ben", 500);
    expect((await b.run()).made).toBe(0);
    expect(await b.arm()).toMatchObject({ ok: false, code: "hypha.booksBehindKey" });
    expect(await b.onHypha("ben")).toBe(wei(500));
  });

  it("knows what its contract made with a key these books never had, and makes nothing until that is read", async () => {
    const w = await world(["ana"]);
    w.chain.head += 1;
    w.chain.make(BigInt((await nextNo()) + 50), w.at.ana, wei(500)); // by the key the village had after this copy was taken
    await w.move("ana", 500);
    w.chain.mute = new Set(["madeSince"]);
    expect(await w.run()).toEqual({ made: 0, trouble: [] });
    w.chain.mute.clear();
    expect(await w.run()).toEqual({ made: 0, trouble: [{ slug: w.slug, why: "older" }] });
    expect(await w.arm()).toMatchObject({ ok: false, code: "hypha.booksBehindKey" });
    w.chain.mute = new Set(["madeSince"]);
    expect(await w.arm()).toMatchObject({ ok: false, status: 503 });
    w.chain.mute.clear();
    expect(w.chain.handed).toEqual([]);
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
  });

  it("is not held up by a transaction of the key that was undone, and waits while the reading is far behind", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    w.chain.spend(w.operator);
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "older" }]);
    expect(w.chain.undo()).toBe(1);
    expect(await w.arm()).toMatchObject({ ok: true });
    expect((await w.run()).made).toBe(1);
    expect((await w.sends()).map((s) => s.nonce)).toEqual([0]);
    w.chain.head = w.chain.final = 9_000;
    expect(await w.arm()).toMatchObject({ ok: false, status: 409, code: "hypha.readingBehind" });
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
    expect(await w.arm()).toMatchObject({ ok: true });
  });

  it("reads every other token when the answers about one do not come", async () => {
    const { a, b, op } = await pair(["ana"], ["ben"]);
    await pool.query("UPDATE hypha_links SET state = 'pending' WHERE token_slug NOT IN (?)", [[a.slug, b.slug]]); // module-review-ok: fixture SQL against the S5 scratch schema
    const ctx = { ...a.ctx, chain: op };
    a.chain.settle();
    const before = (await b.link()).scanBlock;
    a.chain.mute = new Set(["transfers"]);
    expect((await runBridge(ctx)).tokens.map((t) => [t.slug, t.outcome.result])).toEqual([[a.slug, "unknown"], [b.slug, "read"]]);
    expect((await b.link()).scanBlock).toBeGreaterThan(before);
    // A chain that answers nobody is asked once.
    a.chain.mute = new Set(["finalizedBlock"]);
    expect((await runBridge(ctx)).tokens).toHaveLength(1);
  });

  // ── What the member is told ────────────────────────────────────────────────

  it("tells the member's page who makes the move: the contract, or a steward's list once the contract would not", async () => {
    const w = await world(["ana", "ben"]);
    const page = async (p: string) => {
      const mine = await myBridge(w.ctx, w.ids[p]);
      return [mine.tokens.find((t) => t.slug === w.slug)?.byContract, mine.moves[0]?.contractNext ?? false];
    };
    w.chain.lim.left = wei(1_000);
    await w.move("ana", 50_000);
    const m = await w.move("ben", 500);
    expect([await page("ana"), await page("ben")]).toEqual([[true, true], [true, true]]);
    await w.run();
    expect([await page("ana"), await page("ben")]).toEqual([[true, false], [true, false]]);
    expect(await cancelMove(w.ctx, { userId: w.ids.ben, id: m.id })).toMatchObject({ ok: false, code: "hypha.moveBeingMade" });
    await setVariable(pool, "hypha.delivery", "people");
    expect(await page("ana")).toEqual([false, false]);
  });

  // ── Two hands at once ──────────────────────────────────────────────────────

  it("keeps two servers apart: each move once, each number once", async () => {
    const w = await world(["a", "b", "c", "d"]);
    for (const p of ["a", "b", "c", "d"]) await w.move(p, 500);
    for (let i = 0; i < 4; i++) await Promise.all([w.run(), w.run(), w.run()]);
    const sends = await w.sends();
    expect(sends.map((s) => s.nonce).sort()).toEqual([0, 1, 2, 3]);
    expect(w.chain.made).toHaveLength(4);
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ arrived: 4 });
  });

  it("lets a cancel, a steward's list or the contract have a move, and only one of them", async () => {
    for (let i = 0; i < 4; i++) {
      const w = await world(["ana"]);
      const m = await w.move("ana", 500);
      const [, cancelled, listed] = await Promise.all([w.run(), cancelMove(w.ctx, { userId: w.ids.ana, id: m.id }), makeList(w.ctx, { slug: w.slug, by: "s" })]);
      const taken = w.chain.made.length;
      expect(Number(cancelled.ok) + Number(listed.ok) + taken).toBe(1);
      expect(await w.here("ana")).toBe(cancelled.ok ? 100_000 : 99_500);
    }
  });

  // ── What the verifier makes of it ──────────────────────────────────────────

  it("never takes a mint with no number for a move that is with the contract, though address and amount agree", async () => {
    const w = await world(["ana"]);
    const m = await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    w.chain.mint(w.at.ana, wei(500)); w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect((await w.of(m.id)).state).toBe("listed");
  });

  it("stops the token on anything a stolen key makes: an unknown number, another amount, another wallet", async () => {
    for (const forge of [
      (w: any, m: any) => w.chain.make(BigInt(m.moveNo) + BigInt(1_000), w.at.ana, wei(500)),
      (w: any, m: any) => w.chain.make(BigInt(m.moveNo), w.at.ana, wei(501)),
      (w: any, m: any) => w.chain.make(BigInt(m.moveNo), hex(0xbad), wei(500)),
      (w: any) => w.chain.make(BigInt("0x" + "f".repeat(64)), w.at.ana, wei(500)),
    ]) {
      const w = await world(["ana"]);
      const m = await w.move("ana", 500);
      w.chain.head += 1;
      forge(w, m);
      w.chain.settle();
      expect(await w.tick()).toMatchObject({ result: "stopped" });
      expect((await w.link()).state).toBe("quarantined");
      expect((await w.of(m.id)).state).toBe("held");
      await w.run();
      expect(w.chain.handed).toEqual([]);
    }
  });

  it("reads nothing at all when the contract's own events do not answer, or say half", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 500);
    await w.run(); w.chain.settle();
    w.chain.mute = new Set(["moveMints"]);
    expect(await w.tick()).toMatchObject({ result: "unknown" });
    w.chain.mute.clear();
    const kept = w.chain.log; w.chain.log = [];
    expect(await w.tick()).toMatchObject({ result: "unknown" });
    w.chain.log = kept;
    const blind = { ...w.ctx, chain: new Proxy(w.chain, { get: (t, k) => (k === "moveMints" ? undefined : (t as any)[k]?.bind?.(t) ?? (t as any)[k]) }) };
    expect(await verifyToken(blind, w.slug)).toMatchObject({ result: "unknown" });
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
  });

  it("knows a move by its number when the village's books were put back to before it was sent", async () => {
    const w = await world(["ana", "ben"]);
    const m = await w.move("ana", 500);
    w.chain.head += 1;
    w.chain.make(BigInt(m.moveNo), w.at.ana, wei(500)); // made by this village's own key, before the books went back
    expect((await w.run()).trouble).toEqual([{ slug: w.slug, why: "older" }]); // the contract will not make it twice, and nothing is signed
    w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
    expect((await w.of(m.id)).state).toBe("confirmed");
  });

  it("gives a move back when its number was spent on somebody else, once a person started the token again", async () => {
    const w = await world(["ana", "eve"]);
    const m = await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    w.chain.head += 1;
    w.chain.make(BigInt(m.moveNo), w.chain.treasury, wei(200)); // a stolen key used the number first, for the treasury
    w.chain.spend(w.operator); w.chain.settle();
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    await w.run();
    expect((await w.sends())[0].state).toBe("done");
    expect((await w.of(m.id)).state, "nothing comes back while it is stopped").toBe("listed");
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "the key was changed" })).toMatchObject({ ok: true });
    expect((await w.run()).trouble).toContainEqual({ slug: w.slug, why: "failed" });
    expect([(await w.of(m.id)).state, (await w.sends())[0].reason]).toEqual(["held", "number-spent"]);
  });

  // ── The key and the doors ──────────────────────────────────────────────────

  it("keeps the key while something signed with it is on its way, and asks before it makes another", async () => {
    const w = await world(["ana"]);
    expect(await keyChangeRefusal(w.ctx, false)).toMatchObject({ code: "hypha.keyThere" });
    expect(await keyChangeRefusal(w.ctx, true)).toBeNull();
    await w.move("ana", 500);
    w.chain.node = "lose";
    await w.run();
    expect(await keyChangeRefusal(w.ctx, true)).toMatchObject({ code: "hypha.keyBusy" });
    // Nor through the Integrations card, replaced or cleared.
    for (const value of ["0x" + "a".repeat(64), ""]) expect(await operatorKeyWriteRefusal(pool, "hypha_operator_key", value)).toMatchObject({ code: "hypha.keyBusy" });
    expect(await operatorKeyWriteRefusal(pool, "stripe_secret_key", "")).toBeNull();
    expect(await w.add({ contract: hex(0xb9999) })).toMatchObject({ ok: false, code: "hypha.contractBusy" });
  });

  it("makes the key behind its own door: sealed, answered as an address only, and never by somebody who is no admin", async () => {
    const was = process.env.VILLAGE_SECRETS_KEY;
    process.env.VILLAGE_SECRETS_KEY = "5a".repeat(32);
    let admin = false;
    const app = express();
    app.use(express.json());
    const w = await world([], { arm: false });
    register(app, {
      getPool: () => pool, isAdmin: async () => admin, mayStillSee: async () => false, guardCapability: async () => true,
      authedUser: async () => ({ id: "the-admin" }), notifyAdmins: async () => undefined, chain: w.chain, operatorChain: w.chain,
    } as never);
    const server = app.listen(0);
    const ask = async (body: object, path = "/key") => {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/hypha/auto-mint${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: this file's own server on loopback, never an outbound call
      return { status: r.status, text: await r.text() };
    };
    try {
      await loadSecrets(pool);
      await pool.query("INSERT INTO module_settings (module_id, lifecycle) VALUES ('hypha', 'members') ON DUPLICATE KEY UPDATE lifecycle = 'members'"); // module-review-ok: fixture SQL against the S5 scratch schema
      await loadModuleSettings(pool);
      expect((await ask({ make: true })).status).toBe(401);
      admin = true;
      expect((await ask({})).status).toBe(400);
      expect(secretValue("hypha_operator_key")).toBe("");
      const made = await ask({ make: true });
      expect(made.status).toBe(200);
      const key = secretValue("hypha_operator_key");
      expect(key).toMatch(/^0x[0-9a-f]{64}$/);
      expect(JSON.parse(made.text).address).toBe((await adminDelivery({ ...w.ctx, key: () => key })).key.address);
      expect(made.text).not.toContain(key.slice(2));
      expect((await ask({ make: true })).status, "a second press does not throw the first key away").toBe(409);
      expect((await ask({ make: true, replace: true })).status).toBe(200);
      expect(secretValue("hypha_operator_key")).not.toBe(key);
      // Nowhere in the database in the clear: not in the store, and not on the trail of who did what.
      for (const sql of ["SELECT value FROM app_config", "SELECT * FROM health_events"]) {
        const [rows] = await pool.query<mysql.RowDataPacket[]>(sql); // module-review-ok: fixture SQL against the S5 scratch schema
        expect(JSON.stringify(rows)).not.toContain(key.slice(2));
      }
    } finally {
      server.close();
      if (was === undefined) delete process.env.VILLAGE_SECRETS_KEY;
      else process.env.VILLAGE_SECRETS_KEY = was;
    }
  });

  it("tells the admins the amount that is missing, and that it switched itself off and why", async () => {
    const was = process.env.VILLAGE_SECRETS_KEY;
    process.env.VILLAGE_SECRETS_KEY = "5a".repeat(32);
    const w = await world(["ana"]);
    const told: any[] = [];
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool, isAdmin: async () => true, mayStillSee: async () => true, guardCapability: async () => true, authedUser: async () => ({ id: "the-admin" }),
      notifyAdmins: async (...args: any[]) => { told.push([args[1], args[5]?.words]); }, chain: w.chain, operatorChain: w.chain,
    } as never);
    const server = app.listen(0);
    const look = () => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/hypha/auto-mint/run`, { method: "POST" }).then((r) => r.status); // module-review-ok: this file's own server on loopback, never an outbound call
    try {
      await pool.query("INSERT INTO module_settings (module_id, lifecycle) VALUES ('hypha', 'members') ON DUPLICATE KEY UPDATE lifecycle = 'members'"); // module-review-ok: fixture SQL against the S5 scratch schema
      await loadModuleSettings(pool);
      await putSecret(pool, "hypha_operator_key", w.state.key, "the-admin");
      await w.move("ana", 500);
      w.chain.money = ONE;
      expect(await look()).toBe(200);
      w.chain.money = BigInt("1000000000000000000");
      w.chain.spend(w.operator);
      expect(await look()).toBe(200);
      expect(told).toEqual([
        [expect.stringMatching(/needs at least 0\.000208 ether on Base$/), { key: "alert.hyphaDeliveryGas", params: { name: expect.any(String), need: "0.000208" } }],
        [expect.stringMatching(/switched itself off.*nothing is signed until someone has looked$/), { key: "alert.hyphaBooksOlder", params: {} }],
      ]);
      // A person's own press that is the first to see it switches everything off and tells them just the same.
      w.chain.settle();
      await w.tick();
      expect(await w.arm()).toMatchObject({ ok: true });
      w.chain.spend(w.operator);
      const press = () => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/hypha/auto-mint/contracts/${w.slug}/arm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words: NO_REVIEW_WORDS }) }).then((r) => r.status); // module-review-ok: this file's own server on loopback, never an outbound call
      expect([await press(), await press(), await repo.anyArmed(pool)]).toEqual([409, 409, false]);
      expect(told.map((t) => t[1].key)).toEqual(["alert.hyphaDeliveryGas", "alert.hyphaBooksOlder", "alert.hyphaBooksOlder"]);
      expect(w.chain.handed).toEqual([]);
    } finally {
      server.close();
      if (was === undefined) delete process.env.VILLAGE_SECRETS_KEY;
      else process.env.VILLAGE_SECRETS_KEY = was;
    }
  });

  it("refuses a pasted value that is no key, and lets a slot be cleared", async () => {
    expect(await operatorKeyWriteRefusal(pool, "hypha_operator_key", "my dog's name")).toMatchObject({ error: expect.stringMatching(/not a signing key/) });
    expect(await operatorKeyWriteRefusal(pool, "hypha_operator_key", "")).toBeNull();
    expect(await operatorKeyWriteRefusal(pool, "hypha_operator_key", "0x" + "a".repeat(64))).toBeNull();
    expect(await operatorKeyWriteRefusal(pool, "stripe_secret_key", "my dog's name")).toBeNull();
  });

  it("keeps every door for a person, whatever an agent is allowed", () => {
    for (const [m, p] of [["GET", ""], ["POST", "/key"], ["POST", "/contracts"], ["POST", "/contracts/x/arm"], ["POST", "/contracts/x/disarm"], ["POST", "/run"]]) {
      expect(alwaysAPerson(m, `/api/admin/hypha/auto-mint${p}`)?.key, `${m} ${p}`).toBe("money");
    }
  });
});
