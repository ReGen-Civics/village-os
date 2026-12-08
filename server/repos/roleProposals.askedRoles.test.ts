/**
 * WHO A ROLE PROPOSAL ASKS, BY ROLE (shared/proposalAskedRoles.ts), on a real schema.
 *
 * With the village's consenting roles named, the holders of those roles are asked, once each, never the proposer;
 * with none named, the circles the proposed roles sit in are asked, as before. The advising roles' holders are
 * found separately and are never asks.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { advisersFor, circleAsksFor, holdsAdvisingRole } from "../lib/roleProposals";
import { holdersOfRoles } from "./roleProposals";
import { usersRepo } from "./users";
import { emptyBody } from "../../shared/roleProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[roleProposals.askedRoles] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const STEWARD = { id: "u-steward", name: "Ada Stone", email: "ada@example.test" };
const KEEPER = { id: "u-keeper", name: "Bo Reed", email: "bo@example.test" };
const GROWER = { id: "u-grower", name: "Cy Moss", email: "cy@example.test" };
const ADVISER = { id: "u-adviser", name: "Di Fern", email: "di@example.test" };

describe.skipIf(!configured)("who a role proposal asks, by role", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let hearth = "";
  let record = "";
  let ledger = "";
  let garden = "";
  let hiring = "";
  const roleCircle = (id: string) => (id === garden ? "c-garden" : "c-anchor");
  const proposing = (roleId: string) => ({ ...emptyBody(), roles: [{ roleId, words: { aim: "Carry on next season." }, reviewOn: null }] }) as any;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const users = usersRepo(pool);
    for (const p of [STEWARD, KEEPER, GROWER, ADVISER]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-anchor', 'Hearth Circle', '[]', 0), ('c-garden', 'Garden Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    hearth = await createOrgRole(pool, { id: "ar-role-hearth", name: "Hearth Steward", seats: 1, circleId: "c-anchor", aim: "Keep the hearth." });
    record = await createOrgRole(pool, { id: "ar-role-record", name: "Record Keeper", seats: 1, circleId: "c-anchor", aim: "Keep the record." });
    ledger = await createOrgRole(pool, { id: "ar-role-ledger", name: "Ledger Keeper", seats: 1, circleId: "c-anchor", aim: "Keep the ledger." });
    garden = await createOrgRole(pool, { id: "ar-role-garden", name: "Seed Grower", seats: 1, circleId: "c-garden", aim: "Grow the seeds." });
    hiring = await createOrgRole(pool, { id: "ar-role-hiring", name: "Hiring Steward", seats: 1, circleId: "c-anchor", aim: "Keep the hiring list." });
    const end = new Date("2036-12-01T00:00:00Z");
    // The keeper holds two consenting roles: asked once.
    for (const [role, p] of [[hearth, STEWARD], [record, KEEPER], [ledger, KEEPER], [garden, GROWER], [hiring, ADVISER]] as const) {
      const seated = await seatHolder(pool, role, { userId: p.id, seasonId: "s-now", termEndsAt: end });
      expect(seated.ok, seated.reason).toBe(true);
    }
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("control, no roles named: the roles' own circle, where a lone holder asks nobody", async () => {
    expect(await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle)).toEqual([]);
    expect(await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle, [])).toEqual([]);
  });

  it("roles named: every holder of them is asked once, in the first listed role's circle, whatever circle the proposal is in", async () => {
    const asks = await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle, [hearth, record, ledger]);
    expect(asks).toEqual([
      { userId: STEWARD.id, circleId: "c-anchor" },
      { userId: KEEPER.id, circleId: "c-anchor" },
    ]);
  });

  it("a consenting holder's own proposal asks the others, never the proposer", async () => {
    expect(await circleAsksFor(pool, proposing(record), KEEPER.id, roleCircle, [hearth, record, ledger])).toEqual([{ userId: STEWARD.id, circleId: "c-anchor" }]);
  });

  it("advisers are the advising roles' holders, never an asked holder and never the proposer, and never asks", async () => {
    const asked = await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle, [hearth, record, ledger]);
    expect(await advisersFor(pool, [hiring], GROWER.id, asked)).toEqual([ADVISER.id]);
    expect(await advisersFor(pool, [hiring], ADVISER.id, [])).toEqual([]);
    // A consenting holder named as an adviser too consents, and is not sent it twice.
    expect(await advisersFor(pool, [hiring, hearth], GROWER.id, asked)).toEqual([ADVISER.id]);
    expect(asked.some((a) => a.userId === ADVISER.id)).toBe(false);
  });

  it("knows who holds an advising role now, and reads the holders of named roles with their circle", async () => {
    expect(await holdsAdvisingRole(pool, [hiring], ADVISER.id)).toBe(true);
    expect(await holdsAdvisingRole(pool, [hiring], GROWER.id)).toBe(false);
    expect(await holdsAdvisingRole(pool, [], ADVISER.id)).toBe(false);
    expect((await holdersOfRoles(pool, [garden])).map((h) => [h.userId, h.circleId])).toEqual([[GROWER.id, "c-garden"]]);
  });
});
