/**
 * A ROLE PROPOSAL'S MINIMUM OF YESES ABOVE THE PEOPLE ASKED IS REFUSED (the lead, 8 Dec 2026: "when a role proposal's
 * minimum yeses is set higher than the number of people asked, the settings page refuses the number and says why").
 *
 * Driven through `writeDial`, the function `PUT /api/admin/variables/:key` calls, on a scratch schema with real
 * seatings, so the count is the one the asks are built from: the distinct live holders of the consenting roles (or,
 * with that dial blank, of every role in a circle).
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole, seatHolder } from "./orgChart";
import { usersRepo } from "../repos/users";
import { writeDial, type DialWriteDeps } from "./dialWrite";
import { loadVariables, setVariable } from "./variables";
import { minYesesAboveAsked, ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_MIN_CONSENTS_KEY } from "../../shared/proposalAskedRoles";

const configured = testDbConfigured();
if (!configured) console.warn("[minYesesAboveAsked] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe("minYesesAboveAsked, pure", () => {
  it("allows 0, a number every round can reach (one fewer than hold the roles, the proposer never asked), and anything while nobody is asked", () => {
    expect(minYesesAboveAsked("0", 3, true)).toBeNull();
    expect(minYesesAboveAsked("2", 3, true)).toBeNull();
    expect(minYesesAboveAsked("1", 1, true)).toBeNull();
    expect(minYesesAboveAsked("9", 0, true)).toBeNull();
    expect(minYesesAboveAsked("abc", 3, true)).toBeNull();
  });
  it("refuses a number above them, saying the count, singular and plural, by role and by circle", () => {
    expect(minYesesAboveAsked("3", 3, true)).toEqual({ kind: "roles", values: { asked: 3, value: 3, sure: 2 } });
    expect(minYesesAboveAsked("2", 1, true)?.kind).toBe("rolesOne");
    expect(minYesesAboveAsked("5", 2, false)?.kind).toBe("circle");
    expect(minYesesAboveAsked("5", 1, false)?.kind).toBe("circleOne");
  });
});

function deps(pool: mysql.Pool): DialWriteDeps {
  return {
    mayAct: async () => ({ ok: true, reachedPast: false, villageHolds: false, source: "admin", message: "", needsOverride: false, overrideAvailable: false, holderName: null }) as any,
    overrideRefusal: () => null,
    authedUser: async () => ({ id: "u-admin" }),
    adminActor: () => ({ id: "u-admin" }),
    getPool: () => pool,
    recordMechanicsChange: async () => undefined,
    addActivity: async () => undefined,
    checkVoiceSecret: () => ({ ok: true }),
  };
}

describe.skipIf(!configured)("the dial write refuses a minimum above the people asked", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let steward = "";
  let keeper = "";
  let grower = "";

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const users = usersRepo(pool);
    for (const id of ["u-a", "u-b", "u-c", "u-d"]) await users.add({ id, name: `Person ${id}`, email: `${id}@example.test`, passwordHash: "x", paths: [] } as any);
    await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-anchor', 'Hearth Circle', '[]', 0), ('c-garden', 'Garden Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    steward = await createOrgRole(pool, { id: "my-role-steward", name: "Hearth Steward", seats: 2, circleId: "c-anchor", aim: "Keep the hearth." });
    keeper = await createOrgRole(pool, { id: "my-role-keeper", name: "Record Keeper", seats: 1, circleId: "c-anchor", aim: "Keep the record." });
    grower = await createOrgRole(pool, { id: "my-role-grower", name: "Seed Grower", seats: 1, circleId: "c-garden", aim: "Grow the seeds." });
    const end = new Date("2036-12-01T00:00:00Z");
    // u-a holds two consenting roles and counts once: three people hold the steward and keeper roles.
    for (const [role, userId] of [[steward, "u-a"], [steward, "u-b"], [keeper, "u-a"], [keeper, "u-c"], [grower, "u-d"]] as const) {
      const seated = await seatHolder(pool, role, { userId, seasonId: "s-now", termEndsAt: end });
      expect(seated.ok, seated.reason).toBe(true);
    }
  });

  beforeEach(async () => {
    await loadVariables(pool);
    expect((await setVariable(pool, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "0")).ok).toBe(true);
    expect((await setVariable(pool, ROLE_PROPOSAL_CONSENT_ROLES_KEY, `${steward}, ${keeper}`)).ok).toBe(true);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("refuses 3 when three people hold the roles asked, since a holder's own round asks the other two, and stores nothing", async () => {
    const a = await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "3");
    expect(a.status).toBe(400);
    expect(a.body).toMatchObject({
      error: "3 people hold the roles asked, and nobody is asked about their own proposal, so a round one of them proposes can never reach 3 yeses. Choose 2 or fewer, or ask more roles.",
      code: "dial.minYesesAboveAskedRoles",
      values: { asked: 3, value: 3, sure: 2 },
    });
    const [rows] = await pool.query<any[]>("SELECT value FROM game_variables WHERE config_key = ?", [ROLE_PROPOSAL_MIN_CONSENTS_KEY]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect(String(rows[0]?.value ?? "0")).toBe("0");
  });

  it("accepts 2, and 0 (today's rule)", async () => {
    expect((await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "2")).status).toBe(200);
    expect((await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "0")).status).toBe(200);
  });

  it("with the consenting roles blank, counts everyone holding a role in a circle", async () => {
    expect((await setVariable(pool, ROLE_PROPOSAL_CONSENT_ROLES_KEY, "")).ok).toBe(true);
    expect((await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "3")).status).toBe(200);
    expect((await setVariable(pool, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "0")).ok).toBe(true);
    const a = await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "4");
    expect(a.status).toBe(400);
    expect(a.body.error).toBe("4 people hold roles in the village's circles, and nobody is asked about their own proposal, so a round one of them proposes can never reach 4 yeses. Choose 3 or fewer, or give roles to more people.");
  });

  it("allows any number while the roles asked have nobody in them", async () => {
    expect((await setVariable(pool, ROLE_PROPOSAL_CONSENT_ROLES_KEY, "my-role-nobody")).ok).toBe(true);
    expect((await writeDial(deps(pool), {} as any, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "5")).status).toBe(200);
  });
});
