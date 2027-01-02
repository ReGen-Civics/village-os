/**
 * AN ERASED MEMBER'S SAVED, UNSENT APPLICATIONS LEAVE WITH THEM (7 Dec 2026). The
 * `application-drafts-after-tombstone` step deletes every draft saved at the member's real address, in any letter
 * case, with its folder of files. A living person's draft, at another address, keeps everything.
 *
 * Runs against a scratch schema with every real migration applied. No TEST_DATABASE_URL and the suite skips
 * (harness rule). Every name and address is fake.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { anonymizeMember, backfillStepNames, sweepStepNames, type ErasureDeps } from "./erasure";
import { clearMemberDrivers } from "./memberDrivers";
import { usersRepo } from "../repos/users";
import { insertDraft } from "../repos/applicationDrafts";

const configured = testDbConfigured();

let db: TestDb;
let pool: mysql.Pool;
let uploadsDir = "";
let fileDir = "";

async function q(sql: string, params: unknown[] = []): Promise<any[]> {
  const [rows] = await pool.query<any[]>(sql, params); // module-review-ok: reading back the scratch schema this suite provisioned, which is the assertion
  return rows;
}

function deps(): ErasureDeps {
  const real = usersRepo(pool);
  return {
    members: { byId: (id: string) => real.byId(id), update: (id: string, fn: (u: any) => void) => real.update(id, fn) },
    submissionsRepo: { all: () => [], replaceAll: async () => undefined },
    roleHoldersRepo: { remove: async () => undefined },
    withRoleHolderLock: (fn) => fn(),
    loadRoleHolders: () => [],
    uploadsDir,
    proposalFileDir: fileDir,
  };
}

/** One saved draft with a folder holding a file. */
async function draft(id: string, email: string): Promise<string> {
  await insertDraft(pool, { id, tokenHash: `h-${id}`, roleId: "r-1", link: null, email, body: { why: "I keep wells." }, files: [], step: 2, at: new Date() });
  const dir = path.join(fileDir, "drafts", id);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, "f-1.pdf"), "%PDF-1.4 test");
  return dir;
}

describe.skipIf(!configured)("an erased member's saved applications", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-erasure-ad-uploads-"));
    fileDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-erasure-ad-files-"));
    clearMemberDrivers();
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop?.();
    for (const d of [uploadsDir, fileDir]) if (d) fs.rmSync(d, { recursive: true, force: true });
    clearMemberDrivers();
  });

  it("is a step after the tombstone, and not one a finished erasure is given", () => {
    const steps = sweepStepNames();
    expect(steps.indexOf("application-drafts-after-tombstone")).toBeGreaterThan(steps.indexOf("tombstone"));
    expect(backfillStepNames()).not.toContain("application-drafts-after-tombstone");
  });

  it("deletes every draft at their address with its files; a living person's keeps everything", async () => {
    await usersRepo(pool).add({ id: "ad-er-leaver", name: "Wren Halloway", email: "Wren.Halloway@example.test", emailVerifiedAt: "2026-01-01T00:00:00.000Z", passwordHash: "x", paths: [] });
    const leaver = (await usersRepo(pool).byId("ad-er-leaver"))!;
    const mine = await draft("ad-d0000000000000000001", "wren.halloway@example.test");
    const mine2 = await draft("ad-d0000000000000000002", " WREN.HALLOWAY@example.test");
    // CONTROL: somebody else's, at another address.
    const theirs = await draft("ad-d0000000000000000003", "ash@example.test");
    expect(await q("SELECT id FROM application_drafts")).toHaveLength(3);

    await anonymizeMember(pool, leaver, "u-steward", deps());

    expect((await q("SELECT id FROM application_drafts")).map((r) => r.id)).toEqual(["ad-d0000000000000000003"]);
    expect(fs.existsSync(mine)).toBe(false);
    expect(fs.existsSync(mine2)).toBe(false);
    expect(fs.existsSync(theirs)).toBe(true);
  });
});
