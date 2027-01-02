/**
 * An address is compared exactly, in every table that keeps one (./exactAddress.ts). Each case holds two people whose
 * addresses the database's own comparison cannot tell apart, and asserts each finds, changes and removes only their own.
 *
 * The rows run against a scratch schema with every real migration applied. No TEST_DATABASE_URL and they skip (harness rule).
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addressProblem, emailKeyOf } from "../../shared/comms/address";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { ownsItsAddress } from "../lib/applicantAccount";
import { memberOf } from "../lib/comms/permissions";
import { contactByEmailKey, contactById, upsertContact } from "./commsContacts";
import { contactsByEmailKeys, contactsByUserIds, markRecipient, recipientsOf, replaceRecipients } from "./commsLetters";
import { applicantLetterInLastDay, insertMessage } from "./commsMessages";
import { housingReserved } from "./commsPathFacts";
import { peopleForCsv, searchPeople } from "./commsPeople";
import { deleteSuppression, suppressionByKey, suppressionRows, upsertSuppression } from "./commsSuppressions";
import { acknowledgementOf, addInterest, interestToTell, recordAcknowledgement } from "./crowdpool";
import { addressOfKey, onePerAddress, onlyMeets, spareKeyOf } from "./exactAddress";
import { scrubReservationsOf, secondAddressesOf } from "./housing";
import { attachAddress, accountInTheWay, extrasFor, makeMainAddress, ownerOfAddress } from "./memberEmails";
import { hasAccountAt } from "./portalEntries";
import { deleteVisitorAt, requestInvite, visitorAt } from "./portalVisitors";
import { forgetPayerEmailOf } from "./productPurchases";
import { forgetWaitlistOf } from "./roleWaitlist";
import { heldByAnotherAccount, usersRepo } from "./users";
import { deleteLookAt, lookAt, setBio } from "./visitorLooks";

const PLAIN = "zoe@example.test";
const ACCENTED = "zoë@example.test";
const DOMAIN = "zoe@éxample.test";

describe("the key an address is filed under", () => {
  it("reads back to the address, in plain characters, and is no address itself", () => {
    for (const a of [PLAIN, ACCENTED, DOMAIN, "ｚoe@example.test", "zoe\u0308@example.test", "50%off@example.test", "李@example.test"]) {
      const spare = spareKeyOf(a);
      expect(spare).toMatch(/^@[ -~]+$/);
      expect(addressOfKey(spare)).toBe(emailKeyOf(a));
      expect(addressOfKey(a)).toBe(emailKeyOf(a));
    }
  });

  it("fits the column whatever the address, and the row then says whose it is", () => {
    const long = `${"é".repeat(170)}@example.test`;
    expect(spareKeyOf(long).length).toBeLessThanOrEqual(191);
    expect(addressOfKey(spareKeyOf(long), long)).toBe(long);
    expect(spareKeyOf(long)).not.toBe(spareKeyOf(`${"è".repeat(170)}@example.test`));
  });

  it("tells two addresses that meet from one address in two cases, and from two that do not meet", () => {
    for (const a of [ACCENTED, DOMAIN, "ｚoe@example.test"]) expect(onlyMeets(a, PLAIN)).toBe(true);
    expect(onlyMeets("Zoe@Example.test", PLAIN)).toBe(false);
    expect(onlyMeets("zo@example.test", PLAIN)).toBe(false);
    expect(onlyMeets(null, PLAIN)).toBe(false);
  });
});

describe("an address that can be written to", () => {
  it("keeps a key of its own: a letter that only lowercasing makes plain is refused, and accented ones are not", () => {
    const kelvin = "\u212Aate@example.test";
    expect(emailKeyOf(kelvin)).toBe("kate@example.test");
    expect(addressProblem(kelvin)).not.toBeNull();
    for (const a of ["Kate@example.test", ACCENTED, DOMAIN, "\u0130da@example.test", "李@example.test"]) expect(addressProblem(a), a).toBeNull();
  });
});

describe("one row for each address", () => {
  const lost = () => Object.assign(new Error("Deadlock found"), { code: "ER_LOCK_DEADLOCK" });

  it("is written again after a lost race for a lock, and once", async () => {
    const rows: string[] = [];
    let races = 3;
    const got = await onePerAddress(PLAIN, async () => rows[0] ?? null, async (key) => {
      if (races-- > 0) throw lost();
      rows.push(key);
    });
    expect(got).toEqual({ row: PLAIN, made: true });
    expect(rows).toEqual([PLAIN]);
  });

  it("gives up after a few, and at once on anything else", async () => {
    let tries = 0;
    await expect(onePerAddress(PLAIN, async () => null, async () => { tries += 1; throw lost(); })).rejects.toThrow("Deadlock");
    expect(tries).toBe(6);
    await expect(onePerAddress(PLAIN, async () => null, async () => { tries += 1; throw new Error("gone"); })).rejects.toThrow("gone");
    expect(tries).toBe(7);
  });
});

describe.skipIf(!testDbConfigured())("an address is compared exactly", () => {
  let db: TestDb;
  let pool: Pool;
  let n = 0;

  const q = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: seeding and reading back the scratch schema this suite provisioned
  const contact = (email: string, over: Partial<Parameters<typeof upsertContact>[1]> = {}) =>
    upsertContact(pool, { id: `ct-${++n}`, emailKey: email, email, name: null, userId: null, source: "test", timezone: null, ...over });
  const account = (id: string, email: string) => usersRepo(pool).add({ id, name: "Test Person", email, passwordHash: "x", paths: [] });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
  });
  beforeEach(async () => {
    for (const t of ["users", "member_emails", "comms_contacts", "comms_suppressions", "comms_messages", "comms_letter_recipients", "portal_visitors", "portal_visitor_looks", "role_waitlist", "housing_reservations", "product_purchases", "crowdpool_interest", "crowdpool_acknowledgements"])
      await q(`DELETE FROM ${t}`);
  });

  it("the premise: the index compares letters without their accents", async () => {
    await contact(PLAIN);
    expect(await q("SELECT COUNT(*) AS n FROM comms_contacts WHERE email_key = ?", [ACCENTED])).toEqual([{ n: 1 }]);
  });

  it.each([[PLAIN, ACCENTED], [ACCENTED, PLAIN], [PLAIN, DOMAIN]])("each has a contact of their own, whoever comes first: %s, then %s", async (first, second) => {
    const a = await contact(first, { name: "First" });
    const b = await contact(second, { name: "Second", userId: "u-second" });
    expect([a.created, b.created]).toEqual([true, true]);
    expect(a.id).not.toBe(b.id);
    expect(await contactByEmailKey(pool, first)).toMatchObject({ id: a.id, emailKey: first, email: first, name: "First", userId: null });
    expect(await contactByEmailKey(pool, second)).toMatchObject({ id: b.id, emailKey: second, email: second, name: "Second", userId: "u-second" });
    // Met again, each fills their own.
    expect(await contact(second, { timezone: "Europe/Lisbon" })).toEqual({ id: b.id, created: false });
    expect(await contact(first)).toEqual({ id: a.id, created: false });
    expect((await contactById(pool, a.id))!.timezone).toBeNull();
    expect((await contactsByEmailKeys(pool, [second])).map((c) => c.id)).toEqual([b.id]);
  });

  it("many first meetings at once leave one contact for each address", async () => {
    const met = await Promise.all([PLAIN, ACCENTED, DOMAIN, PLAIN, ACCENTED, DOMAIN].map((e) => contact(e)));
    expect(new Set(met.map((m) => m.id)).size).toBe(3);
    expect(met.map((m) => m.id).slice(0, 3)).toEqual(met.map((m) => m.id).slice(3));
    expect(met.filter((m) => m.created)).toHaveLength(3);
  });

  it("a contact is an account's when its address is one of the account's", async () => {
    await account("u-accent", ACCENTED);
    await q("INSERT INTO comms_contacts (id, email_key, email, user_id, first_source) VALUES ('ct-old', ?, ?, 'u-accent', 'test')", [PLAIN, PLAIN]);
    const c = (await contactByEmailKey(pool, PLAIN))!;
    expect(c).toMatchObject({ id: "ct-old", userId: null });
    expect(await memberOf({ getPool: () => pool, members: usersRepo(pool) } as any, c)).toBeNull();
    expect(await contactsByUserIds(pool, ["u-accent"])).toEqual([]);
    expect(await q("SELECT user_id FROM comms_contacts WHERE id = 'ct-old'")).toEqual([{ user_id: "u-accent" }]);
    // At an extra address of the account's it is the account's, and at one that only meets the extra one it is not.
    await attachAddress(pool, { userId: "u-accent", email: "zoe@second.test", verifiedAt: new Date() });
    await q("INSERT INTO comms_contacts (id, email_key, email, user_id, first_source) VALUES ('ct-near', ?, ?, 'u-accent', 'test')", ["zoe@sécond.test", "zoe@sécond.test"]);
    expect((await contactById(pool, "ct-near"))!.userId).toBeNull();
    expect(await contactsByUserIds(pool, ["u-accent"])).toEqual([]);
    await contact("zoe@second.test", { userId: "u-accent" });
    expect((await contactsByUserIds(pool, ["u-accent"])).map((x) => x.email)).toEqual(["zoe@second.test"]);
    await q("DELETE FROM comms_contacts WHERE email LIKE '%cond.test'");
    // An account that proves an address takes its contact, and no name or yes of another account's with it.
    await account("u-other", "other@example.test");
    await q("INSERT INTO comms_contacts (id, email_key, email, name, user_id, first_source) VALUES ('ct-moves', ?, ?, 'Other', 'u-other', 'test')", ["porch@second.test", "porch@second.test"]);
    for (const [kind, state] of [["letters", "yes"], ["paths", "no"]]) await q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source) VALUES ('ct-moves', ?, ?, 'asked', 'test')", [kind, state]);
    await attachAddress(pool, { userId: "u-accent", email: "porch@second.test", verifiedAt: new Date() });
    expect(await contactById(pool, "ct-moves")).toMatchObject({ userId: "u-accent", name: null });
    expect(await q("SELECT kind FROM comms_permissions WHERE contact_id = 'ct-moves'")).toEqual([{ kind: "paths" }]);
    await q("DELETE FROM comms_contacts WHERE id = 'ct-moves'");
    // Each account has the contact at its own address.
    await contact(ACCENTED, { userId: "u-accent" });
    expect(await contactsByUserIds(pool, ["u-accent"])).toMatchObject([{ email: ACCENTED }]);
    await contact(PLAIN, { userId: "u-plain" });
    expect((await contactByEmailKey(pool, PLAIN))!.userId).toBe("u-plain");
  });

  it("a stop is one address's, and so is lifting it", async () => {
    await upsertSuppression(pool, { emailKey: PLAIN, reason: "complained", detail: null, createdBy: null });
    expect(await suppressionByKey(pool, ACCENTED)).toBeNull();
    await upsertSuppression(pool, { emailKey: ACCENTED, reason: "unsubscribed_all", detail: "their word", createdBy: null });
    await upsertSuppression(pool, { emailKey: ACCENTED, reason: "manual", detail: "weaker", createdBy: null });
    expect(await suppressionByKey(pool, ACCENTED)).toMatchObject({ emailKey: ACCENTED, reason: "unsubscribed_all", detail: "their word" });
    expect((await suppressionRows(pool, { search: "zoë", limit: 10, offset: 0 })).rows.map((r) => r.emailKey)).toContain(ACCENTED);
    await contact(PLAIN);
    await contact(ACCENTED);
    const listed = Object.fromEntries((await searchPeople(pool, { q: "example.test", limit: 10, offset: 0 })).rows.map((r) => [r.email, r.suppression]));
    expect(listed).toEqual({ [PLAIN]: "complained", [ACCENTED]: "unsubscribed_all" });
    expect(await deleteSuppression(pool, ACCENTED)).toBe(true);
    expect(await deleteSuppression(pool, ACCENTED)).toBe(false);
    expect((await suppressionByKey(pool, PLAIN))!.reason).toBe("complained");
    expect(Object.fromEntries((await peopleForCsv(pool)).map((r) => [r.email, r.suppression]))).toEqual({ [PLAIN]: "complained", [ACCENTED]: null });
  });

  it("one letter reaches both, once each", async () => {
    await replaceRecipients(pool, "l-1", [PLAIN, ACCENTED, DOMAIN].map((emailKey, i) => ({ emailKey, contactId: `c-${i}` })));
    expect((await recipientsOf(pool, "l-1")).map((r) => r.emailKey).sort()).toEqual([PLAIN, ACCENTED, DOMAIN].sort());
    expect(await markRecipient(pool, "l-1", ACCENTED, { status: "posted" })).toBe(true);
    expect((await recipientsOf(pool, "l-1", "pending")).map((r) => r.emailKey).sort()).toEqual([PLAIN, DOMAIN].sort());

    const row = (id: string, emailKey: string) => ({
      id, idempotencyKey: `letter:l-1:${emailKey}`, contactId: null, userId: null, toEmail: emailKey, emailKey, kind: "letters", origin: "role.letter", subject: "Hello", templateKey: null, templateVersion: null, journeyKey: null, stepKey: null,
      enrollmentId: null, letterId: "l-1", bodyHtml: null, bodyText: null, attachments: null, replyTo: null, status: "sent", skipReason: null, lastError: null, sendAfter: null, expiresAt: null,
    }) as any;
    expect(await insertMessage(pool, row("m-1", PLAIN))).toEqual({ inserted: true, id: "m-1" });
    expect(await applicantLetterInLastDay(pool, ACCENTED)).toBe(false);
    expect(await insertMessage(pool, row("m-2", ACCENTED))).toEqual({ inserted: true, id: "m-2" });
    expect(await insertMessage(pool, row("m-3", ACCENTED))).toEqual({ inserted: false, existingId: "m-2" });
    expect(await insertMessage(pool, row("m-4", PLAIN))).toEqual({ inserted: false, existingId: "m-1" });
  });

  it("an account is found by its own address and by no other, and sign-up is still told the place is taken", async () => {
    const members = usersRepo(pool);
    await account("u-plain", PLAIN);
    expect((await members.byEmail("ZOE@Example.test"))!.id).toBe("u-plain");
    expect(await members.byEmail(ACCENTED)).toBeNull();
    expect(await members.existsByEmail(ACCENTED)).toBe(true);
    expect(await hasAccountAt(pool, ACCENTED)).toBe(false);
    await account("u-two", "two@example.test");
    await attachAddress(pool, { userId: "u-two", email: "two@éxtra.test", verifiedAt: new Date() });
    expect((await members.byEmail("two@éxtra.test"))!.id).toBe("u-two");
    expect(await members.byEmail("two@extra.test")).toBeNull();
    expect(await ownerOfAddress(pool, "two@extra.test")).toBeNull();
    expect(await accountInTheWay(pool, "two@extra.test")).toBe("u-two");
    expect(await hasAccountAt(pool, "two@éxtra.test")).toBe(true);
    expect((await heldByAnotherAccount(pool, "u-plain", { emailKey: "two@éxtra.test", handle: null })).email).toBe(true);
    expect((await heldByAnotherAccount(pool, "u-two", { emailKey: ACCENTED, handle: null })).email).toBe(false);
  });

  it("an accent typed as a mark of its own is the same address, however the row spells it", async () => {
    const [one, mark] = ["jos\u00e9@example.test", "jose\u0301@example.test"];
    const members = usersRepo(pool);
    await account("u-one", one);
    expect((await members.byEmail(mark))!.id).toBe("u-one");
    await q("UPDATE users SET email = ? WHERE id = 'u-one'", [mark]);
    expect([(await members.byEmail(one))!.id, (await members.byEmail(mark))!.id]).toEqual(["u-one", "u-one"]);
    await q("INSERT INTO comms_contacts (id, email_key, email, user_id, first_source) VALUES ('ct-mark', ?, ?, 'u-one', 'test')", [mark, mark]);
    expect(await contact(emailKeyOf(mark))).toEqual({ id: "ct-mark", created: false });
    expect(await contactById(pool, "ct-mark")).toMatchObject({ emailKey: one, userId: "u-one" });
    await q("INSERT INTO comms_suppressions (email_key, reason) VALUES (?, 'manual')", [mark]);
    expect((await suppressionByKey(pool, one))!.emailKey).toBe(one);
    expect(onlyMeets(one, mark)).toBe(false);
  });

  it("an extra address is made the main one however its row spells it", async () => {
    await account("u-one", PLAIN);
    await q("UPDATE users SET email_verified_at = NOW(), email_delivery = 'other' WHERE id = 'u-one'");
    await q("INSERT INTO member_emails (email, user_id, verified_at, gets_mail) VALUES (?, 'u-one', NOW(), 1)", ["jose\u0301@example.test"]);
    expect((await extrasFor(pool, "u-one")).map((x) => x.email)).toEqual(["jos\u00e9@example.test"]);
    expect(await makeMainAddress(pool, "u-one", "jose\u0301@example.test")).toEqual({ ok: true, oldMain: PLAIN });
    expect(await q("SELECT email_delivery FROM users WHERE id = 'u-one'")).toEqual([{ email_delivery: "main" }]);
  });

  it("an address with a space around it is the same address, and has one holder", async () => {
    const members = usersRepo(pool);
    await usersRepo(pool).add({ id: "u-space", name: "Test Person", email: `${PLAIN} `, emailVerifiedAt: "2026-01-01T00:00:00.000Z", passwordHash: "x", paths: [] } as any);
    const spaced = await members.byId("u-space");
    expect(await ownsItsAddress(spaced, pool)).toBe(true);
    await account("u-plain", PLAIN);
    expect(await ownsItsAddress(spaced, pool)).toBe(false);
    expect((await members.byEmail(PLAIN))!.id).toBe("u-plain");
    expect((await members.byEmail(`${PLAIN} `))!.id).toBe("u-space");
    expect((await heldByAnotherAccount(pool, "u-plain", { emailKey: PLAIN, handle: null })).email).toBe(false);
    expect((await heldByAnotherAccount(pool, "u-space", { emailKey: PLAIN, handle: null })).email).toBe(true);
  });

  it("an admin's search in plain letters finds each of them", async () => {
    const long = `${"и".repeat(60)}@book.test`;
    for (const a of ["zoe@book.test", "zoë@book.test", long, `${"и".repeat(59)}й@book.test`]) await contact(a);
    const found = async (s: string) => (await searchPeople(pool, { q: s, limit: 10, offset: 0 })).rows.map((r) => r.email).sort();
    expect(await found("zoe")).toEqual(["zoe@book.test", "zoë@book.test"]);
    expect(await found("ииии")).toHaveLength(2);
    expect(await found("book.test")).toHaveLength(4);
    for (const emailKey of ["zoe@book.test", "zoë@book.test"]) await upsertSuppression(pool, { emailKey, reason: "manual", detail: null, createdBy: null });
    const stopped = async (search: string) => (await suppressionRows(pool, { search, limit: 10, offset: 0 })).rows.map((r) => r.emailKey).sort();
    expect(await stopped("zoe")).toEqual(["zoe@book.test", "zoë@book.test"]);
    expect(await stopped("100%")).toEqual([]);
  });

  it("a visitor's request and look are their own", async () => {
    const at = new Date();
    await requestInvite(pool, PLAIN, "mine", at);
    await requestInvite(pool, ACCENTED, "and mine", at);
    await requestInvite(pool, ACCENTED, "asked again", at);
    expect(await visitorAt(pool, PLAIN)).toMatchObject({ emailKey: PLAIN, inviteNote: "mine" });
    expect(await visitorAt(pool, ACCENTED)).toMatchObject({ emailKey: ACCENTED, inviteNote: "asked again" });
    await deleteVisitorAt(pool, ACCENTED);
    expect(await visitorAt(pool, PLAIN)).not.toBeNull();
    await setBio(pool, PLAIN, "I keep wells.", at);
    await setBio(pool, ACCENTED, "I keep bees.", at);
    expect([(await lookAt(pool, PLAIN))!.bio, (await lookAt(pool, ACCENTED))!.bio]).toEqual(["I keep wells.", "I keep bees."]);
    await deleteLookAt(pool, ACCENTED);
    expect((await lookAt(pool, PLAIN))!.bio).toBe("I keep wells.");
  });

  it("the crowdpool asks each of them, and keeps what each accepted apart", async () => {
    const ask = (emailKey: string) => addInterest(pool, { campaignId: "cp-1", emailKey, userId: null, categoryId: null });
    expect([await ask(PLAIN), await ask(ACCENTED), await ask(ACCENTED), await ask(PLAIN)]).toEqual([true, true, false, false]);
    expect((await interestToTell(pool, "cp-1")).map((r) => r.emailKey).sort()).toEqual([PLAIN, ACCENTED].sort());
    const press = (emailKey: string) => recordAcknowledgement(pool, { userId: null, emailKey, textVersion: "v1", campaignId: null });
    expect(await press(PLAIN)).toBe(true);
    expect(await acknowledgementOf(pool, { userId: null, emailKey: ACCENTED }, "v1")).toBeNull();
    expect([await press(ACCENTED), await press(ACCENTED)]).toEqual([true, false]);
    expect(await acknowledgementOf(pool, { userId: null, emailKey: ACCENTED }, "v1")).not.toBeNull();
  });

  it("what is removed by an address is that address's", async () => {
    for (const [i, e] of [PLAIN, ACCENTED].entries()) {
      await q("INSERT INTO role_waitlist (id, email_key, role_ids) VALUES (?, ?, '[]')", [`w-${i}`, e]);
      await q("INSERT INTO housing_reservations (id, village_id, home_type, name, email, status) VALUES (?, 'local', 'cabin', 'Test Person', ?, 'reserved')", [`h-${i}`, e]);
      await q("INSERT INTO product_purchases (id, product_id, payer_email, amount_minor, receipt_no) VALUES (?, 'p', ?, 100, ?)", [`p-${i}`, e, i]);
    }
    expect(await housingReserved(pool, { emailKey: DOMAIN, userId: null })).toBe(false);
    expect(await housingReserved(pool, { emailKey: ACCENTED, userId: null })).toBe(true);
    await forgetWaitlistOf(pool, { emailKeys: [ACCENTED] });
    await forgetPayerEmailOf(pool, { userId: "u-none", emailKey: ACCENTED });
    await scrubReservationsOf(pool, { userId: "u-none", emailKey: ACCENTED, name: "Gone", address: "gone@anonymized.invalid" });
    expect(await q("SELECT id FROM role_waitlist")).toEqual([{ id: "w-0" }]);
    expect(await q("SELECT id, payer_email FROM product_purchases ORDER BY id")).toEqual([{ id: "p-0", payer_email: PLAIN }, { id: "p-1", payer_email: null }]);
    expect(await q("SELECT id, email FROM housing_reservations ORDER BY id")).toEqual([{ id: "h-0", email: PLAIN }, { id: "h-1", email: "gone@anonymized.invalid" }]);
  });

  it("an address typed on a housing request is another member's when it is one they attached", async () => {
    await account("u-two", "two@example.test");
    await attachAddress(pool, { userId: "u-two", email: "porch@example.test", verifiedAt: new Date() });
    for (const [i, e] of ["porch@example.test", ACCENTED].entries())
      await q("INSERT INTO housing_reservations (id, village_id, home_type, name, email, status, user_id) VALUES (?, 'local', 'cabin', 'Test Person', ?, 'new', 'u-typed')", [`h-${i}`, e]);
    await account("u-plain", PLAIN);
    expect(await secondAddressesOf(pool, "u-typed")).toEqual([ACCENTED]);
  });
});
