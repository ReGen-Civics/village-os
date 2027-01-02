/**
 * THE HYPHA BRIDGE against a scratch schema and a chain made of arrays.
 *
 * What this file holds it to, in the order value moves:
 *
 *   1. Nothing leaves unless the module, the mode, the pause, the token, the
 *      wallet and the balance all say so, and the balance goes down with the row.
 *   2. Two presses are one move. A cancel and a steward's list never both win.
 *   3. A line arrives only on a mint that matches it, and a mint nobody listed
 *      stops the token before anything in the same stretch goes home.
 *   4. Home is paid once, to the wallet's own member, whole units only.
 *   5. A silent chain changes nothing, and a proposal that ran is never undone.
 *
 * Every case ends on `checkLedgerInvariants`, and on the account never holding
 * less than what is on Hypha.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { HYPHA_BRIDGE_ACCOUNT, MAX_BATCH_LINES, unitsToWei } from "../shared/hyphaBridge";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
import {
  MINT_FAUCET,
  balanceOf,
  checkLedgerInvariants,
  hasBeenPaidByVillage,
  loadTokenRegistry,
  memberAccount,
  postTransfer,
  registerToken,
} from "./lib/ledger";
import { blockingStates, exitOpenState } from "./lib/exit";
import {
  allowMoves,
  cancelMove,
  checkList,
  closeList,
  forgetHyphaBridgeFor,
  hyphaBridgeOpenState,
  linkToken,
  linkWallet,
  makeList,
  planOnHypha,
  preparedFor,
  requestMove,
  retireWallet,
  type BridgeCtx,
} from "./lib/hypha/bridge";
import type { BridgeChain, ChainTransfer, ProposalFacts, TokenFacts } from "./lib/hypha/bridgePort";
import { assignUnclaimed, releaseToken, runBridge, settleLists, verifyToken } from "./lib/hypha/bridgeVerify";
import { adminBridge, exportHyphaBridge, myBridge } from "./lib/hypha/bridgeViews";
import { setVariable } from "./lib/variables";
import * as repo from "./repos/hyphaBridge";
import { usersRepo } from "./repos/users";
import { register } from "./routes/hyphaBridge";

const ZERO = "0x" + "0".repeat(40);
const CHAIN = 84531;
const SPACE = "7";
const hex = (n: number, width = 40) => "0x" + n.toString(16).padStart(width, "0");

/** A chain with one token on it: everything it knows is in these arrays, and it answers at any settled block. */
class FakeChain implements BridgeChain {
  id = CHAIN;
  head = 1_000;
  silent = false;
  /** Only these methods stay silent, when set. */
  mute = new Set<string>();
  log: ChainTransfer[] = [];
  proposals: Array<ProposalFacts & { block: number }> = [];
  facts: Partial<TokenFacts> = {};
  private n = 0;
  constructor(readonly contract: string, readonly treasury: string) {}

  private say<T>(what: string, v: T): T | null {
    return this.silent || this.mute.has(what) ? null : v;
  }
  private heldAt(holder: string, block: number): bigint {
    return this.log.filter((t) => t.block <= block).reduce((s, t) => s + (t.to === holder ? t.wei : BigInt(0)) - (t.from === holder ? t.wei : BigInt(0)), BigInt(0));
  }
  async chainId() { return this.say("chainId", this.id); }
  async finalizedBlock() { return this.say("finalizedBlock", this.head); }
  async tokenFacts(): Promise<TokenFacts | null> {
    return this.say("tokenFacts", {
      name: "T", symbol: "T", decimals: 18, totalSupply: -this.heldAt(ZERO, this.head), transferable: true, autoMinting: false,
      executor: this.treasury, spaceId: SPACE, ...this.facts,
    });
  }
  async spaceExecutor() { return this.say("spaceExecutor", this.treasury); }
  async supply(_c: string, block: number) { return this.say("supply", -this.heldAt(ZERO, block)); }
  async balance(_c: string, holder: string, block: number) { return this.say("balance", this.heldAt(holder, block)); }
  async transfers(_c: string, from: number, to: number) {
    if (to - from >= 2_000) throw new Error("asked for more than 2000 blocks at once");
    return this.say("transfers", this.log.filter((t) => t.block >= from && t.block <= to));
  }
  async proposalsSince(_s: string, from: number) { return this.say("proposalsSince", this.proposals.filter((p) => p.block >= from && p.block <= this.head)); }
  async proposal(id: string) { return this.say("proposal", this.proposals.find((p) => p.id === id) ?? null); }

  /** One transfer, in a block of its own, settled at once. */
  send(from: string, to: string, wei: bigint): ChainTransfer {
    this.head += 1;
    const t = { from, to, wei, txHash: this.contract + hex(++this.n, 24).slice(2), logIndex: this.n, block: this.head };
    this.log.push(t);
    return t;
  }
  mint(to: string, wei: bigint) { return this.send(ZERO, to, wei); }
  /** A proposal to mint these lines, as Hypha's airdrop form makes one. */
  propose(id: string, lines: Array<{ address: string; wei: bigint }>, over: Partial<ProposalFacts> = {}): ProposalFacts & { block: number } {
    this.head += 1;
    const p = {
      id, spaceId: SPACE, executed: false, expired: false, withdrawn: false, block: this.head,
      calls: lines.map((l) => ({ target: this.contract, value: BigInt(0), data: `0x40c10f19${l.address.slice(2).padStart(64, "0")}${l.wei.toString(16).padStart(64, "0")}` })),
      ...over,
    };
    this.proposals.push(p);
    return p;
  }
  execute(p: ProposalFacts) {
    p.executed = true;
    for (const c of p.calls) this.mint(`0x${c.data.slice(34, 74)}`, BigInt(`0x${c.data.slice(74)}`));
  }
}

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[hyphaBridge.db.test] TEST_DATABASE_URL not set. The Hypha bridge is UNCHECKED here.");
}

const DEC = 2;
const wei = (units: number) => unitsToWei(units, DEC);

describe.skipIf(!configured)("the Hypha bridge", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;

  /** One token, linked and open, on a chain of its own, with these people holding 100.00 each and a wallet each. */
  async function world(people: string[], opts: { link?: boolean; wallets?: boolean } = {}) {
    const k = ++n;
    const slug = `hb-${k}`;
    const chain = new FakeChain(hex(0xc0000 + k), hex(0xe0000 + k));
    const ctx: BridgeCtx = { pool, chain, moduleOn: true };
    await registerToken(pool, { slug, name: `Coin ${k}`, kind: "credit", governance: "platform", transferable: true, decimals: DEC });
    const ids: Record<string, string> = {};
    const at: Record<string, string> = {};
    for (const [i, p] of people.entries()) {
      ids[p] = `u${k}-${p}`;
      at[p] = hex(0xa0000000 + k * 1000 + i);
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [ids[p], `Name ${p}`, `${ids[p]}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const r = await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(ids[p]), tokenType: slug, amount: 10_000, source: "stay_comp", idempotencyKey: `fund:${ids[p]}` });
      expect(r.ok, r.error).toBe(true);
    }
    if (opts.link !== false) {
      expect(await linkToken(ctx, { slug, contract: chain.contract, spaceId: SPACE, by: "steward" })).toMatchObject({ ok: true });
      expect(await allowMoves(ctx, { slug, canMove: true })).toMatchObject({ ok: true });
    }
    if (opts.wallets !== false) for (const p of people) expect(await linkWallet(ctx, { userId: ids[p], address: at[p], confirmAddress: at[p], by: "steward" })).toMatchObject({ ok: true });
    let presses = 0;
    const move = (p: string, units: number, nonce = `press-${k}-${++presses}-xx`) => requestMove(ctx, { userId: ids[p], slug, units, nonce });
    const w = {
      slug, chain, ctx, ids, at, move,
      here: (p: string) => balanceOf(pool, memberAccount(ids[p]), slug),
      out: () => balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, slug),
      link: async () => (await repo.linkRow(pool, slug))!,
      moves: async (p: string) => (await repo.movesOfMember(pool, ids[p])).filter((m) => m.slug === slug),
      /** What the job does for one token. */
      tick: async () => {
        const r = await verifyToken(ctx, slug);
        if (r.result === "read") await settleLists(ctx, slug);
        return r;
      },
      list: async () => {
        const r = await makeList(ctx, { slug, by: "steward" });
        if (!r.ok) throw new Error(r.error);
        return r.id;
      },
      /** The whole way out: asked, listed, voted through and seen. */
      cross: async (p: string, units: number) => {
        const asked = await move(p, units);
        if (!asked.ok) throw new Error(asked.error);
        await w.list();
        chain.execute(chain.propose(String(k * 100 + ++presses), [{ address: at[p], wei: wei(units) }]));
        expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
        expect((await w.moves(p))[0].state).toBe("confirmed");
      },
    };
    return w;
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
    await setVariable(pool, "hypha.bridge_mode", "live");
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  afterEach(async () => {
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.bridge_paused", "false");
    const inv = await checkLedgerInvariants(pool);
    expect(inv.problems).toEqual([]);
    // What the account holds for a token is never less than its open rows say.
    for (const r of await repo.openOutRows(pool)) expect(await balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, r.slug)).toBeGreaterThanOrEqual(r.units);
  });

  // ── Out ────────────────────────────────────────────────────────────────────

  it("takes the amount out of the member's balance with the row, and a token stays the village's own", async () => {
    const w = await world(["ana"]);
    const r = await w.move("ana", 2_500);
    expect(r).toMatchObject({ ok: true, again: false });
    expect([await w.here("ana"), await w.out()]).toEqual([7_500, 2_500]);
    expect((await w.moves("ana"))[0]).toMatchObject({ state: "held", units: 2_500, wei: wei(2_500), address: w.at.ana });
    expect((await loadTokenRegistry(pool), (await import("./lib/ledger")).tokenDef(w.slug))).toMatchObject({ governance: "platform" });
  });

  it("refuses while anything says no, and debits nothing each time", async () => {
    const w = await world(["ana", "ben"], { wallets: false });
    const refused = async (p: Promise<any>, says: RegExp) => {
      const r = await p;
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(says);
      expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
    };
    await refused(w.move("ana", 100), /Ask a steward to link/);
    await linkWallet(w.ctx, { userId: w.ids.ana, address: w.at.ana, confirmAddress: w.at.ana, by: "s" });
    for (const bad of [0, -5, 1.5, Number.NaN, "100" as any, Number.MAX_VALUE]) await refused(w.move("ana", bad), /amount above zero/);
    await refused(w.move("ana", 100, "x"), /without its own number/);
    await refused(w.move("ana", 10_001), /do not hold that much/);

    await setVariable(pool, "hypha.bridge_mode", "shadow");
    await refused(w.move("ana", 100), /still testing/);
    await setVariable(pool, "hypha.bridge_mode", "off");
    await refused(w.move("ana", 100), /closed in this village/);
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.bridge_paused", "true");
    await refused(w.move("ana", 100), /paused/);
    await setVariable(pool, "hypha.bridge_paused", "false");
    await refused(requestMove({ ...w.ctx, moduleOn: false }, { userId: w.ids.ana, slug: w.slug, units: 100, nonce: "module-off-1" }), /closed in this village/);
    await allowMoves(w.ctx, { slug: w.slug, canMove: false });
    await refused(w.move("ana", 100), /have not opened/);
  });

  it("never links or moves recognition, equity, voice, an expiring token or one that stays put", async () => {
    const w = await world([], { link: false });
    const make = async (slug: string, over: object) => {
      await registerToken(pool, { slug, name: slug, kind: "credit", governance: "platform", transferable: false, decimals: 0, ...over } as any);
      return linkToken(w.ctx, { slug, contract: w.chain.contract, spaceId: SPACE, by: "s" });
    };
    expect(await make(`rec-${n}`, { kind: "recognition" })).toMatchObject({ ok: false, code: "hypha.tokenRecognition" });
    expect(await make(`eq-${n}`, { kind: "equity" })).toMatchObject({ ok: false, code: "hypha.tokenKind" });
    expect(await make(`vo-${n}`, { kind: "voice" })).toMatchObject({ ok: false, code: "hypha.tokenKind" });
    expect(await make(`st-${n}`, {})).toMatchObject({ ok: false, code: "hypha.tokenStaysPut" });
    await registerToken(pool, { slug: `ex-${n}`, name: "Expires", kind: "credit", governance: "platform", transferable: false, decimals: 2 });
    await pool.query("UPDATE tokens SET expiry_policy = 'month_end_first_holder' WHERE slug = ?", [`ex-${n}`]); // module-review-ok: fixture SQL against the S5 scratch schema
    await loadTokenRegistry(pool);
    expect(await linkToken(w.ctx, { slug: `ex-${n}`, contract: w.chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: false, code: "hypha.tokenExpires" });
    expect(await linkToken(w.ctx, { slug: "gratitude", contract: w.chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: false });
  });

  it("makes one move of two presses, one after the other or both at once", async () => {
    const w = await world(["ana", "ben"]);
    const first = await w.move("ana", 1_000, "same-press-1");
    const second = await w.move("ana", 1_000, "same-press-1");
    if (!first.ok || !second.ok) throw new Error("both presses should answer");
    expect(second).toMatchObject({ again: true, move: { id: first.move.id } });
    expect(await w.move("ana", 2_000, "same-press-1"), "the same number for another amount").toMatchObject({ ok: false, status: 409 });
    expect(await w.here("ana")).toBe(9_000);

    const together = await Promise.all([1, 2, 3, 4].map(() => w.move("ben", 700, "same-press-2")));
    expect(together.every((r) => r.ok)).toBe(true);
    expect(new Set(together.map((r) => (r.ok ? r.move.id : ""))).size).toBe(1);
    expect([await w.here("ben"), await w.out()]).toEqual([9_300, 1_700]);
  });

  it("lets one of two different moves pressed at once through, and refuses the other", async () => {
    const w = await world(["ana"]);
    const both = await Promise.all([w.move("ana", 6_000), w.move("ana", 6_000)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ code: "hypha.moveOpen" });
    expect([await w.here("ana"), await w.out()]).toEqual([4_000, 6_000]);
  });

  it("writes neither the row nor the posting when the server dies before the commit", async () => {
    const w = await world(["ana"]);
    const dying = new Proxy(pool, {
      get(target, key) {
        if (key !== "getConnection") return (target as any)[key]?.bind?.(target) ?? (target as any)[key];
        return async () => {
          const conn = await pool.getConnection();
          return new Proxy(conn, {
            get(c, k) {
              if (k === "commit") return async () => { throw new Error("the process stopped here"); };
              const v = (c as any)[k];
              return typeof v === "function" ? v.bind(c) : v;
            },
          });
        };
      },
    }) as mysql.Pool;
    await expect(requestMove({ ...w.ctx, pool: dying }, { userId: w.ids.ana, slug: w.slug, units: 500, nonce: "crash-press" })).rejects.toThrow("the process stopped here");
    expect(await w.moves("ana")).toEqual([]);
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
    // The same press, once the server is back.
    expect(await w.move("ana", 500, "crash-press")).toMatchObject({ ok: true, again: false });

    await w.list();
    w.chain.mint(w.at.ana, wei(500));
    await w.tick();
    const home = w.chain.send(w.at.ana, w.chain.treasury, wei(500));
    await expect(verifyToken({ ...w.ctx, pool: dying }, w.slug)).rejects.toThrow("the process stopped here");
    expect((await w.link()).scanBlock, "the block moves on only with the rows").toBe(home.block - 1);
    expect(await w.here("ana")).toBe(9_500);
    expect(await w.tick()).toMatchObject({ result: "read", home: 1 });
    expect(await w.here("ana")).toBe(10_000);
  });

  // ── Cancelling and lists ───────────────────────────────────────────────────

  it("gives a cancelled move back once, whatever the module and the pause say", async () => {
    const w = await world(["ana", "ben"]);
    const r = await w.move("ana", 1_500);
    if (!r.ok) throw new Error(r.error);
    await setVariable(pool, "hypha.bridge_mode", "off");
    await setVariable(pool, "hypha.bridge_paused", "true");
    const off = { ...w.ctx, moduleOn: false };
    expect(await cancelMove(off, { userId: w.ids.ben, id: r.move.id }), "somebody else's").toMatchObject({ ok: false, status: 404 });
    const twice = await Promise.all([1, 2, 3].map(() => cancelMove(off, { userId: w.ids.ana, id: r.move.id })));
    expect(twice.filter((x) => x.ok)).toHaveLength(1);
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
  });

  it("never lets a cancel and a steward's list both win", async () => {
    for (let i = 0; i < 6; i++) {
      const w = await world(["ana"]);
      const r = await w.move("ana", 1_000);
      if (!r.ok) throw new Error(r.error);
      const [cancelled, listed] = await Promise.all([
        cancelMove(w.ctx, { userId: w.ids.ana, id: r.move.id }),
        makeList(w.ctx, { slug: w.slug, by: "steward" }),
      ]);
      expect([cancelled.ok, listed.ok].filter(Boolean)).toHaveLength(1);
      const [row] = await w.moves("ana");
      expect(row.state).toBe(cancelled.ok ? "refunded" : "listed");
      expect(await w.out()).toBe(cancelled.ok ? 0 : 1_000);
      if (listed.ok) expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: r.move.id })).toMatchObject({ ok: false, code: "hypha.moveTooLate" });
    }
  });

  it("keeps one open list for a token, fifty lines at most, in the file's own words", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 1_250);
    await w.move("ben", 300);
    await setVariable(pool, "hypha.bridge_paused", "true");
    expect(await makeList(w.ctx, { slug: w.slug, by: "s" })).toMatchObject({ ok: false, code: "hypha.bridgePaused" });
    await setVariable(pool, "hypha.bridge_paused", "false");
    const both = await Promise.all([makeList(w.ctx, { slug: w.slug, by: "s" }), makeList(w.ctx, { slug: w.slug, by: "s" })]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const view = await adminBridge(w.ctx, async (id) => `Name of ${id}`);
    const mine = view.batches.filter((b) => b.token === w.slug);
    expect(mine).toHaveLength(1);
    expect(mine[0].csv).toBe(`recipient,amount\n${w.at.ana},12.5\n${w.at.ben},3\n`);
    expect(mine[0].lines[0].name).toBe(`Name of ${w.ids.ana}`);
    expect(MAX_BATCH_LINES).toBe(50);
  });

  // ── Arriving there ─────────────────────────────────────────────────────────

  it("arrives on the mints that match, line for line, and the list is done", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 1_000);
    await w.move("ben", 1_000);
    const id = await w.list();
    const p = w.chain.propose("501", [{ address: w.at.ben, wei: wei(1_000) }, { address: w.at.ana, wei: wei(1_000) }]);
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 0 });
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "published", proposalId: "501" });
    w.chain.execute(p);
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 2 });
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "executed" });
    expect((await w.moves("ana"))[0]).toMatchObject({ state: "confirmed" });
    expect((await w.moves("ana"))[0].txHash).toMatch(/^0x/);
    expect(await w.out(), "it stays in the account while it is on Hypha").toBe(2_000);
  });

  it("counts a mint once, however often the chain tells it", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 1_000);
    await w.list();
    const before = (await w.link()).scanBlock;
    w.chain.log.push(w.chain.mint(w.at.ana, wei(1_000)));
    // The same log twice in one answer. The chain's own sums count it once.
    w.chain.supply = async () => wei(1_000);
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
    // And the same stretch of blocks read again.
    await pool.query("UPDATE hypha_links SET scan_block = ? WHERE token_slug = ?", [before, w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 0 });
    expect((await w.link()).state).toBe("linked");
  });

  it("stops the token on a mint nobody listed, and gives nothing home from that stretch", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 4_000);
    const upTo = (await w.link()).scanBlock;
    // Made out of nothing for Ben, who sends it home before the village looks.
    w.chain.mint(w.at.ben, wei(4_000));
    w.chain.send(w.at.ben, w.chain.treasury, wei(4_000));
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    const r = await w.tick();
    expect(r).toMatchObject({ result: "stopped" });
    expect(await w.link()).toMatchObject({ state: "quarantined", scanBlock: upTo });
    expect((await w.link()).reason).toMatch(/^40 was made on Hypha for 0x[0-9a-f]{40}, and no list here asked for it/);
    expect([await w.here("ana"), await w.here("ben"), await w.out()]).toEqual([6_000, 10_000, 4_000]);
    // Both directions stay stopped, and the next look changes nothing.
    expect(await w.move("ben", 100)).toMatchObject({ ok: false, code: "hypha.tokenStopped" });
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect((await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ canMove: false, homeAddress: null });

    // A person starts it again. Nobody is paid by guesswork: a steward gives each arrival to its member.
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: " " })).toMatchObject({ ok: false, status: 400 });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "A mistake on Hypha, sent back since" })).toMatchObject({ ok: true });
    expect([await w.here("ana"), await w.here("ben")]).toEqual([6_000, 10_000]);
    const waiting = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    expect(waiting.map((m) => m.units).sort()).toEqual([1_000, 4_000]);
    const give = (units: number, p: string) => assignUnclaimed(w.ctx, { id: waiting.find((m) => m.units === units)!.id, userId: w.ids[p], reason: "her own wallet" });
    expect(await give(4_000, "ben"), "it would take what Ana still holds there").toMatchObject({ ok: false, code: "hypha.arrivalNotCovered" });
    expect(await give(1_000, "ana")).toMatchObject({ ok: true });
    expect(await give(1_000, "ana"), "once").toMatchObject({ ok: false });
    expect([await w.here("ana"), await w.out()]).toEqual([7_000, 3_000]);
  });

  it("does not start a stopped token while the extra is still held there", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.mint(hex(0xbad), wei(5));
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "looks fine to me" })).toMatchObject({ ok: false, code: "hypha.stillOver" });
    expect((await w.link()).state).toBe("quarantined");
    w.chain.send(hex(0xbad), ZERO, wei(5));
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "the extra was destroyed" })).toMatchObject({ ok: true });
    expect(await w.tick()).toMatchObject({ result: "read" });
  });

  it("stops the token when more is held there than went, with no mint to show for it", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    expect(await w.tick()).toMatchObject({ home: 1 });
    // The treasury sends out again what already came home here.
    w.chain.send(w.chain.treasury, w.at.ana, wei(1_000));
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await w.here("ana")).toBe(10_000);
  });

  it("shows books that agree in the moment after something came home", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    const figures = async () => (await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug);
    const there = async () => (await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)?.onHypha;
    expect(await figures()).toMatchObject({ out: 1_000, circulating: 1_000, agree: true });
    expect(await there()).toBe(1_000);
    w.chain.send(w.at.ana, w.chain.treasury, wei(600));
    expect(await there(), "it is still there until it is here").toBe(1_000);
    await w.tick();
    expect(await figures()).toMatchObject({ out: 400, circulating: 400, agree: true });
    expect([await there(), await w.here("ana")]).toEqual([400, 9_600]);
  });

  it("is not troubled by somebody destroying their own", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.send(w.at.ana, ZERO, wei(400));
    expect(await w.tick()).toMatchObject({ result: "read" });
    const link = (await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug);
    expect(link).toMatchObject({ out: 1_000, circulating: 600, agree: true, inFlight: 0 });
  });

  // ── Coming home ────────────────────────────────────────────────────────────

  it("brings tokens home to the wallet's own member, and only once", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 3_000);
    // Ana gives some to Ben there, and each sends theirs home.
    w.chain.send(w.at.ana, w.at.ben, wei(1_000));
    w.chain.send(w.at.ben, w.chain.treasury, wei(1_000));
    w.chain.send(w.at.ana, w.chain.treasury, wei(500));
    await Promise.allSettled([w.tick(), w.tick(), w.tick()]);
    expect([await w.here("ana"), await w.here("ben"), await w.out()]).toEqual([7_500, 11_000, 1_500]);
    expect((await w.moves("ben"))[0]).toMatchObject({ direction: "home", state: "released", units: 1_000 });
    expect(await w.tick()).toMatchObject({ result: "read", home: 0 });
    expect(await hasBeenPaidByVillage(pool, w.ids.ben, [w.slug]), "coming home is not being paid by the village").toBe(false);
    // And nothing can be taken out of the account past what went in.
    const over = await postTransfer(pool, { from: HYPHA_BRIDGE_ACCOUNT, to: memberAccount(w.ids.ben), tokenType: w.slug, amount: 1_501, source: "hypha_home", idempotencyKey: `over-${w.slug}` });
    expect(over).toMatchObject({ ok: false });
  });

  it("brings tokens home with the module off, the bridge off and the pause on", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 2_000);
    await setVariable(pool, "hypha.bridge_mode", "off");
    await setVariable(pool, "hypha.bridge_paused", "true");
    w.chain.send(w.at.ana, w.chain.treasury, wei(2_000));
    const off = { ...w.ctx, moduleOn: false };
    expect((await myBridge(off, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ canMove: false, homeAddress: w.chain.treasury });
    expect(await verifyToken(off, w.slug)).toMatchObject({ result: "read", home: 1 });
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
  });

  it("still brings tokens home from a wallet the member no longer uses", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 1_000);
    const next = hex(0xabc000 + n);
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: next, by: "s" })).toMatchObject({ ok: true });
    expect(await linkWallet(w.ctx, { userId: w.ids.ben, address: w.at.ana, confirmAddress: w.at.ana, by: "s" }), "an address never changes hands").toMatchObject({ ok: false, code: "hypha.walletTaken" });
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    await w.tick();
    expect(await w.here("ana")).toBe(10_000);
    expect(await retireWallet(w.ctx, w.ids.ana)).toMatchObject({ ok: true });
    expect(await repo.activeWallet(pool, w.ids.ana)).toBeNull();
    // Her first address again: hers already, so it is only taken up again.
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: w.at.ana, confirmAddress: w.at.ana, by: "s" })).toMatchObject({ ok: true });
  });

  it("keeps an arrival from an address nobody linked for a steward, and knows when it was sent back", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 3_000);
    const stranger = hex(0x5717a + n);
    w.chain.send(w.at.ana, stranger, wei(2_000));
    w.chain.send(stranger, w.chain.treasury, wei(1_200));
    w.chain.send(stranger, w.chain.treasury, wei(800));
    expect(await w.tick()).toMatchObject({ result: "read", home: 0, unclaimed: 2 });
    expect(await w.out()).toBe(3_000);
    const rows = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ben, reason: "" })).toMatchObject({ ok: false, status: 400 });
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: "nobody", reason: "a guess" })).toMatchObject({ ok: false, status: 404 });
    const press = () => assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ben, reason: "Ben showed the transaction" });
    expect((await Promise.all([press(), press()])).filter((r) => r.ok)).toHaveLength(1);
    expect([await w.here("ben"), await w.out()]).toEqual([11_200, 1_800]);
    // The stewards send the other one back on Hypha. It is somebody's there again, and nothing here moves.
    w.chain.send(w.chain.treasury, stranger, wei(800));
    expect(await w.tick()).toMatchObject({ result: "read" });
    expect(await repo.moveById(pool, rows[1].id)).toMatchObject({ state: "refunded" });
    expect(await w.out()).toBe(1_800);
  });

  it("never rounds: an amount too fine for the ledger waits for a steward", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.send(w.at.ana, w.chain.treasury, wei(250) + BigInt(1));
    w.chain.send(w.at.ana, w.chain.treasury, BigInt(7));
    w.chain.send(hex(0x999), w.chain.treasury, BigInt(0));
    expect(await w.tick()).toMatchObject({ result: "read", home: 0, unclaimed: 2 });
    const rows = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    expect(rows.map((m) => [m.units, m.wei])).toEqual([[250, wei(250) + BigInt(1)], [0, BigInt(7)]]);
    expect(await assignUnclaimed(w.ctx, { id: rows[1].id, userId: w.ids.ana, reason: "hers" })).toMatchObject({ ok: false, code: "hypha.arrivalTooSmall" });
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ana, reason: "hers" })).toMatchObject({ ok: true });
    expect(await w.here("ana")).toBe(9_250);
    // A whole amount after it still comes home by itself.
    w.chain.send(w.at.ana, w.chain.treasury, wei(100));
    expect(await w.tick()).toMatchObject({ home: 1 });
  });

  // ── A chain that says nothing, and proposals ───────────────────────────────

  it("changes nothing while the chain does not answer, or answers for another chain", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 1_000);
    const id = await w.list();
    const before = await w.link();
    w.chain.mint(w.at.ana, wei(1_000));
    for (const quiet of ["chainId", "finalizedBlock", "transfers", "supply", "balance"]) {
      w.chain.mute = new Set([quiet]);
      expect(await w.tick(), quiet).toMatchObject({ result: "unknown" });
    }
    w.chain.mute = new Set();
    w.chain.silent = true;
    expect(await checkList(w.ctx, id)).toMatchObject({ ok: true, check: { result: "unknown" } });
    expect(await closeList(w.ctx, { id, confirm: "close" })).toMatchObject({ ok: false, status: 503 });
    const mine = (await myBridge({ ...w.ctx }, w.ids.ana)).tokens.find((t) => t.slug === w.slug);
    expect(mine?.onHypha, "no answer is not a zero").toBeNull();
    w.chain.silent = false;
    w.chain.id = 1;
    expect(await w.tick()).toMatchObject({ result: "unknown" });
    w.chain.id = CHAIN;
    expect(await w.link()).toEqual(before);
    expect((await w.moves("ana"))[0].state).toBe("listed");
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
  });

  it("gives lines back only when their proposal can never pass, and never when it ran", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 1_000);
    const id = await w.list();
    const p = w.chain.propose("601", [{ address: w.at.ana, wei: wei(1_000) }]);
    await w.tick();
    expect(await closeList(w.ctx, { id, confirm: "close" }), "it is on Hypha").toMatchObject({ ok: false, code: "hypha.listPublished" });

    // Hypha can mark a proposal that ran as expired. It still ran.
    p.executed = true;
    p.expired = true;
    w.chain.mute = new Set(["transfers"]);
    await settleLists(w.ctx, w.slug);
    w.chain.mute = new Set();
    expect((await w.moves("ana"))[0].state).toBe("listed");
    w.chain.mint(w.at.ana, wei(1_000));
    await w.tick();
    expect((await w.moves("ana"))[0].state).toBe("confirmed");
    expect(await w.here("ana")).toBe(9_000);

    // One that really ran out gives the line back to the queue, and then it can be cancelled.
    await w.move("ana", 500);
    const second = await w.list();
    const q = w.chain.propose("602", [{ address: w.at.ana, wei: wei(500) }]);
    await w.tick();
    q.expired = true;
    w.chain.mute = new Set(["proposal"]);
    await w.tick();
    expect((await w.moves("ana"))[0].state, "unread is not dead").toBe("listed");
    w.chain.mute = new Set();
    await w.tick();
    expect(await repo.batchById(pool, second)).toMatchObject({ state: "dead" });
    const [row] = await w.moves("ana");
    expect(row.state).toBe("held");
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: row.id })).toMatchObject({ ok: true });
    expect(await w.here("ana")).toBe(9_000);
  });

  it("says whether a proposal is the list, and what differs", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 1_000);
    await w.move("ben", 200);
    const id = await w.list();
    expect(await checkList(w.ctx, id)).toMatchObject({ check: { result: "not_found" } });
    w.chain.propose("701", [{ address: w.at.ana, wei: wei(1_001) }, { address: w.at.ben, wei: wei(200) }]);
    const differs = await checkList(w.ctx, id);
    expect(differs).toMatchObject({ check: { result: "differs", proposalId: "701" } });
    if (differs.ok && differs.check.result === "differs") expect(differs.check.problems.length).toBeGreaterThan(0);
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "listed", proposalId: null });
    w.chain.propose("702", [{ address: w.at.ana, wei: wei(1_000) }, { address: w.at.ben, wei: wei(200) }]);
    const same = await checkList(w.ctx, id);
    expect(same).toMatchObject({ check: { result: "matches", proposalId: "702" } });
    if (same.ok && same.check.result === "matches") expect(same.check.warnings.join(" ")).toMatch(/Proposal 701/);
    w.chain.propose("703", [{ address: w.at.ana, wei: wei(1_000) }, { address: w.at.ben, wei: wei(200) }]);
    const twice = await checkList(w.ctx, id);
    if (twice.ok && twice.check.result === "matches") expect(twice.check.warnings.join(" ")).toMatch(/Vote for one of them only/);
    expect((await adminBridge(w.ctx, async () => null)).batches.find((b) => b.id === id)?.check).toMatchObject({ result: "matches" });
  });

  it("closes a list nobody published, on a typed word, and the lines wait for the next one", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 1_000);
    const id = await w.list();
    expect(await closeList(w.ctx, { id, confirm: "yes" })).toMatchObject({ ok: false, status: 400 });
    const both = await Promise.all([closeList(w.ctx, { id, confirm: "close" }), closeList(w.ctx, { id, confirm: "close" })]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect((await w.moves("ana"))[0].state).toBe("held");
    expect(await w.out(), "closing a list gives nothing back by itself").toBe(1_000);

    // The closed list is published all the same. That mint is on no list, so the token stops, and the waiting
    // move cannot be cancelled into a second copy. A steward starting it again settles the line.
    w.chain.mint(w.at.ana, wei(1_000));
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    const [row] = await w.moves("ana");
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: row.id })).toMatchObject({ ok: false, code: "hypha.cancelWaits" });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "The closed list was published after all" })).toMatchObject({ ok: true });
    expect((await w.moves("ana"))[0].state).toBe("confirmed");
    expect([await w.here("ana"), await w.out()]).toEqual([9_000, 1_000]);
  });

  // ── Linking ────────────────────────────────────────────────────────────────

  it("links only a new, sendable token of the space named, and reads the treasury itself", async () => {
    const w = await world([], { link: false });
    const link = () => linkToken(w.ctx, { slug: w.slug, contract: w.chain.contract.toUpperCase().replace("0X", "0x"), spaceId: SPACE, by: "s" });
    const with_ = async (facts: Partial<TokenFacts>) => { w.chain.facts = facts; const r = await link(); w.chain.facts = {}; return r; };
    expect(await with_({ autoMinting: true })).toMatchObject({ ok: false, code: "hypha.contractAutoMints" });
    expect(await with_({ transferable: false })).toMatchObject({ ok: false, code: "hypha.contractNotTransferable" });
    expect(await with_({ executor: hex(0x123) })).toMatchObject({ ok: false, code: "hypha.contractOtherSpace" });
    expect(await with_({ spaceId: "8" })).toMatchObject({ ok: false, code: "hypha.contractOtherSpace" });
    expect(await with_({ decimals: 6 })).toMatchObject({ ok: false, code: "hypha.contractDecimals" });
    expect(await with_({ totalSupply: BigInt(1) })).toMatchObject({ ok: false, code: "hypha.contractHasSupply" });
    w.chain.silent = true;
    expect(await link()).toMatchObject({ ok: false, status: 503 });
    w.chain.silent = false;
    expect(await linkToken({ ...w.ctx, moduleOn: false }, { slug: w.slug, contract: w.chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: false, code: "hypha.moduleOff" });
    expect(await link()).toMatchObject({ ok: true });
    expect(await w.link()).toMatchObject({ state: "linked", canMove: false, chainId: CHAIN, bridgeAddress: w.chain.treasury, contract: w.chain.contract, scanBlock: w.chain.head });
    const other = await world([], { link: false });
    expect(await linkToken({ ...other.ctx, chain: w.chain }, { slug: other.slug, contract: w.chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: false, code: "hypha.contractTaken" });
    expect(await linkWallet(w.ctx, { userId: "x", address: w.chain.treasury, confirmAddress: w.chain.treasury, by: "s" })).toMatchObject({ ok: false });
  });

  it("plans a new credit token where the village's dial or the person says, and refuses an open-ended supply", async () => {
    const t = { slug: "sunny", name: "Sunny Day", kind: "credit" };
    const stays = { prepared: null, home: "village" };
    expect(preparedFor({}, t, true), "with the module on, Hypha is where a token is made unless somebody says otherwise").toMatchObject({ home: "both", prepared: { symbol: "SUNNY" } });
    expect(preparedFor({}, t, false), "with it off, nothing is").toEqual(stays);
    expect(preparedFor({ home: "hypha" }, t, true)).toMatchObject({ home: "hypha", prepared: { symbol: "SUNNY" } });
    await setVariable(pool, "hypha.tokens_home", "village");
    expect(preparedFor({}, t, true)).toEqual(stays);
    await setVariable(pool, "hypha.tokens_home", "both");
    expect(preparedFor({ home: "village" }, t, true)).toEqual(stays);
    expect(preparedFor({ symbol: "SUN", maxSupply: 5000 }, t, true)).toEqual({ prepared: { name: "Sunny Day", symbol: "SUN", maxSupply: 5000 }, home: "both" });
    expect(preparedFor({}, t, true)).toEqual({ prepared: { name: "Sunny Day", symbol: "SUNNY", maxSupply: 1_000_000 }, home: "both" });
    expect(preparedFor({ villageOnly: true }, t, true)).toEqual(stays);
    expect(preparedFor({}, t, false)).toEqual(stays);
    expect(preparedFor({}, { ...t, kind: "voice" }, true)).toEqual(stays);
    expect(preparedFor({ symbol: "SUN", maxSupply: 0 }, t, true)).toMatchObject({ code: "hypha.supplyShape" });
    expect(preparedFor({ symbol: "s1", maxSupply: 5 }, t, true)).toMatchObject({ code: "hypha.symbolShape" });
    const w = await world([], { link: false });
    await planOnHypha(pool, w.slug, { name: "Coin", symbol: "COIN", maxSupply: 10 });
    expect(await w.link()).toMatchObject({ state: "pending", contract: null, prepared: { symbol: "COIN", maxSupply: 10 } });
  });

  // ── People coming and going ────────────────────────────────────────────────

  it("keeps a member from leaving, and from changing wallet, while a move is on its way", async () => {
    const w = await world(["ana"]);
    const r = await w.move("ana", 1_000);
    if (!r.ok) throw new Error(r.error);
    const blocking = async () => blockingStates(await exitOpenState(pool, w.ids.ana, [])).map((s) => s.domain);
    expect(await blocking()).toContain("hypha-moves");
    expect((await hyphaBridgeOpenState(pool)).count).toBeGreaterThan(0);
    const next = hex(0xdef000 + n);
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: next, by: "s" })).toMatchObject({ ok: false, code: "hypha.walletBusy" });
    expect(await retireWallet(w.ctx, w.ids.ana)).toMatchObject({ ok: false, code: "hypha.walletBusy" });
    await cancelMove(w.ctx, { userId: w.ids.ana, id: r.move.id });
    expect(await blocking()).not.toContain("hypha-moves");
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: w.at.ana, by: "s" })).toMatchObject({ ok: false, code: "hypha.walletTwice" });
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: next, by: "s" })).toMatchObject({ ok: true });
  });

  it("gives a waiting move back and forgets the addresses when a member is erased", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    await w.move("ana", 300);
    const mine = await exportHyphaBridge(pool, w.ids.ana);
    expect([mine.wallets.length, mine.moves.length]).toEqual([1, 2]);
    await forgetHyphaBridgeFor(pool, w.ids.ana);
    await forgetHyphaBridgeFor(pool, w.ids.ana);
    expect([await w.here("ana"), await w.out()]).toEqual([9_000, 1_000]);
    expect(await repo.walletAt(pool, w.at.ana)).toBeNull();
    expect((await w.moves("ana")).every((m) => m.address === "")).toBe(true);
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    expect(await w.tick()).toMatchObject({ result: "read", home: 0, unclaimed: 1 });
  });

  it("reads every linked token in one run, and a run with nothing new changes nothing", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 100);
    await pool.query("UPDATE hypha_links SET state = 'pending' WHERE token_slug <> ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    w.chain.send(w.at.ana, w.chain.treasury, wei(100));
    w.chain.head += 6_500;
    const report = await runBridge(w.ctx);
    expect(report.tokens).toEqual([{ slug: w.slug, outcome: expect.objectContaining({ result: "read", home: 1, toBlock: w.chain.head }) }]);
    expect((await runBridge(w.ctx)).tokens[0].outcome).toMatchObject({ result: "read", home: 0, arrived: 0 });
    w.chain.mint(w.at.ana, wei(1));
    expect((await runBridge(w.ctx)).stopped).toHaveLength(1);
    expect((await runBridge(w.ctx)).stopped, "told once").toHaveLength(0);
  });

  it("catches up over several runs after a long silence, and pays what it is sure of on the way", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.send(w.at.ana, w.chain.treasury, wei(400));
    w.chain.head += 450_000;
    // An ordinary node keeps no old balances, so the first run must not need one.
    w.chain.mute = new Set(["supply", "balance"]);
    expect(await w.tick()).toMatchObject({ result: "read", complete: false, home: 1 });
    w.chain.mute = new Set();
    expect(await w.tick()).toMatchObject({ result: "read", complete: true, home: 0, toBlock: w.chain.head });
    expect([await w.here("ana"), await w.out()]).toEqual([9_400, 600]);
  });

  // ── The doors ──────────────────────────────────────────────────────────────

  describe("over HTTP", () => {
    let server: http.Server;
    let base = "";
    const chain = new FakeChain(hex(0xc9999), hex(0xe9999));
    /** Who is asking, by the `x-as` header: a member, or the steward who may mint. */
    const stewards = new Set<string>();
    const told: string[] = [];
    const call = async (as: string, method: string, path: string, body?: object) => {
      const res = await fetch(`${base}${path}`, { method, headers: { "x-as": as, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); // module-review-ok: the test calling its own server on this machine
      return { status: res.status, body: (await res.json()) as any };
    };

    beforeAll(async () => {
      const app = express();
      app.use(express.json());
      const users = usersRepo(pool);
      const authedUser = async (req: any) => (req.headers["x-as"] ? users.byId(String(req.headers["x-as"])) : null);
      const may = async (req: any) => stewards.has(String(req.headers["x-as"]));
      register(app, {
        chain,
        authedUser,
        getPool: () => pool,
        members: users,
        overLimit: async () => false,
        isAdmin: async () => false,
        mayStillSee: may,
        guardCapability: async (req: any, res: any) => (await may(req)) || (res.status(401).json({ error: "auth_required" }), false),
        notifyAdmins: async (_t: string, title: string) => { told.push(title); },
      } as any);
      // What server/index.ts mounts after these doors: the module is off in this schema, so nothing below it answers.
      app.use("/api/hypha", (_req, res) => void res.status(404).json({ error: "module_disabled" }));
      server = app.listen(0, "127.0.0.1");
      await new Promise((r) => server.once("listening", r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => new Promise((r) => server.close(r)));

    it("answers a member with the module off, lets them cancel, and closes only the way out", async () => {
      const w = await world(["ana"]);
      const held = await w.move("ana", 700);
      if (!held.ok) throw new Error(held.error);
      expect((await call("", "GET", "/api/hypha/bridge/me")).status).toBe(401);
      const me = await call(w.ids.ana, "GET", "/api/hypha/bridge/me");
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ moduleOn: false, mode: "live", wallet: { address: w.at.ana, proof: "steward-checked" } });
      expect(me.body.moves[0]).toMatchObject({ id: held.move.id, state: "held", units: 700, direction: "out" });
      const out = await call(w.ids.ana, "POST", "/api/hypha/bridge/move", { token: w.slug, units: 100, nonce: "http-press-1" });
      expect(out).toMatchObject({ status: 409, body: { code: "hypha.bridgeClosed" } });
      expect(await call(w.ids.ana, "POST", `/api/hypha/bridge/moves/${held.move.id}/cancel`, {})).toMatchObject({ status: 200, body: { move: { state: "refunded" } } });
    });

    it("keeps every steward's door behind the minting power, and writes each act down", async () => {
      const w = await world(["ana", "stew"], { wallets: false });
      const doors: Array<[string, string, object?]> = [
        ["GET", ""], ["POST", "/links"], ["POST", `/links/${w.slug}/can-move`], ["POST", `/links/${w.slug}/release`], ["POST", "/wallets"],
        ["POST", `/wallets/${w.ids.ana}/retire`], ["POST", "/batches"], ["POST", "/batches/x/check"], ["POST", "/batches/x/close"], ["POST", "/run"], ["POST", "/unclaimed/x/assign"],
      ];
      for (const [method, path] of doors) expect((await call(w.ids.ana, method, `/api/admin/hypha/bridge${path}`, method === "GET" ? undefined : {})).status, path).toBe(401);
      stewards.add(w.ids.stew);
      const bad = await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/wallets", { userId: "nobody", address: w.at.ana, confirmAddress: w.at.ana });
      expect(bad.status).toBe(404);
      expect(await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/wallets", { userId: w.ids.ana, address: w.at.ana, confirmAddress: w.at.ana })).toMatchObject({ status: 200 });
      const page = await call(w.ids.stew, "GET", "/api/admin/hypha/bridge");
      expect(page.status).toBe(200);
      expect(page.body.wallets).toContainEqual({ userId: w.ids.ana, name: "Name ana", address: w.at.ana, proof: "steward-checked", active: true });
      expect((await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/run", {})).status).toBe(200);
      const [trail] = await pool.query<any[]>("SELECT text, actor_user_id, audience FROM health_events WHERE entity_ref = ? AND text LIKE 'hypha-bridge:%'", [w.ids.ana]); // module-review-ok: reading back the scratch schema this suite provisioned
      expect(trail).toEqual([{ text: "hypha-bridge:wallet-linked", actor_user_id: w.ids.stew, audience: "admin" }]);
    });
  });
});

describe.skipIf(!configured)("before the village has started", () => {
  it("adds no way to make tokens: the account is no faucet, and issuing still waits for the launch vote", async () => {
    const db = await provisionTestDb({ gameStarted: false });
    const pool = testPool(db, { connectionLimit: 2 }); // module-review-ok: the S5 scratch-schema harness pool
    try {
      await loadTokenRegistry(pool);
      const give = (from: string) => postTransfer(pool, { from, to: memberAccount("someone"), tokenType: "credits", amount: 5, source: "hypha_home", idempotencyKey: `early-${from}` });
      expect(await give(MINT_FAUCET)).toMatchObject({ ok: false });
      expect((await give(HYPHA_BRIDGE_ACCOUNT)).error).toMatch(/insufficient/);
      expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
    } finally {
      await pool.end();
      await db.drop();
    }
  }, 120_000);
});
