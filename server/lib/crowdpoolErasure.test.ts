/**
 * CLOSING AN ACCOUNT, IN THE CROWDPOOL (K59): the real sweep (`anonymizeMember`) over real rows.
 *
 * Every zero has a reading in front of it that was not zero, and a bystander whose rows of the same shape come through
 * untouched. No TEST_DATABASE_URL: skips (harness rule).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import type { OfferState } from "../../shared/crowdpool";
import { goods, settings as seatSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { addAgreementVersion, addInterest, insertCampaign, recordAcknowledgement } from "../repos/crowdpool";
import { appendOfferEvent, forgetCrowdpoolPerson, insertOffer, moveOffer, offerById, offerEvents, setShowName } from "../repos/crowdpoolOffers";
import { erasureRecord } from "../repos/memberErasure";
import { usersRepo } from "../repos/users";
import { closeCrowdpoolOf, crowdpoolForMember } from "./crowdpoolErasure";
import { anonymizeMember, backfillFinishedErasures, type ErasureDeps } from "./erasure";
import { loadTokenRegistry } from "./ledger";
import { clearMemberDrivers } from "./memberDrivers";
import { recordMoneyIn } from "./moneyIn";

let db: TestDb;
let pool: mysql.Pool;
let uploadsDir = "";
let campaignId = "";

const deps = (): ErasureDeps => {
  const real = usersRepo(pool);
  return {
    members: { byId: (id: string) => real.byId(id), update: (id: string, fn: (u: any) => void) => real.update(id, fn) },
    submissionsRepo: { all: () => [], replaceAll: async () => undefined },
    roleHoldersRepo: { remove: async () => undefined },
    withRoleHolderLock: (fn) => fn(),
    loadRoleHolders: () => [],
    uploadsDir,
  };
};
const q = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: seeding and reading back the scratch schema this suite provisioned

const person = (id: string, proved: boolean) =>
  q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `email_verified_at`) VALUES (?,?,?,'x',?)", [id, `Name ${id}`, `${id}@example.test`, proved ? "2026-01-01 00:00:00" : null]);

async function erase(id: string): Promise<void> {
  await anonymizeMember(pool, await usersRepo(pool).byId(id), "k59-admin", deps());
  expect((await erasureRecord(pool, id))?.finishedAt, `${id}'s sweep must finish`).toBeTruthy();
}

/** One offer in `state`, with a name to show, words, a note and a steward's reason that all name its person. */
async function offerOf(who: { userId: string | null; email: string }, state: OfferState): Promise<string> {
  const body = { seatKind: "person" as const, holders: [{ ref: "self", userId: who.userId, name: "Leaver", emailKey: who.email }], place: { kind: "none" as const }, parts: [goods(1000, { id: "g1", unit: "Leaver's own seedlings" })] };
  const id = (await insertOffer(pool, { campaignId, userId: who.userId, emailKey: who.email, body }))!;
  await setShowName(pool, id, true, "Leaver L.");
  await appendOfferEvent(pool, { offerId: id, kind: "note", actorRole: "steward", note: "called Leaver" });
  if (state !== "draft") {
    const confirmed = ["confirmed", "delivering"].includes(state);
    await moveOffer(pool, id, "draft", state, { reason: "Leaver asked for it", submittedAt: new Date("2026-12-01T12:00:00.000Z"), ...(confirmed ? { confirmedAt: new Date("2026-12-05T12:00:00.000Z") } : {}) });
  }
  return id;
}
/** Everything on an offer that says who made it, or in their words. */
async function saysWho(id: string): Promise<string[]> {
  const rec = (await offerById(pool, id))!;
  const [row] = await q("SELECT `state_reason`, `status_token_hash` FROM `crowdpool_offers` WHERE `id` = ?", [id]);
  const parts = await q("SELECT `unit` FROM `crowdpool_offer_parts` WHERE `offer_id` = ?", [id]);
  const notes = (await offerEvents(pool, id)).map((e) => e.note);
  return [rec.userId, rec.emailKey, rec.displayName, row.state_reason, ...rec.holders.flatMap((h) => [h.userId, h.name, h.emailKey]), ...notes, ...parts.map((p) => p.unit)].filter((x) => x != null).map(String);
}
const stateOf = async (id: string) => (await offerById(pool, id))!.offer.state;

describe.skipIf(!testDbConfigured())("closing an account clears the crowdpool of the person", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-crowdpool-closing-"));
    clearMemberDrivers();
    await loadTokenRegistry(pool);
    await person("k59-admin", true);
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
    if (uploadsDir) fs.rmSync(uploadsDir, { recursive: true, force: true });
    clearMemberDrivers();
  });
  beforeEach(async () => {
    for (const t of ["crowdpool_offer_events", "crowdpool_offer_parts", "crowdpool_offer_holders", "crowdpool_offers", "crowdpool_interest", "crowdpool_acknowledgements", "crowdpool_campaigns"]) await q(`DELETE FROM \`${t}\``);
    const { categories: _c, lots: _l, approvals: _a, ...settings } = seatSettings();
    campaignId = await insertCampaign(pool, { slug: "closing", title: "A campaign", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: 21, settings, tokensPerUnit: 1 }, null);
  });

  it("withdraws what they never confirmed, keeps what they did, and leaves nothing that says who they were", async () => {
    await person("k59-leaver", true);
    await person("k59-stays", true);
    const me = { userId: "k59-leaver", email: "k59-leaver@example.test" };
    const open: Record<string, string> = {};
    for (const s of ["draft", "submitted", "shortlisted", "waitlisted", "accepted"] as const) open[s] = await offerOf(me, s);
    const confirmed = await offerOf(me, "confirmed");
    const declined = await offerOf(me, "declined");
    // Made from the same address before they had an account: theirs too, because they own the address.
    const visitor = await offerOf({ userId: null, email: me.email }, "submitted");
    const other = await offerOf({ userId: "k59-stays", email: "k59-stays@example.test" }, "submitted");
    for (const who of [me, { userId: "k59-stays", email: "k59-stays@example.test" }]) {
      await addInterest(pool, { campaignId, emailKey: who.email, userId: who.userId, categoryId: null });
      await recordAcknowledgement(pool, { userId: who.userId, emailKey: who.email, textVersion: "v1", campaignId }, new Date());
    }
    // And once more before they had an account: found by the address alone.
    await recordAcknowledgement(pool, { userId: null, emailKey: me.email, textVersion: "v1", campaignId }, new Date());
    for (const id of [...Object.values(open), confirmed, declined, visitor]) expect((await saysWho(id)).length, id).toBeGreaterThan(5);
    const otherBefore = await saysWho(other);

    await erase("k59-leaver");

    for (const [s, id] of Object.entries(open)) expect([s, await stateOf(id)]).toEqual([s, "withdrawn"]);
    expect(await stateOf(visitor)).toBe("withdrawn");
    expect((await offerEvents(pool, open.accepted)).at(-1)).toMatchObject({ kind: "moved", fromState: "accepted", toState: "withdrawn", actorRole: "their account closed" });
    // An ending stays the ending it was.
    expect(await stateOf(declined)).toBe("declined");
    for (const id of [...Object.values(open), declined, visitor]) expect(await saysWho(id), id).toEqual([]);
    // The village planned with a confirmed offer: it stays, with its figures and what it brings, and names nobody.
    expect(await stateOf(confirmed)).toBe("confirmed");
    expect((await offerById(pool, confirmed))!.offer.parts[0]).toMatchObject({ statedValueMinor: 100_000 });
    expect(await saysWho(confirmed)).toEqual(["Leaver's own seedlings"]);
    expect((await q("SELECT `user_id` FROM `crowdpool_interest`")).map((r) => r.user_id)).toEqual(["k59-stays"]);
    expect((await q("SELECT `user_id` FROM `crowdpool_acknowledgements`")).map((r) => r.user_id)).toEqual(["k59-stays"]);
    // Nobody else moved.
    expect(await stateOf(other)).toBe("submitted");
    expect(await saysWho(other)).toEqual(otherBefore);
  });

  it("whoever holds a confirmed offer with them keeps their place in it, so their role is still theirs", async () => {
    await person("k59-maker", true);
    await person("k59-partner", true);
    const household = async (state: OfferState) => {
      const id = await offerOf({ userId: "k59-maker", email: "k59-maker@example.test" }, state);
      await q("INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `user_id`, `name`, `email_key`, `verified_at`, `sort`) VALUES (?, 'h2', 'k59-partner', 'Partner', 'k59-partner@example.test', NOW(3), 1), (?, 'h3', NULL, 'Third', 'k59-third@example.test', NOW(3), 2)", [id, id]);
      return id;
    };
    const confirmed = await household("delivering");
    const open = await household("submitted");
    const who = async (id: string) => (await offerById(pool, id))!.holders.map((h) => [h.ref, h.userId, h.name, h.emailKey]);
    await erase("k59-maker");
    expect(await who(confirmed)).toEqual([["self", null, null, null], ["h2", "k59-partner", "Partner", "k59-partner@example.test"], ["h3", null, "Third", "k59-third@example.test"]]);
    expect(await who(open)).toEqual([["self", null, null, null], ["h2", null, null, null], ["h3", null, null, null]]);
    // And when the partner closes theirs, only their own place in it goes.
    await erase("k59-partner");
    expect(await who(confirmed)).toEqual([["self", null, null, null], ["h2", null, null, null], ["h3", null, "Third", "k59-third@example.test"]]);
    // The routes keep a named person by their address, with no account: that place goes too when they close theirs.
    await person("k59-third", true);
    await erase("k59-third");
    expect(await who(confirmed)).toEqual([["self", null, null, null], ["h2", null, null, null], ["h3", null, null, null]]);
  });

  it("an account that never confirmed its address takes its own offers, and leaves the ones somebody else made from that address", async () => {
    await person("k59-typed", false);
    const mine = await offerOf({ userId: "k59-typed", email: "k59-typed@example.test" }, "submitted");
    const theirs = await offerOf({ userId: null, email: "k59-typed@example.test" }, "submitted");
    const before = await saysWho(theirs);
    await erase("k59-typed");
    expect([await stateOf(mine), await saysWho(mine)]).toEqual(["withdrawn", []]);
    expect([await stateOf(theirs), await saysWho(theirs)]).toEqual(["submitted", before]);
  });

  it("an offer another account made stays theirs, though it carries an address the leaver now owns (K64)", async () => {
    await person("k59-first", true);
    await person("k59-second", true);
    const theirs = await offerOf({ userId: "k59-first", email: "k59-second@example.test" }, "accepted");
    await addInterest(pool, { campaignId, emailKey: "k59-second@example.test", userId: "k59-first", categoryId: null });
    const before = await saysWho(theirs);
    expect((await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-second"))!)).offers).toEqual([]);
    await erase("k59-second");
    expect([await stateOf(theirs), await saysWho(theirs)]).toEqual(["accepted", before]);
    expect(await q("SELECT `user_id` FROM `crowdpool_interest`")).toHaveLength(1);
  });

  it("a clearing that stops half way is finished by the next run", async () => {
    await person("k59-halted", true);
    const id = await offerOf({ userId: "k59-halted", email: "k59-halted@example.test" }, "submitted");
    await q("INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `user_id`, `name`, `email_key`, `sort`) VALUES (?, 'h2', NULL, 'Named', 'k59-named@example.test', 1)", [id]);
    const who = { userId: "k59-halted", emailKeys: ["k59-halted@example.test"] };
    // Each statement in turn is the one that fails; the run after it must still find everything.
    for (const stop of ["UPDATE `crowdpool_offer_holders` h", "UPDATE `crowdpool_offer_events`", "UPDATE `crowdpool_offer_parts`"]) {
      const halting = { query: (sql: string, params: unknown[]) => (sql.startsWith(stop) ? Promise.reject(new Error("the connection dropped")) : pool.query(sql, params)) }; // module-review-ok: a test's stand-in that fails one statement
      await expect(forgetCrowdpoolPerson(halting as unknown as mysql.Pool, who)).rejects.toThrow("dropped");
    }
    expect((await saysWho(id)).length).toBeGreaterThan(0);
    await forgetCrowdpoolPerson(pool, who);
    expect(await saysWho(id)).toEqual([]);
  });

  it("a busy campaign stops the withdrawal for now, and their private link and shown name end all the same", async () => {
    await person("k59-busy", true);
    const id = await offerOf({ userId: "k59-busy", email: "k59-busy@example.test" }, "accepted");
    await q("UPDATE `crowdpool_offers` SET `status_token_hash` = 'k59-link' WHERE `id` = ?", [id]);
    const who = { userId: "k59-busy", emailKeys: ["k59-busy@example.test"] };
    const open = async () => (await q("SELECT `state`, `show_name`, `display_name`, `status_token_hash` FROM `crowdpool_offers` WHERE `id` = ?", [id]))[0];
    const other = await pool.getConnection();
    try {
      await other.beginTransaction();
      await other.query("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [campaignId]); // module-review-ok: a steward's write, held open
      await expect(closeCrowdpoolOf(pool, who)).rejects.toThrow("busy");
      expect(await open()).toEqual({ state: "accepted", show_name: 0, display_name: null, status_token_hash: null });
    } finally {
      await other.rollback();
      other.release();
    }
    await closeCrowdpoolOf(pool, who);
    await closeCrowdpoolOf(pool, who);
    expect([await stateOf(id), await saysWho(id)]).toEqual(["withdrawn", []]);
    expect((await offerEvents(pool, id)).filter((e) => e.toState === "withdrawn")).toHaveLength(1);
  }, 30_000);

  it("an account closed before this step existed has its offers cleared at the next start, once", async () => {
    await person("k59-earlier", true);
    await erase("k59-earlier");
    const left = await offerOf({ userId: "k59-earlier", email: "k59-earlier@example.test" }, "submitted");
    // Both asked by the account, and no address is known any more: only the account finds them.
    await addInterest(pool, { campaignId, emailKey: "k59-then@example.test", userId: "k59-earlier", categoryId: null });
    await recordAcknowledgement(pool, { userId: "k59-earlier", emailKey: null, textVersion: "v1", campaignId }, new Date());
    const steps = (await erasureRecord(pool, "k59-earlier"))!.stepsDone;
    expect(steps).toContain("crowdpool-after-tombstone");
    await q("UPDATE `member_erasures` SET `steps_done` = ? WHERE `user_id` = 'k59-earlier'", [JSON.stringify(steps.filter((s) => s !== "crowdpool-after-tombstone"))]);
    expect(await backfillFinishedErasures(pool, deps(), () => undefined)).toMatchObject({ given: 1, steps: 1, stopped: 0 });
    expect([await stateOf(left), await saysWho(left)]).toEqual(["withdrawn", []]);
    expect([await q("SELECT `id` FROM `crowdpool_interest`"), await q("SELECT `id` FROM `crowdpool_acknowledgements`")]).toEqual([[], []]);
    expect(await backfillFinishedErasures(pool, deps(), () => undefined)).toMatchObject({ given: 0 });
  });

  it("an offer its person went on with after closing stays theirs at the first start, and the ones they left do not", async () => {
    await person("k59-back", true);
    await erase("k59-back");
    const me = { userId: "k59-back", email: "k59-back@example.test" };
    const [wentOn, confirmedSince, leftBehind, partnerOnly] = [await offerOf(me, "accepted"), await offerOf(me, "confirmed"), await offerOf(me, "submitted"), await offerOf(me, "submitted")];
    const steps = (await erasureRecord(pool, "k59-back"))!.stepsDone;
    // The closing finished on 10 December, on a release without this step. Everything they had done was before it.
    await q("UPDATE `member_erasures` SET `finished_at` = '2026-12-10 12:00:00', `steps_done` = ? WHERE `user_id` = 'k59-back'", [JSON.stringify(steps.filter((s) => s !== "crowdpool-after-tombstone"))]);
    const act = (offerId: string, actorRole: string, at: string) => appendOfferEvent(pool, { offerId, kind: "edited", actorRole }, new Date(at));
    for (const id of [wentOn, confirmedSince, leftBehind, partnerOnly]) await act(id, "the person", "2026-12-08T12:00:00.000Z");
    // Then the same person came back by their address. A steward's act, or a named person's, is no return.
    await act(wentOn, "the person", "2026-12-12T12:00:00.000Z");
    await act(confirmedSince, "the person", "2026-12-12T12:00:00.000Z");
    await act(leftBehind, "steward", "2026-12-12T12:00:00.000Z");
    await act(partnerOnly, "a named holder", "2026-12-12T12:00:00.000Z");
    expect(await backfillFinishedErasures(pool, deps(), () => undefined)).toMatchObject({ given: 1, stopped: 0 });
    for (const [id, state] of [[wentOn, "accepted"], [confirmedSince, "confirmed"]] as const) {
      const rec = (await offerById(pool, id))!;
      expect([rec.offer.state, rec.userId, rec.emailKey, rec.displayName, rec.holders[0].name, rec.holders[0].userId], state).toEqual([state, null, me.email, "Leaver L.", "Leaver", null]);
    }
    for (const id of [leftBehind, partnerOnly]) expect([await stateOf(id), await saysWho(id)]).toEqual(["withdrawn", []]);
    // Whoever proves the address now has them, with a new account or none.
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `email_verified_at`) VALUES ('k59-again', 'Back', 'k59-back@example.test', 'x', '2026-12-12 12:00:00')");
    expect((await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-again"))!)).offers.map((o) => o.id).sort()).toEqual([wentOn, confirmedSince].sort());
  });

  it("the download of a member's own data holds their offers, and an unproved address brings nothing somebody else made", async () => {
    await person("k59-reader", true);
    await person("k59-guess", false);
    const own = await offerOf({ userId: "k59-reader", email: "k59-reader@example.test" }, "submitted");
    const asVisitor = await offerOf({ userId: null, email: "k59-reader@example.test" }, "draft");
    await offerOf({ userId: null, email: "k59-guess@example.test" }, "submitted");
    await q("UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = 1000, `agreed_by` = 'k59-steward' WHERE `offer_id` = ?", [own]);
    await addInterest(pool, { campaignId, emailKey: "k59-reader@example.test", userId: "k59-reader", categoryId: null });
    const file = await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-reader"))!);
    expect(file.offers.map((o) => o.id).sort()).toEqual([own, asVisitor].sort());
    expect(file.offers.find((o) => o.id === own)!.parts[0]).toMatchObject({ unit: "Leaver's own seedlings", agreedValueMinor: 1000 });
    expect(file.askedToBeTold).toHaveLength(1);
    expect(JSON.stringify(file)).not.toContain("k59-steward");
    expect(await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-guess"))!)).toEqual({ offers: [], payments: [], askedToBeTold: [], acknowledged: [] });
  });

  it("the download carries the agreement they accepted and the payments recorded for them, and names no steward", async () => {
    await person("k59-paid", true);
    await person("k59-recorder", true);
    const text = await addAgreementVersion(pool, campaignId, "Co-founder agreement", "What we promise each other.", "k59-recorder");
    const yes = await offerOf({ userId: "k59-paid", email: "k59-paid@example.test" }, "confirmed");
    await q("UPDATE `crowdpool_offers` SET `agreement_text_id` = ?, `agreement_text_hash` = ? WHERE `id` = ?", [text.id, text.contentHash, yes]);
    const waiting = await offerOf({ userId: "k59-paid", email: "k59-paid@example.test" }, "submitted");
    const paid = await recordMoneyIn(pool, { kind: "contribution", form: "goods", userId: "k59-paid", amountMinor: 5_000, currency: "USD", channel: "other", receiptRef: "k59-receipt", earmark: `campaign:${campaignId}`, receivedOn: "2026-12-10", tokensPerUnit: 1, recordedBy: "k59-recorder" });
    expect(paid).toMatchObject({ ok: true });
    const file = await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-paid"))!);
    expect(file.offers.find((o) => o.id === yes)!.agreement).toEqual({ version: text.version, title: "Co-founder agreement", body: "What we promise each other.", acceptedAt: "2026-12-05T12:00:00.000Z" });
    expect(file.offers.find((o) => o.id === waiting)!.agreement).toBeNull();
    expect(file.payments).toEqual([expect.objectContaining({ form: "goods", amountMinor: 5_000, currency: "USD", receivedOn: "2026-12-10", status: "awaiting_holder_yes" })]);
    expect(JSON.stringify(file)).not.toContain("k59-recorder");
    expect((await crowdpoolForMember(pool, (await usersRepo(pool).byId("k59-recorder"))!)).payments).toEqual([]);
  });
});
