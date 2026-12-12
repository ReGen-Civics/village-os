/**
 * Deliveries and tokens (tasks.md ENGINE-10). Each law in crowdpoolDelivery.ts's header has a case here, named by
 * its number, and every database assertion reads the LEDGER itself (`token_ledger`), never only a return value.
 *
 * The delivery store is an in-memory stand-in for ENGINE's repo; the ledger, the token registry, the launch gate
 * and `postOwedOn` are the real ones on a scratch schema. Exactly-once does not lean on the store: it is the
 * ledger's unique key under `deliveryKey`, which is why L1's case presses the same delivery three ways.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asIfBeforeLaunch, provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { balanceOf, loadTokenRegistry, memberAccount, tokenDef } from "./ledger";
import { EARNED_EQUITY, faucetFor, villageId } from "./economy";
import { seedEconomy } from "./economySeed";
import {
  SECOND_KEY_KINDS,
  assertPostable,
  issueConfirmedDelivery,
  issuePlan,
  keyStep,
  pressDeliveryKey,
  setDeliveryPaused,
  type DeliveryDeps,
  type DeliveryFacts,
  type DeliveryOutcome,
  type DeliveryStore,
  type IssueContext,
  type MoneyInSeam,
} from "./crowdpoolDelivery";
import { DELIVERY_SOURCE, EARNED_EQUITY_TOKEN, deliveryKey, deliveryState, type PartKind } from "../../shared/crowdpool";

const facts = (over: Partial<DeliveryFacts> = {}): DeliveryFacts => ({
  id: "dl-1",
  partId: "pt-1",
  offerId: "of-1",
  campaignId: "camp-1",
  kind: "role",
  dueOn: "2027-01-31",
  valueMinor: 150_000,
  recipientUserId: "u-maker",
  confirmedBy: null,
  confirmedAt: null,
  secondKeyBy: null,
  receivedOn: null,
  pausedAt: null,
  issuedAt: null,
  moneyInId: null,
  ...over,
});

const CTX: IssueContext = { campaignId: "camp-1", currency: "USD", tokensPerUnit: 1, cashTokensOn: false, moneyInBuilt: false };
const TODAY = "2027-02-10";

describe("the keys (L6, L7)", () => {
  it("L6: every money_in kind needs a second key, and a role or other work needs one key", () => {
    expect([...SECOND_KEY_KINDS].sort()).toEqual(["cash", "equipment", "land", "materials"]);
    for (const kind of ["role", "knowledge", "connections", "other"] as PartKind[]) {
      expect(keyStep(facts({ kind }), "confirm", "u-steward", { today: TODAY })).toEqual({ ok: true, complete: true });
    }
    for (const kind of SECOND_KEY_KINDS) {
      expect(keyStep(facts({ kind }), "confirm", "u-steward", { today: TODAY, receivedOn: "2027-02-01" })).toEqual({ ok: true, complete: false });
    }
  });

  it("L6: the recorder can never give the second key; another steward can, once", () => {
    const first = facts({ kind: "land", confirmedBy: "u-a", confirmedAt: new Date("2027-02-01T00:00:00Z") });
    expect(keyStep(first, "second-key", "u-a", { today: TODAY })).toEqual({ ok: false, code: "RECORDER_CANNOT_SECOND" });
    expect(keyStep(first, "second-key", "u-b", { today: TODAY })).toEqual({ ok: true, complete: true });
    expect(keyStep({ ...first, secondKeyBy: "u-b" }, "second-key", "u-c", { today: TODAY })).toEqual({ ok: false, code: "SECOND_KEY_GIVEN" });
    expect(keyStep(facts({ kind: "land" }), "second-key", "u-b", { today: TODAY })).toEqual({ ok: false, code: "NOT_CONFIRMED_YET" });
    expect(keyStep(facts({ kind: "role", confirmedAt: new Date() }), "second-key", "u-b", { today: TODAY })).toEqual({ ok: false, code: "SECOND_KEY_NOT_NEEDED" });
  });

  it("L7: nobody confirms their own delivery, with either key", () => {
    expect(keyStep(facts(), "confirm", "u-maker", { today: TODAY })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    const cash = facts({ kind: "cash", confirmedBy: "u-a", confirmedAt: new Date(), receivedOn: "2027-02-01" });
    expect(keyStep(cash, "second-key", "u-maker", { today: TODAY })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    expect(keyStep(facts(), "confirm", "", { today: TODAY })).toEqual({ ok: false, code: "NO_ACTOR" });
  });

  it("L5: cash is confirmed only with the day it arrived, a real day, never after the village's today", () => {
    const cash = facts({ kind: "cash" });
    expect(keyStep(cash, "confirm", "u-a", { today: TODAY })).toEqual({ ok: false, code: "RECEIVED_ON_REQUIRED" });
    expect(keyStep(cash, "confirm", "u-a", { today: TODAY, receivedOn: "2027-02-11" })).toEqual({ ok: false, code: "RECEIVED_ON_INVALID" });
    expect(keyStep(cash, "confirm", "u-a", { today: TODAY, receivedOn: "2027-02-30" })).toEqual({ ok: false, code: "RECEIVED_ON_INVALID" });
    expect(keyStep(cash, "confirm", "u-a", { today: TODAY, receivedOn: TODAY })).toEqual({ ok: true, complete: false });
  });

  it("a confirmed delivery cannot be confirmed again, and a paused one waits until it is resumed", () => {
    expect(keyStep(facts({ confirmedAt: new Date() }), "confirm", "u-a", { today: TODAY })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(keyStep(facts({ pausedAt: new Date() }), "confirm", "u-a", { today: TODAY })).toEqual({ ok: false, code: "PAUSED" });
  });
});

describe("what a delivery earns (L2, L3, L4, L5, L8, L10)", () => {
  it("L1, L2: a role or other work posts Earned Equity from its own faucet under the delivery's one key", () => {
    for (const kind of ["role", "knowledge", "connections", "other"] as PartKind[]) {
      const plan = issuePlan(facts({ kind }), CTX, 2);
      expect(plan.kind, kind).toBe("post");
      if (plan.kind !== "post") continue;
      expect(plan.posting.tokenSlug).toBe(EARNED_EQUITY_TOKEN);
      expect(plan.posting.idempotencyKey).toBe(deliveryKey("of-1", "pt-1", "dl-1"));
      expect(plan.posting.source).toBe(DELIVERY_SOURCE);
      // $1,500.00 at 1 token per $1, two decimals: 1500.00 tokens, 150000 minor units.
      expect(plan.posting.units).toBe(150_000);
      expect(() => assertPostable(plan.posting)).not.toThrow();
    }
  });

  it("L2: refuses any posting that is not Earned Equity from its faucet, before the ledger is asked", () => {
    const plan = issuePlan(facts(), CTX, 2);
    if (plan.kind !== "post") throw new Error("expected a post");
    for (const tokenSlug of ["equity", "gratitude", "village-voice", "invested-equity", "credits"]) {
      expect(() => assertPostable({ ...plan.posting, tokenSlug }), tokenSlug).toThrow();
    }
    expect(() => assertPostable({ ...plan.posting, from: "sys:mint" })).toThrow();
    expect(() => assertPostable({ ...plan.posting, units: 0 })).toThrow();
    expect(EARNED_EQUITY).toBe(EARNED_EQUITY_TOKEN);
  });

  it("L3, L4: cash is owed under the legal hold and money-in-unbuilt; goods under money-in-unbuilt; neither posts", () => {
    const cash = issuePlan(facts({ kind: "cash", receivedOn: "2027-02-03" }), CTX, 2);
    expect(cash).toMatchObject({ kind: "owe", token: "invested-equity", holds: ["legal-ruling", "money-in-unbuilt"], units: 150_000, countsFrom: "2027-02-03" });
    for (const kind of ["equipment", "land", "materials"] as PartKind[]) {
      expect(issuePlan(facts({ kind, confirmedAt: new Date("2027-02-04T10:00:00Z") }), CTX, 2), kind).toMatchObject({ kind: "owe", token: "invested-equity", holds: ["money-in-unbuilt"] });
    }
    // The legal switch on does not lift money-in-unbuilt: still owed while money_in is unbuilt.
    expect(issuePlan(facts({ kind: "cash", receivedOn: "2027-02-03" }), { ...CTX, cashTokensOn: true }, 2)).toMatchObject({ kind: "owe", holds: ["money-in-unbuilt"] });
    // Once money_in exists, cash goes to it still carrying the legal hold (L4), and goods carry none.
    expect(issuePlan(facts({ kind: "cash", receivedOn: "2027-02-03" }), { ...CTX, moneyInBuilt: true }, 2)).toMatchObject({ kind: "money-in", holds: ["legal-ruling"], earmark: "campaign:camp-1", countsFrom: "2027-02-03" });
    expect(issuePlan(facts({ kind: "land" }), { ...CTX, moneyInBuilt: true }, 2)).toMatchObject({ kind: "money-in", holds: [] });
    // money_in records nothing with a blank rate or for someone with no account: owed, and says which.
    expect(issuePlan(facts({ kind: "land" }), { ...CTX, moneyInBuilt: true, tokensPerUnit: null }, 2)).toMatchObject({ kind: "owe", reasons: ["rate-unset"] });
    expect(issuePlan(facts({ kind: "land", recipientUserId: null }), { ...CTX, moneyInBuilt: true }, 2)).toMatchObject({ kind: "owe", reasons: ["no-account"] });
  });

  it("L5: cash counts from the day it arrived, never from the day it was recorded", () => {
    const plan = issuePlan(facts({ kind: "cash", receivedOn: "2027-01-20", confirmedAt: new Date("2027-02-09T15:00:00Z") }), CTX, 2);
    expect(plan.kind === "owe" && plan.countsFrom).toBe("2027-01-20");
  });

  it("L8, L10: a blank rate and a person with no account leave the value owed, and say which", () => {
    expect(issuePlan(facts(), { ...CTX, tokensPerUnit: null }, 2)).toMatchObject({ kind: "owe", units: null, reasons: ["rate-unset"] });
    expect(issuePlan(facts({ recipientUserId: null }), CTX, 2)).toMatchObject({ kind: "owe", units: 150_000, reasons: ["no-account"] });
    expect(issuePlan(facts({ kind: "cash", receivedOn: "2027-02-01" }), { ...CTX, tokensPerUnit: null }, 2)).toMatchObject({ kind: "owe", units: null, reasons: ["rate-unset"] });
  });

  it("a value the floor takes to nothing issues nothing, and is not owed", () => {
    expect(issuePlan(facts({ valueMinor: 0 }), CTX, 2)).toEqual({ kind: "nothing" });
  });

  it("L11: a paused delivery is never behind", () => {
    expect(deliveryState({ dueOn: "2026-01-01", saidDelivered: false, confirmed: false, paused: true }, TODAY, 30)).toBe("paused");
    expect(deliveryState({ dueOn: "2026-01-01", saidDelivered: false, confirmed: false, paused: false }, TODAY, 30)).toBe("behind");
  });
});

// ── Against a real ledger ───────────────────────────────────────────────────

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
/**
 * Earned Equity's scale as the registry holds it. MEASURED, never assumed: drizzle 0266 seeds the token with the
 * column default `decimals` 0 (its trailing 2 is `sort_order`), so $1,500 at 1 per $1 is 1500 units here. The code
 * reads the same registry, so a village that rescales the token is still posted at its own scale.
 */
let units = (whole: number) => whole;

/** ENGINE's repo, stood in by a map. Ignores the connection: atomicity with the ledger is not what it proves. */
function memoryStore(rows: DeliveryFacts[]): DeliveryStore & { rows: Map<string, DeliveryFacts>; outcomes: Map<string, DeliveryOutcome> } {
  const map = new Map(rows.map((r) => [r.id, { ...r }]));
  const outcomes = new Map<string, DeliveryOutcome>();
  return {
    rows: map,
    outcomes,
    async lockForUpdate(_c, id) {
      const r = map.get(id);
      return r ? { ...r } : null;
    },
    async recordKey(_c, id, change) {
      const r = map.get(id)!;
      if ("secondKeyBy" in change) r.secondKeyBy = change.secondKeyBy;
      else Object.assign(r, { confirmedBy: change.confirmedBy, confirmedAt: change.confirmedAt, receivedOn: change.receivedOn });
    },
    async recordOutcome(_c, id, o) {
      outcomes.set(id, o);
      const r = map.get(id)!;
      r.issuedAt = o.issuedAt;
      r.moneyInId = o.moneyInId;
    },
    async setPaused(_c, id, at) {
      map.get(id)!.pausedAt = at;
    },
  };
}

let rate: number | null = 1;
const deps = (store: DeliveryStore, moneyIn: MoneyInSeam | null = null): DeliveryDeps => ({
  pool,
  store,
  context: async () => ({ currency: "USD", tokensPerUnit: rate, cashTokensOn: false }),
  moneyIn,
  now: () => new Date("2027-02-10T15:00:00Z"),
  today: () => TODAY,
});

async function member(id: string): Promise<string> {
  await pool.query( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)",
    [id, id, `${id}@examples.invalid`],
  );
  return id;
}

async function rowsUnder(key: string): Promise<Array<{ amount: number; token: string; source: string }>> {
  const [rows] = await pool.query<any[]>( // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    "SELECT `amount`, `token_type`, `source` FROM `token_ledger` WHERE `idempotency_key` = ?",
    [key],
  );
  return rows.map((r) => ({ amount: Number(r.amount), token: String(r.token_type), source: String(r.source) }));
}

async function rowsOf(token: string): Promise<number> {
  const [[r]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `token_type` = ?", [token]); // module-review-ok: fixture SQL against the S5 scratch schema
  return Number(r?.n ?? 0);
}

async function crowdpoolRows(): Promise<number> {
  const [[r]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `source` = ?", [DELIVERY_SOURCE]); // module-review-ok: fixture SQL against the S5 scratch schema
  return Number(r?.n ?? 0);
}

describe.skipIf(!configured)("a delivery against a real ledger", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals;
    expect(dec, "Earned Equity is registered").toBeTypeOf("number");
    units = (whole: number) => whole * 10 ** (dec as number);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("L1: a confirmed role delivery posts Earned Equity once, and a double press, a retry and an issue press add nothing", async () => {
    rate = 1;
    const u = await member("cp-role-holder");
    const store = memoryStore([facts({ id: "dl-role", partId: "pt-role", offerId: "of-role", recipientUserId: u })]);
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-role", action: "confirm", by: "u-steward" });
    expect(r).toMatchObject({ ok: true, complete: true, outcome: { tokenUnits: units(1500), holds: [] } });
    const key = deliveryKey("of-role", "pt-role", "dl-role");
    expect(await rowsUnder(key)).toEqual([{ amount: units(1500), token: EARNED_EQUITY_TOKEN, source: DELIVERY_SOURCE }]);
    expect(await balanceOf(pool, memberAccount(u), EARNED_EQUITY_TOKEN)).toBe(units(1500));

    // The same press again is refused, the issue press finds it issued, and a stale copy of the facts posting
    // again meets the ledger's own key: one row, one balance.
    expect(await pressDeliveryKey(deps(store), { deliveryId: "dl-role", action: "confirm", by: "u-steward" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    expect(await issueConfirmedDelivery(deps(store), "dl-role")).toEqual({ ok: true, outcome: null });
    const stale = memoryStore([facts({ id: "dl-role", partId: "pt-role", offerId: "of-role", recipientUserId: u })]);
    const again = await pressDeliveryKey(deps(stale), { deliveryId: "dl-role", action: "confirm", by: "u-other" });
    expect(again).toMatchObject({ ok: true, outcome: { postingKey: key } });
    expect(await rowsUnder(key)).toHaveLength(1);
    expect(await balanceOf(pool, memberAccount(u), EARNED_EQUITY_TOKEN)).toBe(units(1500));
  });

  it("L3, L4, L6: cash waits for the second key, then is owed under both holds, and nothing reaches the ledger", async () => {
    const u = await member("cp-cash-giver");
    const before = await crowdpoolRows();
    const store = memoryStore([facts({ id: "dl-cash", partId: "pt-cash", offerId: "of-cash", kind: "cash", recipientUserId: u })]);
    const first = await pressDeliveryKey(deps(store), { deliveryId: "dl-cash", action: "confirm", by: "u-a", receivedOn: "2027-02-02" });
    expect(first).toEqual({ ok: true, complete: false, outcome: null });
    expect(await pressDeliveryKey(deps(store), { deliveryId: "dl-cash", action: "second-key", by: "u-a" })).toEqual({ ok: false, code: "RECORDER_CANNOT_SECOND" });
    const second = await pressDeliveryKey(deps(store), { deliveryId: "dl-cash", action: "second-key", by: "u-b" });
    expect(second).toMatchObject({ ok: true, complete: true, outcome: { tokenSlug: "invested-equity", tokenUnits: units(1500), holds: ["legal-ruling", "money-in-unbuilt"], issuedAt: null, countsFrom: "2027-02-02" } });
    expect(await crowdpoolRows()).toBe(before);
    expect(await rowsOf("invested-equity")).toBe(0);
  });

  it("L3: goods are owed under money-in-unbuilt, and nothing reaches the ledger", async () => {
    const u = await member("cp-goods-giver");
    const before = await crowdpoolRows();
    const store = memoryStore([facts({ id: "dl-land", partId: "pt-land", offerId: "of-land", kind: "land", recipientUserId: u })]);
    await pressDeliveryKey(deps(store), { deliveryId: "dl-land", action: "confirm", by: "u-a" });
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-land", action: "second-key", by: "u-b" });
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["money-in-unbuilt"], issuedAt: null } });
    expect(await crowdpoolRows()).toBe(before);
  });

  it("L3: once money_in exists its one function takes the goods and the cash, once each, and this file posts nothing", async () => {
    const u = await member("cp-money-in");
    const before = await crowdpoolRows();
    const calls: any[] = [];
    const seam: MoneyInSeam = { async record(_c, input) { calls.push(input); return { moneyInId: `mi-${calls.length}` }; } };
    const store = memoryStore([
      facts({ id: "dl-mi-cash", partId: "p1", offerId: "of-mi", kind: "cash", recipientUserId: u }),
      facts({ id: "dl-mi-tool", partId: "p2", offerId: "of-mi", kind: "equipment", recipientUserId: u }),
    ]);
    for (const id of ["dl-mi-cash", "dl-mi-tool"]) {
      await pressDeliveryKey(deps(store, seam), { deliveryId: id, action: "confirm", by: "u-a", receivedOn: "2027-02-05" });
      await pressDeliveryKey(deps(store, seam), { deliveryId: id, action: "second-key", by: "u-b" });
      expect(await issueConfirmedDelivery(deps(store, seam), id)).toEqual({ ok: true, outcome: null });
    }
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ kind: "cash", holds: ["legal-ruling"], earmark: "campaign:camp-1", countsFrom: "2027-02-05", signedOffBy: "u-b" });
    expect(calls[1]).toMatchObject({ kind: "equipment", holds: [] });
    expect(store.outcomes.get("dl-mi-cash")).toMatchObject({ moneyInId: "mi-1", issuedAt: null });
    expect(await crowdpoolRows()).toBe(before);
  });

  it("L8: a blank rate leaves a confirmed role owed, and the issue press posts it once the village writes the rate", async () => {
    const u = await member("cp-rate-later");
    const store = memoryStore([facts({ id: "dl-rate", partId: "pt-rate", offerId: "of-rate", kind: "knowledge", recipientUserId: u })]);
    rate = null;
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-rate", action: "confirm", by: "u-a" });
    expect(r).toMatchObject({ ok: true, outcome: { tokenUnits: null, holds: ["rate-unset"], issuedAt: null } });
    const key = deliveryKey("of-rate", "pt-rate", "dl-rate");
    expect(await rowsUnder(key)).toHaveLength(0);
    rate = 2;
    expect(await issueConfirmedDelivery(deps(store), "dl-rate")).toMatchObject({ ok: true, outcome: { tokenUnits: units(3000), postingKey: key } });
    expect(await issueConfirmedDelivery(deps(store), "dl-rate")).toEqual({ ok: true, outcome: null });
    expect(await rowsUnder(key)).toEqual([{ amount: units(3000), token: EARNED_EQUITY_TOKEN, source: DELIVERY_SOURCE }]);
    rate = 1;
  });

  it("L9: before launch the confirmation is kept and the value waits as owed; after launch it posts once", async () => {
    const u = await member("cp-prelaunch");
    const store = memoryStore([facts({ id: "dl-pre", partId: "pt-pre", offerId: "of-pre", recipientUserId: u })]);
    const key = deliveryKey("of-pre", "pt-pre", "dl-pre");
    const r = await asIfBeforeLaunch(pool, () => pressDeliveryKey(deps(store), { deliveryId: "dl-pre", action: "confirm", by: "u-a" }));
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["not-launched"], issuedAt: null } });
    expect(store.rows.get("dl-pre")?.confirmedBy).toBe("u-a");
    expect(await rowsUnder(key)).toHaveLength(0);
    expect(await issueConfirmedDelivery(deps(store), "dl-pre")).toMatchObject({ ok: true, outcome: { postingKey: key } });
    expect(await rowsUnder(key)).toHaveLength(1);
  });

  it("L10: someone with no account yet is owed, and nothing posts", async () => {
    const store = memoryStore([facts({ id: "dl-noacct", partId: "pt-na", offerId: "of-na", recipientUserId: null })]);
    const r = await pressDeliveryKey(deps(store), { deliveryId: "dl-noacct", action: "confirm", by: "u-a" });
    expect(r).toMatchObject({ ok: true, outcome: { holds: ["no-account"], issuedAt: null } });
    expect(await rowsUnder(deliveryKey("of-na", "pt-na", "dl-noacct"))).toHaveLength(0);
  });

  it("L11: a confirmed delivery cannot be paused; a pause changes nothing in the ledger", async () => {
    const u = await member("cp-pause");
    const store = memoryStore([facts({ id: "dl-pause", partId: "pt-pause", offerId: "of-pause", recipientUserId: u })]);
    const before = await crowdpoolRows();
    expect(await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: true })).toEqual({ ok: true });
    expect(store.rows.get("dl-pause")?.pausedAt).not.toBeNull();
    expect(await crowdpoolRows()).toBe(before);
    await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: false });
    await pressDeliveryKey(deps(store), { deliveryId: "dl-pause", action: "confirm", by: "u-a" });
    expect(await setDeliveryPaused(deps(store), { deliveryId: "dl-pause", paused: true })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
  });

  it("L2: after every case above, the equity mirror holds no ledger row and every crowdpool row is Earned Equity", async () => {
    expect(await rowsOf("equity")).toBe(0);
    const [rows] = await pool.query<any[]>("SELECT DISTINCT `token_type`, `from_account` FROM `token_ledger` WHERE `source` = ?", [DELIVERY_SOURCE]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(String(r.token_type)).toBe(EARNED_EQUITY_TOKEN);
      expect(String(r.from_account)).toBe(faucetFor(EARNED_EQUITY));
    }
  });
});
