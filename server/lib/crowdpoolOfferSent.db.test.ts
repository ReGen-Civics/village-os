/**
 * The stewards' notice when an offer is sent, against the real tables: the crowdpool's own store reads the offer and its
 * campaign (`jobStore`, server/repos/flowStore.ts), and the real notification spine writes the rows (`insertNotification`,
 * server/lib/notify.ts), so the one key per offer and steward is held by the table's unique index and not by a fake.
 *
 * Campaigns, the TEST mark and offers are written through ENGINE's own repos. No TEST_DATABASE_URL: skips.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { defaultCampaignSettings, type CampaignSettings } from "../../shared/crowdpool";
import { insertCampaign, setTestMark } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { jobStore } from "../repos/flowStore";
import { emitCrowdpoolEvent } from "../routes/crowdpoolEvents";
import { listenForSentOffers } from "./crowdpoolJobs";
import { crowdpoolOfferSentHandler, type OfferSentDeps } from "./crowdpoolOfferSent";
import { presenceTest } from "./memberPresence";
import { insertNotification, type NotifyDeps } from "./notify";

const configured = testDbConfigured();
if (!configured) console.warn("[crowdpoolOfferSent.db] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");

let db: TestDb;
let pool: mysql.Pool;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

/** A made-up person, whose name, address and amount no notice may carry. */
const PERSON = { id: "os-maker", name: "Marisol Feather", email: "marisol.feather@example.test", amountMinor: 4_375_00 };

async function account(id: string, name: string, email: string): Promise<void> {
  await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `email` = VALUES(`email`)", [id, name, email]);
}

function seats(): Omit<CampaignSettings, "categories" | "lots" | "approvals"> {
  const { categories: _c, lots: _l, approvals: _a, ...s } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 }, confirmWindowDays: 14 };
  return s;
}

async function campaign(slug: string, title: string, test: boolean): Promise<string> {
  const id = await insertCampaign(pool, { slug, title, summary: "Test data", status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings: seats(), tokensPerUnit: 1 }, null);
  if (test) expect(await setTestMark(pool, id, true, null)).toBe("set");
  return id;
}

/** The person's offer: a role and cash, with whoever else it names. */
function body(holders: OfferBody["holders"]): OfferBody {
  return {
    seatKind: "household",
    holders,
    place: { kind: "seat" },
    parts: [
      { id: "p1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null },
      { id: "p2", kind: "cash", amountMinor: PERSON.amountMinor, years: 1 },
    ] as OfferBody["parts"],
  };
}

const SELF = { ref: "self", userId: PERSON.id, name: PERSON.name, emailKey: PERSON.email };

async function offerIn(campaignId: string, holders: OfferBody["holders"] = [SELF], maker: { userId: string | null; emailKey: string | null } = { userId: PERSON.id, emailKey: PERSON.email }): Promise<string> {
  return (await insertOffer(pool, { campaignId, ...maker, body: body(holders) }))!;
}

const spine = (): NotifyDeps => ({
  pool,
  memberById: async (id: string) => ({ id, email: `${id}@example.test`, passwordHash: "hash", prefs: { notify: { emailsOff: true } } }),
  sendEmail: async () => ({ accepted: true, status: "queued" }),
  origin: () => "https://example.test",
  projectName: () => "Test village",
  isPresent: presenceTest("crowdpool-offer-sent-db-test-secret"),
});

function deps(stewards: string[] = ["os-steward", "os-other"]): OfferSentDeps {
  const store = jobStore(pool);
  return {
    store: { sentOffer: (id) => store.sentOffer!(id), accountAddress: (id) => store.accountAddress!(id) },
    notify: (n) => insertNotification(spine(), n),
    stewards: async () => stewards,
  };
}

const rows = async (): Promise<Array<{ user_id: string; type: string; title: string; body: string | null; link: string | null; dedupe_key: string; words: string | null; actor_user_id: string | null }>> => {
  const [r] = await q("SELECT `user_id`, `type`, `title`, `body`, `link`, `dedupe_key`, `words`, `actor_user_id` FROM `notifications` ORDER BY `user_id`");
  return r as never;
};

describe.skipIf(!configured)("an offer is sent: what lands on the stewards' bell, on the real tables", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the S5 scratch-schema harness pool, as every DB suite holds
    await account(PERSON.id, PERSON.name, PERSON.email);
    await account("os-steward", "Sam Steward", "Sam+crowdpool@Example.test");
    await account("os-other", "Other Steward", "other@example.test");
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    for (const t of ["notifications", "crowdpool_offer_parts", "crowdpool_offer_holders", "crowdpool_offer_events", "crowdpool_offers", "crowdpool_campaigns"]) await q(`DELETE FROM \`${t}\``);
    await q("DELETE FROM `app_config` WHERE `config_key` LIKE 'crowdpool-test-campaign:%'");
  });

  it("one row per steward: the campaign's title, the door to the Offers part, and nothing of the person or the offer", async () => {
    const camp = await campaign("os-real", "The first hundred homes", false);
    const offer = await offerIn(camp);
    await crowdpoolOfferSentHandler(deps())({ kind: "offer-submitted", campaignId: camp, offerId: offer });
    const got = await rows();
    expect(got.map((r) => r.user_id)).toEqual(["os-other", "os-steward"]);
    for (const r of got) {
      expect(r.type).toBe("crowdpool.offer_sent");
      expect(r.title).toBe("An offer was sent in The first hundred homes");
      expect(r.link).toBe(`/admin?place=store&view=crowdpool&id=${camp}&part=offers`);
      expect(r.dedupe_key).toBe(`cp:${offer}:sent:${r.user_id}`);
      expect(r.actor_user_id).toBeNull();
      expect(JSON.parse(r.words!)).toMatchObject({ key: "crowdpool.offerSent", params: { title: "The first hundred homes" } });
      const everything = JSON.stringify(r);
      for (const secret of [PERSON.name, "Marisol", "Feather", PERSON.email, "marisol", PERSON.id]) expect(everything, secret).not.toContain(secret);
      // No figure anywhere a person reads (the link and the key carry ids, which are random letters and digits).
      expect(`${r.title} ${r.body} ${JSON.stringify(JSON.parse(r.words!).params)}`).not.toMatch(/\d/);
    }
  });

  it("told twice of the same send, the table still holds one row per steward", async () => {
    const camp = await campaign("os-real", "The first hundred homes", false);
    const offer = await offerIn(camp);
    const handle = crowdpoolOfferSentHandler(deps());
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: offer });
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: offer });
    expect((await rows()).map((r) => r.dedupe_key)).toEqual([`cp:${offer}:sent:os-other`, `cp:${offer}:sent:os-steward`]);
    // A second offer in the same campaign is a second notice.
    const second = await offerIn(camp);
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: second });
    expect(await rows()).toHaveLength(4);
  });

  it("a campaign marked TEST says TEST first and stores the TEST key", async () => {
    const camp = await campaign("os-test", "A rehearsal", true);
    const offer = await offerIn(camp);
    await crowdpoolOfferSentHandler(deps())({ kind: "offer-submitted", campaignId: camp, offerId: offer });
    const got = await rows();
    expect(got).toHaveLength(2);
    for (const r of got) {
      expect(r.title).toBe("TEST: An offer was sent in A rehearsal");
      expect(JSON.parse(r.words!)).toMatchObject({ key: "crowdpool.offerSentTest", params: { title: "A rehearsal" } });
    }
  });

  it("a steward the offer names gets no row: its maker, a holder by account, a holder by address in another spelling", async () => {
    const camp = await campaign("os-real", "The first hundred homes", false);
    const handle = crowdpoolOfferSentHandler(deps());

    const own = await offerIn(camp, [{ ref: "self", userId: "os-steward", name: "Sam" }], { userId: "os-steward", emailKey: null });
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: own });
    expect((await rows()).map((r) => r.user_id)).toEqual(["os-other"]);

    await q("DELETE FROM `notifications`");
    const byAccount = await offerIn(camp, [SELF, { ref: "h2", userId: "os-other", name: "Other" }]);
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: byAccount });
    expect((await rows()).map((r) => r.user_id)).toEqual(["os-steward"]);

    // The offer names sam@example.test; the steward's account holds Sam+crowdpool@Example.test, the same person.
    await q("DELETE FROM `notifications`");
    const byAddress = await offerIn(camp, [SELF, { ref: "h2", userId: null, name: "Sam", emailKey: "sam@example.test" }]);
    await handle({ kind: "offer-submitted", campaignId: camp, offerId: byAddress });
    expect((await rows()).map((r) => r.user_id)).toEqual(["os-other"]);
  });

  it("wired as the server wires it: the act a person's Send announces writes the rows, and a retold act writes no more", async () => {
    const camp = await campaign("os-real", "The first hundred homes", false);
    const offer = await offerIn(camp);
    const d = deps();
    const stop = listenForSentOffers({ store: jobStore(pool), notify: d.notify, stewards: d.stewards });
    try {
      const settled = async (n: number) => {
        for (let i = 0; i < 200 && (await rows()).length < n; i++) await new Promise((r) => setTimeout(r, 10));
      };
      await emitCrowdpoolEvent({ kind: "offer-submitted", campaignId: camp, offerId: offer, statusToken: "a-status-token" });
      await settled(2);
      expect(await rows()).toHaveLength(2);
      await emitCrowdpoolEvent({ kind: "offer-moved", campaignId: camp, offerId: offer, from: "shortlisted", to: "submitted" });
      await emitCrowdpoolEvent({ kind: "offer-submitted", campaignId: camp, offerId: offer, statusToken: "a-status-token" });
      await new Promise((r) => setTimeout(r, 150));
      expect(await rows()).toHaveLength(2);
    } finally {
      stop?.();
    }
  });
});
