/**
 * WHAT ELSE GOES WITH A VISITOR'S ADDRESS, ON A REAL SCHEMA (server/lib/forgetVisitorAddress.ts).
 * One test per leftover: saved drafts with their files, the look with its photo, the investor key, the address book; and the rule that an
 * account at the address keeps its own comms records. Every name and address is fake.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertDraft } from "../repos/applicationDrafts";
import { grantAccess, hasAccess } from "../repos/investorAccess";
import { ensureContact } from "./comms/contacts";
import { forgetVisitorAddress } from "./forgetVisitorAddress";
import { leaveInterest } from "../repos/rites";
import { setBio, setPhoto } from "../repos/visitorLooks";

const configured = testDbConfigured();

describe.skipIf(!configured)("forgetting what a visitor's address left", () => {
  let db: TestDb;
  let pool: Pool;
  let fileDir = "";

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    fileDir = fs.mkdtempSync(path.join(os.tmpdir(), "forget-visitor-"));
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
    if (fileDir) fs.rmSync(fileDir, { recursive: true, force: true });
  });

  const read = async (sql: string, args: unknown[] = []) => (await pool.query<any[]>(sql, args))[0]; // module-review-ok: a test reading back its own scratch schema
  const draft = async (id: string, email: string) => {
    await insertDraft(pool, { id, tokenHash: `hash-${id}`, roleId: "r-gate", link: null, email, body: { name: "Fern" }, files: [], step: 1, at: new Date() });
    const dir = path.join(fileDir, "drafts", id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "f1.pdf"), "%PDF-1.4 test");
    return dir;
  };

  it("deletes every saved draft at the address, whatever its case, with its files, and leaves another address's", async () => {
    const mine = await draft("ad-f0000000000000000001", "Fern@Example.org ");
    const mine2 = await draft("ad-f0000000000000000002", "fern@example.org");
    const theirs = await draft("ad-a0000000000000000001", "other@example.org");
    const out = await forgetVisitorAddress(pool, "FERN@example.org", { fileDir });
    expect(out.drafts).toBe(2);
    expect((await read("SELECT id FROM application_drafts ORDER BY id")).map((r: any) => r.id)).toEqual(["ad-a0000000000000000001"]);
    expect(fs.existsSync(mine)).toBe(false);
    expect(fs.existsSync(mine2)).toBe(false);
    expect(fs.existsSync(theirs)).toBe(true);
  });

  it("takes the name left at a door, and leaves another address's", async () => {
    for (const [id, email] of [["ri-1", "Fern@example.org"], ["ri-2", "férn@example.org"]]) await leaveInterest(pool, { id, doorId: "d-1", name: "Fern", email, at: new Date() });
    await forgetVisitorAddress(pool, "fern@example.org", { fileDir });
    expect(await read("SELECT id FROM rite_interest")).toEqual([{ id: "ri-2" }]);
  });

  it("closes the visitor's key to the investor page", async () => {
    await grantAccess(pool, { kind: "visitor", emailKey: "iris@example.org" }, null, null, new Date());
    await grantAccess(pool, { kind: "visitor", emailKey: "ivy@example.org" }, null, null, new Date());
    const out = await forgetVisitorAddress(pool, "Iris@example.org");
    expect(out.investorKey).toBe(true);
    expect(await hasAccess(pool, [{ kind: "visitor", emailKey: "iris@example.org" }])).toBe(false);
    expect(await hasAccess(pool, [{ kind: "visitor", emailKey: "ivy@example.org" }])).toBe(true);
  });

  it("takes the address out of the address book, with its permissions, when no account is at it", async () => {
    const made = await ensureContact({ getPool: () => pool }, { email: "wren@example.org", name: "Wren", source: "portal" });
    expect(made).not.toBeNull();
    await pool.query("INSERT INTO comms_permissions (contact_id, kind, state, basis, source) VALUES (?, 'news', 'granted', 'consent', 'portal')", [made!.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await ensureContact({ getPool: () => pool }, { email: "robin@example.org", name: "Robin", source: "portal" });
    const out = await forgetVisitorAddress(pool, "wren@example.org");
    expect(out.comms).not.toBeNull();
    expect(await read("SELECT id FROM comms_contacts WHERE email_key = 'wren@example.org'")).toEqual([]);
    expect(await read("SELECT kind FROM comms_permissions WHERE contact_id = ?", [made!.id])).toEqual([]);
    expect(await read("SELECT id FROM comms_contacts WHERE email_key = 'robin@example.org'")).toHaveLength(1);
  });

  it("leaves the address book alone when an account is at the address: that account's own erasure keeps it", async () => {
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES ('u-sage', 'Sage Member', 'sage@example.org', 'x')"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await ensureContact({ getPool: () => pool }, { email: "sage@example.org", name: "Sage", source: "portal" });
    await draft("ad-c0000000000000000001", "sage@example.org");
    await grantAccess(pool, { kind: "visitor", emailKey: "sage@example.org" }, null, null, new Date());
    const out = await forgetVisitorAddress(pool, "sage@example.org", { fileDir });
    expect(out.comms).toBeNull();
    expect(await read("SELECT id FROM comms_contacts WHERE email_key = 'sage@example.org'")).toHaveLength(1);
    // The visitor's own leftovers still go.
    expect(out.drafts).toBe(1);
    expect(out.investorKey).toBe(true);
  });

  it("deletes the look the visitor filled out, and its photo's file, and leaves another address's", async () => {
    const at = new Date();
    fs.writeFileSync(path.join(fileDir, "portrait-test-mine.webp"), "RIFF");
    fs.writeFileSync(path.join(fileDir, "portrait-test-theirs.webp"), "RIFF");
    await setBio(pool, "moss@example.org", "TEST words", at);
    await setPhoto(pool, "moss@example.org", "portrait-test-mine.webp", at);
    await setPhoto(pool, "other@example.org", "portrait-test-theirs.webp", at);
    const out = await forgetVisitorAddress(pool, " MOSS@example.org", { uploadsDir: fileDir });
    expect(out.look).toBe(true);
    expect(await read("SELECT email_key FROM portal_visitor_looks")).toEqual([{ email_key: "other@example.org" }]);
    expect(fs.existsSync(path.join(fileDir, "portrait-test-mine.webp"))).toBe(false);
    expect(fs.existsSync(path.join(fileDir, "portrait-test-theirs.webp"))).toBe(true);
  });
});
