/**
 * The crowdpool store against a real schema (crowdpool lane ENGINE, tasks ENGINE-1 and ENGINE-2).
 *
 *   - the migration runs twice: the second run on a schema that already has it changes nothing;
 *   - a campaign written through the repository reads back as the SAME contract settings, by lots
 *     and by seats, so a route's `checkOffer` runs on exactly what was stored;
 *   - a lot from a CSV or an agent's draft is no lot until a steward confirms it (R23);
 *   - an offer reads back as the contract's `Offer`, and `checkOffer` answers the same for the
 *     stored offer as for the body that was written;
 *   - an edit after shortlisting cannot land, and two moves from one state land once;
 *   - delivered is the sum of CONFIRMED delivery rows only;
 *   - one interest row per address; agreement versions append and never change;
 *   - erasure takes the person's name and address out and leaves the figures, and a bystander's
 *     rows of the same shape come through untouched.
 *
 * Runs against the S5 harness. No TEST_DATABASE_URL: the suite skips (harness rule).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { splitStatements } from "../db/migrate";
import { checkOffer, liveLots, settingsProblems, shortlistCheck, type CampaignSettings, type Lot } from "../../shared/crowdpool";
import { cash, goods, lotSettings, role, settings as seatSettings, table } from "../../shared/crowdpool/__fixtures__/campaign";
import {
  addAgreementVersion,
  addDraftLots,
  addInterest,
  agreementHash,
  campaignById,
  campaignBySlug,
  confirmLots,
  currentAgreement,
  insertCampaign,
  replaceLotTable,
  recordAcknowledgement,
  acknowledgementOf,
  ackVersionOf,
  approvalsLog,
  recordApprovals,
  replaceValueGuides,
  setCampaignShared,
  updateCampaign,
  type CampaignWrite,
} from "./crowdpool";
import {
  appendOfferEvent,
  forgetCrowdpoolPerson,
  insertOffer,
  moveOffer,
  offerById,
  agreePartValue,
  proposePartValue,
  secondKeyPartValue,
  offerEvents,
  offersByMaker,
  replaceOfferBody,
  setShowName,
  type OfferBody,
} from "./crowdpoolOffers";

const MIGRATION = path.join(__dirname, "..", "..", "drizzle", "9999_crowdpool_village_campaigns.sql");
const TABLES = [
  "crowdpool_campaigns", "crowdpool_lot_categories", "crowdpool_lots", "crowdpool_lot_leases", "crowdpool_value_guides",
  "crowdpool_needs", "crowdpool_interest", "crowdpool_offers", "crowdpool_offer_holders", "crowdpool_offer_parts",
  "crowdpool_deliveries", "crowdpool_offer_events", "crowdpool_agreements", "crowdpool_updates",
  "crowdpool_acknowledgements", "crowdpool_approvals", "crowdpool_token_carry",
];

function writeOf(s: CampaignSettings, over: Partial<CampaignWrite> = {}): CampaignWrite {
  const { categories: _c, lots: _l, approvals: _a, ...rest } = s;
  return {
    slug: "test-campaign",
    title: "A test campaign",
    summary: null,
    status: "open",
    shared: false,
    disclaimer: null,
    ackText: null,
    investorUrl: null,
    answerWithinDays: 21,
    settings: rest,
    tokensPerUnit: 1,
    ...over,
  };
}

/** The fixture's approvals record, written the way the room writes one. */
async function approve(pool: mysql.Pool, id: string, s: CampaignSettings) {
  if (s.approvals) await recordApprovals(pool, id, s.approvals.recordedBy, s.approvals.note, new Date(s.approvals.recordedAt));
}

/** Writes a lots campaign whose categories and lots are the fixture's: imported, then confirmed, as R23 has it. */
async function lotCampaign(pool: mysql.Pool, slug = "lots-campaign", s: CampaignSettings = lotSettings()): Promise<string> {
  const id = await insertCampaign(pool, writeOf(s, { slug }), "u-steward");
  await replaceLotTable(pool, id, s.categories, [], "u-steward");
  await addDraftLots(pool, id, s.lots, "csv");
  await confirmLots(pool, id, s.lots.filter((l) => l.confirmed).map((l) => l.id), "u-steward");
  await approve(pool, id, s);
  return id;
}

describe.skipIf(!testDbConfigured())("the crowdpool store against a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 3 });
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    for (const t of TABLES) await pool.query(`DELETE FROM \`${t}\``); // module-review-ok: fixture SQL empties the scratch schema's crowdpool tables
  });

  it("runs twice: every statement again on a schema that has it changes no table", async () => {
    const show = async () => {
      const out: string[] = [];
      for (const t of TABLES) {
        const [[row]]: any = await pool.query(`SHOW CREATE TABLE \`${t}\``); // module-review-ok: fixture SQL reads the schema back
        out.push(String(row["Create Table"]));
      }
      return out;
    };
    const before = await show();
    expect(before).toHaveLength(17);
    const statements = splitStatements(fs.readFileSync(MIGRATION, "utf8"));
    expect(statements.length).toBe(17);
    for (const s of statements) await pool.query(s); // module-review-ok: the migration's own statements, the second run
    expect(await show()).toEqual(before);
  });

  it("a lots campaign reads back as the same contract settings, and they take offers", async () => {
    const s = lotSettings({ minCashPerPlaceMinor: 1_000_00, acceptFloors: { valueMinor: 500_000_00, cashMinor: null }, closesOn: "2027-03-01", publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: false }, lotAssignment: "steward", assignmentCriteria: "Those who live here most of the year first." });
    const id = await lotCampaign(pool, "test-campaign", s);
    await replaceValueGuides(pool, id, { land: { unit: "hectare", valuePerUnitMinor: 2_500_000 } });
    const back = await campaignById(pool, id);
    expect(back).not.toBeNull();
    expect(back!.settings).toEqual(s);
    expect(settingsProblems(back!.settings)).toEqual([]);
    expect(back!.table).toEqual(table({ tokensPerUnit: 1, guides: { land: { unit: "hectare", valuePerUnitMinor: 2_500_000 } } }));
    expect(back!.answerWithinDays).toBe(21);
    expect((await campaignBySlug(pool, "test-campaign"))?.id).toBe(id);
  });

  it("a seats campaign reads back as the same contract settings, and a rewrite keeps its id", async () => {
    const s = seatSettings({ confirmWindowDays: null, behindAfterDays: null });
    const id = await insertCampaign(pool, writeOf(s, { slug: "seats" }), null);
    await approve(pool, id, s);
    expect((await campaignById(pool, id))!.settings).toEqual(s);
    const changed = seatSettings({ maxYears: 7, valuePerSeatMinor: 60_000_00 });
    expect(await updateCampaign(pool, id, writeOf(changed, { slug: "seats", title: "Renamed" }))).toBe(true);
    const back = await campaignById(pool, id);
    expect(back!.settings).toEqual(changed);
    expect(back!.title).toBe("Renamed");
  });

  it("v1.2.4: a rate reads back exactly, a decimal as typed or a fraction, and the carry keys on the reduced fraction", async () => {
    const id = await insertCampaign(pool, writeOf(seatSettings(), { slug: "fraction", tokensPerUnit: { numerator: 5, denominator: 7 } }), null);
    expect((await campaignById(pool, id))!.table.tokensPerUnit).toEqual({ numerator: 5, denominator: 7 });
    const typed = await insertCampaign(pool, writeOf(seatSettings(), { slug: "typed", tokensPerUnit: 16.06 }), null);
    expect((await campaignById(pool, typed))!.table.tokensPerUnit).toBe(16.06);
    // The carry table holds one row per rate, keyed by carryRateKey's reduced fraction.
    for (const key of ["803/50", "5/7"]) {
      await pool.query("INSERT INTO `crowdpool_token_carry` (`campaign_id`, `user_id`, `rate_key`, `paid_minor`, `issued_units`) VALUES (?, 'u-wren', ?, 100, 1)", [id, key]); // module-review-ok: fixture SQL, FLOW writes the carry
    }
    const [rows]: any = await pool.query("SELECT `rate_key` FROM `crowdpool_token_carry` WHERE `campaign_id` = ? ORDER BY `rate_key`", [id]); // module-review-ok: fixture SQL reads it back
    expect(rows.map((r: any) => r.rate_key)).toEqual(["5/7", "803/50"]);
  });

  it("a blank campaign reads as blank, and blank fails closed", async () => {
    const blank = writeOf({ ...seatSettings(), currency: "", valuePerSeatMinor: 0, targets: { valueMinor: null, cashMinor: 0, seats: 0 } }, { slug: "blank", tokensPerUnit: null });
    const id = await insertCampaign(pool, blank, null);
    const back = await campaignById(pool, id);
    expect(back!.table.tokensPerUnit).toBeNull();
    // No approvals on record: the campaign takes no offers (R33).
    expect(back!.settings.approvals).toBeNull();
    expect(settingsProblems(back!.settings)).toEqual(expect.arrayContaining(["currency", "valuePerSeat", "seats"]));
  });

  it("a drafted lot is no lot until a steward confirms it (R23)", async () => {
    const id = await lotCampaign(pool);
    const draft: Lot = { id: "a9", label: "A9", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "agent-draft", confirmed: false };
    expect(await addDraftLots(pool, id, [draft, { ...draft, id: "a1" }], "agent-draft")).toEqual({ added: ["a9"], skipped: ["a1"] });
    let back = await campaignById(pool, id);
    expect(liveLots(back!.settings).map((l) => l.id)).not.toContain("a9");
    expect(back!.settings.lots.find((l) => l.id === "a9")).toMatchObject({ source: "agent-draft", confirmed: false });
    const offerOnDraft = checkOffer(
      { seatKind: "person", holders: [{ ref: "h1" }], place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a9"], assignedLotId: null }, parts: [role({ years: 5, commitmentPct: 100 })] },
      back!.settings,
      back!.table,
    );
    expect(offerOnDraft.refusals.map((r) => r.code)).toContain("UNKNOWN_LOT");
    expect(await confirmLots(pool, id, ["a9"], "u-steward")).toBe(1);
    back = await campaignById(pool, id);
    expect(liveLots(back!.settings).map((l) => l.id)).toContain("a9");
    // A hand-typed table rewrite keeps the drafted lot: only hand lots are rewritten.
    await replaceLotTable(pool, id, back!.settings.categories, [{ id: "h1", label: "H1", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "hand", confirmed: true }], "u-steward");
    // K34: a description is kept with its category, and a category with none reads with none.
    await replaceLotTable(pool, id, back!.settings.categories.map((c, i) => (i === 0 ? { ...c, description: "Each comes with its condo built." } : c)), [{ id: "h1", label: "H1", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "hand", confirmed: true }], "u-steward");
    const described = (await campaignById(pool, id))!.settings.categories;
    expect(described[0]).toEqual({ ...back!.settings.categories[0], description: "Each comes with its condo built." });
    expect(described.slice(1).every((c) => !("description" in c))).toBe(true);
    expect((await campaignById(pool, id))!.settings.lots.map((l) => l.id)).toEqual(expect.arrayContaining(["a9", "h1", "a1"]));
  });

  it("an offer reads back as the contract's Offer, and checkOffer answers the same for both", async () => {
    const campaignId = await lotCampaign(pool);
    const campaign = (await campaignById(pool, campaignId))!;
    const body: OfferBody = {
      seatKind: "household",
      holders: [{ ref: "h1", userId: "u-wren", name: "Wren" }, { ref: "h2", userId: null, name: "Ash", emailKey: "ash@example.test" }],
      place: { kind: "lot", categoryId: "cat-b", preferredLotIds: ["b2", "b1"], assignedLotId: null },
      parts: [
        role({ id: "r1", holderRef: "h1", commitmentPct: 50, years: 5, commitmentMin: 30, needId: "need-1" }),
        cash(20_000, { id: "c1", years: 2, instalments: [{ dueOn: "2027-01-01", amountMinor: 10_000_00 }, { dueOn: "2028-01-01", amountMinor: 10_000_00 }] }),
        goods(15_000, { id: "g1", kind: "land", mode: "lend", quantity: 2.5, unit: "hectares" }),
      ],
    };
    const id = (await insertOffer(pool, { campaignId, userId: "u-wren", emailKey: "wren@example.test", body }))!;
    const rec = (await offerById(pool, id))!;
    expect(rec.offer).toEqual({
      id,
      campaignId,
      seatKind: "household",
      // K16: an account is a verified person; a holder with neither an account nor a confirmed address is not.
      // K33: whether an address is on file goes to the contract, never the address itself.
      holders: [{ ref: "h1", accountRef: "u-wren", verifiedEmail: false, hasAddress: false }, { ref: "h2", accountRef: null, verifiedEmail: false, hasAddress: true }],
      place: body.place,
      parts: body.parts.map((p) => ({ ...p, needId: p.needId ?? null, agreedValueMinor: null, agreedBy: null, agreedSecondKeyBy: null, deliveredMinor: 0 })),
      state: "draft",
      committedAt: null,
      heldUnits: [],
    });
    expect(rec.holders).toEqual(body.holders.map((h) => ({ ...h, emailKey: h.emailKey ?? null, verifiedAt: null })));
    expect(JSON.stringify(rec.offer)).not.toContain("ash@example.test");
    const direct = checkOffer({ ...body, holders: [{ ref: "h1", accountRef: "u-wren", hasAddress: false }, { ref: "h2", accountRef: null, hasAddress: true }] }, campaign.settings, campaign.table, "2026-12-12");
    // As the server calls it: with the village's today, the anchor instalment dates are read from (v1.2.2).
    const stored = checkOffer(rec.offer, campaign.settings, campaign.table, "2026-12-12");
    expect(stored).toEqual(direct);
    // K16 timing (v1.2.3): an unverified holder never stops Send, so the stored offer passes; a steward move would
    // refuse it for the holder with neither an account nor a confirmed address.
    expect(stored.ok).toBe(true);
    expect(shortlistCheck(rec.offer, campaign.settings, campaign.table)).toMatchObject({ ok: false, code: "HOLDER_UNVERIFIED", refs: ["h2"] });
    expect((await offersByMaker(pool, { userId: null, emailKey: "wren@example.test" })).map((o) => o.offer.id)).toEqual([id]);
    // K33: a holder with no account and no address on file reads back as one the link can never reach, and the
    // stored offer refuses Send for them by ref, as the contract does for the same holders.
    expect(await replaceOfferBody(pool, id, { ...body, holders: [body.holders[0]!, { ref: "h2", userId: null, name: "Ash" }] }, new Date())).toBe(true);
    const unreachable = (await offerById(pool, id))!;
    expect(unreachable.offer.holders[1]).toEqual({ ref: "h2", accountRef: null, verifiedEmail: false, hasAddress: false });
    const refused = checkOffer(unreachable.offer, campaign.settings, campaign.table, "2026-12-12");
    expect(refused.refusals.map((r) => [r.code, r.ref])).toEqual([["HOLDER_UNREACHABLE", "h2"]]);
  });

  it("an edit lands while the offer may change, and not once a steward has shortlisted it", async () => {
    const campaignId = await lotCampaign(pool);
    const body: OfferBody = { seatKind: "person", holders: [{ ref: "h1", userId: "u-wren", name: null }], place: { kind: "lot", categoryId: "cat-a", preferredLotIds: [], assignedLotId: null }, parts: [role()] };
    const id = (await insertOffer(pool, { campaignId, userId: "u-wren", emailKey: null, body }))!;
    expect(await replaceOfferBody(pool, id, { ...body, parts: [role({ years: 4 })] })).toBe(true);
    expect((await offerById(pool, id))!.offer.parts[0].years).toBe(4);
    expect(await moveOffer(pool, id, "draft", "submitted", { submittedAt: new Date() })).toBe(true);
    expect(await moveOffer(pool, id, "submitted", "shortlisted", { assignedLotId: "a1" })).toBe(true);
    expect(await replaceOfferBody(pool, id, { ...body, parts: [role({ years: 1 })] })).toBe(false);
    const rec = (await offerById(pool, id))!;
    expect(rec.offer.parts[0].years).toBe(4);
    expect(rec.offer.place).toMatchObject({ kind: "lot", assignedLotId: "a1" });
  });

  it("two moves from one state land once, and a set-once stamp never moves", async () => {
    const campaignId = await lotCampaign(pool);
    const id = (await insertOffer(pool, { campaignId, userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [{ ref: "h1", userId: "u-wren", name: null }], place: { kind: "none" }, parts: [goods(10)] } }))!;
    const first = new Date("2026-12-01T10:00:00.000Z");
    expect(await moveOffer(pool, id, "draft", "submitted", { submittedAt: first, committedAt: first })).toBe(true);
    expect(await moveOffer(pool, id, "draft", "submitted", { submittedAt: new Date() })).toBe(false);
    const [a, b] = await Promise.all([
      moveOffer(pool, id, "submitted", "declined", { reason: "not this round" }),
      moveOffer(pool, id, "submitted", "shortlisted", {}),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    // A later move that names the set-once stamp again does not move it.
    const now = a ? "declined" : "shortlisted";
    expect(await moveOffer(pool, id, now, now, { committedAt: new Date("2027-06-01T00:00:00.000Z") })).toBe(true);
    const rec = (await offerById(pool, id))!;
    expect(rec.committedAt).toBe(first.toISOString());
  });

  it("delivered is the sum of confirmed delivery rows only, and a reversed, declined or disowned one counts for nothing (K38, K39 e)", async () => {
    const campaignId = await lotCampaign(pool);
    const id = (await insertOffer(pool, { campaignId, userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [{ ref: "h1", userId: "u-wren", name: null }], place: { kind: "none" }, parts: [goods(10, { id: "g1" }), cash(5, { id: "c1" })] } }))!;
    const ins = "INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `confirmed_at`) VALUES (?, ?, ?, ?, ?, ?)";
    await pool.query(ins, ["d1", id, "g1", "2027-01-01", 400, new Date()]); // module-review-ok: fixture SQL, FLOW writes deliveries
    await pool.query(ins, ["d2", id, "g1", "2027-02-01", 300, new Date()]); // module-review-ok: fixture SQL
    await pool.query(ins, ["d3", id, "g1", "2027-03-01", 999, null]); // module-review-ok: fixture SQL, said but not confirmed
    // K38: a confirmed row FLOW set aside as reversed (its money_in record reversed) counts for nothing, read off the
    // real JSON column; a hold that is not `reversed` leaves the row counted.
    const held = "INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `confirmed_at`, `holds_json`) VALUES (?, ?, ?, ?, ?, ?, ?)";
    await pool.query(held, ["d4", id, "g1", "2027-04-01", 5000, new Date(), JSON.stringify(["reversed", "differs:rate"])]); // module-review-ok: fixture SQL, FLOW's recordReversed mark
    await pool.query(held, ["d5", id, "c1", "2027-04-01", 200, new Date(), JSON.stringify(["legal-ruling"])]); // module-review-ok: fixture SQL, a hold that still counts
    await pool.query(held, ["d6", id, "c1", "2027-05-01", 300, new Date(), JSON.stringify(["declined"])]); // module-review-ok: fixture SQL, K39 e: a declined record's delivery
    await pool.query(held, ["d7", id, "g1", "2027-05-01", 900, new Date(), JSON.stringify(["disowned"])]); // module-review-ok: fixture SQL, K39 e widened: a disowned record's delivery
    const rec = (await offerById(pool, id))!;
    expect(rec.offer.parts.find((p) => p.id === "g1")?.deliveredMinor).toBe(700);
    expect(rec.offer.parts.find((p) => p.id === "c1")?.deliveredMinor).toBe(200);
  });

  it("one interest row per address per campaign", async () => {
    const campaignId = await lotCampaign(pool);
    expect(await addInterest(pool, { campaignId, emailKey: "wren@example.test", userId: null, categoryId: "cat-a" })).toBe(true);
    expect(await addInterest(pool, { campaignId, emailKey: "wren@example.test", userId: "u-wren", categoryId: null })).toBe(false);
    const [[n]]: any = await pool.query("SELECT COUNT(*) AS n FROM `crowdpool_interest`"); // module-review-ok: fixture SQL counts rows
    expect(Number(n.n)).toBe(1);
  });

  it("agreement versions append, each with the hash of its own words", async () => {
    const campaignId = await lotCampaign(pool);
    const v1 = await addAgreementVersion(pool, campaignId, "Co-founder agreement", "First words.", "u-steward");
    const v2 = await addAgreementVersion(pool, campaignId, "Co-founder agreement", "Second words.", "u-steward");
    expect([v1.version, v2.version]).toEqual([1, 2]);
    expect(v1.contentHash).toBe(agreementHash(campaignId, 1, "Co-founder agreement", "First words."));
    expect(v1.contentHash).not.toBe(v2.contentHash);
    expect((await currentAgreement(pool, campaignId))?.id).toBe(v2.id);
    const [[first]]: any = await pool.query("SELECT `body` FROM `crowdpool_agreements` WHERE `id` = ?", [v1.id]); // module-review-ok: fixture SQL reads the first version back
    expect(first.body).toBe("First words.");
  });

  it("erasure takes the person's name and address out, keeps the figures, and spares a bystander", async () => {
    const campaignId = await lotCampaign(pool);
    const mk = async (userId: string, email: string, holders: OfferBody["holders"]) =>
      (await insertOffer(pool, { campaignId, userId, emailKey: email, body: { seatKind: "household", holders, place: { kind: "none" }, parts: [goods(10, { id: "g1" })] } }))!;
    // The leaver's own offer names a partner with no account, whose name only the offer reaches.
    const leaver = await mk("u-leaver", "leaver@example.test", [{ ref: "h1", userId: "u-leaver", name: "Leaver" }, { ref: "h2", userId: null, name: "Partner" }]);
    // The bystander's household names the leaver as a member: only that one holder goes.
    const bystander = await mk("u-stay", "stay@example.test", [{ ref: "h1", userId: "u-stay", name: "Stays" }, { ref: "h2", userId: "u-leaver", name: "Leaver" }]);
    await setShowName(pool, leaver, true, "Leaver L.");
    await setShowName(pool, bystander, true, "Stays S.");
    await appendOfferEvent(pool, { offerId: leaver, kind: "note", actorRole: "steward", note: "called Leaver" });
    await appendOfferEvent(pool, { offerId: bystander, kind: "note", actorRole: "steward", note: "called Stays" });
    await addInterest(pool, { campaignId, emailKey: "leaver@example.test", userId: null, categoryId: null });
    await addInterest(pool, { campaignId, emailKey: "stay@example.test", userId: null, categoryId: null });

    // The leftovers are there to be found before the sweep.
    expect((await offerById(pool, leaver))!.holders[0].name).toBe("Leaver");
    expect(await forgetCrowdpoolPerson(pool, { userId: "u-leaver", emailKeys: ["leaver@example.test"] })).toBeGreaterThan(0);

    const gone = (await offerById(pool, leaver))!;
    expect(gone.userId).toBeNull();
    expect(gone.emailKey).toBeNull();
    expect(gone.displayName).toBeNull();
    expect(gone.showName).toBe(false);
    expect(gone.holders.map(({ ref, userId, name, emailKey }) => ({ ref, userId, name, emailKey }))).toEqual([{ ref: "h1", userId: null, name: null, emailKey: null }, { ref: "h2", userId: null, name: null, emailKey: null }]);
    expect(gone.offer.parts[0]).toMatchObject({ statedValueMinor: 1000 });
    expect((await offerEvents(pool, leaver)).map((e) => e.note)).toEqual([null]);

    const stays = (await offerById(pool, bystander))!;
    expect(stays.holders.map(({ ref, userId, name }) => ({ ref, userId, name }))).toEqual([{ ref: "h1", userId: "u-stay", name: "Stays" }, { ref: "h2", userId: null, name: null }]);
    expect(stays.userId).toBe("u-stay");
    expect(stays.displayName).toBe("Stays S.");
    expect((await offerEvents(pool, bystander)).map((e) => e.note)).toEqual(["called Stays"]);
    const [rows]: any = await pool.query("SELECT `email_key` FROM `crowdpool_interest` ORDER BY `email_key`"); // module-review-ok: fixture SQL reads what is left
    expect(rows.map((r: any) => r.email_key)).toEqual(["stay@example.test"]);
  });

  it("sharing stamps first_shared_at once; withdrawing and sharing again keep the first", async () => {
    const id = await lotCampaign(pool);
    expect((await campaignById(pool, id))!.firstSharedAt).toBeNull();
    await setCampaignShared(pool, id, false, new Date("2027-01-01T00:00:00.000Z"));
    expect((await campaignById(pool, id))!.firstSharedAt).toBeNull();
    await setCampaignShared(pool, id, true, new Date("2027-01-02T00:00:00.000Z"));
    await setCampaignShared(pool, id, false, new Date("2027-01-03T00:00:00.000Z"));
    await setCampaignShared(pool, id, true, new Date("2027-01-04T00:00:00.000Z"));
    const back = (await campaignById(pool, id))!;
    expect(back.shared).toBe(true);
    expect(back.firstSharedAt).toBe("2027-01-02T00:00:00.000Z");
  });

  it("approvals: the latest record is in force, and every one stays in the log", async () => {
    const id = await insertCampaign(pool, writeOf(seatSettings(), { slug: "approvals" }), null);
    expect((await campaignById(pool, id))!.settings.approvals).toBeNull();
    await recordApprovals(pool, id, "u-steward", "Council met on the first.", new Date("2027-01-01T00:00:00.000Z"));
    await recordApprovals(pool, id, "u-other", "Counsel's letter filed.", new Date("2027-01-05T00:00:00.000Z"));
    expect((await campaignById(pool, id))!.settings.approvals).toEqual({ recordedBy: "u-other", recordedAt: "2027-01-05T00:00:00.000Z", approved: true, note: "Counsel's letter filed." });
    expect((await approvalsLog(pool, id)).map((a) => a.recordedBy)).toEqual(["u-other", "u-steward"]);
  });

  it("an acknowledgement is one row per person per version, found by account or by proved address", async () => {
    const v1 = ackVersionOf("Words one.");
    expect(v1).toBe(ackVersionOf("  Words one.  "));
    expect(v1).not.toBe(ackVersionOf("Words two."));
    expect(await recordAcknowledgement(pool, { userId: null, emailKey: "wren@example.test", textVersion: v1, campaignId: null })).toBe(true);
    expect(await recordAcknowledgement(pool, { userId: null, emailKey: "wren@example.test", textVersion: v1, campaignId: null })).toBe(false);
    // The visitor who later signs in as a member is found by the address she proved.
    expect(await acknowledgementOf(pool, { userId: "u-wren", emailKey: "wren@example.test" }, v1)).toMatchObject({ personRef: "user:u-wren", textVersion: v1 });
    expect(await acknowledgementOf(pool, { userId: "u-wren", emailKey: "wren@example.test" }, ackVersionOf("Words two."))).toBeNull();
    expect(await acknowledgementOf(pool, { userId: "u-ana", emailKey: "ana@example.test" }, v1)).toBeNull();
  });

  /**
   * K32 under a race, held at both isolation levels a host may run. At REPEATABLE READ the guarded UPDATE's subquery
   * happens to lock the offer row on its own; at READ COMMITTED it is a plain read and locks nothing, which is the case
   * the explicit row lock (`underOfferLock`) exists for. The same two orders run on each.
   */
  it("K32 under a race: a value move waits on a confirm in flight and finds the deal locked; a confirm waits on a value move", async () => {
    const readCommitted = testPool(db, { connectionLimit: 4 });
    readCommitted.on("connection", (c: any) => c.query("SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED"));
    try {
      for (const [p, level] of [[pool, "repeatable read"], [readCommitted, "read committed"]] as const) {
        await raceAt(p, level);
      }
    } finally {
      await readCommitted.end();
    }
  });

  async function raceAt(p: mysql.Pool, level: string): Promise<void> {
    const campaignId = await lotCampaign(pool, `race-${level.replace(/\s+/g, "-")}`);
    const offerOf = async () => {
      const id = (await insertOffer(p, { campaignId, userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [{ ref: "h1", userId: "u-wren", name: null }], place: { kind: "none" }, parts: [goods(10, { id: "g1" })] } }))!;
      await p.query("UPDATE `crowdpool_offers` SET `state` = 'accepted' WHERE `id` = ?", [id]); // module-review-ok: fixture SQL, an offer waiting for its yes
      return id;
    };
    const settled = <T,>(p: Promise<T>) => { const box = { done: false, value: undefined as T | undefined }; void p.then((v) => { box.done = true; box.value = v; }); return box; };
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

    // The yes lands first and is still open: the agree and a second key on a figure proposed BEFORE the yes both wait, then find no row.
    const first = await offerOf();
    expect(await proposePartValue(p, first, "g1", 6_000, "u-steward")).toBe(true);
    const yes = await p.getConnection();
    try {
      await yes.beginTransaction();
      await yes.query("UPDATE `crowdpool_offers` SET `state` = 'confirmed' WHERE `id` = ? AND `state` = 'accepted'", [first]); // module-review-ok: fixture SQL, the person's confirm held open
      const agree = settled(agreePartValue(p, first, "g1", 3_000, "u-steward"));
      const key = settled(secondKeyPartValue(p, first, "g1", 6_000, "u-other"));
      await pause(400);
      expect([agree.done, key.done], `${level}: both wait on the offer's lock`).toEqual([false, false]);
      await yes.commit();
    } finally {
      yes.release();
    }
    await pause(200);
    const agreed = (await offerById(p, first))!.offer.parts[0];
    expect(agreed.agreedValueMinor).toBeNull();
    expect(await agreePartValue(p, first, "g1", 3_000, "u-steward")).toBe(false);

    // The value move lands first and is still open: the confirm waits for it, so the yes is given on the new value.
    const second = await offerOf();
    const steward = await p.getConnection();
    try {
      await steward.beginTransaction();
      expect(await agreePartValue(steward, second, "g1", 4_000, "u-steward")).toBe(true);
      const confirm = settled(moveOffer(p, second, "accepted", "confirmed", {}));
      await pause(400);
      expect(confirm.done, `${level}: the confirm waits on the steward's open update`).toBe(false);
      await steward.commit();
      await pause(200);
      expect(confirm.done && confirm.value).toBe(true);
    } finally {
      steward.release();
    }
    const after = (await offerById(p, second))!;
    expect([after.offer.state, after.offer.parts[0].agreedValueMinor]).toEqual(["confirmed", 4_000]);
  }

  it("K10: the store itself refuses the proposer's own second key, and a value changed since", async () => {
    const campaignId = await lotCampaign(pool);
    const id = (await insertOffer(pool, { campaignId, userId: "u-wren", emailKey: null, body: { seatKind: "person", holders: [{ ref: "h1", userId: "u-wren", name: null }], place: { kind: "none" }, parts: [goods(10, { id: "g1" })] } }))!;
    expect(await proposePartValue(pool, id, "g1", 5_000, "u-steward")).toBe(true);
    expect(await secondKeyPartValue(pool, id, "g1", 5_000, "u-steward")).toBe(false);
    expect(await secondKeyPartValue(pool, id, "g1", 4_000, "u-other")).toBe(false);
    expect(await secondKeyPartValue(pool, id, "g1", 5_000, "u-other")).toBe(true);
    const part = (await offerById(pool, id))!.offer.parts[0];
    // Both keys are on the part, so the contract's hasSecondKey can tell two people from one (K18).
    expect([part.agreedValueMinor, part.agreedBy, part.agreedSecondKeyBy]).toEqual([5_000, "u-steward", "u-other"]);
    expect(await agreePartValue(pool, id, "g1", 4_000, "u-steward")).toBe(true);
    expect((await offerById(pool, id))!.offer.parts[0].agreedSecondKeyBy).toBeNull();
  });
});
