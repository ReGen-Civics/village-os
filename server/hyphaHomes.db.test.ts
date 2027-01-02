/**
 * WHERE A TOKEN LIVES (0480), against a scratch schema and a chain made of arrays.
 *
 *   1. Nothing changes until a steward chooses, with the token's name typed.
 *   2. A token that lives on Hypha is refused at every door that takes a
 *      member's tokens, and only while it can really go there.
 *   3. The job sends on what is free, once, for whoever has a wallet.
 *   4. What came home, or was taken back, stays: nothing circles.
 *   5. Every other choice can be made again at any time, and moves nothing.
 *   6. Everybody who holds it is told before any of it goes, some days ahead, and nothing goes untold (0485).
 *   7. The daily look stops a token once for each change, and silence is not a change.
 *
 * Every case ends on `checkLedgerInvariants`.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HYPHA_BRIDGE_ACCOUNT, unitsToWei } from "../shared/hyphaBridge";
import { MODULES_BY_ID } from "../shared/modules";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { chargeForPlace } from "./lib/eventSeats";
import { allowMoves, cancelMove, forgetHyphaBridgeFor, linkToken, linkWallet, makeList, planOnHypha, requestMove, type BridgeCtx } from "./lib/hypha/bridge";
import type { BridgeChain, ChainTransfer, ProposalFacts } from "./lib/hypha/bridgePort";
import { sayMine, unlinkMine } from "./lib/hypha/people";
import { assignUnclaimed, releaseToken, verifyToken } from "./lib/hypha/bridgeVerify";
import { adminBridge, exportHyphaBridge, myBridge } from "./lib/hypha/bridgeViews";
import { homeTeller, homesView, previewHome, sendOn, sendOnWhatLivesThere, setHome, tellHolders, type TellingCtx } from "./lib/hypha/homeMoves";
import { goesFrom, hyphaServesMembersWhen, livesOnlyOnHypha, loadTokenHomes } from "./lib/hypha/homes";
import type { SpaceFacts, SpaceSubscription } from "./lib/hypha/spaceChain";
import { acceptWhatWasSeen, fresh, lookAtHypha, spaceFindings, tokenFindings, type WatchCtx } from "./lib/hypha/watch";
import type { TokenWatchFacts, WatchChain } from "./lib/hypha/watchChain";
import { MINT_FAUCET, balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { insertNotification, type NotifyDeps } from "./lib/notify";
import { ventureRedeemableToken } from "./lib/orgRedemptions";
import { isPriceableToken, priceRefusal, providerPayRefusal, sendRefusal, sendableTokens, spendSurfacesFor } from "./lib/spending";
import { setVariable } from "./lib/variables";
import { deadlineInVillage } from "./lib/villageReaders";
import * as repo from "./repos/hyphaBridge";
import * as homesRepo from "./repos/hyphaHomes";
import { insertUnitLock } from "./repos/unitLocks";
import { usersRepo } from "./repos/users";
import { register as registerBridge } from "./routes/hyphaBridge";
import { register } from "./routes/hyphaHomes";

const ZERO = "0x" + "0".repeat(40);
const CHAIN = 84531;
const SPACE = "7";
const hex = (n: number, width = 40) => "0x" + n.toString(16).padStart(width, "0");
const DEC = 2;
const wei = (units: number) => unitsToWei(units, DEC);

class FakeChain implements BridgeChain {
  head = 1_000;
  silent = false;
  log: ChainTransfer[] = [];
  private n = 0;
  constructor(readonly contract: string, readonly treasury: string) {}
  private say<T>(v: T): T | null { return this.silent ? null : v; }
  private heldAt(holder: string, block: number): bigint {
    return this.log.filter((t) => t.block <= block).reduce((s, t) => s + (t.to === holder ? t.wei : BigInt(0)) - (t.from === holder ? t.wei : BigInt(0)), BigInt(0));
  }
  async chainId() { return this.say(CHAIN); }
  async finalizedBlock() { return this.say(this.head); }
  async latestBlock() { return this.say(this.head); }
  async tokenFacts() {
    return this.say({ name: "T", symbol: "T", decimals: 18, totalSupply: -this.heldAt(ZERO, this.head), transferable: true, autoMinting: false, regular: true, credit: false, selling: false, executor: this.treasury, spaceId: SPACE });
  }
  async spaceExecutor() { return this.say(this.treasury); }
  async supply(_c: string, block: number) { return this.say(-this.heldAt(ZERO, block)); }
  async balance(_c: string, holder: string, block: number) { return this.say(this.heldAt(holder, block)); }
  async transfers(_c: string, from: number, to: number) { return this.say(this.log.filter((t) => t.block >= from && t.block <= to)); }
  async proposalsSince(): Promise<ProposalFacts[] | null> { return this.say([]); }
  async proposal() { return null; }
  send(from: string, to: string, amount: bigint) {
    this.head += 1;
    this.log.push({ from, to, wei: amount, txHash: this.contract + hex(++this.n, 24).slice(2), logIndex: this.n, block: this.head });
  }
  mint(to: string, amount: bigint) { this.send(ZERO, to, amount); }
}

// ── The daily look, without a database ──────────────────────────────────────

const TREASURY_ADDRESS = hex(0xfeed);
const facts = (over: Partial<TokenWatchFacts> = {}): TokenWatchFacts => ({
  regular: true, credit: false, selling: false, transferable: true, sendList: false, archived: false, autoMinting: false, executor: TREASURY_ADDRESS, owner: hex(0x99), code: hex(0xc0de), helper: hex(0x4e1), minters: [], announced: [], toBlock: 5, ...over,
});
const space = (over: Partial<SpaceFacts> = {}): SpaceFacts => ({
  members: [hex(1), hex(2), hex(3)], quorum: 51, unity: 51, votingPowerSource: 2, joinMethod: 2, executor: TREASURY_ADDRESS, creator: hex(1), ...over,
});
const PAID: SpaceSubscription = { active: true, paidUntil: "2027-06-01T00:00:00.000Z", trialLeft: false };
const NOW = new Date("2027-01-02T00:00:00Z");

describe("what the daily look finds", () => {
  const codes = (f: Partial<TokenWatchFacts>, accepted: TokenWatchFacts | null = facts(), own: string[] = []) => tokenFindings(facts(f), accepted, { bridgeAddress: TREASURY_ADDRESS }, own).map((x) => x.code);

  it("finds nothing on a token that is as it was linked", () => {
    expect(codes({})).toEqual([]);
    expect(codes({}, null), "a first look has nothing to compare the code with").toEqual([]);
    expect(codes({}, facts({ helper: undefined })), "nor the helper with a look taken before it was read").toEqual([]);
  });

  it.each([
    [{ transferable: false }, "not-sendable"], [{ sendList: true }, "send-list"], [{ archived: true }, "archived"],
    [{ autoMinting: true }, "mints-alone"], [{ executor: hex(5) }, "other-owner"], [{ code: hex(6) }, "new-code"], [{ code: "" }, "new-code"],
    [{ minters: [hex(7)] }, "new-minter"], [{ helper: hex(9) }, "new-helper"], [{ helper: "" }, "new-helper"],
    [{ regular: false }, "other-kind"], [{ credit: true }, "credit-on"], [{ selling: true }, "for-sale"],
  ] as Array<[Partial<TokenWatchFacts>, string]>)("names %o", (f, code) => {
    expect(codes(f)).toEqual([code]);
  });

  it("knows the village's own minter and one a person accepted, and no other", () => {
    expect(codes({ minters: [hex(7)] }, facts(), [hex(7).toUpperCase().replace("0X", "0x")])).toEqual([]);
    expect(codes({ minters: [hex(7), hex(8)] }, facts({ minters: [hex(7)] }))).toEqual(["new-minter"]);
    expect(codes({ minters: [hex(7)] }, null), "on the first look too").toEqual(["new-minter"]);
  });

  it("tells the stewards how the space stands, and what changed in it", () => {
    const found = (s: Partial<SpaceFacts>, paid: SpaceSubscription | null = PAID, before: any = { members: [hex(1), hex(2), hex(3)], unity: 51, quorum: 51, votingPowerSource: 2 }) =>
      spaceFindings(space(s), paid, before, [TREASURY_ADDRESS], NOW).map((f) => f.code);
    expect(found({})).toEqual([]);
    expect(found({}, PAID, null)).toEqual([]);
    expect(found({ quorum: 50 }, PAID, null)).toEqual(["weak-vote"]);
    expect(found({ unity: 20 }, PAID, null)).toEqual(["weak-vote"]);
    expect(found({ members: [hex(1)] }, PAID, null)).toEqual(["one-member"]);
    expect(found({ members: [] }, PAID, null)).toEqual(["one-member"]);
    expect(found({ members: [hex(1), hex(2), hex(4)] })).toEqual(["member-in", "member-out"]);
    expect(found({ votingPowerSource: 1 })).toEqual(["vote-changed"]);
    expect(found({ executor: hex(8) })).toEqual(["space-treasury"]);
    expect(found({}, { active: false, paidUntil: null, trialLeft: false })).toEqual(["unpaid"]);
    expect(found({}, { active: false, paidUntil: null, trialLeft: true }), "the first proposal still starts the trial").toEqual([]);
    expect(found({}, { ...PAID, paidUntil: "2027-01-05T00:00:00.000Z" })).toEqual(["unpaid-soon"]);
    expect(found({}, null), "no answer about the payment is no finding").toEqual([]);
  });

  it("calls a finding news once", () => {
    const a = { code: "archived" as const, detail: "" };
    const b = { code: "new-minter" as const, detail: hex(7) };
    expect(fresh([a, b], [a])).toEqual([b]);
    expect(fresh([b], [{ ...b, detail: hex(8) }])).toEqual([b]);
  });
});

const NO_MAIL: Omit<NotifyDeps, "pool"> = {
  memberById: async () => null, isPresent: () => true, origin: () => "", projectName: () => "Our Village", sendEmail: async () => { throw new Error("no mail in this file"); },
};
const configured = testDbConfigured();
// eslint-disable-next-line no-console
if (!configured) console.warn("[hyphaHomes.db.test] TEST_DATABASE_URL not set. Where a token lives is UNCHECKED here.");

describe.skipIf(!configured)("where a token lives", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  let served = true;
  /** The village's own notices, kept in the scratch schema, with no mail. `deaf` is a run that could not write one. */
  let deaf = false;
  const telling = (): TellingCtx => ({ pool, tell: homeTeller(async (x) => (deaf ? undefined : insertNotification({ pool, ...NO_MAIL }, x))) });
  const noticesOf = async (userId: string) => {
    const [rows] = await pool.query<any[]>("SELECT title, body, link FROM notifications WHERE user_id = ? AND type = 'token_home' ORDER BY created_at, id", [userId]); // module-review-ok: fixture SQL against the S5 scratch schema
    return rows as Array<{ title: string; body: string; link: string }>;
  };

  /** A steward links it, and the member says it is theirs. */
  async function wallet(ctx: BridgeCtx, userId: string, address: string) {
    expect(await linkWallet(ctx, { userId, address, confirmAddress: address, by: "s" })).toMatchObject({ ok: true });
    expect(await sayMine(ctx, { userId, address })).toMatchObject({ ok: true });
  }

  async function world(people: string[], opts: { link?: boolean; wallets?: string[] } = {}) {
    const k = ++n;
    const slug = `hh-${k}`;
    const name = `Sunflower ${k}`;
    const chain = new FakeChain(hex(0xc0000 + k), hex(0xe0000 + k));
    const ctx: BridgeCtx = { pool, chain, moduleOn: true };
    await registerToken(pool, { slug, name, kind: "credit", governance: "platform", transferable: true, decimals: DEC });
    const ids: Record<string, string> = {};
    const at: Record<string, string> = {};
    for (const [i, p] of Array.from(people.entries())) {
      ids[p] = `h${k}-${p}`;
      at[p] = hex(0xb0000000 + k * 1000 + i);
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [ids[p], `Name ${p}`, `${ids[p]}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    }
    let given = 0;
    const give = async (p: string, units: number) => {
      const r = await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(ids[p]), tokenType: slug, amount: units, source: "stay_comp", idempotencyKey: `give:${k}:${++given}` });
      expect(r.ok, r.error).toBe(true);
    };
    for (const p of people) await give(p, 10_000);
    const link = async () => expect(await linkToken(ctx, { slug, contract: chain.contract, spaceId: SPACE, by: "s" })).toMatchObject({ ok: true });
    if (opts.link !== false) await link();
    for (const p of opts.wallets ?? people) await wallet(ctx, ids[p], at[p]);
    const w = {
      slug, name, chain, ctx, ids, at, give, link,
      here: (p: string) => balanceOf(pool, memberAccount(ids[p]), slug),
      out: () => balanceOf(pool, HYPHA_BRIDGE_ACCOUNT, slug),
      moves: async (p: string) => (await repo.movesOfMember(pool, ids[p])).filter((m) => m.slug === slug),
      home: () => homesRepo.homeRow(pool, slug),
      start: async () => expect(await setHome(ctx, { slug, home: "hypha", confirm: name })).toMatchObject({ ok: true, started: true }),
      /** What the job does. */
      job: async () => { await verifyToken(ctx, slug); return sendOnWhatLivesThere(telling()); },
      /** What is waiting is listed, voted through on Hypha, and seen. */
      arrive: async (p: string) => {
        const [m] = await w.moves(p);
        expect(await makeList(ctx, { slug, by: "s" })).toMatchObject({ ok: true });
        chain.mint(at[p], m.wei);
        expect(await verifyToken(ctx, slug)).toMatchObject({ result: "read", arrived: 1 });
      },
    };
    return w;
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
  }, 180_000);

  afterAll(async () => {
    hyphaServesMembersWhen(() => false);
    await pool?.end();
    await db?.drop();
  });

  // Every case but the ones about the notice starts a token on the day it is chosen.
  beforeAll(async () => { await setVariable(pool, "hypha.space_id", SPACE); await setVariable(pool, "hypha.bridge_mode", "live"); await setVariable(pool, "hypha.home_notice_days", "0"); });
  afterEach(async () => {
    served = true;
    hyphaServesMembersWhen(() => served);
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.bridge_paused", "false");
    await setVariable(pool, "hypha.home_notice_days", "0");
    deaf = false;
    // Each case's token is out of the way of the next one's run of the job.
    await pool.query("UPDATE hypha_links SET home = 'both', state = 'pending', contract_address = NULL"); // module-review-ok: fixture SQL against the S5 scratch schema
    await loadTokenHomes(pool);
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  });
  beforeAll(() => hyphaServesMembersWhen(() => served));

  // ── Choosing ───────────────────────────────────────────────────────────────

  it("leaves a linked token as it was built until somebody chooses", async () => {
    const w = await world(["ana"]);
    expect(await w.home()).toMatchObject({ home: "both", canMove: false });
    await allowMoves(w.ctx, { slug: w.slug, canMove: true });
    expect(await w.job()).toBe(0);
    expect([sendRefusal(w.slug), priceRefusal(w.slug), livesOnlyOnHypha(w.slug)]).toEqual([null, null, false]);
    expect(await w.here("ana")).toBe(10_000);
  });

  it("shows the people and the amounts first, and starts only on the token's typed name", async () => {
    const w = await world(["ana", "ben", "cleo"], { wallets: ["ana", "ben"] });
    await postTransfer(pool, { from: MINT_FAUCET, to: "sys:treasury", tokenType: w.slug, amount: 777, source: "exchange_stock", idempotencyKey: `tr-${w.slug}` });
    await pool.query("INSERT INTO hypha_holds (user_id, token_slug, why) VALUES (?,?,'came-home')", [w.ids.ben, w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("INSERT INTO events (id, title, starts_at, status, seat_price, seat_token) VALUES (?,?,NOW(),'scheduled',500,?)", [`ev-${w.slug}`, "Dance", w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    const p = await previewHome(w.ctx, w.slug, "hypha");
    expect(p).toMatchObject({
      ok: true,
      preview: {
        from: "both", to: "hypha", starts: true, refused: null, prices: ["1 gathering(s) asking a seat fee"],
        members: { people: 3, units: 30_000 }, goes: { people: 1, units: 10_000 }, waits: { people: 1, units: 10_000 },
        kept: { people: 1, units: 10_000 }, elsewhere: { people: 1, units: 777 },
      },
    });
    for (const confirm of [undefined, "", "sunflower", w.slug]) {
      expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm })).toMatchObject({ ok: false, status: 400, code: "hypha.typeTokenName" });
    }
    expect(await w.home()).toMatchObject({ home: "both", canMove: false });
    expect(await setHome(w.ctx, { slug: w.slug, home: "moon", confirm: w.name })).toMatchObject({ ok: false, code: "hypha.homeShape" });
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: ` ${w.name.toUpperCase()} ` })).toMatchObject({ ok: true, started: true });
    expect(await w.here("ana"), "choosing moves nothing by itself").toBe(10_000);
    expect((await homesView({ pool }, async (id) => `Name of ${id}`)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ home: "hypha", onlyThere: true, waits: { people: 1, units: 10_000 }, kept: { people: 1, units: 10_000 }, keptBy: [{ userId: w.ids.ben, name: `Name of ${w.ids.ben}` }] });
  });

  it("refuses the choice for a token that cannot cross, with the module off, or while stays are charged in it", async () => {
    const w = await world(["ana"]);
    expect(await setHome({ ...w.ctx, moduleOn: false }, { slug: w.slug, home: "hypha", confirm: w.name })).toMatchObject({ ok: false, code: "hypha.moduleOff" });
    expect(await setHome({ ...w.ctx, moduleOn: false }, { slug: w.slug, home: "both", confirm: "" })).toMatchObject({ ok: false, code: "hypha.moduleOff" });
    expect(await setHome(w.ctx, { slug: "gratitude", home: "hypha", confirm: "gratitude" })).toMatchObject({ ok: false, code: "hypha.tokenRecognition" });
    expect(await setHome(w.ctx, { slug: "nothing-here", home: "village", confirm: "" })).toMatchObject({ ok: false });
    await pool.query("INSERT INTO stays (id, user_id, accommodation_id, status, arrive_on, rate_snapshot_credits, rate_snapshot_token) VALUES (?,?,'acc-x','active',CURDATE(),100,?)", [`st-${w.slug}`, w.ids.ana, w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await previewHome(w.ctx, w.slug, "hypha")).toMatchObject({ ok: true, preview: { refused: { code: "hypha.staysCharged", error: expect.stringContaining("1 stay(s)") } } });
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: w.name })).toMatchObject({ ok: false, code: "hypha.staysCharged" });
    await pool.query("UPDATE stays SET status = 'ended' WHERE id = ?", [`st-${w.slug}`]); // module-review-ok: fixture SQL against the S5 scratch schema
    await w.start();
    expect(await setHome({ ...w.ctx, moduleOn: false }, { slug: w.slug, home: "village", confirm: "" }), "the way back is always open").toMatchObject({ ok: true });
  });

  it("only records the choice for a token that is not on Hypha yet, and linking it starts nothing", async () => {
    const w = await world(["ana"], { link: false });
    await planOnHypha(pool, w.slug, { name: w.name, symbol: "SUN", maxSupply: 10 }, "hypha");
    expect(await w.home()).toMatchObject({ home: "hypha", state: "pending", canMove: false });
    expect(await w.job()).toBe(0);
    expect(sendRefusal(w.slug), "it is used here until it is there").toBeNull();
    await w.link();
    expect(await w.job()).toBe(0);
    expect(sendRefusal(w.slug)).toBeNull();
    expect(await allowMoves(w.ctx, { slug: w.slug, canMove: true }), "the plain switch is no way round the typed name").toMatchObject({ ok: false, code: "hypha.homeDecides" });
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: "" })).toMatchObject({ ok: false, code: "hypha.typeTokenName" });
    await w.start();
    expect(await w.job()).toBe(1);
  });

  // ── Told first ─────────────────────────────────────────────────────────────

  /** As if the day had come. */
  const dayComes = async (slug: string) => {
    await pool.query("UPDATE hypha_links SET home_starts_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE token_slug = ?", [slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    await linkedDaysAgo(3);
  };
  /** As if every wallet had been linked that long ago. */
  const linkedDaysAgo = async (days: number) => {
    await pool.query("UPDATE hypha_wallets SET goes_from = DATE_SUB(goes_from, INTERVAL ? MINUTE), added_at = DATE_SUB(added_at, INTERVAL ? MINUTE)", [days * 1_440 + 1, days * 1_440 + 1]); // module-review-ok: fixture SQL against the S5 scratch schema
    await loadTokenHomes(pool);
  };

  it("tells everybody who holds it first, and sends nothing before the day they were given", async () => {
    await setVariable(pool, "hypha.home_notice_days", "3");
    const w = await world(["ana", "ben", "cleo"], { wallets: ["ana", "cleo"] });
    expect(await previewHome(w.ctx, w.slug, "hypha")).toMatchObject({ preview: { noticeDays: 3, starts: true } });
    const out = await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: w.name });
    if (!out.ok || !out.startsAt) throw new Error("it did not start");
    expect(Math.round((out.startsAt.getTime() - Date.now()) / 3_600_000)).toBe(72);
    expect(await tellHolders(telling(), w.slug)).toBe(3);
    expect(await tellHolders(telling(), w.slug), "nobody is told twice").toBe(0);
    for (const p of ["ana", "ben", "cleo"]) {
      const [notice, ...more] = await noticesOf(w.ids[p]);
      expect(more).toEqual([]);
      expect(notice).toMatchObject({ title: `${w.name} goes to Hypha on ${deadlineInVillage(out.startsAt)}`, body: expect.stringContaining("balances are public"), link: "/profile#hypha" });
    }

    expect(await w.job()).toBe(0);
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
    expect([sendRefusal(w.slug), priceRefusal(w.slug), livesOnlyOnHypha(w.slug)], "it works here until then").toEqual([null, null, false]);
    expect((await homesView({ pool }, async () => null)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ home: "hypha", onlyThere: false, startsAt: out.startsAt.toISOString() });

    // Pressing it again does not bring the day nearer, and neither does a shorter notice.
    await setVariable(pool, "hypha.home_notice_days", "0");
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: w.name })).toMatchObject({ ok: true, startsAt: out.startsAt });
    expect(await w.job()).toBe(0);

    await dayComes(w.slug);
    expect(await w.job()).toBe(2);
    expect(sendRefusal(w.slug)).not.toBeNull();
  });

  it("gives a new day when somebody changes their mind and back", async () => {
    await setVariable(pool, "hypha.home_notice_days", "3");
    const w = await world(["ana"]);
    await w.start();
    await dayComes(w.slug);
    expect(await setHome(w.ctx, { slug: w.slug, home: "both", confirm: "" })).toMatchObject({ ok: true, startsAt: null });
    expect(await w.job()).toBe(0);
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: "" }), "the name again").toMatchObject({ ok: false, code: "hypha.typeTokenName" });
    await w.start();
    expect(await w.job(), "three days more").toBe(0);
    expect(await noticesOf(w.ids.ana)).toHaveLength(1);
  });

  it("holds back a balance whose owner could not be told, and tells whoever came to hold it since", async () => {
    await setVariable(pool, "hypha.home_notice_days", "3");
    const w = await world(["ana", "ben"]);
    await w.start();
    await dayComes(w.slug);
    deaf = true;
    expect(await w.job()).toBe(0);
    expect([await w.here("ana"), await w.out()]).toEqual([10_000, 0]);
    deaf = false;
    expect(await w.job()).toBe(2);
    expect(await noticesOf(w.ids.ben)).toMatchObject([{ title: `${w.name} lives on Hypha now` }]);
  });

  it("starts nothing for a row written before there were notices", async () => {
    const w = await world(["ana"]);
    await pool.query("UPDATE hypha_links SET home = 'hypha', can_move = 1 WHERE token_slug = ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await w.job()).toBe(0);
    expect(sendRefusal(w.slug)).toBeNull();
    expect(await setHome(w.ctx, { slug: w.slug, home: "hypha", confirm: "" })).toMatchObject({ ok: false, code: "hypha.typeTokenName" });
    await w.start();
    expect(await w.job()).toBe(1);
  });

  // ── The doors ──────────────────────────────────────────────────────────────

  it("closes every door that takes a member's tokens, and says where to go", async () => {
    const w = await world(["ana"]);
    await pool.query("INSERT INTO events (id, title, starts_at, status, seat_price, seat_token) VALUES (?,?,NOW(),'scheduled',500,?)", [`ev-${w.slug}`, "Dance", w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    await w.start();
    const says = `${w.name} lives on Hypha in this village. Send or spend it there, from your own wallet`;
    expect(sendRefusal(w.slug)).toBe(says);
    expect(providerPayRefusal(w.slug), "a venture's account").toBe(says);
    expect(priceRefusal(w.slug), "a new price, and letting a guest in to a room priced in it").toBe(says);
    expect(sendableTokens().map((t) => t.slug)).not.toContain(w.slug);
    expect(await chargeForPlace(pool, `ev-${w.slug}`, w.ids.ana, "one", "Dance"), "a seat priced before the choice").toMatchObject({ ok: false, error: says });
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM event_seat_charges WHERE event_id = ?", [`ev-${w.slug}`]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect([Number(rows[0].n), await w.here("ana")]).toEqual([0, 10_000]);
    expect(await spendSurfacesFor(pool, w.slug)).toEqual([{ key: "hypha", detail: "it goes to each member's own wallet on Hypha" }]);
    // Turning it into money is how the village pays what it owes, and that stays open.
    expect([isPriceableToken(w.slug), ventureRedeemableToken(w.slug)]).toEqual([true, true]);
  });

  it("closes them only while the way to Hypha is open", async () => {
    const w = await world(["ana"]);
    await w.start();
    expect(sendRefusal(w.slug)).not.toBeNull();
    served = false;
    expect(sendRefusal(w.slug), "the module is off, or in preview").toBeNull();
    expect(await w.job()).toBe(0);
    served = true;
    await setVariable(pool, "hypha.bridge_mode", "shadow");
    expect(sendRefusal(w.slug)).toBeNull();
    expect(await w.job()).toBe(0);
    await setVariable(pool, "hypha.bridge_mode", "live");
    await setVariable(pool, "hypha.bridge_paused", "true");
    expect(sendRefusal(w.slug), "a pause is short, and does not open it here again").not.toBeNull();
    expect(await w.job()).toBe(0);
    expect(await sendOn(w.ctx, { slug: w.slug, userId: w.ids.ana })).toMatchObject({ ok: false, code: "hypha.nothingKept" });
    await setVariable(pool, "hypha.bridge_paused", "false");
    expect(await w.job()).toBe(1);
  });

  it("works here as before for a member with no wallet to send it on to", async () => {
    const w = await world(["ana", "ben"], { wallets: ["ana"] });
    await pool.query("INSERT INTO events (id, title, starts_at, status, seat_price, seat_token) VALUES (?,?,NOW(),'scheduled',5,?)", [`ev-${w.slug}`, "Dance", w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    await w.start();
    expect([sendRefusal(w.slug, w.ids.ana), providerPayRefusal(w.slug, w.ids.ana)].every(Boolean), "Ana uses it there").toBe(true);
    expect([sendRefusal(w.slug, w.ids.ben), providerPayRefusal(w.slug, w.ids.ben)]).toEqual([null, null]);
    expect(sendableTokens(w.ids.ben).map((t) => t.slug)).toContain(w.slug);
    expect(sendableTokens(w.ids.ana).map((t) => t.slug)).not.toContain(w.slug);
    expect(await chargeForPlace(pool, `ev-${w.slug}`, w.ids.ben, "one", "Dance")).toMatchObject({ ok: true, charged: 500 });
    expect((await myBridge(w.ctx, w.ids.ben)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ onlyThere: true, worksHere: true, goesFrom: null });
    expect((await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ onlyThere: true, worksHere: false });
    // Once he links one, and no notice is asked for, it is there for him as well.
    await wallet(w.ctx, w.ids.ben, w.at.ben);
    expect(sendRefusal(w.slug, w.ids.ben)).not.toBeNull();
    await unlinkMine(w.ctx, w.ids.ben);
    expect(sendRefusal(w.slug, w.ids.ben)).toBeNull();
  });

  it("sends nothing by itself to a new wallet until the notice days are over, and works here until then", async () => {
    await setVariable(pool, "hypha.home_notice_days", "3");
    const w = await world(["ana"], { wallets: [] });
    await w.start();
    await dayComes(w.slug);
    await wallet(w.ctx, w.ids.ana, w.at.ana);
    expect(await w.job()).toBe(0);
    expect([await w.here("ana"), sendRefusal(w.slug, w.ids.ana)]).toEqual([10_000, null]);
    const view = (await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)!;
    expect(view).toMatchObject({ worksHere: true });
    expect(Math.round((new Date(view.goesFrom!).getTime() - Date.now()) / 3_600_000)).toBe(72);
    // A steward cannot hurry it. She can.
    await pool.query("INSERT INTO hypha_holds (user_id, token_slug, why) VALUES (?,?,'came-home')", [w.ids.ana, w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await sendOn(w.ctx, { slug: w.slug, userId: w.ids.ana, bySteward: true })).toMatchObject({ ok: true });
    expect([await w.job(), await w.here("ana")]).toEqual([0, 10_000]);

    await linkedDaysAgo(3);
    expect(sendRefusal(w.slug, w.ids.ana)).not.toBeNull();
    expect(await w.job()).toBe(1);
    expect((await w.moves("ana"))[0]).toMatchObject({ address: w.at.ana, units: 10_000 });
  });

  it("goes by the days fixed when a wallet was linked, and a setting changed afterwards hurries nothing", async () => {
    await setVariable(pool, "hypha.home_notice_days", "3");
    const w = await world(["ana"]);
    await w.start();
    await pool.query("UPDATE hypha_links SET home_starts_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE token_slug = ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    await setVariable(pool, "hypha.home_notice_days", "0");
    expect([await w.job(), await w.here("ana"), sendRefusal(w.slug, w.ids.ana)]).toEqual([0, 10_000, null]);
    expect(Math.round((goesFrom(w.ids.ana)!.getTime() - Date.now()) / 3_600_000)).toBe(72);
    await linkedDaysAgo(3);
    await setVariable(pool, "hypha.home_notice_days", "9");
    expect(await w.job(), "a longer one counts").toBe(0);
    await setVariable(pool, "hypha.home_notice_days", "0");
    expect(await w.job()).toBe(1);
  });

  it("sends nothing by itself to a wallet only a steward has named, until its member says it is theirs or moves some there", async () => {
    const w = await world(["ana", "ben"], { wallets: [] });
    for (const p of ["ana", "ben"]) expect(await linkWallet(w.ctx, { userId: w.ids[p], address: w.at[p], confirmAddress: w.at[p], by: "s" })).toMatchObject({ ok: true });
    await w.start();
    expect([await w.job(), sendRefusal(w.slug, w.ids.ana), goesFrom(w.ids.ana)]).toEqual([0, null, null]);
    expect(await previewHome(w.ctx, w.slug, "hypha")).toMatchObject({ preview: { goes: { people: 0 }, waits: { people: 2 } } });
    await sayMine(w.ctx, { userId: w.ids.ana, address: w.at.ana });
    expect(await requestMove(w.ctx, { userId: w.ids.ben, slug: w.slug, units: 100, nonce: "ben-presses-1" })).toMatchObject({ ok: true });
    expect(await w.job()).toBe(1);
    expect([await w.here("ana"), await w.here("ben")]).toEqual([0, 9_900]);
    await w.arrive("ben");
    expect(await w.job()).toBe(1);
    // A steward who links it once more starts from nothing said.
    await cancelMove(w.ctx, { userId: w.ids.ben, id: (await w.moves("ben"))[0].id });
    await unlinkMine(w.ctx, w.ids.ben);
    await linkWallet(w.ctx, { userId: w.ids.ben, address: w.at.ben, confirmAddress: w.at.ben, by: "s" });
    expect((await repo.activeWallet(pool, w.ids.ben))!.spoken).toBe(false);
  });

  // ── Sending on ─────────────────────────────────────────────────────────────

  it("sends on the whole free balance, once, for whoever has a wallet", async () => {
    const w = await world(["ana", "ben", "cleo"], { wallets: ["ana", "cleo"] });
    await insertUnitLock(pool as any, { id: `l-${w.slug}`, lockRef: `l-${w.slug}`, accountId: memberAccount(w.ids.cleo), tokenType: w.slug, units: 4_000, reason: "a promise", lockedBy: "s", lockedAt: new Date() });
    await w.start();
    const runs = await Promise.all([w.job(), sendOnWhatLivesThere(telling()), sendOnWhatLivesThere(telling())]);
    expect(runs.reduce((a, b) => a + b, 0)).toBe(2);
    expect([await w.here("ana"), await w.here("ben"), await w.here("cleo"), await w.out()]).toEqual([0, 10_000, 4_000, 16_000]);
    expect(await w.moves("ana")).toMatchObject([{ state: "held", units: 10_000, address: w.at.ana, sourceKey: `auto:${w.slug}:${w.ids.ana}:1` }]);
    expect(await w.job(), "nothing is left to send, and a locked amount is nobody's turn").toBe(0);

    await w.give("ana", 300);
    expect(await w.job(), "one at a time").toBe(0);
    await wallet(w.ctx, w.ids.ben, w.at.ben);
    expect(await w.job(), "the one who was waiting for a wallet").toBe(1);
  });

  it("sends on what came in while the last move was on its way, once that has arrived", async () => {
    const w = await world(["ana"]);
    await w.start();
    await w.job();
    await w.give("ana", 250);
    await w.arrive("ana");
    expect(await w.job()).toBe(1);
    expect((await w.moves("ana")).map((m) => [m.units, m.state])).toEqual([[250, "held"], [10_000, "confirmed"]]);
  });

  it("keeps what came home, until the member or a steward sends it on", async () => {
    const w = await world(["ana"]);
    await w.start();
    await w.job();
    await w.arrive("ana");
    w.chain.send(w.at.ana, w.chain.treasury, wei(1_200));
    expect(await w.job(), "read, given back, and not sent straight out again").toBe(0);
    expect(await w.here("ana")).toBe(1_200);
    expect(await w.job()).toBe(0);
    expect((await myBridge(w.ctx, w.ids.ana)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ onlyThere: true, keptHere: true, balance: 1_200 });
    expect(await homesRepo.keptPeople(pool, w.slug)).toEqual([{ userId: w.ids.ana, why: "came-home" }]);
    expect(await sendOn(w.ctx, { slug: w.slug, userId: w.ids.ana })).toMatchObject({ ok: true });
    expect([await w.here("ana"), (await w.moves("ana"))[0].units]).toEqual([0, 1_200]);
    expect(await sendOn(w.ctx, { slug: w.slug, userId: w.ids.ana }), "pressed twice").toMatchObject({ ok: false, code: "hypha.nothingKept" });
  });

  it("keeps an arrival a steward assigned, and a move the member took back", async () => {
    const w = await world(["ana"]);
    await w.start();
    await w.job();
    const [m] = await w.moves("ana");
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: m.id })).toMatchObject({ ok: true });
    expect([await w.job(), await w.here("ana"), await w.out()]).toEqual([0, 10_000, 0]);
    expect(await homesRepo.keptPeople(pool, w.slug)).toMatchObject([{ why: "cancelled" }]);

    await sendOn(w.ctx, { slug: w.slug, userId: w.ids.ana });
    await w.arrive("ana");
    const stranger = hex(0x5757 + n);
    w.chain.send(w.at.ana, stranger, wei(500));
    w.chain.send(stranger, w.chain.treasury, wei(500));
    await w.job();
    const [arrival] = (await repo.unclaimedMoves(pool)).filter((x) => x.slug === w.slug);
    expect(await assignUnclaimed(w.ctx, { id: arrival.id, userId: w.ids.ana, reason: "she told us", by: "s" })).toMatchObject({ ok: true });
    expect([await w.job(), await w.here("ana")]).toEqual([0, 500]);
  });

  it("passes by somebody who is leaving, and forgets what was kept when they are erased", async () => {
    const w = await world(["ana", "ben"]);
    await pool.query("INSERT INTO exits (id, user_id, opened_by) VALUES (?,?,?)", [`ex-${w.slug}`, w.ids.ana, w.ids.ana]); // module-review-ok: fixture SQL against the S5 scratch schema
    await w.start();
    expect(await w.job()).toBe(1);
    expect([await w.here("ana"), await w.here("ben")]).toEqual([10_000, 0]);
    await cancelMove(w.ctx, { userId: w.ids.ben, id: (await w.moves("ben"))[0].id });
    expect((await exportHyphaBridge(pool, w.ids.ben)).keptHere).toHaveLength(1);
    await forgetHyphaBridgeFor(pool, w.ids.ben);
    expect(await homesRepo.keptPeople(pool, w.slug)).toEqual([]);
    expect([await w.job(), await w.here("ben")]).toEqual([0, 10_000]);
  });

  it("sends nothing on while the token is stopped, and goes on after", async () => {
    const w = await world(["ana", "ben"]);
    await w.start();
    await pool.query("UPDATE hypha_links SET state = 'quarantined', state_reason = '[]' WHERE token_slug = ?", [w.slug]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await w.job()).toBe(0);
    expect(sendRefusal(w.slug)).not.toBeNull();
    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "all is well" })).toMatchObject({ ok: true });
    expect(await w.job()).toBe(2);
  });

  // ── Choosing again ─────────────────────────────────────────────────────────

  it("goes back to both places or to the village at any time, and moves nothing by itself", async () => {
    const w = await world(["ana", "ben"]);
    await w.start();
    await w.job();
    const before = [await w.here("ana"), await w.out()];
    expect(await setHome(w.ctx, { slug: w.slug, home: "both", confirm: "" })).toMatchObject({ ok: true, started: false });
    expect(await w.home()).toMatchObject({ home: "both", canMove: true });
    expect(sendRefusal(w.slug)).toBeNull();
    expect([await w.here("ana"), await w.out()]).toEqual(before);

    expect(await setHome(w.ctx, { slug: w.slug, home: "village", confirm: "" })).toMatchObject({ ok: true });
    expect(await w.home()).toMatchObject({ home: "village", canMove: false });
    expect(await allowMoves(w.ctx, { slug: w.slug, canMove: true })).toMatchObject({ ok: false, code: "hypha.homeIsVillage" });
    await w.give("ana", 50);
    expect(await w.job()).toBe(0);
    // A move already waiting still goes, or comes back when its owner says so. Here nothing is kept: the token is not sent on any more.
    expect(await cancelMove(w.ctx, { userId: w.ids.ana, id: (await w.moves("ana"))[0].id })).toMatchObject({ ok: true });
    expect([await w.here("ana"), await homesRepo.keptPeople(pool, w.slug)]).toEqual([10_050, []]);
    expect((await adminBridge(w.ctx, async () => null)).links.find((l) => l.slug === w.slug)).toMatchObject({ home: "village" });
    expect(await setHome(w.ctx, { slug: w.slug, home: "both", confirm: "" })).toMatchObject({ ok: true });
    expect(await w.home(), "a steward opens moves again, nobody else does").toMatchObject({ home: "both", canMove: false });
  });

  it("makes no row for a token that already lives in the village", async () => {
    const w = await world([], { link: false });
    expect(await setHome(w.ctx, { slug: w.slug, home: "village", confirm: "" })).toMatchObject({ ok: true });
    expect(await w.home()).toBeNull();
    expect((await homesView({ pool }, async (id) => `Name of ${id}`)).tokens.find((t) => t.slug === w.slug)).toMatchObject({ home: "village", state: "none" });
    expect(await setHome(w.ctx, { slug: w.slug, home: "both", confirm: "" })).toMatchObject({ ok: true });
    expect(await w.home()).toMatchObject({ home: "both", state: "pending", canMove: false });
  });

  // ── The daily look ─────────────────────────────────────────────────────────

  function watching(w: Awaited<ReturnType<typeof world>>) {
    const at = { token: facts({ executor: w.chain.treasury }) as TokenWatchFacts | null, space: space({ executor: w.chain.treasury }) as SpaceFacts | null, paid: PAID as SpaceSubscription | null, asked: [] as any[] };
    const chain: WatchChain = {
      token: async (_c, ask) => { at.asked.push(ask); return at.token; },
      spaceFacts: async () => at.space,
      subscription: async () => at.paid,
    };
    const ctx: WatchCtx = { pool, chain, chainId: () => w.chain.chainId(), now: () => NOW };
    return { at, look: () => lookAtHypha(ctx) };
  }

  it("stops a token once for each change, and a person's yes is what the village goes by after that", async () => {
    const w = await world(["ana"]);
    const { at, look } = watching(w);
    expect(await look()).toEqual({ looked: 1, silent: 0, stopped: [], spaces: [] });
    expect(at.asked[0]).toMatchObject({ fromBlock: 0, people: expect.arrayContaining(at.space!.members) });
    at.token = facts({ executor: w.chain.treasury, code: hex(0xbad), minters: [hex(7)], announced: [hex(7)], toBlock: 9 });
    const report = await look();
    expect(report.stopped).toMatchObject([{ slug: w.slug, reason: expect.stringMatching(/was replaced.*no list here covers/) }]);
    expect(at.asked[1].fromBlock).toBe(6);
    expect(await repo.linkRow(pool, w.slug)).toMatchObject({ state: "quarantined", reasons: [{ code: "hypha.stopNewCode" }, { code: "hypha.stopNewMinter", values: { address: hex(7) } }] });
    expect((await look()).stopped, "told once").toEqual([]);

    expect(await releaseToken(w.ctx, { slug: w.slug, reason: "Hypha told us about it" })).toMatchObject({ ok: true });
    await acceptWhatWasSeen(pool, w.slug);
    expect((await look()).stopped).toEqual([]);
    expect(await homesRepo.watchRow(pool, `token:${w.slug}`)).toMatchObject({ findings: [], accepted: { code: hex(0xbad), minters: [hex(7)] } });
    expect(at.asked.at(-1).people, "one seen before is asked about for good").toContain(hex(7));

    // One that is still wrong after a person started it again is not stopped every day, and a new change is.
    at.token = { ...at.token!, autoMinting: true };
    expect((await look()).stopped).toHaveLength(1);
    await releaseToken(w.ctx, { slug: w.slug, reason: "they will turn it off" });
    expect((await look()).stopped).toEqual([]);
    at.token = { ...at.token!, archived: true };
    expect((await look()).stopped).toMatchObject([{ reason: "This token was archived on Hypha" }]);
  });

  it("changes nothing when the chain is silent, or answers for another chain", async () => {
    const w = await world(["ana"]);
    const { at, look } = watching(w);
    await look();
    const row = await homesRepo.watchRow(pool, `token:${w.slug}`);
    at.token = null;
    at.space = null;
    expect(await look()).toMatchObject({ looked: 0, silent: 1, stopped: [], spaces: [] });
    expect(await homesRepo.watchRow(pool, `token:${w.slug}`)).toMatchObject({ seen: row!.seen, scanBlock: row!.scanBlock });
    w.chain.silent = true;
    at.token = facts({ archived: true });
    expect(await look()).toMatchObject({ looked: 0, silent: 1, stopped: [] });
    expect((await repo.linkRow(pool, w.slug))!.state).toBe("linked");
  });

  it("tells the stewards about the space once, and stops nothing for it", async () => {
    const w = await world(["ana"]);
    await pool.query("DELETE FROM hypha_watch"); // module-review-ok: fixture SQL against the S5 scratch schema
    const { at, look } = watching(w);
    at.space = space({ executor: w.chain.treasury, quorum: 20 });
    expect((await look()).spaces).toEqual([{ spaceId: SPACE, found: [{ code: "weak-vote", detail: "20/51" }] }]);
    expect((await look()).spaces).toEqual([]);
    at.space = { ...at.space, members: [hex(1), hex(2), hex(3), hex(4)] };
    expect((await look()).spaces[0].found).toEqual([{ code: "member-in", detail: hex(4) }]);
    at.paid = { active: false, paidUntil: null, trialLeft: false };
    expect((await look()).spaces[0].found).toEqual([{ code: "unpaid", detail: "" }]);
    at.paid = null;
    expect((await look()).spaces).toEqual([]);
    at.paid = { active: false, paidUntil: null, trialLeft: false };
    expect((await look()).spaces, "an unanswered day is not a change and back").toEqual([]);
    await setVariable(pool, "hypha.space_id", "8");
    try {
      expect((await look()).spaces[0].found, "a token linked to a space that is not the village's own").toEqual([{ code: "other-space", detail: SPACE }]);
      expect((await look()).spaces).toEqual([]);
    } finally {
      await setVariable(pool, "hypha.space_id", SPACE);
    }
    expect((await repo.linkRow(pool, w.slug))!.state).toBe("linked");
  });

  // ── The routes ─────────────────────────────────────────────────────────────

  it("opens its doors to the people they are for, and keeps a line of who chose", async () => {
    const w = await world(["ana", "stew"], { wallets: ["ana"] });
    const jobs = vi.fn();
    const was = MODULES_BY_ID["hypha"].openStateCheck;
    const app = express();
    app.use(express.json());
    const members = usersRepo(pool as any);
    const deps: any = {
      getPool: () => pool, members, capabilityCtx: async () => ({ stageIndex: 0, stageIndexOf: () => 0, roleCapabilities: [] }), liveHoldersOf: async () => [], chain: w.chain, overLimit: async () => false, notify: async (x: any) => insertNotification({ pool, ...NO_MAIL }, x), notifyAdmins: jobs, mayStillSee: async () => false,
      watchChain: { token: async () => facts({ executor: w.chain.treasury, archived: true }), spaceFacts: async () => null, subscription: async () => null },
      authedUser: async (req: any) => { const id = String(req.headers["x-user"] ?? ""); return id ? { id, role: id === w.ids.stew ? "admin" : "member" } : null; },
      isAdmin: async (req: any) => req.headers["x-user"] === w.ids.stew,
      guardCapability: async (req: any, res: any, key: string) => { if (req.headers["x-user"] === w.ids.stew && key === "token.mint") return true; res.status(403).json({ error: "no" }); return false; },
    };
    register(app, deps);
    registerBridge(app, deps);
    hyphaServesMembersWhen(() => true);
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string, who: string, body?: unknown) => {
      const r = await fetch(base + path, { method, headers: { "x-user": who, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); // module-review-ok: the test's own server on loopback
      return { status: r.status, body: await r.json() as any };
    };
    try {
      // The module's own setting is off in this schema, so the engine is asked with the module off. Only the way back is open.
      for (const [m, p] of [["GET", "homes"], ["GET", `homes/${w.slug}/preview?to=hypha`], ["POST", `homes/${w.slug}`], ["POST", `homes/${w.slug}/send-on`], ["POST", "watch/run"]] as const) {
        expect([m, p, (await call(m, `/api/admin/hypha/${p}`, w.ids.ana, m === "POST" ? {} : undefined)).status >= 401]).toEqual([m, p, true]);
      }
      expect((await call("POST", `/api/admin/hypha/homes/${w.slug}`, w.ids.stew, { home: "hypha", confirm: w.name })).body).toMatchObject({ error: expect.stringMatching(/module on first/) });
      expect((await call("GET", `/api/admin/hypha/homes/${w.slug}/preview?to=hypha`, w.ids.stew)).body.preview).toMatchObject({ goes: { people: 1 }, waits: { people: 1 } });
      expect((await call("GET", "/api/admin/hypha/homes", w.ids.stew)).body).toMatchObject({ newTokens: "both" });
      await w.start();
      await w.job();
      await cancelMove(w.ctx, { userId: w.ids.ana, id: (await w.moves("ana"))[0].id });
      expect((await call("POST", `/api/hypha/bridge/tokens/${w.slug}/send-on`, "", {})).status).toBe(401);
      expect((await call("POST", `/api/admin/hypha/homes/${w.slug}/send-on`, w.ids.stew, { userId: "nobody" })).status).toBe(404);
      // However it was typed, it is her own id that the row is found by and the line is written about.
      expect((await call("POST", `/api/admin/hypha/homes/${w.slug}/send-on`, w.ids.stew, { userId: w.ids.ana.toUpperCase() })).status).toBe(200);
      const [about] = await pool.query<any[]>("SELECT entity_ref FROM health_events WHERE text = ?", [`hypha-bridge:sent-on:${w.slug}`]); // module-review-ok: fixture SQL against the S5 scratch schema
      expect(about.map((r) => r.entity_ref)).toEqual([w.ids.ana]);
      await homesRepo.keepHere(pool as any, w.ids.ana, w.slug, "cancelled");
      for (const m of await w.moves("ana")) if (m.state === "held") await cancelMove(w.ctx, { userId: w.ids.ana, id: m.id });
      expect((await call("POST", `/api/hypha/bridge/tokens/${w.slug}/send-on`, w.ids.ana, {})).status).toBe(200);
      expect((await w.moves("ana"))[0].state).toBe("held");
      expect((await call("POST", `/api/admin/hypha/homes/${w.slug}`, w.ids.stew, { home: "village" })).status).toBe(200);
      const [trail] = await pool.query<any[]>("SELECT text FROM health_events WHERE entity_ref = ? AND actor_user_id = ?", [w.slug, w.ids.stew]); // module-review-ok: fixture SQL against the S5 scratch schema
      expect(trail.map((r) => r.text)).toContain("hypha-bridge:home:village");
      expect((await call("POST", "/api/admin/hypha/watch/run", w.ids.stew, {})).body).toMatchObject({ looked: 1 });
      expect(jobs).toHaveBeenCalledTimes(1);
      expect((await call("POST", `/api/admin/hypha/bridge/links/${w.slug}/release`, w.ids.stew, { reason: "we archived it" })).status).toBe(200);
      expect((await call("POST", "/api/admin/hypha/watch/run", w.ids.stew, {})).status).toBe(200);
      expect(jobs).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise((r) => server.close(r));
      MODULES_BY_ID["hypha"].openStateCheck = was;
    }
  });
});
