/**
 * AN ACCEPTED APPLICANT'S PHOTO BECOMES THEIR PROFILE PICTURE (the lead, 14 Dec 2026; applicationPhotoToProfile.ts),
 * on a real schema with a real photo, re-encoded through the portrait path.
 *
 * Held (with the lead's answers 112 and 113, 15 Dec 2026): carried once to EVERY character's empty portrait, each its
 * own file and shown like any profile picture (published); a portrait they chose is kept and the offer spent; with no
 * character it waits, and their first character gets it through `whenCharacterAdded`; a character added later gets it
 * too; a portrait they later removed is never put back; never an agent account, never an account the application does
 * not trust, never a proposal that was not accepted. The Gate's own copy stays in the application's private folder.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb } from "../db/testDb";
import { seedEconomy } from "./economySeed";
import { addCharacter, whenCharacterAdded } from "./characters";
import { carryApplicationPhoto } from "./applicationPhotoToProfile";
import * as portraits from "../repos/characterPortraits";
import { readOpenProposal } from "../repos/openProposals";
import { usersRepo } from "../repos/users";

const configured = testDbConfigured();
if (!configured) console.warn("[applicationPhotoToProfile] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const VILLAGE = "local";
const KEY = "building";
const OTHER = "researching";

let db: TestDb;
let pool: mysql.Pool;
let dir = "";
let uploadsDir = "";
let n = 0;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned

describe.skipIf(!configured)("an accepted applicant's photo becomes the picture of every character that has none", () => {
  const deps = () => ({ getPool: () => pool, proposalFileDir: dir, uploadsDir, members: usersRepo(pool) as any });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    await seedEconomy(pool, VILLAGE);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "village-app-photo-files-"));
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-app-photo-uploads-"));
  });
  afterAll(async () => {
    whenCharacterAdded(null);
    await pool?.end();
    await db?.drop?.();
    for (const d of [dir, uploadsDir]) if (d) fs.rmSync(d, { recursive: true, force: true });
  });
  beforeEach(() => whenCharacterAdded(null));

  /** A TEST member who proved their address, and an accepted application from that address with a real photo. */
  const accepted = async (opts: { status?: string; agent?: boolean } = {}) => {
    const userId = `u-photo-${++n}`;
    const email = `photo.profile${n}@example.test`;
    await q("INSERT INTO users (id, name, email, password_hash, email_verified_at) VALUES (?, 'Test Applicant', ?, 'x', NOW())", [userId, email]);
    const id = `op-${crypto.randomBytes(10).toString("hex")}`;
    const bytes = await sharp({ create: { width: 64, height: 80, channels: 3, background: { r: 120, g: 160, b: 90 } } }).webp().toBuffer();
    fs.mkdirSync(path.join(dir, id), { recursive: true });
    fs.writeFileSync(path.join(dir, id, "ph-0123456789abcdef.webp"), bytes);
    const photo = { id: "ph-0123456789abcdef", kind: "webp", size: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
    await q(
      "INSERT INTO open_role_proposals (id, name, email, email_key, status, target_season_id, body_json, confirm_hash, created_at, confirmed_at, decided_at) VALUES (?, 'Test Applicant', ?, ?, ?, 's-next', ?, 'h', NOW(3), NOW(3), NOW(3))",
      [id, email, email, opts.status ?? "adopted", JSON.stringify({ roles: [], why: "TEST", aim: "TEST", photo, ...(opts.agent ? { agent: { keeperUserId: userId } } : {}) })],
    );
    return { userId, id };
  };
  const walk = (userId: string, archetypeKey = KEY) => addCharacter(pool, VILLAGE, userId, { archetypeKey, presentation: "f", tone: "olive" });

  it("carried once to every character's empty portrait, shown, one file each, re-encoded; the Gate's copy stays", async () => {
    const { userId, id } = await accepted();
    expect((await walk(userId)).ok).toBe(true);
    expect((await walk(userId, OTHER)).ok).toBe(true);
    expect(await carryApplicationPhoto(deps(), userId)).toBe("carried");
    const rows = [await portraits.portraitFor(pool, VILLAGE, userId, KEY), await portraits.portraitFor(pool, VILLAGE, userId, OTHER)];
    for (const row of rows) {
      expect(row?.fileName).toMatch(/^portrait-/);
      // Shown like any profile picture (answer 112): published as it is written.
      expect(row?.publishedAt).toBeTruthy();
      expect(fs.existsSync(path.join(uploadsDir, row!.fileName!))).toBe(true);
    }
    // One file each, so hiding one (which renames its file) leaves the other alone.
    expect(rows[0]!.fileName).not.toBe(rows[1]!.fileName);
    expect((await portraits.publishedPortraitsOf(pool, VILLAGE, userId)).map((r) => r.archetypeKey).sort()).toEqual([OTHER, KEY].sort());
    expect(fs.existsSync(path.join(dir, id, "ph-0123456789abcdef.webp"))).toBe(true);
    expect((await readOpenProposal(pool, id))?.body.photoToProfile).toBeTruthy();
    // Once: removed by the member, never put back.
    await q("DELETE FROM character_portraits WHERE user_id = ?", [userId]);
    expect(await carryApplicationPhoto(deps(), userId)).toBe("none");
    expect(await portraits.portraitFor(pool, VILLAGE, userId, KEY)).toBeNull();
    expect(await portraits.portraitFor(pool, VILLAGE, userId, OTHER)).toBeNull();
  });

  it("a portrait they chose is kept, never replaced; the empty one beside it is filled", async () => {
    const { userId, id } = await accepted();
    await walk(userId);
    await walk(userId, OTHER);
    await portraits.upsertPortrait(pool, { id: `cp-own-${n}`, villageId: VILLAGE, userId, archetypeKey: KEY, fileName: "portrait-their-own.webp", source: "uploaded", width: 1, height: 1, bytes: 1 });
    expect(await carryApplicationPhoto(deps(), userId)).toBe("carried");
    const own = await portraits.portraitFor(pool, VILLAGE, userId, KEY);
    expect(own?.fileName).toBe("portrait-their-own.webp");
    // Their own choice of who sees it is theirs too: left as it was.
    expect(own?.publishedAt).toBeNull();
    expect((await portraits.portraitFor(pool, VILLAGE, userId, OTHER))?.fileName).toMatch(/^portrait-/);
    expect((await readOpenProposal(pool, id))?.body.photoToProfile).toBeTruthy();
  });

  it("every portrait already theirs: all kept, and the offer is spent", async () => {
    const { userId, id } = await accepted();
    await walk(userId);
    await portraits.upsertPortrait(pool, { id: `cp-own-${n}`, villageId: VILLAGE, userId, archetypeKey: KEY, fileName: "portrait-their-own.webp", source: "uploaded", width: 1, height: 1, bytes: 1 });
    expect(await carryApplicationPhoto(deps(), userId)).toBe("kept-theirs");
    expect((await portraits.portraitFor(pool, VILLAGE, userId, KEY))?.fileName).toBe("portrait-their-own.webp");
    expect((await readOpenProposal(pool, id))?.body.photoToProfile).toBeTruthy();
  });

  it("with no character yet it waits; their first character gets it, and so does one added later", async () => {
    const { userId } = await accepted();
    expect(await carryApplicationPhoto(deps(), userId)).toBe("waits-for-a-character");
    whenCharacterAdded((id, key) => carryApplicationPhoto(deps(), id, undefined, key));
    await walk(userId);
    expect((await portraits.portraitFor(pool, VILLAGE, userId, KEY))?.publishedAt).toBeTruthy();
    // The first portrait removed by the member: a later character is filled, the removed one is not put back.
    await q("DELETE FROM character_portraits WHERE user_id = ?", [userId]);
    await walk(userId, OTHER);
    expect((await portraits.portraitFor(pool, VILLAGE, userId, OTHER))?.fileName).toMatch(/^portrait-/);
    expect(await portraits.portraitFor(pool, VILLAGE, userId, KEY)).toBeNull();
  });

  it("never an agent account, never a proposal that was not accepted, never an account the application does not trust", async () => {
    const agent = await accepted();
    await walk(agent.userId);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [agent.userId]);
    expect(await carryApplicationPhoto(deps(), agent.userId)).toBe("none");
    const declined = await accepted({ status: "declined" });
    await walk(declined.userId);
    expect(await carryApplicationPhoto(deps(), declined.userId)).toBe("none");
    // An account at the address that never proved it is not the applicant's.
    const unproved = await accepted();
    await q("UPDATE users SET email_verified_at = NULL WHERE id = ?", [unproved.userId]);
    await walk(unproved.userId);
    expect(await carryApplicationPhoto(deps(), unproved.userId)).toBe("none");
    for (const u of [agent, declined, unproved]) expect(await portraits.portraitFor(pool, VILLAGE, u.userId, KEY)).toBeNull();
  });
});
