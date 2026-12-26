/**
 * FLOW's store on ENGINE's real tables (the vendored migration, provisioned on a scratch schema). Campaigns and offers
 * are written through ENGINE's own repo (`insertCampaign`, `insertOffer`, `moveOffer`), so this proves FLOW reads what
 * ENGINE writes; only the delivery rows, which ENGINE's repo does not write yet, are fixture SQL.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadTokenRegistry, tokenDef } from "../lib/ledger";
import { villageId } from "../lib/economy";
import { seedEconomy } from "../lib/economySeed";
import { pressDeliveryKey, type DeliveryDeps } from "../lib/crowdpoolDelivery";
import { runLapse, type CrowdpoolJobDeps } from "../lib/crowdpoolJobs";
import { shareDocFor } from "../routes/crowdpoolShare";
import { insertCampaign, setCampaignShared } from "./crowdpool";
import { insertOffer, moveOffer, setShowName, type OfferBody } from "./crowdpoolOffers";
import { AWAITING_MONEY_IN, DECLINED_HOLD, DISOWNED_HOLD, DIFFERS_MARK, LEASE_SWEEP_MAX, REVERSED_HOLD, campaignRate, deliveriesOfCampaign, deliveriesOfOffer, deliveryStore, holdsRead, holdsWithDiffers, jobStore, moneyInOfFrom, partLabel, shareSource, shownTokenUnits, splitHolds } from "./flowStore";
import { EARNED_EQUITY_TOKEN, EMPTY_CARRY, carryRateKey, deliveryKey, defaultCampaignSettings, readShareDoc, tokensWithCarry, tokenUnitsFor, type CampaignSettings } from "../../shared/crowdpool";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

async function member(id: string, email: string): Promise<string> {
  await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)", [id, `${id} Person`, email]);
  return id;
}

function seats(over: Partial<CampaignSettings> = {}): Omit<CampaignSettings, "categories" | "lots" | "approvals"> {
  const { categories: _c, lots: _l, approvals: _a, ...s } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 }, confirmWindowDays: 14, ...over };
  return s;
}

async function campaign(slug: string, shared: boolean): Promise<string> {
  const id = await insertCampaign(pool, {
    slug, title: `Campaign ${slug}`, summary: "Test data", status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null,
    settings: seats(), tokensPerUnit: 1,
  }, null);
  // Through the share switch, which stamps first_shared_at once (ENGINE's repo).
  if (shared) await setCampaignShared(pool, id, true);
  return id;
}

const roleBody = (holderUserId: string | null, holderRef = "h1", partHolder: string | null = holderRef): OfferBody => ({
  seatKind: "person",
  holders: [{ ref: holderRef, userId: holderUserId, name: null }],
  place: { kind: "seat" },
  parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: partHolder as string, commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null }],
});

async function delivery(id: string, offerId: string, partId: string, dueOn: string, valueMinor: number): Promise<void> {
  await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, partId, dueOn, valueMinor]);
}

describe("what a part is called in a note", () => {
  it("names goods by their unit and everything else by its kind", () => {
    expect(partLabel("equipment", "tractor")).toBe("The tractor");
    expect(partLabel("role", "x")).toBe("Your role");
    expect(partLabel("cash", null)).toBe("A payment");
    expect(partLabel("knowledge", null)).toBe("Your knowledge");
  });
});

describe("the units a cash delivery shows are money_in's, per campaign (K23)", () => {
  it("one person giving to two campaigns at the same rate: each delivery shows what money_in issued for its own campaign, never one apart", () => {
    // money_in's carry is per person, token, currency, rate AND campaign (K23), through the contract's own carry (K22).
    const issue = (carry: typeof EMPTY_CARRY, valueMinor: number) => {
      const r = tokensWithCarry(valueMinor, carry, 2, 1, 0);
      if (r === null || r.refused) throw new Error("no issue");
      return r;
    };
    const a1 = issue(EMPTY_CARRY, 1550); // campaign A, first $15.50: 15
    const b1 = issue(EMPTY_CARRY, 1550); // campaign B, its own carry: 15, not 16
    const a2 = issue(a1.carry, 1550); // campaign A again: 16, the half from a1 carried
    expect([a1.units, b1.units, a2.units]).toEqual([15, 15, 16]);
    // FLOW's own figure for each is the delivery alone, floored: 15 every time.
    const own = tokenUnitsFor(1550, 2, 1, 0) as number;
    expect(own).toBe(15);
    // What FLOW shows is money_in's figure for each record, so both campaigns agree with money_in exactly.
    const record = (issuedUnits: number) => ({ status: "signed_off", fingerprint: "fp", units: 15, issuedUnits });
    expect([a1, b1, a2].map((r) => shownTokenUnits(own, record(r.units)))).toEqual([15, 15, 16]);
    // Before money_in issues, its record's own figure; with no record yet, FLOW's; a zero from money_in stays a zero.
    expect(shownTokenUnits(own, { status: "awaiting_holder_yes", fingerprint: "fp", units: 15, issuedUnits: null })).toBe(15);
    expect(shownTokenUnits(own, undefined)).toBe(15);
    expect(shownTokenUnits(own, { status: "signed_off", fingerprint: "fp", units: 0, issuedUnits: 0 })).toBe(0);
  });
});

describe("K35 d: what money_in's record differed in rides in holds_json beside the holds, and reads back apart", () => {
  it("writes each fact once as differs:<fact>, after the holds, and a hold list read back never carries one", () => {
    expect(holdsWithDiffers(["awaiting-money-in"], ["rate", "rate", "amountMinor"])).toEqual(["awaiting-money-in", `${DIFFERS_MARK}rate`, `${DIFFERS_MARK}amountMinor`]);
    expect(holdsWithDiffers(["awaiting-money-in"], undefined)).toEqual(["awaiting-money-in"]);
    expect(splitHolds(JSON.stringify(["awaiting-money-in", "differs:rate"]))).toEqual({ holds: ["awaiting-money-in"], differs: ["rate"], earlier: [] });
    // mysql2 hands a JSON column back parsed, and an unreadable or empty one is no hold and no fact.
    expect(splitHolds(["refused", "differs:receivedOn"])).toEqual({ holds: ["refused"], differs: ["receivedOn"], earlier: [] });
    expect(splitHolds("not json")).toEqual({ holds: [], differs: [], earlier: [] });
    expect(splitHolds(null)).toEqual({ holds: [], differs: [], earlier: [] });
    expect(splitHolds(["differs:"])).toEqual({ holds: [], differs: [], earlier: [] });
    // K41 c: the earlier records a delivery had ride beside its holds and never read as one, oldest first.
    const earlier = [{ id: "mi-1", status: "declined" as const, recordedBy: "u-a" }, { id: "mi-2", status: "disowned" as const, recordedBy: null }];
    const written = holdsWithDiffers(["awaiting-money-in"], ["rate"], earlier);
    expect(written).toEqual(["awaiting-money-in", "differs:rate", "earlier:declined:mi-1:u-a", "earlier:disowned:mi-2:"]);
    expect(splitHolds(written)).toEqual({ holds: ["awaiting-money-in"], differs: ["rate"], earlier });
    // A mark nobody wrote reads as nothing, never as a hold.
    expect(splitHolds(["earlier:issued:mi-3:u-a", "earlier:declined::u-a"])).toEqual({ holds: [], differs: [], earlier: [] });
    // K44 c: a reversed record is one a delivery can be recorded again after.
    expect(splitHolds(["earlier:reversed:mi-4:u-a"]).earlier).toEqual([{ id: "mi-4", status: "reversed", recordedBy: "u-a" }]);
  });
});

describe("K43 a: the money_in reader carries the record's own figures, what a second key signs", () => {
  it("passes the person, the recorder, the amount, the currency and the arrival day when money_in gives them, and nothing it does not", async () => {
    const read = moneyInOfFrom({} as any, async (_p, id) =>
      id === "mi-1"
        ? { status: "awaiting_signoff", fingerprint: "fp", userId: "u-person", recordedBy: "u-recorder", amountMinor: 50_000, currency: "USD", receivedOn: "2027-02-01" }
        : id === "mi-2"
          ? { status: "held", fingerprint: "fp2", amountMinor: 1.5 as any, currency: "" }
          : null,
    );
    const got = await read(["mi-1", "mi-2", "mi-3"]);
    expect(got.get("mi-1")).toMatchObject({ status: "awaiting_signoff", userId: "u-person", recordedBy: "u-recorder", amountMinor: 50_000, currency: "USD", receivedOn: "2027-02-01" });
    expect(got.get("mi-2")).toMatchObject({ userId: null, recordedBy: null, amountMinor: null, currency: null, receivedOn: null });
    expect(got.has("mi-3")).toBe(false);
  });
});

describe("K36 c (ADV round 4, H2): a delivery whose money_in record was reversed reads reversed", () => {
  it("reads only reversed once money_in's record says so, issued or not; any other state, no record, or no reader reads what is stored", () => {
    expect(REVERSED_HOLD).toBe("reversed");
    expect(holdsRead(["awaiting-money-in"], { status: "reversed" })).toEqual(["reversed"]);
    expect(holdsRead([], { status: "reversed" })).toEqual(["reversed"]);
    expect(holdsRead(["awaiting-money-in"], { status: "held" })).toEqual(["awaiting-money-in"]);
    expect(holdsRead(["awaiting-money-in"], { status: "issued" })).toEqual(["awaiting-money-in"]);
    expect(holdsRead(["awaiting-money-in"], undefined)).toEqual(["awaiting-money-in"]);
    // Set aside by the heal: the stored hold says it with no reader at all.
    expect(holdsRead(splitHolds(holdsWithDiffers([REVERSED_HOLD], ["rate"])).holds, undefined)).toEqual(["reversed"]);
  });

  it("K39 e: a declined or disowned record's delivery reads as its record ended, as a reversed one reads reversed", () => {
    expect(DECLINED_HOLD).toBe("declined");
    expect(DISOWNED_HOLD).toBe("disowned");
    expect(holdsRead(["awaiting-money-in"], { status: "declined" })).toEqual(["declined"]);
    expect(holdsRead(splitHolds(holdsWithDiffers([DECLINED_HOLD], ["rate"])).holds, undefined)).toEqual(["declined"]);
    expect(holdsRead(["awaiting-money-in"], { status: "disowned" })).toEqual(["disowned"]);
    expect(holdsRead(splitHolds(holdsWithDiffers([DISOWNED_HOLD], ["rate"])).holds, undefined)).toEqual(["disowned"]);
    // A record still waiting on the person's yes has not ended: it reads what is stored.
    expect(holdsRead(["awaiting-money-in"], { status: "awaiting_holder_yes" })).toEqual(["awaiting-money-in"]);
  });

  it("K39 f: a delivery stamped issued never reads awaiting money in, a row stamped before the store dropped it included", () => {
    expect(AWAITING_MONEY_IN).toBe("awaiting-money-in");
    expect(holdsRead(["awaiting-money-in"], { status: "issued" }, true)).toEqual([]);
    expect(holdsRead(["awaiting-money-in"], undefined, true)).toEqual([]);
    expect(holdsRead(["awaiting-money-in"], { status: "signed_off" }, false)).toEqual(["awaiting-money-in"]);
    // Set aside wins over the stamp: an issued delivery whose record was reversed reads reversed.
    expect(holdsRead([], { status: "reversed" }, true)).toEqual(["reversed"]);
  });
});

describe.skipIf(!configured)("FLOW's store on ENGINE's tables", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("a delivery read under lock earns for its part's holder, posts once, and records what it did on ENGINE's row", async () => {
    const u = await member("fs-holder", "holder@examples.invalid");
    const camp = await campaign("fs-deliver", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody(u) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    await delivery("fd-1", offerId, "p1", "2027-01-31", 100_000);
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    const r = await pressDeliveryKey(deps, { deliveryId: "fd-1", by: "fs-steward" });
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals ?? 0;
    expect(r).toMatchObject({ ok: true, outcome: { tokenUnits: 1000 * 10 ** dec, holds: [] } });
    const [[row]] = await q("SELECT `confirmed_by`, `token_slug`, `token_units`, `holds_json`, `posting_key`, `issued_at`, `due_on` FROM `crowdpool_deliveries` WHERE `id` = 'fd-1'") as any;
    expect(row.confirmed_by).toBe("fs-steward");
    expect(row.token_slug).toBe(EARNED_EQUITY_TOKEN);
    expect(Number(row.token_units)).toBe(1000 * 10 ** dec);
    expect(row.posting_key).toBe(deliveryKey(offerId, "p1", "fd-1"));
    expect(row.issued_at).not.toBeNull();
    const [[led]] = await q("SELECT COUNT(*) AS n, MAX(`to_account`) AS acct FROM `token_ledger` WHERE `idempotency_key` = ?", [deliveryKey(offerId, "p1", "fd-1")]) as any;
    expect(Number(led.n)).toBe(1);
    expect(String(led.acct)).toBe(`mem:${u}`);
    // The due day reads as written (a DATE comes back at UTC midnight on a 'Z' pool), and a missing row reads as none.
    const conn = await pool.getConnection();
    try {
      expect((await deliveryStore.lockForUpdate(conn, "fd-1"))?.dueOn).toBe("2027-01-31");
      expect(await deliveryStore.lockForUpdate(conn, "missing")).toBeNull();
    } finally {
      conn.release();
    }
    expect(await pressDeliveryKey(deps, { deliveryId: "fd-1", by: "fs-steward" })).toEqual({ ok: false, code: "ALREADY_CONFIRMED" });
    // The store names the offer's maker among its people: the maker may not confirm a part their holder delivers (K6).
    const c2 = await pool.getConnection();
    try {
      expect((await deliveryStore.lockForUpdate(c2, "fd-1"))?.offerPeople.sort()).toEqual(["fs-maker", u].sort());
    } finally {
      c2.release();
    }
    // The maker's own view reads the same row back: confirmed, issued, nothing holding it.
    await delivery("fd-1b", offerId, "p1", "2027-02-28", 100_000);
    expect(await deliveriesOfOffer(pool, offerId)).toEqual([
      { id: "fd-1", partId: "p1", kind: "role", dueOn: "2027-01-31", valueMinor: 100_000, saidDelivered: false, confirmed: true, paused: false, tokenUnits: 1000 * 10 ** dec, holds: [], issued: true, held: false, receivedOn: null, issuedAt: "2027-02-10T15:00:00.000Z", fingerprint: null },
      { id: "fd-1b", partId: "p1", kind: "role", dueOn: "2027-02-28", valueMinor: 100_000, saidDelivered: false, confirmed: false, paused: false, tokenUnits: null, holds: [], issued: false, held: false, receivedOn: null, issuedAt: null, fingerprint: null },
    ]);
    // Held and the fingerprint read money_in's own record for the one a delivery points at, and nothing else.
    await q("UPDATE `crowdpool_deliveries` SET `money_in_id` = 'mi-held' WHERE `id` = 'fd-1b'");
    const seen: string[][] = [];
    const record = { status: "held", fingerprint: "fp-held" };
    const reader = async (ids: string[]) => { seen.push(ids); return new Map([["mi-held", { ...record }]]); };
    let view = await deliveriesOfOffer(pool, offerId, { moneyInOf: reader });
    expect(seen).toEqual([["mi-held"]]);
    expect(view.map((d) => [d.id, d.held, d.fingerprint])).toEqual([["fd-1", false, null], ["fd-1b", true, null]]);
    // While the record waits on its person's yes, the person is shown what they confirm (E1), and only then.
    record.status = "awaiting_holder_yes";
    view = await deliveriesOfOffer(pool, offerId, { moneyInOf: reader });
    expect(view.map((d) => [d.id, d.held, d.fingerprint])).toEqual([["fd-1", false, null], ["fd-1b", false, "fp-held"]]);
    // ECON's own reader, one line: a record it does not hold shows nothing.
    const fromEcon = moneyInOfFrom(pool, async (_p, id) => (id === "mi-held" ? { status: "awaiting_holder_yes", fingerprint: "fp-econ", units: 15, issuedUnits: null } : null));
    // K43 a: the reader also carries the record's person, recorder and figures; a record that gives none reads null for each.
    expect(await fromEcon(["mi-held", "mi-gone", "mi-held"])).toEqual(new Map([["mi-held", { status: "awaiting_holder_yes", fingerprint: "fp-econ", units: 15, issuedUnits: null, issuedAt: null, userId: null, recordedBy: null, amountMinor: null, currency: null, receivedOn: null }]]));
    // K23: once money_in has issued, the delivery shows money_in's figure, never FLOW's own beside it.
    record.status = "signed_off";
    Object.assign(record, { units: 1, issuedUnits: 7 });
    view = await deliveriesOfOffer(pool, offerId, { moneyInOf: reader });
    expect(view.find((d) => d.id === "fd-1b")?.tokenUnits).toBe(7);
    // The person's "I've delivered this" lands on ENGINE's row once, and never on one a steward confirmed (L14).
    const c4 = await pool.getConnection();
    try {
      await deliveryStore.recordSaid(c4, "fd-1b", new Date("2027-02-11T09:00:00Z"));
      await deliveryStore.recordSaid(c4, "fd-1b", new Date("2027-02-12T09:00:00Z"));
      await deliveryStore.recordSaid(c4, "fd-1", new Date("2027-02-11T09:00:00Z"));
      expect((await deliveryStore.lockForUpdate(c4, "fd-1b"))?.saidAt).toEqual(new Date("2027-02-11T09:00:00Z"));
      expect((await deliveryStore.lockForUpdate(c4, "fd-1"))?.saidAt).toBeNull();
    } finally {
      c4.release();
    }
    expect((await deliveriesOfOffer(pool, offerId)).map((d) => [d.id, d.saidDelivered])).toEqual([["fd-1", false], ["fd-1b", true]]);
  });

  it("K35 d on ENGINE's row: money_in's units and what differed are stored, the stewards' list names each, and the maker's holds stay clean", async () => {
    const camp = await campaign("fs-differs", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    await delivery("fd-diff", offerId, "p1", "2027-01-31", 10_000);
    const conn = await pool.getConnection();
    try {
      await deliveryStore.recordOutcome(conn, "fd-diff", { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: "mi-first", issuedAt: null, countsFrom: "2027-02-01", refusal: null, moneyInDiffers: ["rate"] });
    } finally {
      conn.release();
    }
    const [[row]] = (await q("SELECT `token_units`, `holds_json`, `money_in_id` FROM `crowdpool_deliveries` WHERE `id` = 'fd-diff'")) as any;
    expect(Number(row.token_units)).toBe(100);
    expect(splitHolds(row.holds_json)).toEqual({ holds: ["awaiting-money-in"], differs: ["rate"], earlier: [] });
    expect((await deliveriesOfOffer(pool, offerId)).find((d) => d.id === "fd-diff")).toMatchObject({ tokenUnits: 100, holds: ["awaiting-money-in"] });
    expect((await deliveriesOfCampaign(pool, camp)).find((d) => d.id === "fd-diff")).toMatchObject({ tokenUnits: 100, holds: ["awaiting-money-in"], moneyInDiffers: ["rate"], moneyInId: "mi-first", moneyInStatus: null });
    // With money_in's reader, the stewards read its own state: a record reversed after it issued says so beside the units.
    const reader = async () => new Map([["mi-first", { status: "reversed", fingerprint: "fp", units: 100, issuedUnits: 100 }]]);
    expect((await deliveriesOfCampaign(pool, camp, { moneyInOf: reader })).find((d) => d.id === "fd-diff")).toMatchObject({ moneyInStatus: "reversed", tokenUnits: 100 });
  });

  it("ADV round 3, finding 5: the heal's candidates come a page at a time after the last id read, and a stamped delivery is never one", async () => {
    const camp = await campaign("fs-heal-pages", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    const ids = Array.from({ length: LEASE_SWEEP_MAX + 2 }, (_, i) => `mi-page-${String(i).padStart(4, "0")}`);
    // One row per part per due day (ENGINE's unique key), so each takes its own day.
    for (const [i, mi] of ids.entries()) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `money_in_id`) VALUES (?,?,?,DATE_ADD('2028-01-01', INTERVAL ? DAY),?,?)", [`fd-pg-${i}`, offerId, "p1", i, 100, mi]);
    }
    // One of them already stamped: never a candidate.
    await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NOW(3) WHERE `money_in_id` = ?", [ids[1]]);
    const store = jobStore(pool);
    expect((await store.moneyInAwaitingIssueStamp(null)).length).toBe(LEASE_SWEEP_MAX);
    const all: string[] = [];
    // Bounded, so a cursor that never moves fails here instead of reading the first page for ever.
    for (let after: string | null = null, reads = 0; reads < 10; reads++) {
      const page = await store.moneyInAwaitingIssueStamp(after);
      if (page.length === 0) break;
      all.push(...page);
      after = page[page.length - 1] as string;
    }
    const mine = all.filter((id) => id.startsWith("mi-page-"));
    expect(mine).toEqual(ids.filter((id) => id !== ids[1]));
    expect(new Set(all).size).toBe(all.length);
  });

  it("K36 c and K38: a delivery set aside as reversed keeps what differed, reads reversed with no reader, and is never again a heal candidate; an issued one is set aside with its stamp kept", async () => {
    const camp = await campaign("fs-reversed", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    await delivery("fd-rev", offerId, "p1", "2029-01-31", 10_000);
    await delivery("fd-rev-wait", offerId, "p1", "2029-02-28", 10_000);
    await delivery("fd-rev-done", offerId, "p1", "2029-03-31", 10_000);
    const conn = await pool.getConnection();
    try {
      for (const [id, mi] of [["fd-rev", "mi-rev-a"], ["fd-rev-wait", "mi-rev-b"], ["fd-rev-done", "mi-rev-c"]] as const) {
        await deliveryStore.recordOutcome(conn, id, { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: mi, issuedAt: null, countsFrom: "2029-02-01", refusal: null, moneyInDiffers: ["rate"] });
      }
      await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NOW(3) WHERE `id` = 'fd-rev-done'");
      // A full page of candidates sorting ahead of these ids, so they sit past the first page whatever ran before (CI at
      // 83b73a1e read one page and never reached them): the heal and this test read every page.
      for (let i = 0; i < LEASE_SWEEP_MAX; i++) {
        await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `money_in_id`) VALUES (?,?,?,DATE_ADD('2031-01-01', INTERVAL ? DAY),?,?)", [`fd-k36-${i}`, offerId, "p1", i, 100, `mi-k36-fill-${String(i).padStart(4, "0")}`]);
      }
      const store = jobStore(pool);
      // Every candidate, page by page as the heal reads them. Bounded, so a cursor that never moves fails here.
      const everyPage = async (): Promise<string[]> => {
        const all: string[] = [];
        for (let after: string | null = null, reads = 0; reads < 20; reads++) {
          const page = await store.moneyInAwaitingIssueStamp(after);
          if (page.length === 0) return all;
          all.push(...page);
          after = page[page.length - 1] as string;
        }
        throw new Error("the candidates never ran out");
      };
      const before = await everyPage();
      expect(before.indexOf("mi-rev-a")).toBeGreaterThanOrEqual(LEASE_SWEEP_MAX);
      expect(before).toEqual(expect.arrayContaining(["mi-rev-a", "mi-rev-b"]));
      // K38: an issued delivery that still counts is one of the issued pass's candidates, on every page.
      const issuedPages = async (): Promise<string[]> => {
        const all: string[] = [];
        for (let after: string | null = null, reads = 0; reads < 20; reads++) {
          const page = await store.moneyInIssuedStillCounted(after);
          if (page.length === 0) return all;
          all.push(...page);
          after = page[page.length - 1] as string;
        }
        throw new Error("the issued candidates never ran out");
      };
      expect(await issuedPages()).toContain("mi-rev-c");
      expect(await issuedPages()).not.toContain("mi-rev-a");
      expect(await deliveryStore.recordSetAside(conn, "fd-rev", "reversed")).toBe(true);
      // Again: already set aside.
      expect(await deliveryStore.recordSetAside(conn, "fd-rev", "reversed")).toBe(false);
      // K38: an issued delivery is set aside too, its stamp kept, and leaves the issued pass.
      const [[stampBefore]] = (await q("SELECT `issued_at` FROM `crowdpool_deliveries` WHERE `id` = 'fd-rev-done'")) as any;
      expect(await deliveryStore.recordSetAside(conn, "fd-rev-done", "reversed")).toBe(true);
      const [[done]] = (await q("SELECT `issued_at`, `holds_json` FROM `crowdpool_deliveries` WHERE `id` = 'fd-rev-done'")) as any;
      expect(done.issued_at).toEqual(stampBefore.issued_at);
      expect(done.issued_at).not.toBeNull();
      expect(splitHolds(done.holds_json)).toEqual({ holds: [REVERSED_HOLD], differs: ["rate"], earlier: [] });
      expect(await issuedPages()).not.toContain("mi-rev-c");
      const [[row]] = (await q("SELECT `holds_json` FROM `crowdpool_deliveries` WHERE `id` = 'fd-rev'")) as any;
      expect(splitHolds(row.holds_json)).toEqual({ holds: [REVERSED_HOLD], differs: ["rate"], earlier: [] });
      // Set aside past the first page, it is gone from every page; the one still waiting stays.
      const after = await everyPage();
      expect(after).not.toContain("mi-rev-a");
      expect(after).toContain("mi-rev-b");
      expect(after).not.toContain("mi-rev-c");
    } finally {
      conn.release();
    }
    // The reads: set aside, it says reversed with no reader; still waiting, it says reversed once money_in's record does.
    const maker = await deliveriesOfOffer(pool, offerId);
    expect(maker.find((d) => d.id === "fd-rev")).toMatchObject({ holds: ["reversed"], issued: false });
    expect(maker.find((d) => d.id === "fd-rev-wait")).toMatchObject({ holds: ["awaiting-money-in"] });
    const reader = async () => new Map([["mi-rev-b", { status: "reversed", fingerprint: "fp" }]]);
    expect((await deliveriesOfCampaign(pool, camp, { moneyInOf: reader })).find((d) => d.id === "fd-rev-wait")).toMatchObject({ holds: ["reversed"], moneyInStatus: "reversed", moneyInDiffers: ["rate"] });
  });

  it("K39 e: a delivery whose record was declined is set aside as declined, keeps what differed, and is never again a heal candidate", async () => {
    const camp = await campaign("fs-declined", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    await delivery("fd-dec", offerId, "p1", "2032-01-31", 10_000);
    await delivery("fd-own", offerId, "p1", "2032-02-29", 10_000);
    const conn = await pool.getConnection();
    try {
      await deliveryStore.recordOutcome(conn, "fd-dec", { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: "mi-dec-a", issuedAt: null, countsFrom: "2032-02-01", refusal: null, moneyInDiffers: ["rate"] });
      await deliveryStore.recordOutcome(conn, "fd-own", { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: "mi-own-a", issuedAt: null, countsFrom: "2032-03-01", refusal: null });
      const store = jobStore(pool);
      const every = async (): Promise<string[]> => {
        const all: string[] = [];
        for (let after: string | null = null, reads = 0; reads < 20; reads++) {
          const page = await store.moneyInAwaitingIssueStamp(after);
          if (page.length === 0) return all;
          all.push(...page);
          after = page[page.length - 1] as string;
        }
        throw new Error("the candidates never ran out");
      };
      expect(await every()).toContain("mi-dec-a");
      expect(await deliveryStore.recordSetAside(conn, "fd-dec", "declined")).toBe(true);
      expect(await deliveryStore.recordSetAside(conn, "fd-dec", "declined")).toBe(false);
      const [[row]] = (await q("SELECT `holds_json`, `issued_at` FROM `crowdpool_deliveries` WHERE `id` = 'fd-dec'")) as any;
      expect(splitHolds(row.holds_json)).toEqual({ holds: [DECLINED_HOLD], differs: ["rate"], earlier: [] });
      expect(row.issued_at).toBeNull();
      expect(await every()).not.toContain("mi-dec-a");
      // Disowned, the same way.
      expect(await every()).toContain("mi-own-a");
      expect(await deliveryStore.recordSetAside(conn, "fd-own", "disowned")).toBe(true);
      expect(await every()).not.toContain("mi-own-a");
    } finally {
      conn.release();
    }
    expect((await deliveriesOfOffer(pool, offerId)).find((d) => d.id === "fd-dec")).toMatchObject({ holds: ["declined"], issued: false });
    expect((await deliveriesOfOffer(pool, offerId)).find((d) => d.id === "fd-own")).toMatchObject({ holds: ["disowned"], issued: false });
  });

  it("K41 c: a declined delivery reopens for a new first key: its keys and arrival day cleared, the earlier record in the offer's history; never an issued one", async () => {
    const camp = await campaign("fs-again", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    await delivery("fd-ag-1", offerId, "p1", "2034-01-31", 10_000);
    await delivery("fd-ag-2", offerId, "p1", "2034-02-28", 10_000);
    await delivery("fd-ag-3", offerId, "p1", "2034-03-31", 10_000);
    const at = new Date("2034-03-01T12:00:00Z");
    const conn = await pool.getConnection();
    try {
      for (const [id, mi] of [["fd-ag-1", "mi-ag-1"], ["fd-ag-2", "mi-ag-2"]] as const) {
        await deliveryStore.recordConfirm(conn, id, { confirmedBy: "u-first", confirmedAt: at, receivedOn: "2034-01-30" });
        await deliveryStore.recordOutcome(conn, id, { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: mi, issuedAt: null, countsFrom: "2034-01-30", refusal: null });
        await deliveryStore.recordSignOff(conn, id, { secondKeyBy: "u-signer", issuedAt: null });
      }
      expect((await deliveryStore.lockForUpdate(conn, "fd-ag-1"))!.endedRecord).toBeNull();
      expect(await deliveryStore.recordSetAside(conn, "fd-ag-1", "declined")).toBe(true);
      expect(await deliveryStore.recordSetAside(conn, "fd-ag-2", "disowned")).toBe(true);
      expect((await deliveryStore.lockForUpdate(conn, "fd-ag-1"))!.endedRecord).toBe("declined");
      expect((await deliveryStore.lockForUpdate(conn, "fd-ag-2"))!.endedRecord).toBe("disowned");
      // The wrong record: nothing.
      expect(await deliveryStore.reopenDelivery(conn, "fd-ag-1", { offerId, partId: "p1", previousMoneyInId: "mi-other", ending: "declined", at })).toBe(false);
      expect(await deliveryStore.reopenDelivery(conn, "fd-ag-1", { offerId, partId: "p1", previousMoneyInId: "mi-ag-1", ending: "declined", at })).toBe(true);
      const [[row]] = (await q("SELECT `confirmed_at`, `confirmed_by`, `second_key_by`, `received_on`, `money_in_id`, `issued_at` FROM `crowdpool_deliveries` WHERE `id` = 'fd-ag-1'")) as any;
      expect(row).toMatchObject({ confirmed_at: null, confirmed_by: null, second_key_by: null, received_on: null, money_in_id: "mi-ag-1", issued_at: null });
      // The record that ended joins the row's earlier records, with who recorded it; its hold stays until the new first key settles.
      const [[held]] = (await q("SELECT `holds_json` FROM `crowdpool_deliveries` WHERE `id` = 'fd-ag-1'")) as any;
      expect(splitHolds(held.holds_json)).toEqual({ holds: ["declined"], differs: [], earlier: [{ id: "mi-ag-1", status: "declined", recordedBy: "u-first" }] });
      // The new record's writes keep it: the outcome that names the new record, then its issue stamp.
      await deliveryStore.recordConfirm(conn, "fd-ag-1", { confirmedBy: "u-again", confirmedAt: at, receivedOn: "2034-02-01" });
      await deliveryStore.recordOutcome(conn, "fd-ag-1", { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, moneyInId: "mi-ag-1b", issuedAt: null, countsFrom: "2034-02-01", refusal: null });
      expect(await deliveryStore.recordIssued(conn, "fd-ag-1", at)).toBe(true);
      const [[after]] = (await q("SELECT `holds_json` FROM `crowdpool_deliveries` WHERE `id` = 'fd-ag-1'")) as any;
      expect(splitHolds(after.holds_json)).toEqual({ holds: [], differs: [], earlier: [{ id: "mi-ag-1", status: "declined", recordedBy: "u-first" }] });
      const [notes] = (await q("SELECT `kind`, `part_id`, `actor_role`, `note` FROM `crowdpool_offer_events` WHERE `offer_id` = ? AND `kind` = 'note'", [offerId])) as any;
      expect(notes).toEqual([{ kind: "note", part_id: "p1", actor_role: "steward", note: expect.stringContaining("mi-ag-1 was declined") }]);
      // An issued delivery is never reopened for a record that never issued.
      await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NOW(3) WHERE `id` = 'fd-ag-2'");
      expect(await deliveryStore.reopenDelivery(conn, "fd-ag-2", { offerId, partId: "p1", previousMoneyInId: "mi-ag-2", ending: "disowned", at })).toBe(false);
      // K44 c: it is when its record was reversed (its units taken back), and its issue stamp goes with the reopening.
      expect(await deliveryStore.recordSetAside(conn, "fd-ag-2", "reversed")).toBe(true);
      expect((await deliveryStore.lockForUpdate(conn, "fd-ag-2"))!.endedRecord).toBe("reversed");
      expect(await deliveryStore.reopenDelivery(conn, "fd-ag-2", { offerId, partId: "p1", previousMoneyInId: "mi-ag-2", ending: "reversed", at })).toBe(true);
      const [[rev]] = (await q("SELECT `issued_at`, `confirmed_at`, `holds_json` FROM `crowdpool_deliveries` WHERE `id` = 'fd-ag-2'")) as any;
      expect(rev).toMatchObject({ issued_at: null, confirmed_at: null });
      expect(splitHolds(rev.holds_json).earlier).toEqual([{ id: "mi-ag-2", status: "reversed", recordedBy: "u-first" }]);
    } finally {
      conn.release();
    }
    // The stewards' list serves the earlier records on the row; a delivery never recorded again serves none.
    const list = await deliveriesOfCampaign(pool, camp);
    expect(list.find((d) => d.id === "fd-ag-1")).toMatchObject({ moneyInId: "mi-ag-1b", recordedBy: "u-again", earlierMoneyIn: [{ id: "mi-ag-1", status: "declined", recordedBy: "u-first" }] });
    // K44 c reopened fd-ag-2 after its reversal, so it names that record; one never recorded again names none.
    expect(list.find((d) => d.id === "fd-ag-2")!.earlierMoneyIn).toEqual([{ id: "mi-ag-2", status: "reversed", recordedBy: "u-first" }]);
    expect(list.find((d) => d.id === "fd-ag-3")!.earlierMoneyIn).toEqual([]);
  });

  it("K39 f: every write that stamps a delivery issued drops its awaiting-money-in hold, and keeps what differed", async () => {
    const camp = await campaign("fs-stamp", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: "fs-maker", emailKey: null, body: roleBody("fs-maker") }))!;
    const waiting = { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 100, holds: ["awaiting-money-in"], postingKey: null, issuedAt: null, countsFrom: "2033-02-01", refusal: null, moneyInDiffers: ["rate"] };
    for (const [id, day] of [["fd-st-1", "2033-01-31"], ["fd-st-2", "2033-02-28"], ["fd-st-3", "2033-03-31"]] as const) await delivery(id, offerId, "p1", day, 10_000);
    const holdsOf = async (id: string) => {
      const [[r]] = (await q("SELECT `holds_json`, `issued_at` FROM `crowdpool_deliveries` WHERE `id` = ?", [id])) as any;
      return { ...splitHolds(r.holds_json), issued: r.issued_at != null };
    };
    const conn = await pool.getConnection();
    try {
      await deliveryStore.recordOutcome(conn, "fd-st-1", { ...waiting, moneyInId: "mi-st-1" });
      await deliveryStore.recordOutcome(conn, "fd-st-2", { ...waiting, moneyInId: "mi-st-2" });
      // money_in's own issue (the listener, or the heal).
      expect(await deliveryStore.recordIssued(conn, "fd-st-1", new Date("2033-02-01T06:00:00Z"))).toBe(true);
      expect(await holdsOf("fd-st-1")).toEqual({ holds: [], differs: ["rate"], earlier: [], issued: true });
      // The second key's sign-off that issued at once.
      await deliveryStore.recordSignOff(conn, "fd-st-2", { secondKeyBy: "u-signer", issuedAt: new Date("2033-03-01T06:00:00Z") });
      expect(await holdsOf("fd-st-2")).toEqual({ holds: [], differs: ["rate"], earlier: [], issued: true });
      // An outcome that issued.
      await deliveryStore.recordOutcome(conn, "fd-st-3", { ...waiting, moneyInId: "mi-st-3", issuedAt: new Date("2033-04-01T06:00:00Z") });
      expect(await holdsOf("fd-st-3")).toEqual({ holds: [], differs: ["rate"], earlier: [], issued: true });
    } finally {
      conn.release();
    }
    expect((await deliveriesOfOffer(pool, offerId)).filter((d) => d.id.startsWith("fd-st-")).map((d) => d.holds)).toEqual([[], [], []]);
  });

  it("the carry on ENGINE's tables: none kept without its table, then 15 and 16 units for two periods of $15.50 once it exists", async () => {
    const u = await member("fs-carry", "carry@examples.invalid");
    const camp = await campaign("fs-carry", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: u, emailKey: null, body: roleBody(u) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    // ENGINE's migration makes the table. A database without it (an older store) reads an empty carry and keeps
    // nothing, and nothing throws: set the table aside to prove that, then put it back.
    const rateKey = carryRateKey(1) as string;
    await q("RENAME TABLE `crowdpool_token_carry` TO `crowdpool_token_carry_aside`");
    const conn = await pool.getConnection();
    try {
      expect(await deliveryStore.lockCarry(conn, camp, u, rateKey)).toEqual({ paidMinor: 0, issuedUnits: 0 });
      await deliveryStore.saveCarry(conn, camp, u, rateKey, { paidMinor: 99, issuedUnits: 0 });
    } finally {
      conn.release();
      await q("RENAME TABLE `crowdpool_token_carry_aside` TO `crowdpool_token_carry`");
    }
    await delivery("fc-1", offerId, "p1", "2027-01-31", 1550);
    await delivery("fc-2", offerId, "p1", "2027-02-09", 1550);
    await pressDeliveryKey(deps, { deliveryId: "fc-1", by: "fs-steward" });
    const totals = async () => {
      const [rows] = (await q("SELECT `rate_key`, `paid_minor`, `issued_units` FROM `crowdpool_token_carry` WHERE `campaign_id` = ? AND `user_id` = ?", [camp, u])) as any;
      return rows.map((r: any) => [String(r.rate_key), Number(r.paid_minor), Number(r.issued_units)]);
    };
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals ?? 0;
    if (dec === 0) {
      // One row, under the campaign's rate: $15.50 paid, 15 units issued for it.
      expect(await totals()).toEqual([[rateKey, 1550, 15]]);
      await pressDeliveryKey(deps, { deliveryId: "fc-2", by: "fs-steward" });
      const [led] = (await q("SELECT `amount` FROM `token_ledger` WHERE `idempotency_key` IN (?, ?) ORDER BY `amount`", [deliveryKey(offerId, "p1", "fc-1"), deliveryKey(offerId, "p1", "fc-2")])) as any;
      expect(led.map((r: any) => Number(r.amount))).toEqual([15, 16]);
      expect(await totals()).toEqual([[rateKey, 3100, 31]]);
    }
    // v1.2.4: the campaign's rate as ENGINE stores it, an exact fraction when both halves are set, else the decimal.
    const c5 = await pool.getConnection();
    try {
      expect((await campaignRate(c5, camp)).tokensPerUnit).toBe(1);
      await q("UPDATE `crowdpool_campaigns` SET `tokens_per_unit_numerator` = 5, `tokens_per_unit_denominator` = 7 WHERE `id` = ?", [camp]);
      expect((await campaignRate(c5, camp)).tokensPerUnit).toEqual({ numerator: 5, denominator: 7 });
    } finally {
      c5.release();
    }
  });

  it("v1.2.5: a role period whose carry would pass a safe integer stays owed, never stamped issued, and its carry is untouched", async () => {
    const u = await member("fs-huge", "huge@examples.invalid");
    const camp = await campaign("fs-huge", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: u, emailKey: null, body: roleBody(u) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    const rateKey = carryRateKey(1) as string;
    await q("INSERT INTO `crowdpool_token_carry` (`campaign_id`, `user_id`, `rate_key`, `paid_minor`, `issued_units`) VALUES (?,?,?,?,0)", [camp, u, rateKey, Number.MAX_SAFE_INTEGER]);
    await delivery("fh-1", offerId, "p1", "2027-01-31", 100);
    expect(await pressDeliveryKey(deps, { deliveryId: "fh-1", by: "fs-steward" })).toMatchObject({ ok: true, outcome: { holds: ["past-safe-integer"], issuedAt: null } });
    const [[led]] = (await q("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `idempotency_key` = ?", [deliveryKey(offerId, "p1", "fh-1")])) as any;
    expect(Number(led.n)).toBe(0);
    const [[row]] = (await q("SELECT `issued_at` FROM `crowdpool_deliveries` WHERE `id` = 'fh-1'")) as any;
    expect(row.issued_at).toBeNull();
    const [[c]] = (await q("SELECT `paid_minor`, `issued_units` FROM `crowdpool_token_carry` WHERE `campaign_id` = ? AND `user_id` = ?", [camp, u])) as any;
    expect([Number(c.paid_minor), Number(c.issued_units)]).toEqual([Number.MAX_SAFE_INTEGER, 0]);
  });

  it("ADV's rate at cc962a62: $100.00 at 16.06 per $1 posts 1,606 and keeps its carry under the exact rate 803/50", async () => {
    const u = await member("fs-rate", "rate@examples.invalid");
    const camp = await campaign("fs-rate", false);
    await q("UPDATE `crowdpool_campaigns` SET `tokens_per_unit` = 16.06 WHERE `id` = ?", [camp]);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: u, emailKey: null, body: roleBody(u) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    await delivery("fr-1", offerId, "p1", "2027-01-31", 10_000);
    await pressDeliveryKey(deps, { deliveryId: "fr-1", by: "fs-steward" });
    if ((tokenDef(EARNED_EQUITY_TOKEN)?.decimals ?? 0) === 0) {
      const [[led]] = (await q("SELECT `amount` FROM `token_ledger` WHERE `idempotency_key` = ?", [deliveryKey(offerId, "p1", "fr-1")])) as any;
      expect(Number(led.amount)).toBe(1606);
      const [rows] = (await q("SELECT `rate_key`, `paid_minor`, `issued_units` FROM `crowdpool_token_carry` WHERE `campaign_id` = ? AND `user_id` = ?", [camp, u])) as any;
      expect(rows.map((r: any) => [String(r.rate_key), Number(r.paid_minor), Number(r.issued_units)])).toEqual([["803/50", 10_000, 1606]]);
    }
  });

  it("a part named under a holder with no account earns for nobody yet, never for the offer's maker", async () => {
    const maker = await member("fs-maker2", "maker2@examples.invalid");
    const camp = await campaign("fs-noacct", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: maker, emailKey: null, body: roleBody(null) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'delivering', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    await delivery("fd-2", offerId, "p1", "2027-01-31", 100_000);
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    expect(await pressDeliveryKey(deps, { deliveryId: "fd-2", by: maker })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    // K10: a steward with no account link to the offer, whose verified address is the one the offer was made with.
    await q("UPDATE `crowdpool_offers` SET `email_key` = 'maker2@examples.invalid' WHERE `id` = ?", [offerId]);
    expect(await pressDeliveryKey(deps, { deliveryId: "fd-2", by: "fs-other-steward", byEmailKeys: ["proved-elsewhere@examples.invalid", "MAKER2@examples.invalid"] })).toEqual({ ok: false, code: "OWN_DELIVERY" });
    // K16: a household holder's address counts once they verified it, and not before.
    await q("UPDATE `crowdpool_offer_holders` SET `email_key` = 'partner@examples.invalid' WHERE `offer_id` = ?", [offerId]);
    const c3 = await pool.getConnection();
    try {
      expect((await deliveryStore.lockForUpdate(c3, "fd-2"))?.offerEmailKeys).toEqual(["maker2@examples.invalid"]);
      await q("UPDATE `crowdpool_offer_holders` SET `verified_at` = NOW(3) WHERE `offer_id` = ?", [offerId]);
      expect((await deliveryStore.lockForUpdate(c3, "fd-2"))?.offerEmailKeys).toEqual(["maker2@examples.invalid", "partner@examples.invalid"]);
    } finally {
      c3.release();
    }
    expect(await pressDeliveryKey(deps, { deliveryId: "fd-2", by: "fs-steward" })).toMatchObject({ ok: true, outcome: { holds: ["no-account"], issuedAt: null } });
    // L13: an offer that never reached confirmation earns nothing, whatever its schedule says.
    const never = (await insertOffer(pool, { campaignId: camp, userId: maker, emailKey: null, body: roleBody(null) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'lapsed' WHERE `id` = ?", [never]);
    await delivery("fd-never", never, "p1", "2027-01-31", 100_000);
    expect(await pressDeliveryKey(deps, { deliveryId: "fd-never", by: "fs-steward" })).toEqual({ ok: false, code: "OFFER_NOT_CONFIRMED" });
    const [[led]] = await q("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `to_account` = ?", [`mem:${maker}`]) as any;
    expect(Number(led.n)).toBe(0);
  });

  it("the lapse job moves an accepted offer past its window on ENGINE's row, logs it, and writes to the person's own address", async () => {
    const u = await member("fs-lapser", "lapser@examples.invalid");
    const camp = await campaign("fs-lapse", false);
    const offerId = (await insertOffer(pool, { campaignId: camp, userId: u, emailKey: "lapser@examples.invalid", body: roleBody(u) }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'submitted' WHERE `id` = ?", [offerId]);
    expect(await moveOffer(pool, offerId, "submitted", "shortlisted")).toBe(true);
    expect(await moveOffer(pool, offerId, "shortlisted", "accepted", { acceptedAt: new Date("2027-03-01T20:00:00Z") })).toBe(true);
    const letters: OutgoingEmail[] = [];
    const deps: CrowdpoolJobDeps = {
      store: jobStore(pool),
      mail: { async postEmail(e): Promise<PostResult> { letters.push(e); return { status: "sent", messageId: "m" }; } },
      async notify() { return { fresh: true }; },
      async stewards() { return []; },
      moduleOn: () => true,
      villageName: () => "Test Village",
      timeZone: () => "UTC",
      origin: () => "https://village.example",
      now: () => new Date("2027-03-20T12:00:00Z"),
    };
    await runLapse(deps);
    const [[o]] = await q("SELECT `state` FROM `crowdpool_offers` WHERE `id` = ?", [offerId]) as any;
    expect(o.state).toBe("lapsed");
    const [events] = await q("SELECT `kind`, `from_state`, `to_state`, `actor_role` FROM `crowdpool_offer_events` WHERE `offer_id` = ? AND `to_state` = 'lapsed'", [offerId]) as any;
    expect(events).toEqual([{ kind: "lapsed", from_state: "accepted", to_state: "lapsed", actor_role: "the village" }]);
    expect(letters.map((l) => l.idempotencyKey)).toEqual([`cp:${offerId}:lapsed`]);
    expect(letters[0].to.email).toBe("lapser@examples.invalid");
  });

  it("the share source builds a document the contract's reader accepts, naming only the ticked and confirmed, with delivered value counted", async () => {
    const camp = await campaign("fs-share", true);
    const ids: string[] = [];
    for (const n of [1, 2, 3]) {
      const u = await member(`fs-share-${n}`, `share${n}@examples.invalid`);
      const id = (await insertOffer(pool, { campaignId: camp, userId: u, emailKey: null, body: roleBody(u) }))!;
      await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed' WHERE `id` = ?", [id]);
      ids.push(id);
    }
    await setShowName(pool, ids[0], true, "Shown Person");
    await setShowName(pool, ids[1], false, "Hidden Person");
    await delivery("fd-s1", ids[0], "p1", "2027-01-31", 100_000);
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = NOW(3), `confirmed_by` = 'x' WHERE `id` = 'fd-s1'");
    const src = shareSource(pool);
    expect(await src.sharedSlugs()).toContain("fs-share");
    expect(await src.sharedSlugs()).not.toContain("fs-deliver");
    const c = await src.campaignBySlug("fs-share");
    expect(c).not.toBeNull();
    expect(c!.offers.find((o) => o.id === ids[0])!.parts[0].deliveredMinor).toBe(100_000);
    // K38 and K39 e: a confirmed delivery set aside as reversed or declined counts for nothing delivered; the one beside it still counts.
    await delivery("fd-s2", ids[0], "p1", "2027-02-28", 40_000);
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = NOW(3), `confirmed_by` = 'x', `issued_at` = NOW(3), `holds_json` = ? WHERE `id` = 'fd-s2'", [JSON.stringify(["reversed", "differs:rate"])]);
    expect((await src.campaignBySlug("fs-share"))!.offers.find((o) => o.id === ids[0])!.parts[0].deliveredMinor).toBe(100_000);
    await q("UPDATE `crowdpool_deliveries` SET `holds_json` = ? WHERE `id` = 'fd-s2'", [JSON.stringify(["declined"])]);
    expect((await src.campaignBySlug("fs-share"))!.offers.find((o) => o.id === ids[0])!.parts[0].deliveredMinor).toBe(100_000);
    await q("UPDATE `crowdpool_deliveries` SET `holds_json` = ? WHERE `id` = 'fd-s2'", [JSON.stringify(["disowned"])]);
    expect((await src.campaignBySlug("fs-share"))!.offers.find((o) => o.id === ids[0])!.parts[0].deliveredMinor).toBe(100_000);
    await q("UPDATE `crowdpool_deliveries` SET `holds_json` = NULL WHERE `id` = 'fd-s2'");
    expect((await src.campaignBySlug("fs-share"))!.offers.find((o) => o.id === ids[0])!.parts[0].deliveredMinor).toBe(140_000);
    await q("DELETE FROM `crowdpool_deliveries` WHERE `id` = 'fd-s2'");
    const doc = shareDocFor(c!, { instanceId: "inst", villageName: "Test Village", origin: "https://village.example" }, "2027-01-01T00:00:00.000Z");
    expect(readShareDoc(doc).ok).toBe(true);
    if (!doc || !doc.shared) throw new Error("expected a shared document");
    expect(doc.cofounders.named).toEqual([{ displayName: "Shown Person", seatKind: "person" }]);
    expect(doc.tally.confirmed!.offers).toBe(3);
    // Delivered is admin-only unless the village makes it public (R29 item 7): absent, never a zero.
    expect(doc.tally.delivered).toBeNull();
    expect(JSON.stringify(doc)).not.toContain("Hidden Person");
    expect(await src.campaignBySlug("no-such")).toBeNull();
    // Switched off, a campaign once shared serves its signed withdrawn document; one never shared serves nothing.
    await setCampaignShared(pool, camp, false);
    const off = await src.campaignBySlug("fs-share");
    expect(shareDocFor(off!, { instanceId: "inst", villageName: "Test Village", origin: "https://village.example" }, "2027-01-02T00:00:00.000Z")).toMatchObject({ shared: false, campaign: { slug: "fs-share" } });
    const never = await src.campaignBySlug("fs-deliver");
    expect(shareDocFor(never!, { instanceId: "inst", villageName: "Test Village", origin: "https://village.example" }, "2027-01-02T00:00:00.000Z")).toBeNull();
  });
});
