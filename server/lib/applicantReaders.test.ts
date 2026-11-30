/**
 * THE WELCOME GUIDE'S READ (Rye, 29 Nov 2026), the one question (server/lib/applicantReaders.ts), on a real schema.
 *
 * What is pinned:
 *   - the key is a badge's to give and no stage's: `BADGE_GRANTABLE` true, no `STAGE_UNLOCKS` entry, and the gate
 *     answers "badge" for an award carrying it and "not granted" for a member without one;
 *   - an agent account given the badge holds nothing (the rule `capabilityCtx` keeps, mirrored by the suites' gate);
 *   - `readsApplicants` counts a role or a badge, never the admin short-circuit, admits the holder's own connector
 *     (Rye, 29 Nov 2026) and refuses an agent account whatever the gate says; with no gate handed in, nobody reads.
 *   - `writesAsInterviewer` is the same holder as a person: the connector and an agent token are refused.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BADGE_GRANTABLE, STAGE_UNLOCKS, TRANSFERABLE, capabilityDecision } from "../../shared/capabilities";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { badgeGate, giveBadge } from "../testkit/badgeGate";
import { APPLICANTS_READ, readsApplicants, writesAsInterviewer } from "./applicantReaders";
import type { CapabilityVerdict } from "./appDeps";

const configured = testDbConfigured();
if (!configured) console.warn("[applicantReaders] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const GUIDE = "u-ar-guide";
const AGENT = "u-ar-agent";
const MEMBER = "u-ar-member";
const ADMIN = "u-ar-admin";

const verdict = (ok: boolean, source: string): CapabilityVerdict => ({ ok, source, reachedPast: false, villageHolds: false, message: "", needsOverride: false, overrideAvailable: false, holderName: null });

describe("the key itself", () => {
  it("is a badge's to give, no stage's, and not a power the village takes over", () => {
    expect(BADGE_GRANTABLE[APPLICANTS_READ]).toBe(true);
    expect(STAGE_UNLOCKS[APPLICANTS_READ]).toBeUndefined();
    expect(TRANSFERABLE[APPLICANTS_READ]).toBe(false);
    const ctx = { stageIndex: 99, stageIndexOf: () => 0, roleCapabilities: [] as string[] };
    expect(capabilityDecision(APPLICANTS_READ, { ...ctx, badgeCapabilities: [APPLICANTS_READ] })).toMatchObject({ allowed: true, source: "badge" });
    // The highest stage alone opens nothing.
    expect(capabilityDecision(APPLICANTS_READ, ctx)).toMatchObject({ allowed: false, source: "not granted" });
  });
});

describe.skipIf(!configured)("readsApplicants, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let viewer: string | null = null;
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const id of [GUIDE, AGENT, MEMBER, ADMIN]) await q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, id, `${id}@example.test`]);
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]);
    await giveBadge(pool, "b-ar-guide", [APPLICANTS_READ], [GUIDE, AGENT], ADMIN);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  const deps = (mayAct?: (req: any, cap: any) => Promise<CapabilityVerdict>) => ({
    getPool: () => pool,
    authedUser: async () => (viewer ? { id: viewer } : null),
    mayAct,
  });
  const asks = async (who: string | null, req: any = { headers: {} }, gate = badgeGate(() => pool, () => viewer)) => {
    viewer = who;
    return readsApplicants(req, deps(gate));
  };

  it("the badge's holder reads; a member without it, an agent account given it, and nobody signed in do not", async () => {
    expect(await asks(GUIDE)).toBe(true);
    expect(await asks(MEMBER)).toBe(false);
    expect(await asks(AGENT)).toBe(false);
    expect(await asks(null)).toBe(false);
  });

  it("a read through the holder's own connector counts only where the door opens it (the lead, 30 Nov 2026: the desk and Compare); a write never does", async () => {
    const viaConnector = { headers: { "x-village-connector": "1" } };
    const viaToken = { headers: {}, agentToken: { id: "t" } };
    expect(await asks(GUIDE, viaConnector)).toBe(false);
    expect(await asks(GUIDE, viaToken)).toBe(false);
    viewer = GUIDE;
    const opened = badgeGate(() => pool, () => viewer);
    expect(await readsApplicants(viaConnector, deps(opened), { connector: true })).toBe(true);
    expect(await readsApplicants(viaToken, deps(opened), { connector: true })).toBe(true);
    viewer = GUIDE;
    const gate = badgeGate(() => pool, () => viewer);
    expect(await writesAsInterviewer({ headers: {} }, deps(gate))).toBe(true);
    expect(await writesAsInterviewer(viaConnector, deps(gate))).toBe(false);
    expect(await writesAsInterviewer(viaToken, deps(gate))).toBe(false);
    // An agent account given the badge reads nothing through the connector either, and writes nothing.
    expect(await asks(AGENT, viaConnector)).toBe(false);
    viewer = AGENT;
    expect(await writesAsInterviewer({ headers: {} }, deps(gate))).toBe(false);
  });

  it("counts a role or a badge and never the admin step; an agent account is refused even where a gate said yes", async () => {
    viewer = ADMIN;
    expect(await readsApplicants({ headers: {} }, deps(async () => verdict(true, "admin")))).toBe(false);
    expect(await readsApplicants({ headers: {} }, deps(async () => verdict(true, "role")))).toBe(true);
    expect(await readsApplicants({ headers: {} }, deps(async () => verdict(true, "badge")))).toBe(true);
    expect(await readsApplicants({ headers: {} }, deps(async () => verdict(false, "not granted")))).toBe(false);
    expect(await readsApplicants({ headers: {} }, deps(undefined))).toBe(false);
    viewer = AGENT;
    expect(await readsApplicants({ headers: {} }, deps(async () => verdict(true, "badge")))).toBe(false);
  });
});
