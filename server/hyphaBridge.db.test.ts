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
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HYPHA_BRIDGE_ACCOUNT, MAX_BATCH_LINES, unitsToWei } from "../shared/hyphaBridge";
import { asIfBeforeLaunch, testPool, provisionTestDb, testDbConfigured, type TestDb } from "./db/testDb";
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
  freeWallet,
  hyphaBridgeOpenState,
  linkToken,
  linkWallet,
  makeList,
  planOnHypha,
  preparedFor,
  requestMove,
  type BridgeCtx,
} from "./lib/hypha/bridge";
import type { BridgeChain, ChainTransfer, ProposalFacts, TokenFacts } from "./lib/hypha/bridgePort";
import { assignUnclaimed, closeArrival, releaseToken, runBridge, settleLists, verifyToken } from "./lib/hypha/bridgeVerify";
import { adminBridge, exportHyphaBridge, myBridge } from "./lib/hypha/bridgeViews";
import { askToLink, confirmAsk, sayMine, unlinkMine } from "./lib/hypha/people";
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
  /** How many of the newest blocks are not settled yet. */
  behind = 0;
  async finalizedBlock() { return this.say("finalizedBlock", this.head - this.behind); }
  async latestBlock() { return this.say("latestBlock", this.head); }
  async tokenFacts(): Promise<TokenFacts | null> {
    return this.say("tokenFacts", {
      name: "T", symbol: "T", decimals: 18, totalSupply: -this.heldAt(ZERO, this.head), transferable: true, autoMinting: false,
      regular: true, credit: false, selling: false, executor: this.treasury, spaceId: SPACE, ...this.facts,
    });
  }
  async spaceExecutor() { return this.say("spaceExecutor", this.treasury); }
  async supply(_c: string, block: number) { return this.say("supply", -this.heldAt(ZERO, block)); }
  async balance(_c: string, holder: string, block: number) { return this.say("balance", this.heldAt(holder, block)); }
  /** Events this node leaves out of its answers, without a word about it. */
  leftOut = new Set<string>();
  async transfers(_c: string, from: number, to: number, unsettled = false) {
    if (!unsettled && to > this.head - this.behind) return null;
    if (to - from >= 2_000) throw new Error("asked for more than 2000 blocks at once");
    return this.say("transfers", this.log.filter((t) => t.block >= from && t.block <= to && !this.leftOut.has(t.txHash)));
  }
  async proposalsSince(_s: string, from: number, unsettled = false) { return this.say("proposalsSince", this.proposals.filter((p) => p.block >= from && p.block <= this.head - (unsettled ? 0 : this.behind))); }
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
    if (opts.wallets !== false) for (const p of people) {
      expect(await linkWallet(ctx, { userId: ids[p], address: at[p], confirmAddress: at[p], by: "steward" })).toMatchObject({ ok: true });
      expect(await sayMine(ctx, { userId: ids[p], address: at[p] })).toMatchObject({ ok: true });
    }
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

  /** The member's own way to another wallet: they ask, and a steward who looked says yes. */
  async function changeWallet(w: Awaited<ReturnType<typeof world>>, p: string, address: string) {
    const ask = await askToLink(w.ctx, { userId: w.ids[p], address, profile: "" });
    if (!ask.ok) throw new Error(ask.error);
    expect(await confirmAsk(w.ctx, { id: ask.id, address, by: "steward" })).toMatchObject({ ok: true });
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
    await setVariable(pool, "hypha.bridge_mode", "live");
    // This schema's Game has started, so the village has said which space is its own.
    await setVariable(pool, "hypha.space_id", SPACE);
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
    await pool.query("UPDATE hypha_links SET scan_block = ?, scan_supply = '0', scan_treasury = '0' WHERE token_slug = ?", [before, w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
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
    // Kept with its code and values, so a page can say it in the reader's language.
    expect((await w.link()).reasons).toMatchObject([
      { error: expect.stringMatching(/^40 was made on Hypha for 0x[0-9a-f]{40}, and no list here asked for it/), code: "hypha.stopNotListed", values: { amount: "40", address: w.at.ben } },
    ]);
    expect([await w.here("ana"), await w.here("ben"), await w.out()]).toEqual([6_000, 10_000, 4_000]);
    // Both directions stay stopped, and the next look changes nothing.
    expect(await w.move("ben", 100)).toMatchObject({ ok: false, code: "hypha.tokenStopped" });
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect((await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ canMove: false, homeAddress: null, reason: { code: "hypha.tokenStopped", values: { name: expect.any(String) } } });

    // A person starts it again. The extra that came back is settled and pays nobody, and what Ana sent is hers.
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: " " })).toMatchObject({ ok: false, status: 400 });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "A mistake on Hypha, sent back since" })).toMatchObject({ ok: true });
    expect([await w.here("ana"), await w.here("ben"), await w.out()]).toEqual([7_000, 10_000, 3_000]);
    expect((await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug)).toEqual([]);
    expect(await w.tick()).toMatchObject({ result: "read", home: 0, unclaimed: 0 });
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
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: next, by: "s" }), "hers to change, and nobody else's").toMatchObject({ ok: false, code: "hypha.walletTheirs" });
    expect(await repo.activeWallet(pool, w.ids.ana)).toMatchObject({ address: w.at.ana });
    await changeWallet(w, "ana", next);
    await unlinkMine(w.ctx, w.ids.ben);
    expect(await linkWallet(w.ctx, { userId: w.ids.ben, address: w.at.ana, confirmAddress: w.at.ana, by: "s" }), "an address never changes hands").toMatchObject({ ok: false, code: "hypha.walletTaken" });
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    await w.tick();
    expect(await w.here("ana")).toBe(10_000);
    expect(await unlinkMine(w.ctx, w.ids.ana)).toMatchObject({ ok: true });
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
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ben, reason: "", by: "s" })).toMatchObject({ ok: false, status: 400 });
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: "nobody", reason: "a guess", by: "s" })).toMatchObject({ ok: false, status: 404 });
    const press = () => assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ben, reason: "Ben showed the transaction", by: "s" });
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
    expect(await assignUnclaimed(w.ctx, { id: rows[1].id, userId: w.ids.ana, reason: "hers", by: "s" })).toMatchObject({ ok: false, code: "hypha.arrivalTooSmall" });
    expect(await assignUnclaimed(w.ctx, { id: rows[0].id, userId: w.ids.ana, reason: "hers", by: "s" })).toMatchObject({ ok: true });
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
    if (same.ok && same.check.result === "matches") expect(same.check.warnings.map((w) => w.error).join(" ")).toMatch(/Proposal 701/);
    w.chain.propose("703", [{ address: w.at.ana, wei: wei(1_000) }, { address: w.at.ben, wei: wei(200) }]);
    const twice = await checkList(w.ctx, id);
    if (twice.ok && twice.check.result === "matches") expect(twice.check.warnings.map((w) => w.error).join(" ")).toMatch(/Vote for one of them only/);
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

  it("gives nothing back that Hypha may already have made, whether or not a list ever asked for it", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ben", 2_000);
    const asked = await w.move("ana", 6_000);
    if (!asked.ok) throw new Error(asked.error);
    const cancel = () => cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id });
    // Made by hand on Hypha, on no list. Nobody here has read it yet, and then the token is stopped for it.
    w.chain.mint(w.at.ana, wei(6_000));
    expect(await cancel(), "it is there already").toMatchObject({ ok: false, code: "hypha.cancelWaits" });
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await cancel(), "the token is stopped").toMatchObject({ ok: false, code: "hypha.cancelWaits" });
    expect(await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain), "not even for somebody who leaves").toEqual([w.slug]);
    expect([await w.here("ana"), await w.out()]).toEqual([4_000, 8_000]);
    // So a steward can still match the one to the other, and nobody else's way home is blocked.
    w.chain.send(w.at.ben, w.chain.treasury, wei(2_000));
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "It is the move Ana asked for" })).toMatchObject({ ok: true });
    expect((await w.moves("ana"))[0].state).toBe("confirmed");
    expect(await w.here("ben")).toBe(10_000);
    expect(await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain)).toEqual([]);
  });

  it("gives nothing back that was made in a block that has not settled, or paid out of the treasury, in any amount", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ben", 5_000);
    w.chain.send(w.at.ben, w.chain.treasury, wei(5_000));
    await w.tick();
    const asked = await w.move("ana", 6_000);
    if (!asked.ok) throw new Error(asked.error);
    const cancel = () => cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id });
    w.chain.behind = 2;
    w.chain.mint(w.at.ana, wei(6_000));
    expect(await cancel(), "she has it there already").toMatchObject({ ok: false, code: "hypha.cancelWaits" });
    expect(await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain)).toEqual([w.slug]);
    // That block is undone, and the treasury pays her something else instead.
    w.chain.log.pop();
    w.chain.send(w.chain.treasury, w.at.ana, wei(4_000));
    expect(await cancel()).toMatchObject({ ok: false, code: "hypha.cancelWaits" });
    w.chain.log.pop();
    expect([await w.here("ana"), await w.out()]).toEqual([4_000, 6_000]);
    expect(await cancel(), "and nothing is there any more").toMatchObject({ ok: true });
  });

  it("waits for a chain that answers and has not said everything, for a cancel and for an erasure", async () => {
    const w = await world(["ana"]);
    const asked = await w.move("ana", 6_000);
    if (!asked.ok) throw new Error(asked.error);
    const cancel = () => cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id });
    // Yesterday's books, and a node that takes its time over each page.
    w.chain.head += 43_200;
    w.chain.mint(w.at.ana, wei(6_000));
    const real = w.chain.transfers.bind(w.chain);
    w.chain.transfers = async (...a: Parameters<typeof real>) => { await new Promise((r) => setTimeout(r, 500)); return real(...a); };
    expect(await cancel()).toMatchObject({ ok: false, code: "hypha.cancelAgain" });
    w.chain.transfers = real;
    for (const quiet of ["latestBlock", "transfers", "chainId"]) {
      w.chain.mute = new Set([quiet]);
      expect(await cancel(), quiet).toMatchObject({ ok: false, code: "hypha.cancelAgain" });
    }
    expect(await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain)).toEqual([w.slug]);
    w.chain.mute = new Set();
    w.chain.id = 1;
    expect(await cancel(), "another chain says nothing about this token").toMatchObject({ ok: false, code: "hypha.cancelAgain" });
    w.chain.id = CHAIN;
    expect([await w.here("ana"), await w.out()]).toEqual([4_000, 6_000]);
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "It is the move Ana asked for" })).toMatchObject({ ok: true });
    expect((await w.moves("ana"))[0].state).toBe("confirmed");
  }, 30_000);

  it("cancels while the chain says nothing, because nothing says it was made", async () => {
    const w = await world(["ana"]);
    const asked = await w.move("ana", 500);
    if (!asked.ok) throw new Error(asked.error);
    w.chain.silent = true;
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id })).toMatchObject({ ok: true });
    w.chain.silent = false;
  });

  it("counts nothing from an answer that leaves an event out, and reads it again until it adds up", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 5_000);
    const before = await w.link();
    const home = w.chain.send(w.at.ana, w.chain.treasury, wei(5_000));
    w.chain.leftOut.add(home.txHash);
    expect(await w.tick()).toMatchObject({ result: "unknown", why: expect.stringContaining("does not add up") });
    expect(await w.link(), "nothing moved on").toEqual(before);
    w.chain.head += 500;
    w.chain.leftOut.clear();
    expect(await w.tick()).toMatchObject({ result: "read", home: 1 });
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);

    // A listed mint left out while as much comes home: the two hide each other in what people hold, and not in the two figures.
    await w.cross("ben", 1_000);
    await w.move("ana", 1_000);
    const id = await w.list();
    w.chain.execute(w.chain.propose("991", [{ address: w.at.ana, wei: wei(1_000) }]));
    w.chain.leftOut.add(w.chain.log.at(-1)!.txHash);
    w.chain.send(w.at.ben, w.chain.treasury, wei(1_000));
    expect(await w.tick()).toMatchObject({ result: "unknown" });
    w.chain.leftOut.clear();
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1, home: 1 });
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "executed" });
  });

  it("stops the token after an hour of answers that do not add up, and at once when more is there than ever left", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.leftOut.add(w.chain.send(w.at.ana, w.chain.treasury, wei(400)).txHash);
    const clock = vi.spyOn(Date, "now");
    const real = clock.getMockImplementation() ?? (() => new Date().getTime());
    try {
      expect(await w.tick()).toMatchObject({ result: "unknown" });
      const now = real();
      clock.mockImplementation(() => now + 59 * 60_000);
      expect(await w.tick()).toMatchObject({ result: "unknown" });
      clock.mockImplementation(() => now + 61 * 60_000);
      expect(await w.tick()).toMatchObject({ result: "stopped", reason: expect.stringContaining("has not added up") });
    } finally {
      clock.mockRestore();
    }
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "looked" }), "it has to add up first").toMatchObject({ ok: false, code: "hypha.notWhole" });
    w.chain.leftOut.clear();
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "another Base address" })).toMatchObject({ ok: true });

    w.chain.leftOut.add(w.chain.mint(hex(0xbad), wei(50_000)).txHash);
    expect(await w.tick()).toMatchObject({ result: "stopped", reason: expect.stringMatching(/is held on Hypha and only/) });
  });

  it("keeps a list whose lines an open proposal still carries, even one that is not the whole list", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 3_000);
    await w.move("ben", 1_000);
    const id = await w.list();
    const close = () => closeList(w.ctx, { id, confirm: "close" });
    // Ben's row was lost in the upload.
    const half = w.chain.propose("801", [{ address: w.at.ana, wei: wei(3_000) }]);
    expect(await checkList(w.ctx, id)).toMatchObject({ check: { result: "differs", proposalId: "801" } });
    expect(await close()).toMatchObject({ ok: false, code: "hypha.listCarried", values: { id: "801" } });
    // It has run, and the village has not read that yet.
    half.executed = true;
    expect(await close()).toMatchObject({ ok: false, code: "hypha.listCarried" });
    half.executed = false;
    half.withdrawn = true;
    expect(await close()).toMatchObject({ ok: true, returned: 2 });
  });

  it("keeps a list while any open proposal can bring this token to somebody on it, whatever the call is", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ben", 5_000);
    w.chain.send(w.at.ben, w.chain.treasury, wei(5_000));
    await w.tick();
    const word = (x: string | bigint) => (typeof x === "bigint" ? x.toString(16) : x.slice(2)).padStart(64, "0");
    const call = (selector: string, ...words: Array<string | bigint>) => ({ target: w.chain.contract, value: BigInt(0), data: `0x${selector}${words.map(word).join("")}` });
    // Opened by hand before anybody made a list.
    const early = w.chain.propose("900", [{ address: w.at.ana, wei: wei(1) }]);
    const asked = await w.move("ana", 3_000);
    if (!asked.ok) throw new Error(asked.error);
    const id = await w.list();
    const close = () => closeList(w.ctx, { id, confirm: "close" });
    expect(await close()).toMatchObject({ ok: false, code: "hypha.listCarried", values: { id: "900" } });
    early.withdrawn = true;
    const other = hex(0xe5c0);
    const calls = [
      [call("a9059cbb", w.at.ana, wei(3_000))],
      [call("23b872dd", w.chain.treasury, w.at.ana, wei(7))],
      // Inside another contract's call, which names the token and the wallet.
      [{ target: other, value: BigInt(0), data: `0x12345678${word(w.chain.contract)}${word(w.at.ana)}` }],
    ];
    for (const [i, c] of calls.entries()) {
      // Not even settled yet, for the last of them.
      w.chain.behind = i === 2 ? 1 : 0;
      const p = w.chain.propose(String(901 + i), [], { calls: c });
      expect(await close(), c[0].data.slice(0, 10)).toMatchObject({ ok: false, code: "hypha.listCarried", values: { id: p.id } });
      p.withdrawn = true;
    }
    w.chain.behind = 0;
    // One that only changes the token, or pays Ben, holds up nobody on this list.
    w.chain.propose("909", [], { calls: [call("a9059cbb", w.at.ben, wei(10)), { target: w.chain.contract, value: BigInt(0), data: "0x8456cb59" }] });
    w.chain.mute = new Set(["proposalsSince"]);
    expect(await close()).toMatchObject({ ok: false, status: 503 });
    w.chain.mute = new Set();
    expect(await close()).toMatchObject({ ok: true, returned: 1 });
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id })).toMatchObject({ ok: true });
  });

  it("names a finished list's own proposal too, when something else made its lines and it is still open", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 3_000);
    const id = await w.list();
    const line = [{ address: w.at.ana, wei: wei(3_000) }];
    w.chain.propose("831", line);
    await w.tick();
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "published", proposalId: "831" });
    w.chain.mint(w.at.ana, wei(3_000));
    await w.tick();
    await w.tick();
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "executed", alsoOpen: ["831"] });
  });

  it("gives a dead proposal's lines back only when no other open proposal carries one of them", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 3_000);
    await w.move("ben", 1_000);
    await w.list();
    const whole = w.chain.propose("811", [{ address: w.at.ana, wei: wei(3_000) }, { address: w.at.ben, wei: wei(1_000) }]);
    await w.tick();
    const half = w.chain.propose("812", [{ address: w.at.ana, wei: wei(3_000) }]);
    whole.withdrawn = true;
    await w.tick();
    expect((await w.moves("ana"))[0].state).toBe("listed");
    half.expired = true;
    await w.tick();
    expect((await w.moves("ana"))[0].state).toBe("held");
  });

  it("goes on naming a second proposal for a finished list until it can no longer pass", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 3_000);
    const id = await w.list();
    const line = [{ address: w.at.ana, wei: wei(3_000) }];
    const twin = w.chain.propose("821", line);
    w.chain.execute(w.chain.propose("822", line));
    w.chain.propose("823", [{ address: w.at.ana, wei: wei(7) }]);
    await pool.query("UPDATE hypha_links SET state = 'pending' WHERE token_slug <> ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    const again = async () => (await runBridge(w.ctx)).again.filter((a) => a.slug === w.slug);
    expect(await again()).toEqual([{ slug: w.slug, proposalId: "821" }]);
    expect(await repo.batchById(pool, id)).toMatchObject({ state: "executed", alsoOpen: ["821"] });
    expect(await again(), "told once").toEqual([]);
    const shown = async () => (await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug)?.alsoOpen;
    expect(await shown(), "and shown for as long as it is open").toEqual(["821"]);
    twin.withdrawn = true;
    await again();
    expect(await shown()).toEqual([]);
  });

  it("shows what is in every wallet a member ever linked, and the way home from it", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 3_000);
    const mine = async (ctx: BridgeCtx = w.ctx) => (await myBridge(ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)!;
    const next = hex(0xabe000 + n);
    await changeWallet(w, "ana", next);
    expect(await mine()).toMatchObject({ onHypha: 3_000, homeAddress: w.chain.treasury, inWallets: [{ address: next, linked: true, units: 0 }, { address: w.at.ana, linked: false, units: 3_000 }] });
    await unlinkMine(w.ctx, w.ids.ana);
    expect(await mine({ ...w.ctx, moduleOn: false })).toMatchObject({ onHypha: 3_000, homeAddress: w.chain.treasury, inWallets: [{ address: w.at.ana, linked: false, units: 3_000 }] });
    // Unread is not empty, for a wallet something of theirs went to. One nothing ever went to is left out.
    const quiet = new FakeChain(w.chain.contract, w.chain.treasury);
    quiet.silent = true;
    expect(await mine({ ...w.ctx, chain: quiet })).toMatchObject({ onHypha: null, inWallets: [{ address: w.at.ana, linked: false, units: null }] });
    w.chain.send(w.at.ana, w.chain.treasury, wei(3_000));
    await w.tick();
    expect(await mine()).toMatchObject({ onHypha: null, inWallets: [], balance: 10_000 });
  });

  it("says how much waits for a steward to say whose it is, and that a token is stopped", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 3_000);
    w.chain.send(w.at.ana, hex(0x5717b + n), wei(2_000));
    w.chain.send(hex(0x5717b + n), w.chain.treasury, wei(2_000));
    await w.tick();
    expect((await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug)).toMatchObject({ out: 3_000, circulating: 1_000, unclaimed: 2_000 });
    w.chain.mint(w.at.ana, wei(1));
    await w.tick();
    expect((await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ stopped: true, homeAddress: null });
  });

  it("lets nobody give an arrival or a wallet to themselves while another steward could do it", async () => {
    const w = await world(["ana", "ben"], { wallets: false });
    const several = { ...w.ctx, stewards: async () => [w.ids.ana, w.ids.ben] };
    const one = { ...w.ctx, stewards: async () => [w.ids.ana] };
    const own = { userId: w.ids.ana, address: w.at.ana, confirmAddress: w.at.ana, by: w.ids.ana };
    for (const ctx of [several, w.ctx]) expect(await linkWallet(ctx, own)).toMatchObject({ ok: false, code: "hypha.notForYourself" });
    expect(await linkWallet(one, own), "in a village of one steward, and it says so").toMatchObject({ ok: true, alone: true, changed: true });
    expect(await linkWallet(several, { userId: w.ids.ben, address: w.at.ben, confirmAddress: w.at.ben, by: w.ids.ana })).toMatchObject({ ok: true, alone: false });
    const ask = await askToLink(w.ctx, { userId: w.ids.ana, address: hex(0xabf000 + n), profile: "" });
    if (!ask.ok) throw new Error(ask.error);
    expect(await confirmAsk(several, { id: ask.id, address: hex(0xabf000 + n), by: w.ids.ana })).toMatchObject({ ok: false, code: "hypha.notForYourself" });
    expect(await confirmAsk(several, { id: ask.id, address: hex(0xabf000 + n), by: w.ids.ben })).toMatchObject({ ok: true, alone: false });

    await w.cross("ben", 2_000);
    w.chain.send(w.at.ben, hex(0x5717c + n), wei(2_000));
    w.chain.send(hex(0x5717c + n), w.chain.treasury, wei(2_000));
    await w.tick();
    const [row] = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    const mine = { id: row.id, userId: w.ids.ana, reason: "they are mine", by: w.ids.ana };
    expect(await assignUnclaimed(several, mine)).toMatchObject({ ok: false, code: "hypha.notForYourself" });
    expect(await w.here("ana")).toBe(10_000);
    expect(await assignUnclaimed(one, mine)).toMatchObject({ ok: true, alone: true });
    expect(await w.here("ana")).toBe(12_000);
  });

  it("goes by a member's own id to the letter, whatever the database finds", async () => {
    const w = await world(["ana", "ben"], { wallets: false });
    const loud = w.ids.ana.toUpperCase();
    const own = { address: w.at.ana, confirmAddress: w.at.ana, by: w.ids.ana };
    expect(await linkWallet(w.ctx, { ...own, userId: loud })).toMatchObject({ ok: false, code: "common.noSuchMember" });
    expect(await repo.walletAt(pool, w.at.ana)).toBeNull();
    expect(await askToLink(w.ctx, { userId: loud, address: w.at.ana, profile: "" })).toMatchObject({ ok: false, code: "common.noSuchMember" });
    expect(await repo.linkRow(pool, w.slug.toUpperCase())).toBeNull();
    await linkWallet(w.ctx, { userId: w.ids.ben, address: w.at.ben, confirmAddress: w.at.ben, by: "s" });
    await w.cross("ben", 2_000);
    const stranger = hex(0x5717d + n);
    w.chain.send(w.at.ben, stranger, wei(2_000));
    w.chain.send(stranger, w.chain.treasury, wei(2_000));
    await w.tick();
    const [row] = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    expect(await assignUnclaimed(w.ctx, { id: row.id, userId: loud, reason: "they are mine", by: w.ids.ana })).toMatchObject({ ok: false, code: "common.noSuchMember" });
    const [accounts] = await pool.query<any[]>("SELECT id FROM ledger_accounts WHERE user_id = ?", [w.ids.ana]); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(accounts.map((a) => a.id)).toEqual([memberAccount(w.ids.ana)]);
  });

  it("lets one arrival that cannot be paid hold up nobody else's, and says so", async () => {
    const w = await world(["ana", "ben", "cyd"]);
    await w.cross("ana", 3_000);
    await w.cross("ben", 2_000);
    await w.cross("cyd", 1_000);
    // A wallet whose owner is no member here to the letter, and one whose posting the ledger breaks off in the middle.
    await pool.query("UPDATE hypha_wallets SET user_id = ? WHERE address = ?", [w.ids.ana.toUpperCase(), w.at.ana]); // module-review-ok: fixture SQL against the S5 scratch schema
    w.chain.send(w.at.ana, w.chain.treasury, wei(1));
    w.chain.send(w.at.cyd, w.chain.treasury, wei(1_000));
    w.chain.send(w.at.ben, w.chain.treasury, wei(2_000));
    const breaking = new Proxy(pool, {
      get(target, key) {
        if (key !== "getConnection") return (target as any)[key]?.bind?.(target) ?? (target as any)[key];
        return async () => {
          const conn = await pool.getConnection();
          return new Proxy(conn, {
            get(c, k) {
              if (k === "query") return async (sql: string, values?: any[]) => {
                if (values?.includes("hypha_home") && values.includes(memberAccount(w.ids.cyd))) throw new Error("the ledger broke off here");
                return c.query(sql, values); // module-review-ok: the harness handing on what the code under test asked
              };
              const v = (c as any)[k];
              return typeof v === "function" ? v.bind(c) : v;
            },
          });
        };
      },
    }) as mysql.Pool;
    await pool.query("UPDATE hypha_links SET state = 'pending' WHERE token_slug <> ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    const report = await runBridge({ ...w.ctx, pool: breaking });
    expect(report.tokens[0].outcome).toMatchObject({ result: "read", home: 1, unclaimed: 2, unpaid: 2 });
    expect(report.unpaid).toEqual([{ slug: w.slug, toBlock: w.chain.head }]);
    expect([await w.here("ana"), await w.here("ben"), await w.here("cyd")]).toEqual([7_000, 10_000, 9_000]);
    const waiting = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    expect(waiting.map((m) => [m.units, m.userId])).toEqual([[1, null], [1_000, null]]);
    expect((await adminBridge(w.ctx, async () => null)).unclaimed.find((u) => u.id === waiting[0].id)?.note).toMatchObject({ code: "hypha.asideNotPaid" });
    expect(await assignUnclaimed(w.ctx, { id: waiting[1].id, userId: w.ids.cyd, reason: "her own wallet", by: "s" })).toMatchObject({ ok: true });
    expect(await w.here("cyd")).toBe(10_000);
    // A reading that breaks off as a whole is named as well.
    const broken = { ...w.ctx, chain: new Proxy(w.chain, { get: (c, k) => (k === "finalizedBlock" ? async () => { throw new Error("a fault of ours"); } : (c as any)[k]) }) };
    expect((await runBridge(broken)).failed).toEqual([w.slug]);
  });

  it("takes two stewards for an arrival above the line for a grant by hand, sent whole or in parts", async () => {
    const w = await world(["ana", "ben", "cyd", "zoe"], { wallets: false });
    await linkWallet(w.ctx, { userId: w.ids.cyd, address: w.at.cyd, confirmAddress: w.at.cyd, by: "s" });
    const more = await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(w.ids.cyd), tokenType: w.slug, amount: 90_000, source: "stay_comp", idempotencyKey: `more:${w.ids.cyd}` });
    expect(more.ok).toBe(true);
    await w.cross("cyd", 60_000);
    const from = (address: string, ...units: number[]) => { for (const u of units) { w.chain.send(w.at.cyd, address, wei(u)); w.chain.send(address, w.chain.treasury, wei(u)); } };
    from(hex(0x1717a + n), 20_000);
    // 60 and 60 from one address are 120, and the line is 100.
    from(hex(0x1717b + n * 100), 6_000, 6_000);
    from(hex(0x1717c + n * 1000), 10_000);
    await w.tick();
    const rows = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
    const several = { ...w.ctx, stewards: async () => [w.ids.ana, w.ids.ben] };
    const give = (i: number, to: string, by: string, ctx: BridgeCtx = several) => assignUnclaimed(ctx, { id: rows[i].id, userId: w.ids[to], reason: `${by} knows`, by: w.ids[by] });
    const asked = async (i: number) => (await repo.moveById(pool, rows[i].id))!.asked;

    expect(await give(0, "zoe", "ana")).toMatchObject({ ok: true, waits: true });
    expect(await give(0, "zoe", "ana"), "the same one twice is still one").toMatchObject({ ok: true, waits: true });
    expect(await give(0, "cyd", "ben"), "another name is a new word, and no agreement").toMatchObject({ ok: true, waits: true });
    expect(await asked(0)).toEqual({ userId: w.ids.cyd, by: w.ids.ben, why: "ben knows" });
    expect(await give(0, "zoe", "ana")).toMatchObject({ waits: true });
    expect([await w.here("zoe"), await w.out()]).toEqual([10_000, 60_000]);
    expect((await exportHyphaBridge(pool, w.ids.zoe)).arrivals).toMatchObject([{ token_slug: w.slug, units: 20_000, asked_why: "ana knows" }]);
    const seen = (await adminBridge(w.ctx, async (id) => id, w.ids.ben)).unclaimed.find((u) => u.id === rows[0].id);
    expect(seen).toMatchObject({ takesTwo: true, asked: { by: w.ids.ana, mine: false, userId: w.ids.zoe, why: "ana knows" } });
    expect(await give(0, "zoe", "ben", { ...w.ctx, stewards: async () => [w.ids.ben, w.ids.cyd] }), "the first one is no steward any more").toMatchObject({ waits: true });
    expect(await give(0, "zoe", "ana")).toMatchObject({ ok: true, waits: false, alone: false });
    expect(await w.here("zoe")).toBe(30_000);

    expect(await give(1, "zoe", "ana"), "in parts").toMatchObject({ waits: true });
    expect(await give(3, "zoe", "ana"), "exactly the line").toMatchObject({ ok: true, waits: false, alone: false });
    await setVariable(pool, "ledger.admin_mint_cosign_over", "0");
    expect(await give(1, "zoe", "ana"), "0 turns it off").toMatchObject({ ok: true, waits: false });
    await setVariable(pool, "ledger.admin_mint_cosign_over", "100");
    // One steward, or two and the other one is who it goes to: nobody else can agree, and it says so.
    expect(await give(2, "ben", "ana")).toMatchObject({ ok: true, waits: false, alone: true });

    from(hex(0x1717d + n * 1000), 20_000);
    await w.tick();
    const last = (await repo.unclaimedMoves(pool)).find((m) => m.slug === w.slug)!;
    await assignUnclaimed(several, { id: last.id, userId: w.ids.zoe, reason: "hers", by: w.ids.ana });
    await forgetHyphaBridgeFor(pool, w.ids.zoe, w.chain);
    expect((await repo.moveById(pool, last.id))!.asked, "what was said about somebody who left goes with them").toBeNull();
  });

  // ── Linking ────────────────────────────────────────────────────────────────

  // ── What waits is always finished, and never at somebody else's cost ─────────────────

  const waitingIn = async (w: { slug: string }) => (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);

  it("settles the extra of a stopped token as it starts again, so everybody else's tokens go on coming home by themselves", async () => {
    const w = await world(["ana", "ben", "cy"]);
    await w.cross("ben", 4_000);
    await w.cross("cy", 3_000);
    await w.cross("ana", 2_000);
    w.chain.mint(w.at.ana, wei(5_000)); // a mistake on Hypha
    expect(await w.tick()).toMatchObject({ result: "stopped" });
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "looked" })).toMatchObject({ code: "hypha.stillOver" });
    // What the sentence asks for, in two payments, and with some of her own in the second.
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_500));
    w.chain.send(w.at.ana, w.chain.treasury, wei(4_000));
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "the extra is at the treasury" })).toMatchObject({ ok: true, outcome: { home: 1, unclaimed: 0 } });
    expect([await w.here("ana"), (await waitingIn(w)).length]).toEqual([8_500, 0]);
    for (let i = 0; i < 3; i++) {
      w.chain.send(w.at.ben, w.chain.treasury, wei(1_000));
      expect(await w.tick()).toMatchObject({ result: "read", home: 1, unclaimed: 0 });
    }
    w.chain.send(w.chain.treasury, ZERO, wei(5_000));
    w.chain.send(w.at.cy, w.chain.treasury, wei(3_000));
    await w.tick();
    expect([await w.here("ben"), await w.here("cy")]).toEqual([9_000, 10_000]);
  });

  it("closes nothing of an arrival that is covered when a stopped token starts again", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ben", 4_000);
    w.chain.mint(w.at.ana, wei(1_000));
    await w.tick();
    w.chain.send(w.at.ben, ZERO, wei(1_000)); // he destroyed as much of his own
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_000));
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "it adds up" })).toMatchObject({ ok: true, outcome: { home: 1, unclaimed: 0 } });
    expect(await w.here("ana")).toBe(11_000);
  });

  it("settles what waits with what was sent back, in one payment or in parts, and never counts a payment twice", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 4_000);
    await w.cross("ben", 4_000);
    const friend = hex(0xf00d);
    w.chain.send(w.at.ana, friend, wei(3_000));
    w.chain.send(friend, w.chain.treasury, wei(1_000));
    w.chain.send(friend, w.chain.treasury, wei(2_000));
    expect(await w.tick()).toMatchObject({ unclaimed: 2 });
    w.chain.send(w.chain.treasury, friend, wei(2_500));
    await w.tick();
    expect((await waitingIn(w)).map((m) => [m.units, m.wei])).toEqual([[500, wei(500)]]);
    await w.tick();
    expect((await waitingIn(w)).map((m) => m.units)).toEqual([500]);
    w.chain.send(w.at.ben, w.chain.treasury, wei(4_000));
    expect(await w.tick(), "what is covered holds up nobody").toMatchObject({ home: 1 });
    expect(await w.here("ben")).toBe(10_000);
    // Here and back inside one stretch.
    w.chain.send(w.chain.treasury, friend, wei(500));
    w.chain.send(friend, w.chain.treasury, wei(700));
    w.chain.send(w.chain.treasury, friend, wei(700));
    await w.tick();
    expect(await waitingIn(w)).toEqual([]);
  });

  it("gives no arrival out while what waits is more than the treasury stands behind, and a steward closes what is nobody's, never more", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ben", 5_000);
    const friend = hex(0xf11d);
    w.chain.mint(friend, wei(3_000)); // a mistake, and it came back from another address than it went to
    await w.tick();
    const other = hex(0xf12d);
    w.chain.send(friend, other, wei(3_000));
    w.chain.send(other, w.chain.treasury, wei(3_000));
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "the extra is at the treasury" })).toMatchObject({ ok: true });
    w.chain.send(w.at.ben, w.chain.treasury, wei(5_000));
    expect(await w.tick()).toMatchObject({ home: 0, unclaimed: 1, unpaid: 1 });
    const [extra, his] = await waitingIn(w);
    expect([extra.address, his.address]).toEqual([other, w.at.ben]);
    expect((await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug)).toMatchObject({ short: "30", unclaimed: 8_000 });
    for (const [m, p] of [[extra, "ana"], [his, "ben"]] as const) {
      expect(await assignUnclaimed(w.ctx, { id: m.id, userId: w.ids[p], reason: "from the wallet", by: "steward" })).toMatchObject({ ok: false, code: "hypha.arrivalNotCovered", values: { amount: "30" } });
    }
    expect(await closeArrival(w.ctx, { id: extra.id, reason: "", by: "steward" })).toMatchObject({ code: "hypha.closeWhy" });
    expect(await closeArrival(w.ctx, { id: extra.id, reason: "the mistake of the second", by: "steward" })).toMatchObject({ ok: true, rest: false, owner: null });
    expect(await closeArrival(w.ctx, { id: his.id, reason: "I do not like him", by: "steward" }), "what is really there is never closed").toMatchObject({ code: "hypha.arrivalCovered" });
    expect(await assignUnclaimed(w.ctx, { id: his.id, userId: w.ids.ben, reason: "his own wallet", by: "steward" })).toMatchObject({ ok: true });
    expect([await w.here("ana"), await w.here("ben"), await w.out()]).toEqual([10_000, 10_000, 0]);
  });

  it("closes only the part of an arrival that is missing, and takes two stewards above the line", async () => {
    const w = await world(["ana", "ben", "cleo"]);
    await setVariable(pool, "ledger.admin_mint_cosign_over", "20");
    const ctx: BridgeCtx = { ...w.ctx, stewards: async () => [w.ids.ben, w.ids.cleo] };
    try {
      await w.cross("ana", 6_000);
      const friend = hex(0xf21d);
      w.chain.send(w.at.ana, friend, wei(6_000));
      w.chain.send(friend, w.chain.treasury, wei(6_000));
      await w.tick();
      w.chain.send(w.chain.treasury, hex(0xf22d), wei(2_500)); // sent back to another address of theirs
      await w.tick();
      const [row] = await waitingIn(w);
      expect(await closeArrival(ctx, { id: row.id, reason: "sent back to her new wallet", by: w.ids.ben })).toMatchObject({ ok: true, waits: true });
      expect((await adminBridge(ctx, async (id) => id, w.ids.cleo)).unclaimed.find((u) => u.id === row.id)!.asked).toMatchObject({ userId: null, mine: false, by: w.ids.ben });
      expect(await closeArrival(ctx, { id: row.id, reason: "once more", by: w.ids.ben }), "one person twice is one person").toMatchObject({ waits: true });
      expect(await closeArrival(ctx, { id: row.id, reason: "I saw the payment", by: w.ids.cleo })).toMatchObject({ ok: true, waits: false, rest: true });
      expect((await waitingIn(w)).map((m) => [m.units, m.asked])).toEqual([[3_500, null]]);
      const given = { id: row.id, userId: w.ids.ana, reason: "she told us both" };
      await assignUnclaimed(ctx, { ...given, by: w.ids.ben });
      expect(await assignUnclaimed(ctx, { ...given, by: w.ids.cleo })).toMatchObject({ ok: true, waits: false });
      expect([await w.here("ana"), await w.out()]).toEqual([7_500, 2_500]);
    } finally {
      await setVariable(pool, "ledger.admin_mint_cosign_over", "100");
    }
  });

  it("lets no steward close another's arrival while one of their own waits beside it", async () => {
    const w = await world(["ana", "ben", "cleo"]);
    const ctx: BridgeCtx = { ...w.ctx, stewards: async () => [w.ids.ana, w.ids.cleo] };
    await w.cross("ben", 2_000);
    await w.cross("ana", 2_000);
    const other = hex(0xf31d);
    w.chain.send(w.at.ben, other, wei(1_000));
    w.chain.send(other, w.chain.treasury, wei(1_000));
    await w.tick();
    w.chain.send(w.chain.treasury, hex(0xf32d), wei(1_000));
    await w.tick();
    w.chain.send(w.at.ana, w.chain.treasury, wei(500));
    w.chain.send(w.at.ben, w.chain.treasury, wei(1_000));
    await w.tick();
    const rows = await waitingIn(w);
    const his = rows.find((m) => m.address === w.at.ben)!;
    expect(await closeArrival(ctx, { id: his.id, reason: "not needed", by: w.ids.ana })).toMatchObject({ code: "hypha.closeBesideYours" });
    expect(await closeArrival(ctx, { id: rows.find((m) => m.address === other)!.id, reason: "sent back there", by: w.ids.cleo })).toMatchObject({ ok: true });
  });

  it("gives no waiting move back while an open proposal can still make it, for a cancel and for an erasure", async () => {
    const w = await world(["ana", "ben"]);
    const asked = await w.move("ana", 6_000);
    if (!asked.ok) throw new Error(asked.error);
    await w.move("ben", 1_000);
    const p = w.chain.propose("700", [{ address: w.at.ana, wei: wei(6_000) }]); // no list of ours asked for it, and its vote is open
    w.chain.head += 20;
    await w.tick();
    const cancel = (who: "ana" | "ben") => w.moves(who).then(([m]) => cancelMove(w.ctx, { userId: w.ids[who], id: m.id }));
    expect(await cancel("ana")).toMatchObject({ ok: false, code: "hypha.cancelCarried", values: { id: "700" } });
    expect(await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain)).toEqual([w.slug]);
    expect(await cancel("ben"), "it names nobody else").toMatchObject({ ok: true });
    w.chain.mute = new Set(["proposalsSince"]);
    expect(await cancel("ana"), "a chain that answers and did not say").toMatchObject({ code: "hypha.cancelAgain" });
    w.chain.mute = new Set();
    p.withdrawn = true;
    expect(await cancel("ana")).toMatchObject({ ok: true });
    expect(await w.here("ana")).toBe(10_000);
  });

  it("gives nothing back on books that were put back to a day before the list", async () => {
    const w = await world(["ana"]);
    const asked = await w.move("ana", 6_000);
    if (!asked.ok) throw new Error(asked.error);
    const id = await w.list();
    w.chain.propose("702", [{ address: w.at.ana, wei: wei(6_000) }]);
    await w.tick();
    await pool.query("DELETE FROM hypha_batches WHERE id = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("UPDATE hypha_moves SET state = 'held', batch_id = NULL WHERE id = ?", [asked.move.id]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: asked.move.id })).toMatchObject({ code: "hypha.cancelCarried" });
  });

  it("compares a proposal with the lines that still wait, and never calls one a match that makes an arrived line again", async () => {
    const w = await world(["ana", "ben"]);
    await w.move("ana", 3_000);
    await w.move("ben", 1_000);
    const id = await w.list();
    const file = async () => (await adminBridge(w.ctx, async () => null)).batches.find((b) => b.id === id)!;
    expect((await file()).csv).toContain(w.at.ana);
    // Ben's row was lost in the upload, and the stewards passed it.
    w.chain.execute(w.chain.propose("801", [{ address: w.at.ana, wei: wei(3_000) }]));
    expect(await w.tick()).toMatchObject({ result: "read", arrived: 1 });
    expect(await file()).toMatchObject({ csv: `recipient,amount\n${w.at.ben},10\n`, lines: [{ address: w.at.ana, arrived: true }, { address: w.at.ben, arrived: false }] });
    w.chain.propose("802", [{ address: w.at.ana, wei: wei(3_000) }, { address: w.at.ben, wei: wei(1_000) }]);
    const check: any = await checkList(w.ctx, id);
    expect(check.check).toMatchObject({ result: "differs", proposalId: "802" });
    expect(check.check.problems.map((x: any) => x.code)).toContain("hypha.actionArrived");
    w.chain.propose("803", [{ address: w.at.ben, wei: wei(1_000) }]);
    expect((await checkList(w.ctx, id) as any).check).toMatchObject({ result: "matches", proposalId: "803", warnings: [{ values: { id: "802" } }] });
  });

  it("names a proposal older than the list that can still bring one of its lines", async () => {
    const w = await world(["ana", "ben"]);
    w.chain.propose("809", [{ address: w.at.ben, wei: wei(3_000) }]);
    w.chain.propose("810", [{ address: w.at.ana, wei: wei(3_000) }]);
    w.chain.head += 10;
    await w.move("ana", 3_000);
    const id = await w.list();
    w.chain.propose("811", [{ address: w.at.ana, wei: wei(3_000) }]);
    const check: any = await checkList(w.ctx, id);
    expect(check.check).toMatchObject({ result: "matches", proposalId: "811", warnings: [{ code: "hypha.proposalOlderOpen", values: { id: "810" } }] });
  });

  it("tells the admins of a list whose proposal ended, once the other proposals could not be read for hours", async () => {
    const w = await world(["ana"]);
    await w.move("ana", 3_000);
    await w.list();
    const p = w.chain.propose("900", [{ address: w.at.ana, wei: wei(3_000) }]);
    await w.tick();
    p.expired = true;
    w.chain.mute = new Set(["proposalsSince"]);
    const stuck = async () => { const s: string[] = []; await settleLists(w.ctx, w.slug, s); return s; };
    expect(await stuck()).toEqual([]);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 5 * 60 * 60 * 1000);
    try {
      expect(await stuck()).toEqual(["900"]);
    } finally {
      clock.mockRestore();
    }
    expect((await w.moves("ana"))[0].state).toBe("listed");
    w.chain.mute = new Set();
    expect(await stuck()).toEqual([]);
    expect((await w.moves("ana"))[0].state).toBe("held");
  });

  // ── Whose word a wallet stands on ────────────────────────────────────────

  it("pays nothing by itself out of a wallet only a steward has named, until its member says it is theirs", async () => {
    const w = await world(["ana", "ben"]);
    await w.cross("ana", 5_000);
    const typed = hex(0xa11ce);
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [`zoe-${w.slug}`, "Zoe", `zoe-${w.slug}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema
    const zoe = `zoe-${w.slug}`;
    expect(await linkWallet(w.ctx, { userId: zoe, address: typed, confirmAddress: typed, by: "steward" })).toMatchObject({ ok: true });
    w.chain.send(w.at.ana, typed, wei(5_000));
    w.chain.send(typed, w.chain.treasury, wei(1_000));
    expect(await w.tick()).toMatchObject({ home: 0, unclaimed: 1, unpaid: 0 });
    expect((await adminBridge(w.ctx, async () => null)).unclaimed.find((u) => u.token === w.slug)!.note).toMatchObject({ code: "hypha.asideNotSpoken" });
    expect(await sayMine(w.ctx, { userId: zoe, address: w.at.ana }), "another address than the one they have").toMatchObject({ code: "hypha.walletMoved" });
    expect((await myBridge(w.ctx, zoe)).wallet).toMatchObject({ spoken: false });
    expect(await sayMine(w.ctx, { userId: zoe, address: typed })).toMatchObject({ ok: true });
    w.chain.send(typed, w.chain.treasury, wei(1_000));
    expect(await w.tick()).toMatchObject({ home: 1 });
    expect(await balanceOf(pool, memberAccount(zoe), w.slug)).toBe(1_000);
  });

  it("links no address that tokens already came home from before those are settled, and then only to whoever they were given to", async () => {
    const w = await world(["ana", "ben", "cleo"], { wallets: false });
    expect(await linkWallet(w.ctx, { userId: w.ids.ben, address: w.at.ben, confirmAddress: w.at.ben, by: "steward" })).toMatchObject({ ok: true });
    await w.cross("ben", 6_000);
    const other = hex(0x77770001); // his second wallet, which nobody linked
    w.chain.send(w.at.ben, other, wei(6_000));
    w.chain.send(other, w.chain.treasury, wei(1_000));
    await w.tick();
    const link = (p: string) => linkWallet(w.ctx, { userId: w.ids[p], address: other, confirmAddress: other, by: "steward" });
    expect(await link("cleo")).toMatchObject({ ok: false, code: "hypha.walletHasArrivals" });
    const [row] = await waitingIn(w);
    expect(await assignUnclaimed(w.ctx, { id: row.id, userId: w.ids.ben, reason: "he showed us", by: "steward" })).toMatchObject({ ok: true });
    expect(await link("cleo")).toMatchObject({ ok: false, code: "hypha.walletWasSomebodys" });
    await changeWallet(w, "ben", other);
    w.chain.send(other, w.chain.treasury, wei(5_000));
    expect(await w.tick()).toMatchObject({ home: 1 });
    expect([await w.here("ben"), await w.here("cleo")]).toEqual([10_000, 10_000]);
  });

  it("lets another steward take a wrong link away while nothing has crossed through it", async () => {
    const w = await world(["ana", "ben", "cleo"], { wallets: false });
    const ctx: BridgeCtx = { ...w.ctx, stewards: async () => [w.ids.ana, w.ids.cleo] };
    const wrong = hex(0x77770009);
    expect(await linkWallet(ctx, { userId: w.ids.cleo, address: wrong, confirmAddress: wrong, by: w.ids.ana })).toMatchObject({ ok: true });
    expect(await freeWallet(ctx, { address: wrong, by: w.ids.ana }), "the one who made it").toMatchObject({ code: "hypha.freeTakesAnother" });
    expect(await freeWallet(ctx, { address: wrong, by: w.ids.cleo })).toMatchObject({ ok: true, userId: w.ids.cleo });
    expect(await linkWallet(ctx, { userId: w.ids.ben, address: wrong, confirmAddress: wrong, by: w.ids.ana }), "free for whoever it belongs to").toMatchObject({ ok: true });
    expect(await freeWallet(ctx, { address: hex(0x123), by: w.ids.cleo })).toMatchObject({ status: 404 });
    w.at.ben = wrong;
    await w.cross("ben", 1_000);
    expect(await freeWallet(ctx, { address: wrong, by: w.ids.cleo }), "tokens have crossed through it").toMatchObject({ code: "hypha.walletInUse" });
  });

  it("links a token only to the village's own space once the Game has started", async () => {
    const w = await world(["ana"], { link: false });
    const link = (spaceId: string) => linkToken(w.ctx, { slug: w.slug, contract: w.chain.contract, spaceId, by: "steward" });
    try {
      await setVariable(pool, "hypha.space_id", "");
      expect(await link(SPACE)).toMatchObject({ ok: false, status: 409, code: "hypha.spaceNotChosen" });
      await setVariable(pool, "hypha.space_id", "8");
      expect(await link(SPACE)).toMatchObject({ ok: false, status: 409, code: "hypha.spaceIsTheVillages", values: { spaceId: "8" } });
      await setVariable(pool, "hypha.space_id", SPACE);
      expect((await adminBridge(w.ctx, async () => null)).space).toEqual({ id: SPACE, fixed: true });
      expect(await link("")).toMatchObject({ ok: true });
      // Before it, whoever builds the village may still type the number.
      await setVariable(pool, "hypha.space_id", "");
      expect(await asIfBeforeLaunch(pool, () => link(SPACE))).toMatchObject({ ok: true });
    } finally {
      await setVariable(pool, "hypha.space_id", SPACE);
    }
  });

  it("links only a new, sendable token of the space named, and reads the treasury itself", async () => {
    const w = await world([], { link: false });
    const link = () => linkToken(w.ctx, { slug: w.slug, contract: w.chain.contract.toUpperCase().replace("0X", "0x"), spaceId: SPACE, by: "s" });
    const with_ = async (facts: Partial<TokenFacts>) => { w.chain.facts = facts; const r = await link(); w.chain.facts = {}; return r; };
    expect(await with_({ regular: false }), "a kind that says it can be sent and cannot come home").toMatchObject({ ok: false, code: "hypha.contractOtherKind" });
    expect(await with_({ credit: true })).toMatchObject({ ok: false, code: "hypha.contractCredit" });
    expect(await with_({ selling: true })).toMatchObject({ ok: false, code: "hypha.contractSelling" });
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
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: next, by: "s" })).toMatchObject({ ok: false, code: "hypha.walletTheirs" });
    expect(await askToLink(w.ctx, { userId: w.ids.ana, address: next, profile: "" })).toMatchObject({ ok: false, code: "hypha.myWalletBusy" });
    expect(await unlinkMine(w.ctx, w.ids.ana)).toMatchObject({ ok: false, code: "hypha.myWalletBusy" });
    await cancelMove(w.ctx, { userId: w.ids.ana, id: r.move.id });
    expect(await blocking()).not.toContain("hypha-moves");
    expect(await linkWallet(w.ctx, { userId: w.ids.ana, address: next, confirmAddress: w.at.ana, by: "s" })).toMatchObject({ ok: false, code: "hypha.walletTwice" });
    await changeWallet(w, "ana", next);
  });

  it("gives a waiting move back and forgets the addresses when a member is erased", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    await w.move("ana", 300);
    const mine = await exportHyphaBridge(pool, w.ids.ana);
    expect([mine.wallets.length, mine.moves.length]).toEqual([1, 2]);
    await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain);
    await forgetHyphaBridgeFor(pool, w.ids.ana, w.chain);
    expect([await w.here("ana"), await w.out()]).toEqual([9_000, 1_000]);
    expect(await repo.walletAt(pool, w.at.ana)).toBeNull();
    // The moves stay, with what the verifier needs to count each once, and say nothing of who made them.
    expect(await w.moves("ana")).toEqual([]);
    const [left] = await pool.query<any[]>("SELECT user_id, address, tx_hash, state FROM hypha_moves WHERE token_slug = ? ORDER BY move_no", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(left).toMatchObject([{ user_id: null, address: "", state: "confirmed", tx_hash: expect.stringMatching(/^0x/) }, { user_id: null, address: "", state: "refunded" }]);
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

  it("catches up over several runs after a long silence, and pays once the whole of it adds up", async () => {
    const w = await world(["ana"]);
    await w.cross("ana", 1_000);
    w.chain.send(w.at.ana, w.chain.treasury, wei(400));
    w.chain.head += 450_000;
    const before = (await w.link()).scanBlock;
    // An ordinary node keeps no old balances, so the first run must not need one. It writes nothing down either.
    w.chain.mute = new Set(["supply", "balance"]);
    expect(await w.tick()).toMatchObject({ result: "read", complete: false, home: 0 });
    expect([(await w.link()).scanBlock, await w.here("ana")]).toEqual([before, 9_000]);
    w.chain.mute = new Set();
    expect(await w.tick(), "it goes on from where it was").toMatchObject({ result: "read", complete: true, home: 1, toBlock: w.chain.head });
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
    const notices: Array<{ userId: string; words: { key: string } }> = [];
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
        notify: async (x: any) => { notices.push(x); },
        capabilityCtx: async (u: any) => ({ stageIndex: 0, stageIndexOf: () => 0, roleCapabilities: stewards.has(String(u.id)) ? ["token.mint"] : [] }),
        liveHoldersOf: async () => Array.from(stewards),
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

    it("takes a member by the id on their own row, however it was typed, and tells them and every admin", async () => {
      const w = await world(["ana", "ben", "cyd", "zoe"], { wallets: false });
      for (const id of Array.from(stewards)) stewards.delete(id);
      stewards.add(w.ids.ana);
      stewards.add(w.ids.ben);
      const wallet = (userId: string, address: string) => call(w.ids.ana, "POST", "/api/admin/hypha/bridge/wallets", { userId, address, confirmAddress: address });
      for (const typed of [w.ids.ana, w.ids.ana.toUpperCase()]) expect(await wallet(typed, w.at.ana), typed).toMatchObject({ status: 409, body: { code: "hypha.notForYourself" } });
      expect(await wallet(w.ids.cyd.toUpperCase(), w.at.cyd)).toMatchObject({ status: 200 });
      expect(await repo.activeWallet(pool, w.ids.cyd)).toMatchObject({ userId: w.ids.cyd });
      const more = await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(w.ids.cyd), tokenType: w.slug, amount: 90_000, source: "stay_comp", idempotencyKey: `more:${w.ids.cyd}` });
      expect(more.ok).toBe(true);
      await w.cross("cyd", 30_000);
      const stranger = hex(0x2717a + n);
      w.chain.send(w.at.cyd, stranger, wei(30_000));
      w.chain.send(stranger, w.chain.treasury, wei(30_000));
      await w.tick();
      Object.assign(chain, { log: w.chain.log, head: w.chain.head });
      const [row] = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
      const assign = (by: string, userId: string) => call(w.ids[by], "POST", `/api/admin/hypha/bridge/unclaimed/${row.id}/assign`, { userId, reason: "hers" });
      expect(await assign("ana", w.ids.ana.toUpperCase())).toMatchObject({ status: 409, body: { code: "hypha.notForYourself" } });
      notices.length = 0;
      told.length = 0;
      expect(await assign("ana", w.ids.zoe.toUpperCase())).toMatchObject({ status: 202, body: { waits: true } });
      expect([notices.length, told]).toEqual([0, [expect.stringMatching(/A second steward has to agree/)]]);
      expect(await assign("ben", w.ids.zoe)).toMatchObject({ status: 200 });
      expect(await w.here("zoe")).toBe(40_000);
      expect(notices).toMatchObject([{ userId: w.ids.zoe, words: { key: "wallet.hyphaArrivalGiven" } }]);
      expect(told[1]).toMatch(/was given to Name zoe/);
      notices.length = 0;
    });

    it("tells every admin of a token that is linked, refuses another space, and tells a member whose arrival was closed", async () => {
      const w = await world(["ana", "ben"]);
      stewards.add(w.ids.ben);
      await w.cross("ana", 2_000);
      w.chain.send(w.at.ana, hex(0x2818a + n), wei(2_000));
      w.chain.mint(hex(0x2919a + n), wei(500));
      await w.tick();
      w.chain.send(hex(0x2919a + n), w.at.ana, wei(500));
      w.chain.send(w.at.ana, w.chain.treasury, wei(500));
      expect(await releaseToken(w.ctx, { slug: w.slug, reason: "the extra came back through Ana" })).toMatchObject({ ok: true });
      await w.tick();
      Object.assign(chain, { log: w.chain.log, head: w.chain.head });
      const [row] = (await repo.unclaimedMoves(pool)).filter((m) => m.slug === w.slug);
      notices.length = told.length = 0;
      expect(await call(w.ids.ben, "POST", `/api/admin/hypha/bridge/unclaimed/${row.id}/close`, { reason: "it was the extra" })).toMatchObject({ status: 200, body: { success: true, rest: false } });
      expect(notices).toMatchObject([{ userId: w.ids.ana, words: { key: "wallet.hyphaArrivalClosed" } }]);
      expect(told).toEqual([expect.stringMatching(/was closed as nobody's/)]);

      const bare = await world(["cyd"], { link: false });
      told.length = 0;
      const link = (spaceId: string) => call(w.ids.ben, "POST", "/api/admin/hypha/bridge/links", { slug: bare.slug, contract: hex(0xabc000 + n), spaceId });
      expect(await link("999")).toMatchObject({ status: 409, body: { code: expect.stringMatching(/spaceIsTheVillages|moduleOff/) } });
      expect(told).toEqual([]);
      notices.length = 0;
    });

    it("keeps every steward's door behind the minting power, and writes each act down", async () => {
      const w = await world(["ana", "stew"], { wallets: false });
      const doors: Array<[string, string, object?]> = [
        ["GET", ""], ["POST", "/links"], ["POST", `/links/${w.slug}/can-move`], ["POST", `/links/${w.slug}/release`], ["POST", "/wallets"],
        ["POST", "/batches"], ["POST", "/batches/x/check"], ["POST", "/batches/x/close"], ["POST", "/run"], ["POST", "/unclaimed/x/assign"], ["POST", "/unclaimed/x/close"], ["POST", "/wallets/free"],
      ];
      for (const [method, path] of doors) expect((await call(w.ids.ana, method, `/api/admin/hypha/bridge${path}`, method === "GET" ? undefined : {})).status, path).toBe(401);
      stewards.add(w.ids.stew);
      const bad = await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/wallets", { userId: "nobody", address: w.at.ana, confirmAddress: w.at.ana });
      expect(bad.status).toBe(404);
      expect(await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/wallets", { userId: w.ids.ana, address: w.at.ana, confirmAddress: w.at.ana })).toMatchObject({ status: 200 });
      expect(notices, "she hears of it").toMatchObject([{ userId: w.ids.ana, words: { key: "wallet.hyphaChanged" } }]);
      const mine = hex(0xbad000 + n);
      expect(await call(w.ids.stew, "POST", "/api/admin/hypha/bridge/wallets", { userId: w.ids.ana, address: mine, confirmAddress: mine }), "and nobody puts another in its place").toMatchObject({ status: 409, body: { code: "hypha.walletTheirs" } });
      expect(await repo.activeWallet(pool, w.ids.ana)).toMatchObject({ address: w.at.ana });
      expect((await call(w.ids.stew, "POST", `/api/admin/hypha/bridge/wallets/${w.ids.ana}/retire`, {}).catch(() => ({ status: 404 }))).status, "or takes it away").toBe(404);
      const page = await call(w.ids.stew, "GET", "/api/admin/hypha/bridge");
      expect(page.status).toBe(200);
      expect(page.body.wallets).toContainEqual({ userId: w.ids.ana, name: "Name ana", address: w.at.ana, proof: "steward-checked", active: true, spoken: false });
      expect(told.at(-1), "every admin hears who typed it for whom").toBe("A steward linked a Hypha wallet to Name ana");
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
