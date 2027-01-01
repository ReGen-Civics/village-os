/**
 * EVERY ADDRESS A MEMBER PROVED LEAVES WITH THEM, AND NO OTHER. An account may hold extra addresses, each proved by a code
 * mailed to it (0430). Closing the account takes what sits at all of them, and the download of a member's data reads all of
 * them (server/lib/provedAddresses.ts). What sits at an address they only asked about, at somebody else's, and at one the
 * database's own comparison cannot tell from theirs, stays.
 *
 * Runs against a scratch schema with every real migration applied. No TEST_DATABASE_URL and the suite skips (harness rule).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addressProofWords } from "../../shared/addressProofWords";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertDraft } from "../repos/applicationDrafts";
import { contactById, upsertContact } from "../repos/commsContacts";
import { exportCommsForMember } from "../repos/commsPeople";
import { upsertSuppression } from "../repos/commsSuppressions";
import { attachAddress, detachAddress, makeMainAddress } from "../repos/memberEmails";
import { leaveInterest } from "../repos/rites";
import { insertOpenProposal } from "../repos/openProposals";
import { requestInvite } from "../repos/portalVisitors";
import { setBio } from "../repos/visitorLooks";
import { usersRepo } from "../repos/users";
import { promoteWaitlist } from "./calendarCommunity";
import { crowdpoolForMember } from "./crowdpoolErasure";
import { anonymizeMember, resumeErasure, sweepStepNames, type ErasureDeps } from "./erasure";
import { clearMemberDrivers } from "./memberDrivers";
import { provedAddressesOf, sentFromAddressesOf } from "./provedAddresses";

const MAIN = "noel@example.test";
const SECOND = "noel@second.test";
/** Asked about, and the code never came back. */
const UNPROVED = "noel@asked.test";
const THIRD = "ash@example.test";
/** Two addresses the database's own comparison takes for the member's. */
const TWIN = "noël@example.test";
const TWIN_OF_SECOND = "noel@sécond.test";
const THEIRS = [MAIN, SECOND];
const OTHERS = [UNPROVED, THIRD, TWIN, TWIN_OF_SECOND];
const ALL = [...THEIRS, ...OTHERS];

describe.skipIf(!testDbConfigured())("every address a member proved, and no other", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let dir = "";
  let forms: any[] = [];

  const q = async (sql: string, params: unknown[] = []): Promise<any[]> => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: seeding and reading back the scratch schema this suite provisioned, which is the assertion

  const deps = (): ErasureDeps => {
    const real = usersRepo(pool);
    return {
      members: { byId: (id: string) => real.byId(id), update: (id: string, fn: any, opts?: any) => real.update(id, fn, opts) },
      submissionsRepo: { all: () => forms, replaceAll: async (rows: any) => void (forms = rows) },
      roleHoldersRepo: { remove: async () => undefined },
      withRoleHolderLock: (fn) => fn(),
      loadRoleHolders: () => [],
      uploadsDir: dir,
      proposalFileDir: dir,
    };
  };

  /** The tables that hold an address, and how to read the ones still there. */
  const LEFT: Record<string, string> = {
    proposals: "SELECT email AS a FROM open_role_proposals WHERE email IS NOT NULL",
    drafts: "SELECT email AS a FROM application_drafts",
    entries: "SELECT email AS a FROM portal_entries",
    views: "SELECT path AS a FROM portal_views",
    codes: "SELECT code_hash AS a FROM portal_codes",
    requests: "SELECT invite_note AS a FROM portal_visitors",
    looks: "SELECT bio AS a FROM portal_visitor_looks",
    contacts: "SELECT email AS a FROM comms_contacts",
    letters: "SELECT to_email AS a FROM comms_messages WHERE to_email LIKE '%@%'",
    relayed: "SELECT reply_to AS a FROM comms_messages WHERE reply_to IS NOT NULL",
    stops: "SELECT detail AS a FROM comms_suppressions",
    waitlist: "SELECT whatsapp AS a FROM role_waitlist",
    homes: "SELECT email AS a FROM housing_reservations WHERE email NOT LIKE '%anonymized.invalid'",
    orders: "SELECT payer_email AS a FROM product_purchases WHERE payer_email IS NOT NULL",
    told: "SELECT category_id AS a FROM crowdpool_interest",
    investor: "SELECT email_key AS a FROM investor_access",
    camp: "SELECT email AS a FROM camp_people",
    doors: "SELECT email AS a FROM rite_interest",
  };
  const left = async (): Promise<Record<string, string[]>> => {
    const out: Record<string, string[]> = { forms: forms.map((f) => f.data.email).filter((e) => ALL.includes(e)).sort() };
    for (const [name, sql] of Object.entries(LEFT)) out[name] = (await q(sql)).map((r) => String(r.a)).sort();
    return out;
  };
  const eachHolds = (addresses: string[]) => Object.fromEntries(["forms", ...Object.keys(LEFT)].map((k) => [k, [...addresses].sort()]));

  /** The suite's pool, refusing the first write to a proposal: the sweep stops after the tombstone, with the extra addresses gone. */
  function stoppingOnce(): mysql.Pool {
    let stopped = false;
    return new Proxy(pool, {
      get(target, prop) {
        if (prop === "query") {
          return (sql: any, params?: any) => {
            if (stopped || !/UPDATE open_role_proposals/.test(String(sql))) return (target.query as any)(sql, params);
            stopped = true;
            return Promise.reject(new Error("the sweep was stopped"));
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as mysql.Pool;
  }

  async function seed(): Promise<any> {
    const at = new Date();
    await usersRepo(pool).add({ id: "u-noel", name: "Noel Marsh", email: MAIN, emailVerifiedAt: at.toISOString(), passwordHash: "x", paths: [], prefs: { pendingEmail: { email: UNPROVED, digest: "d", expiresAt: Date.now() + 60_000, tries: 0 } } });
    expect(await attachAddress(pool, { userId: "u-noel", email: SECOND, verifiedAt: at })).toEqual({ ok: true });
    forms = [];
    for (const [i, a] of ALL.entries()) {
      const id = String(i);
      forms.push({ id: `s-${id}`, type: "work-with-us", status: "new", submittedAt: at.toISOString(), data: { email: a, words: `from ${a}` } });
      await insertOpenProposal(pool, { id: `op-${id}`, name: "Somebody", email: a, emailKey: a, targetSeasonId: null, body: { roles: [{ roleId: "r-1", note: "" }], why: `why ${a}`, aim: "" } as any, confirmHash: `h-${id}`, linkId: null, now: at });
      await q("UPDATE open_role_proposals SET status = 'confirmed', confirmed_at = NOW() WHERE id = ?", [`op-${id}`]);
      await insertDraft(pool, { id: `ad-0000000000000000000${id}`, tokenHash: `t-${id}`, roleId: "r-1", link: null, email: a, body: {}, files: [], step: 0, at });
      await q("INSERT INTO portal_entries (id, name, email, email_key, consent_words, human, verified_at) VALUES (?, 'Somebody', ?, ?, 'yes', 'code', NOW())", [`pe-${id}`, a, a]);
      await q("INSERT INTO portal_views (id, entry_id, path) VALUES (?, ?, ?)", [`pv-${id}`, `pe-${id}`, a]);
      await q("INSERT INTO portal_codes (id, entry_id, email_key, code_hash, expires_at) VALUES (?, ?, ?, ?, NOW())", [`pc-${id}`, `pe-${id}`, a, a]);
      await requestInvite(pool, a, a, at);
      await setBio(pool, a, a, at);
      const c = await upsertContact(pool, { id: `ct-${id}`, emailKey: a, email: a, name: null, userId: a === MAIN ? "u-noel" : null, source: "test", timezone: null });
      await q("INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, reply_to, status) VALUES (?, ?, ?, ?, ?, 'letters', 'letter', ?, ?, 'sent')", [`m-${id}`, `k-${id}`, c.id, a, a, `to ${a}`, a]);
      await upsertSuppression(pool, { emailKey: a, reason: "manual", detail: a, createdBy: null });
      await q("INSERT INTO role_waitlist (id, email_key, whatsapp, role_ids) VALUES (?, ?, ?, '[]')", [`w-${id}`, a, a]);
      await q("INSERT INTO housing_reservations (id, village_id, home_type, name, email) VALUES (?, 'local', 'cabin', 'Somebody', ?)", [`hr-${id}`, a]);
      await q("INSERT INTO product_purchases (id, product_id, payer_email, amount_minor, receipt_no) VALUES (?, 'p', ?, 100, ?)", [`pp-${id}`, a, i]);
      await q("INSERT INTO crowdpool_interest (id, campaign_id, email_key, category_id) VALUES (?, ?, ?, ?)", [`ci-${id}`, `cp-${id}`, a, a]);
      await q("INSERT INTO investor_access (access_key, email_key, granted_at) VALUES (?, ?, NOW())", [`visitor:${createHash("sha256").update(a).digest("hex")}`, a]);
      await leaveInterest(pool, { id: `ri-${id}`, doorId: "d-1", name: "Somebody", email: a, at });
      await q("INSERT INTO camp_people (id, camp_id, name, email, email_key) VALUES (?, 'c-1', 'Somebody', ?, ?)", [`cg-${id}`, a, a]);
    }
    expect(await left()).toEqual(eachHolds(ALL));
    return (await usersRepo(pool).byId("u-noel"))!;
  }

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "village-proved-addresses-"));
    clearMemberDrivers();
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    clearMemberDrivers();
  });
  beforeEach(async () => {
    for (const t of ["users", "member_emails", "member_erasures", "open_role_proposals", "application_drafts", "portal_entries", "portal_views", "portal_codes", "portal_visitors", "portal_visitor_looks", "comms_contacts", "comms_permissions", "comms_messages", "comms_suppressions", "role_waitlist", "housing_reservations", "product_purchases", "crowdpool_interest", "investor_access", "camp_people", "rite_interest"])
      await q(`DELETE FROM ${t}`);
  });

  it("closing the account takes what sits at each, and leaves everybody else's", async () => {
    await anonymizeMember(pool, await seed(), "u-steward", deps());
    expect(await left()).toEqual(eachHolds(OTHERS));
    expect(await q("SELECT email FROM member_emails")).toEqual([]);
    expect(await q("SELECT erased_identity FROM member_erasures")).toEqual([{ erased_identity: null }]);
  });

  it("a sweep that stopped after the extra addresses went still finds what sat there", async () => {
    const member = await seed();
    await expect(anonymizeMember(stoppingOnce(), member, null, deps())).rejects.toThrow("stopped");
    expect(await q("SELECT email FROM member_emails")).toEqual([]);
    expect((await left()).proposals).toEqual([...ALL].sort());
    expect(await resumeErasure(pool, "u-noel", deps())).toMatchObject({ finished: true });
    expect(await left()).toEqual(eachHolds(OTHERS));
  });

  it("an extra address somebody else has attached since is theirs when the sweep is taken up again", async () => {
    const member = await seed();
    await expect(anonymizeMember(stoppingOnce(), member, null, deps())).rejects.toThrow("stopped");
    await usersRepo(pool).add({ id: "u-next", name: "Next", email: "next@example.test", passwordHash: "x", paths: [] });
    await attachAddress(pool, { userId: "u-next", email: SECOND, verifiedAt: new Date() });
    await resumeErasure(pool, "u-noel", deps());
    expect((await left()).proposals).toEqual([...OTHERS, SECOND].sort());
  });

  it("the member's own download reads each, and nobody else's", async () => {
    const member = await seed();
    // A contact and letters that name the account, at an address that is not one of the account's.
    await q("UPDATE comms_contacts SET user_id = 'u-noel' WHERE email = ?", [TWIN]);
    await q("UPDATE comms_messages SET user_id = 'u-noel' WHERE to_email = ?", [TWIN]);
    await q("INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, status) VALUES ('m-mixed', 'k-mixed', 'ct-0', ?, ?, 'letters', 'letter', 'x', 'sent')", [TWIN, TWIN]);
    expect(await provedAddressesOf(pool, member)).toEqual(THEIRS);
    const file = JSON.stringify({
      comms: await exportCommsForMember(pool, member as any),
      crowdpool: await crowdpoolForMember(pool, member as any),
      sent: await sentFromAddressesOf(pool, member, forms),
    });
    for (const a of OTHERS) expect(file, a).not.toContain(a);
    const comms: any = await exportCommsForMember(pool, member as any);
    expect(comms.contacts.map((c: any) => c.email).sort()).toEqual([...THEIRS].sort());
    expect(comms.emails.map((c: any) => c.to_email).sort()).toEqual([...THEIRS].sort());
    expect(comms.suppressions.map((c: any) => c.email_key).sort()).toEqual([...THEIRS].sort());
    const sent: any = await sentFromAddressesOf(pool, member, forms);
    for (const part of ["forms", "applications", "savedApplications", "visits", "rolesAskedAbout"]) expect(sent[part], part).toHaveLength(2);
    expect((await crowdpoolForMember(pool, member as any)).askedToBeTold.map((r: any) => r.category_id).sort()).toEqual([...THEIRS].sort());

    // Closing the account lets go of what was never theirs, without taking it.
    await anonymizeMember(pool, member, null, deps());
    expect(await left()).toMatchObject({ contacts: [...OTHERS].sort(), letters: [...OTHERS, TWIN].sort() });
    expect(await q("SELECT id FROM comms_contacts WHERE user_id = 'u-noel'")).toEqual([]);
    expect(await q("SELECT id FROM comms_messages WHERE user_id = 'u-noel' AND to_email LIKE '%@%'")).toEqual([]);
  });

  it("the download waits for the main address to be confirmed, for an admitted member as well, and says so", async () => {
    await seed();
    await q("UPDATE users SET email_verified_at = NULL, membership_granted = 1 WHERE id = 'u-noel'");
    const member = (await usersRepo(pool).byId("u-noel"))!;
    const sent: any = await sentFromAddressesOf(pool, member as any, forms);
    expect(JSON.stringify(sent)).not.toContain(MAIN);
    for (const part of ["forms", "applications", "savedApplications", "visits"]) expect(sent[part], `${part}: the extra address, which was proved`).toHaveLength(1);
    expect(sent.addressNote).toBe(addressProofWords("en").exported);
    await q("UPDATE users SET email_verified_at = NOW() WHERE id = 'u-noel'");
    const full: any = await sentFromAddressesOf(pool, (await usersRepo(pool).byId("u-noel")) as any, forms);
    expect(full.visits).toHaveLength(2);
    expect(full.addressNote).toBeUndefined();
  });

  it("closing takes each address off the outside list before the entry that says it is there, and tries again when the list refuses", async () => {
    const member = await seed();
    await q("UPDATE portal_entries SET synced_at = NOW() WHERE email IN (?)", [[MAIN, THIRD]]);
    const asked: any[] = [];
    let up = false;
    const brevo = { apiKey: () => "k", listId: () => 7, post: async (_url: string, body: unknown) => { asked.push(body); if (!up) throw new Error("no answer"); return {}; }, get: async () => { throw new Error("no answer"); } };
    await expect(anonymizeMember(pool, member, null, { ...deps(), brevo })).rejects.toThrow("off the list");
    const kept = await left();
    expect(kept.entries, "the one still on the list, and other people's").toEqual([...OTHERS, MAIN].sort());
    expect({ ...kept, entries: [], views: [] }, "nothing else waits for the list").toEqual({ ...eachHolds(OTHERS), entries: [], views: [] });
    up = true;
    expect((await resumeErasure(pool, "u-noel", { ...deps(), brevo })).finished).toBe(true);
    expect(await left()).toEqual(eachHolds(OTHERS));
    expect(asked).toEqual([{ emails: [MAIN] }, { emails: [MAIN] }]);
  });

  it("closing finishes when they left the outside list themselves, though the list refuses to take them off again", async () => {
    const member = await seed();
    await q("UPDATE portal_entries SET synced_at = NOW() WHERE email = ?", [MAIN]);
    const brevo = { apiKey: () => "k", listId: () => 7, post: async () => { throw new Error("400"); }, get: async () => ({ listIds: [] }) };
    await anonymizeMember(pool, member, null, { ...deps(), brevo });
    expect(await left()).toEqual(eachHolds(OTHERS));
  });

  describe("an address the member replaced and removed", () => {
    const at = async (address: string) => (await q("SELECT id, to_email FROM comms_messages ORDER BY id")).filter((r) => r.to_email === address).map((r) => r.id);
    const file = async (): Promise<any> => exportCommsForMember(pool, (await usersRepo(pool).byId("u-noel")) as any);

    /** The contact and an email from before the account, one written to it, and then a new main address. */
    async function replaced(): Promise<string> {
      await seed();
      const { id } = (await q("SELECT id FROM comms_contacts WHERE email = ?", [MAIN]))[0];
      await q("INSERT INTO comms_messages (id, idempotency_key, contact_id, user_id, to_email, email_key, kind, origin, subject, body_text, status) VALUES ('m-account', 'k-account', ?, 'u-noel', ?, ?, 'events', 'test', 'x', 'words', 'sent')", [id, MAIN, MAIN]);
      expect((await makeMainAddress(pool, "u-noel", SECOND)).ok).toBe(true);
      expect(await detachAddress(pool, "u-noel", MAIN)).toBe(true);
      expect((await contactById(pool, id))!.userId).toBeNull();
      return id;
    }

    it("is in the download still, and goes when the account closes", async () => {
      await replaced();
      const mine = await file();
      expect(mine.contacts.map((c: any) => c.email).sort()).toEqual([MAIN, SECOND]);
      expect(mine.emails.map((e: any) => e.id).sort()).toEqual(["m-0", "m-1", "m-account"]);
      await anonymizeMember(pool, await usersRepo(pool).byId("u-noel"), null, deps());
      expect(await left()).toMatchObject({ contacts: [...OTHERS].sort(), letters: [...OTHERS].sort(), stops: [...OTHERS].sort() });
      expect(await q("SELECT id FROM comms_contacts WHERE user_id IS NOT NULL")).toEqual([]);
    });

    it("leaves an email from before the address was proved to whoever has the address next", async () => {
      await seed();
      const { id } = (await q("SELECT id FROM comms_contacts WHERE email = ?", [SECOND]))[0];
      const write = (m: string, on: string) => q("INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, status, created_at) VALUES (?, ?, ?, ?, ?, 'events', 'test', 'x', 'sent', ?)", [m, m, id, SECOND, SECOND, on]);
      await write("m-early", "2020-01-01 00:00:00");
      await write("m-since", "2037-01-01 00:00:00");
      expect(await detachAddress(pool, "u-noel", SECOND)).toBe(true);
      expect(await q("SELECT id, user_id FROM comms_messages WHERE id IN ('m-early', 'm-since') ORDER BY id")).toEqual([{ id: "m-early", user_id: null }, { id: "m-since", user_id: "u-noel" }]);

      await usersRepo(pool).add({ id: "u-next", name: "Next", email: SECOND, emailVerifiedAt: new Date().toISOString(), passwordHash: "x", paths: [] });
      await upsertContact(pool, { id: "ct-next", emailKey: SECOND, email: SECOND, name: "Next", userId: "u-next", source: "account", timezone: null });
      const next: any = await usersRepo(pool).byId("u-next");
      expect(((await exportCommsForMember(pool, next)) as any).emails.map((e: any) => e.id)).toContain("m-early");
      await anonymizeMember(pool, next, null, deps());
      // "m-1" was written as the address was proved, so it is that member's and stays, as "m-since" does.
      expect(await at(SECOND)).toEqual(["m-1", "m-since"]);
    });

    it("gives no seat to the guest key of somebody whose closing stopped half way", async () => {
      const id = await replaced();
      await q("INSERT INTO events (id, title, starts_at, status, capacity) VALUES ('ev-line', 'Seats', '2037-01-01 00:00:00', 'scheduled', 1)");
      for (const [n, key] of [["1", `guest:${id}`], ["2", "u-third"]]) await q("INSERT INTO event_waitlist (id, event_id, user_id, occurrence_key, created_at) VALUES (?, 'ev-line', ?, '', ?)", [`wl-${n}`, key, `2026-01-0${n} 00:00:00`]);
      await q("UPDATE users SET email = 'gone@anonymized.invalid' WHERE id = 'u-noel'");
      const conn = await pool.getConnection();
      const seated = await promoteWaitlist(conn, "ev-line", "").finally(() => conn.release());
      expect(seated.map((p) => p.userId)).toEqual(["u-third"]);
      for (const t of ["event_waitlist", "event_rsvps"]) await q(`DELETE FROM ${t} WHERE event_id = 'ev-line'`);
      await q("DELETE FROM events WHERE id = 'ev-line'");
    });

    it("used again by somebody with no account, is theirs from then on", async () => {
      const id = await replaced();
      await upsertContact(pool, { id: "ct-again", emailKey: MAIN, email: MAIN, name: "Somebody New", userId: null, source: "guest", timezone: null });
      await q("INSERT INTO comms_messages (id, idempotency_key, contact_id, to_email, email_key, kind, origin, subject, status) VALUES ('m-again', 'k-again', ?, ?, ?, 'events', 'test', 'x', 'sent')", [id, MAIN, MAIN]);
      const mine = await file();
      expect(mine.contacts.map((c: any) => c.email)).toEqual([SECOND]);
      expect(mine.emails.map((e: any) => e.id).sort()).toEqual(["m-0", "m-1", "m-account"]);
      await anonymizeMember(pool, await usersRepo(pool).byId("u-noel"), null, deps());
      expect(await at(MAIN)).toEqual(["m-again"]);
      expect(await q("SELECT email, name FROM comms_contacts WHERE id = ?", [id])).toEqual([{ email: MAIN, name: "Somebody New" }]);
    });
  });

  describe("an address that leaves one account and joins another", () => {
    const letter = (id: string, contactId: string, userId: string | null, at: string) =>
      q("INSERT INTO comms_messages (id, idempotency_key, contact_id, user_id, to_email, email_key, kind, origin, subject, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'events', 'test', ?, 'sent', ?)", [id, id, contactId, userId, SECOND, SECOND, `subject ${id}`, at]);
    const LETTERS = ["m-next", "m-noel", "m-noel-since"];
    const kept = async () => (await q("SELECT id FROM comms_messages WHERE id IN (?) AND to_email LIKE '%@%' ORDER BY id", [LETTERS])).map((r) => r.id);

    /** Noel proved the address and was written to there; then it was Next's. `m-noel-since` still names Noel. */
    async function moved(): Promise<{ noel: any; next: any }> {
      const noel = await seed();
      const contactId = (await q("SELECT id FROM comms_contacts WHERE email = ?", [SECOND]))[0].id;
      await q("UPDATE comms_contacts SET name = ? WHERE id = ?", [noel.name, contactId]);
      for (const [kind, state] of [["letters", "yes"], ["paths", "no"]]) await q("INSERT INTO comms_permissions (contact_id, kind, state, basis, source) VALUES (?, ?, ?, 'asked', 'test')", [contactId, kind, state]);
      await letter("m-noel", contactId, "u-noel", "2026-01-01 00:00:00");
      await usersRepo(pool).add({ id: "u-next", name: "Next", email: "next@example.test", emailVerifiedAt: new Date().toISOString(), passwordHash: "x", paths: [] });
      expect(await detachAddress(pool, "u-noel", SECOND)).toBe(true);
      expect(await q("SELECT user_id, name FROM comms_contacts WHERE id = ?", [contactId])).toEqual([{ user_id: "left:u-noel", name: null }]);
      expect(await q("SELECT kind, state FROM comms_permissions WHERE contact_id = ?", [contactId])).toEqual([{ kind: "paths", state: "no" }]);
      expect(await attachAddress(pool, { userId: "u-next", email: SECOND, verifiedAt: new Date() })).toEqual({ ok: true });
      expect(await q("SELECT user_id FROM comms_contacts WHERE id = ?", [contactId])).toEqual([{ user_id: "u-next" }]);
      // Were the contact and an email to name the first account still, they would be the second one's all the same.
      await q("UPDATE comms_contacts SET user_id = 'u-noel' WHERE id = ?", [contactId]);
      await letter("m-next", contactId, "u-next", "2037-01-01 00:00:00");
      await letter("m-noel-since", contactId, "u-noel", "2037-01-01 00:00:00");
      return { noel, next: await usersRepo(pool).byId("u-next") };
    }
    const emailsOf = async (m: any): Promise<string[]> => ((await exportCommsForMember(pool, m)) as any).emails.map((e: any) => e.id).filter((id: string) => LETTERS.includes(id));

    it("is the second one's: each download reads its own account's emails, and closing the first takes nothing of the second's", async () => {
      const { noel, next } = await moved();
      const first: any = await exportCommsForMember(pool, noel);
      expect(first.contacts.map((c: any) => c.email)).toEqual([MAIN]);
      expect(await emailsOf(noel)).toEqual(["m-noel"]);
      expect(await emailsOf(next)).toEqual(["m-next"]);
      expect(((await exportCommsForMember(pool, next as any)) as any).contacts.map((c: any) => c.email)).toEqual([SECOND]);

      await anonymizeMember(pool, noel, null, deps());
      expect(await kept()).toEqual(["m-next", "m-noel-since"]);
      expect(await left()).toMatchObject({ contacts: [...OTHERS, SECOND].sort(), stops: [...OTHERS, SECOND].sort() });
      expect(await emailsOf(next)).toEqual(["m-next", "m-noel-since"]);
    });

    it("and closing the second leaves the first one's emails", async () => {
      const { next } = await moved();
      await anonymizeMember(pool, next, null, deps());
      expect(await kept()).toEqual(["m-noel", "m-noel-since"]);
    });
  });

  it("an address is read and closed by the account that holds it as it is written", async () => {
    await seed();
    await usersRepo(pool).add({ id: "u-space", name: "Bo", email: `${MAIN} `, passwordHash: "x", paths: [], membershipGranted: true } as any);
    const spaced = (await usersRepo(pool).byId("u-space"))!;
    expect(await provedAddressesOf(pool, spaced)).toEqual([]);
    expect(JSON.stringify([await exportCommsForMember(pool, spaced as any), await sentFromAddressesOf(pool, spaced, forms), await crowdpoolForMember(pool, spaced as any)])).not.toContain(MAIN);
    await anonymizeMember(pool, spaced, null, deps());
    expect(await left()).toEqual(eachHolds(ALL));
    // The holder's own closing still covers it, taken up again as well.
    await usersRepo(pool).add({ id: "u-space-2", name: "Bo", email: `${MAIN} `, passwordHash: "x", paths: [], membershipGranted: true } as any);
    await expect(anonymizeMember(stoppingOnce(), await usersRepo(pool).byId("u-noel"), null, deps())).rejects.toThrow("stopped");
    await resumeErasure(pool, "u-noel", deps());
    expect(await left()).toEqual(eachHolds(OTHERS));
  });

  it("the visitor's rows are a step after the tombstone", () => {
    const steps = sweepStepNames();
    expect(steps.indexOf("visitor-rows-after-tombstone")).toBeGreaterThan(steps.indexOf("tombstone"));
  });
});
