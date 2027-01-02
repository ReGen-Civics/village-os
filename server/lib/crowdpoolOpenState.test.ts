/**
 * What holds the crowdpool's switch (server/lib/crowdpoolOpenState.ts), on the real tables and through the real switch.
 *
 * Every offer state and every money-in status is tried one at a time, read from the contracts' own lists, so a state
 * added later is tried here without anybody adding a line. The switch itself is `setModuleLifecycle`, with the check
 * attached the way the server attaches it (`registerCrowdpoolVillage`).
 *
 * Campaigns, the TEST mark and offers are written through ENGINE's repos, payments through money in's; a state is then
 * set by fixture SQL. No TEST_DATABASE_URL: skips.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { defaultCampaignSettings, OFFER_STATES, type CampaignSettings, type OfferState } from "../../shared/crowdpool";
import { ENDED_STATUSES, MONEY_IN_STATUSES, type MoneyInStatus } from "../../shared/moneyIn";
import { MODULES_BY_ID } from "../../shared/modules";
import { insertCampaign, setTestMark } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { insertMoneyIn } from "../repos/moneyIn";
import { registerCrowdpoolVillage } from "../routes/crowdpoolVillage";
import { crowdpoolOpenState, openStateWords, SWITCH_HOLDING_OFFER_STATES, SWITCH_HOLDING_PAYMENT_STATUSES } from "./crowdpoolOpenState";
import { loadModuleSettings, setModuleLifecycle } from "./modules";

const configured = testDbConfigured();
if (!configured) console.warn("[crowdpoolOpenState] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

let db: TestDb;
let pool: mysql.Pool;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

function seats(): Omit<CampaignSettings, "categories" | "lots" | "approvals"> {
  const { categories: _c, lots: _l, approvals: _a, ...s } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 }, confirmWindowDays: 14 };
  return s;
}

let made = 0;
async function campaign(title: string, test: boolean): Promise<string> {
  const id = await insertCampaign(pool, { slug: `open-${++made}`, title, summary: "Test data", status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings: seats(), tokensPerUnit: 1 }, null);
  if (test) expect(await setTestMark(pool, id, true, null)).toBe("set");
  return id;
}

const BODY: OfferBody = {
  seatKind: "person",
  holders: [{ ref: "h1", userId: "open-maker", name: null }],
  place: { kind: "seat" },
  parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null }] as OfferBody["parts"],
};

async function offer(campaignId: string, state: OfferState): Promise<string> {
  const id = (await insertOffer(pool, { campaignId, userId: "open-maker", emailKey: null, body: BODY }))!;
  await q("UPDATE `crowdpool_offers` SET `state` = ? WHERE `id` = ?", [state, id]);
  return id;
}

async function payment(campaignId: string | null, status: MoneyInStatus): Promise<string> {
  const id = `mi-open-${++made}`;
  await insertMoneyIn(pool, {
    id, kind: "contribution", form: "cash", userId: "open-maker", amountMinor: 50_000, currency: "USD", channel: "bank", receiptRef: `r-${id}`, dedupeKey: `d-${id}`, agreementRef: null,
    earmark: campaignId === null ? "" : `campaign:${campaignId}`, commitmentId: null, receivedOn: "2026-12-20", tokenSlug: "village-equity", units: 500, rateSnapshot: "{}", fingerprint: "0".repeat(64),
    status, recordedBy: "open-steward", recordedAt: new Date("2026-12-20T12:00:00Z"), postingKey: `p-${id}`, voiceBasisMinor: null, voicePostingKey: `v-${id}`, voiceCurrency: null, voicePrice: null, voiceRef: null,
  });
  return id;
}

const OFF = () => setModuleLifecycle("crowdpool", "off", null, { sharedPasswordPosture: () => false });

describe("the sentence the admin reads", () => {
  it("says what is open, in which campaigns, and the parts of the room where each is settled", () => {
    expect(openStateWords([{ title: "The first hundred homes", offers: 2, payments: 1 }])).toBe(
      "2 offers accepted, confirmed or delivering and 1 recorded payment still waiting to be issued or ended, in The first hundred homes. Look in the Store, in the Crowdpool room: offers under Confirmations and Deliveries, payments under Deliveries",
    );
    expect(openStateWords([{ title: "Orchard", offers: 1, payments: 0 }])).toBe("1 offer accepted, confirmed or delivering, in Orchard. Look in the Store, in the Crowdpool room: offers under Confirmations and Deliveries");
    expect(openStateWords([{ title: "Orchard", offers: 0, payments: 3 }])).toBe("3 recorded payments still waiting to be issued or ended, in Orchard. Look in the Store, in the Crowdpool room: payments under Deliveries");
    // Past three campaigns it counts the rest, and it ends without a full stop: the frame around it supplies one.
    const many = ["A", "B", "C", "D", "E"].map((title) => ({ title, offers: 1, payments: 0 }));
    expect(openStateWords(many)).toContain("in A, B, C and 2 more campaigns. Look in");
    expect(openStateWords(many.slice(0, 4))).toContain("in A, B, C and 1 more campaign. Look in");
    expect(openStateWords(many).endsWith(".")).toBe(false);
  });

  it("the lists are the contracts' own names", () => {
    expect(SWITCH_HOLDING_OFFER_STATES).toEqual(["accepted", "confirmed", "delivering"]);
    for (const s of SWITCH_HOLDING_OFFER_STATES) expect(OFFER_STATES).toContain(s);
    expect([...SWITCH_HOLDING_PAYMENT_STATUSES].sort()).toEqual(["awaiting_holder_yes", "awaiting_signoff", "held", "in_notice", "signed_off"]);
    expect(ENDED_STATUSES.slice().sort()).toEqual(["declined", "disowned", "reversed"]);
  });
});

describe.skipIf(!configured)("what holds the crowdpool's switch, on the real tables", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the S5 scratch-schema harness pool, as every DB suite holds
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('open-maker','A made-up person','open-maker@example.test','x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)");
    await loadModuleSettings(pool);
    // The check is attached where the server attaches it: at the crowdpool's registration, on a stand-in app.
    MODULES_BY_ID["crowdpool"].openStateCheck = undefined;
    const app = new Proxy({}, { get: () => () => undefined });
    registerCrowdpoolVillage(app as never, { getPool: () => pool, timezone: () => "UTC" } as never);
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    for (const t of ["money_in", "crowdpool_offer_parts", "crowdpool_offer_holders", "crowdpool_offer_events", "crowdpool_offers", "crowdpool_campaigns"]) await q(`DELETE FROM \`${t}\``);
    await q("DELETE FROM `app_config` WHERE `config_key` LIKE 'crowdpool-test-campaign:%'");
    await setModuleLifecycle("crowdpool", "members", null, { sharedPasswordPosture: () => false });
  });

  it("registration attaches the check to the module", () => {
    expect(typeof MODULES_BY_ID["crowdpool"].openStateCheck).toBe("function");
  });

  it("nothing open: the count is zero and the switch goes off", async () => {
    await campaign("The first hundred homes", false);
    expect((await crowdpoolOpenState(pool)).count).toBe(0);
    expect(await OFF()).toMatchObject({ ok: true });
  });

  for (const state of OFFER_STATES) {
    const holds = (["accepted", "confirmed", "delivering"] as OfferState[]).includes(state);
    it(`an offer that is ${state} ${holds ? "holds the switch" : "does not hold it"}`, async () => {
      const camp = await campaign("The first hundred homes", false);
      await offer(camp, state);
      const open = await crowdpoolOpenState(pool);
      expect(open.count).toBe(holds ? 1 : 0);
      const off = await OFF();
      if (!holds) return expect(off).toMatchObject({ ok: true });
      expect(off).toMatchObject({ ok: false, status: 409, count: 1 });
      expect((off as { description: string }).description).toBe("1 offer accepted, confirmed or delivering, in The first hundred homes. Look in the Store, in the Crowdpool room: offers under Confirmations and Deliveries");
      expect((off as { error: string }).error).toBe(
        '"Crowdpool" has open state: 1 offer accepted, confirmed or delivering, in The first hundred homes. Look in the Store, in the Crowdpool room: offers under Confirmations and Deliveries. Settle it first, then disable.',
      );
    });
  }

  for (const status of MONEY_IN_STATUSES) {
    const holds = !(["issued", "declined", "disowned", "reversed"] as MoneyInStatus[]).includes(status);
    it(`a recorded payment that is ${status} ${holds ? "holds the switch" : "does not hold it"}`, async () => {
      const camp = await campaign("The first hundred homes", false);
      await payment(camp, status);
      const open = await crowdpoolOpenState(pool);
      expect(open.count).toBe(holds ? 1 : 0);
      const off = await OFF();
      if (!holds) return expect(off).toMatchObject({ ok: true });
      expect(off).toMatchObject({ ok: false, status: 409, count: 1 });
      expect((off as { description: string }).description).toBe("1 recorded payment still waiting to be issued or ended, in The first hundred homes. Look in the Store, in the Crowdpool room: payments under Deliveries");
    });
  }

  it("a TEST campaign never holds it, whatever it carries", async () => {
    const rehearsal = await campaign("A rehearsal", true);
    for (const state of OFFER_STATES) await offer(rehearsal, state);
    for (const status of MONEY_IN_STATUSES) await payment(rehearsal, status);
    expect(await crowdpoolOpenState(pool)).toMatchObject({ count: 0 });
    expect(await OFF()).toMatchObject({ ok: true });
  });

  it("counts across campaigns, leaves the TEST one and money that names no campaign out, and lets go once each is settled", async () => {
    const homes = await campaign("The first hundred homes", false);
    const orchard = await campaign("Orchard", false);
    const rehearsal = await campaign("A rehearsal", true);
    const a = await offer(homes, "accepted");
    const b = await offer(homes, "delivering");
    const c = await offer(orchard, "confirmed");
    await offer(orchard, "submitted");
    await offer(rehearsal, "confirmed");
    const p = await payment(orchard, "awaiting_signoff");
    await payment(rehearsal, "in_notice");
    await payment(null, "awaiting_signoff");
    await payment(homes, "issued");

    const open = await crowdpoolOpenState(pool);
    expect(open.count).toBe(4);
    expect(open.description).toContain("3 offers accepted, confirmed or delivering and 1 recorded payment still waiting to be issued or ended, in ");
    expect(open.description).toContain("The first hundred homes");
    expect(open.description).toContain("Orchard");
    expect(open.description).not.toContain("A rehearsal");
    expect(await OFF()).toMatchObject({ ok: false, status: 409, count: 4 });

    // Each ends the way the room and money in end them: lapsed, complete, withdrawn; the payment disowned.
    await q("UPDATE `crowdpool_offers` SET `state` = 'lapsed' WHERE `id` = ?", [a]);
    await q("UPDATE `crowdpool_offers` SET `state` = 'complete' WHERE `id` = ?", [b]);
    await q("UPDATE `crowdpool_offers` SET `state` = 'withdrawn' WHERE `id` = ?", [c]);
    expect(await OFF()).toMatchObject({ ok: false, count: 1 });
    await q("UPDATE `money_in` SET `status` = 'disowned' WHERE `id` = ?", [p]);
    expect(await crowdpoolOpenState(pool)).toMatchObject({ count: 0 });
    expect(await OFF()).toMatchObject({ ok: true });
  });
});
