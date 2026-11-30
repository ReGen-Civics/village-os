/**
 * A CIRCLE'S CONSENT ASKS GO TO PEOPLE (D31: consent is a human act), on a real schema.
 *
 * `circleAsksFor` builds the role-proposal consent asks from `holdersInCircles`. A seat-plane agent is documented
 * with no account, so it was never there; an agent ACCOUNT is refused a seat and a seated account cannot be marked as
 * an agent's, so the case pinned here is a seating written before those refusals or by hand: it is never asked.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { circleAsksFor } from "../lib/roleProposals";
import { usersRepo } from "./users";
import { holdersInCircles } from "./roleProposals";
import { emptyBody } from "../../shared/roleProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[roleProposals.holders] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const PERSON = { id: "u-person", name: "Ida Fern", email: "ida@example.test" };
const AGENT = { id: "u-agent", name: "Ops agent", email: "ops-agent@example.test" };
const CANDIDATE = { id: "u-cand", name: "Rowan Field", email: "rowan@example.test" };

describe.skipIf(!configured)("who a circle's consent asks reach", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let role = "";

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const users = usersRepo(pool);
    for (const p of [PERSON, AGENT, CANDIDATE]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-water', 'Water Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    role = await createOrgRole(pool, { id: "rp-role-keeper", name: "Spring Keeper", seats: 3, circleId: "c-water", aim: "Keep the springs clear." });
    const end = new Date("2036-12-01T00:00:00Z");
    for (const p of [PERSON, AGENT]) {
      const seated = await seatHolder(pool, role, { userId: p.id, seasonId: "s-now", termEndsAt: end });
      expect(seated.ok, seated.reason).toBe(true);
    }
    // A seating that predates the refusals: the account was marked as an agent's while it held the role.
    await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("asks the person and never the agent account, and the holders read leaves the agent account out", async () => {
    const body = { ...emptyBody(), roles: [{ roleId: role, words: { aim: "Keep the springs and the tank clear." }, reviewOn: null }] } as any;
    const asks = await circleAsksFor(pool, body, CANDIDATE.id, () => "c-water");
    expect(asks).toEqual([{ userId: PERSON.id, circleId: "c-water" }]);
    expect((await holdersInCircles(pool, ["c-water"])).map((h) => h.userId)).toEqual([PERSON.id]);
  });

  it("control: the same account marked as a person's again is asked", async () => {
    await pool.query("UPDATE users SET is_agent = NULL WHERE id = ?", [AGENT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    try {
      const body = { ...emptyBody(), roles: [{ roleId: role, words: { aim: "Keep the springs and the tank clear." }, reviewOn: null }] } as any;
      const asked = (await circleAsksFor(pool, body, CANDIDATE.id, () => "c-water")).map((a) => a.userId).sort();
      expect(asked).toEqual([AGENT.id, PERSON.id].sort());
    } finally {
      await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT.id]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    }
  });
});
