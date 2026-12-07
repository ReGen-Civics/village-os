/**
 * WHICH CIRCLE A ROLE PROPOSAL ASKS (shared/proposalConsentCircle.ts), on a real schema.
 *
 * The village's dial chooses the circles the proposed roles sit in, the anchor circle, or both. Whichever it
 * reads, the proposer is never asked about their own proposal and each person is asked once. The anchor circle
 * is read through the same reader the consent between meetings uses (`anchorCircleIdOf`).
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { circleAsksFor } from "../lib/roleProposals";
import { anchorCircleIdOf } from "./applicationReview";
import { usersRepo } from "./users";
import { emptyBody } from "../../shared/roleProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[roleProposals.anchorAsks] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const STEWARD = { id: "u-steward", name: "Ada Stone", email: "ada@example.test" };
const KEEPER = { id: "u-keeper", name: "Bo Reed", email: "bo@example.test" };
const GROWER = { id: "u-grower", name: "Cy Moss", email: "cy@example.test" };

describe.skipIf(!configured)("which circle a role proposal asks", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let anchorA = "";
  let anchorB = "";
  let garden = "";
  let anchor: string | null = null;
  const roleCircle = (id: string) => (id === garden ? "c-garden" : "c-anchor");
  const proposing = (roleId: string) => ({ ...emptyBody(), roles: [{ roleId, words: { aim: "Carry on next season." }, reviewOn: null }] }) as any;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const users = usersRepo(pool);
    for (const p of [STEWARD, KEEPER, GROWER]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await pool.query("INSERT INTO circles (id, name, aliases, is_example, is_anchor) VALUES ('c-anchor', 'Hearth Circle', '[]', 0, 1), ('c-garden', 'Garden Circle', '[]', 0, 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    anchorA = await createOrgRole(pool, { id: "ap-role-steward", name: "Hearth Steward", seats: 1, circleId: "c-anchor", aim: "Keep the hearth." });
    anchorB = await createOrgRole(pool, { id: "ap-role-keeper", name: "Record Keeper", seats: 1, circleId: "c-anchor", aim: "Keep the record." });
    garden = await createOrgRole(pool, { id: "ap-role-grower", name: "Seed Grower", seats: 1, circleId: "c-garden", aim: "Grow the seeds." });
    const end = new Date("2036-12-01T00:00:00Z");
    for (const [role, p] of [[anchorA, STEWARD], [anchorB, KEEPER], [garden, GROWER]] as const) {
      const seated = await seatHolder(pool, role, { userId: p.id, seasonId: "s-now", termEndsAt: end });
      expect(seated.ok, seated.reason).toBe(true);
    }
    anchor = await anchorCircleIdOf(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("reads the circle marked as anchor", () => {
    expect(anchor).toBe("c-anchor");
  });

  it("control, the roles' circles: a holder alone in their circle asks nobody", async () => {
    expect(await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle, { mode: "role", anchor })).toEqual([]);
    // Left out, the dial's default is the same.
    expect(await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle)).toEqual([]);
  });

  it("anchor: the same proposal asks every anchor holder, in the anchor circle", async () => {
    const asks = await circleAsksFor(pool, proposing(garden), GROWER.id, roleCircle, { mode: "anchor", anchor });
    expect(asks.map((a) => a.userId).sort()).toEqual([KEEPER.id, STEWARD.id].sort());
    expect(asks.every((a) => a.circleId === "c-anchor")).toBe(true);
  });

  it("anchor: an anchor holder's own proposal asks the others, never the proposer", async () => {
    const asks = await circleAsksFor(pool, proposing(anchorA), STEWARD.id, roleCircle, { mode: "anchor", anchor });
    expect(asks).toEqual([{ userId: KEEPER.id, circleId: "c-anchor" }]);
  });

  it("both: the anchor holders and the roles' circles' holders, each once, the proposer left out", async () => {
    const asks = await circleAsksFor(pool, { ...proposing(garden), roles: [...proposing(garden).roles, { roleId: anchorB, words: {}, reviewOn: null }] }, KEEPER.id, roleCircle, { mode: "both", anchor });
    expect(asks.map((a) => a.userId).sort()).toEqual([GROWER.id, STEWARD.id].sort());
  });
});
