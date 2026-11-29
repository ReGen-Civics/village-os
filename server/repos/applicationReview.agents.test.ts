/**
 * NO AGENT HOLDS A ROLE FOR AN APPLICANT (the standing rule that agents never act on applicants; the coordinator,
 * 29 Nov 2026). `seatHolder` refuses to seat an agent account, but an account seated as a person and marked an agent's
 * after kept its seating, and the doors that ask "does this person hold the interview's role" (score, notes, booked,
 * split), the final call (`finalCallHolders`) and the welcoming role read `liveHoldersOfRole` / `rolesHeldBy`.
 *
 * What is pinned, on a real schema: a person seated in a role is its live holder and holds it; the same seating on an
 * account marked an agent's is neither; the final call's holders leave the agent out too; and a seating whose user has
 * no users row (as older fixtures seat people) still counts, so nobody real is dropped.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { createOrgRole, seatHolder } from "../lib/orgChart";
import { finalCallHolders } from "../lib/applicationReview";
import { loadVariables } from "../lib/variables";
import { liveHoldersOfRole, rolesHeldBy } from "./applicationReview";

const configured = testDbConfigured();
if (!configured) console.warn("[applicationReview.agents] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const PERSON = "u-ar-person";
const AGENT = "u-ar-agent";
const NO_ROW = "u-ar-norow";

describe.skipIf(!configured)("no agent account holds a role for an applicant", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let role = "";
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db);
    role = await createOrgRole(pool, { id: "ar-role-talk", name: "Talk Keeper", seats: 4, circleId: "c-ar", aim: "Hold the first conversation." });
    for (const [id, name] of [[PERSON, "Pia Person"], [AGENT, "Oro Agent"]] as const) {
      await q("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?, 'x')", [id, name, `${id}@example.test`]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    }
    for (const userId of [PERSON, AGENT, NO_ROW]) expect(await seatHolder(pool, role, { userId, seasonId: "s-now" })).toMatchObject({ ok: true });
    // Seated as a person, marked an agent's after: the case seatHolder cannot refuse.
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await q("INSERT INTO game_variables (config_key, value) VALUES ('org.final_call_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [role]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    await loadVariables(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("a person is the role's live holder and holds it; an agent account in the same role is neither", async () => {
    const holders = await liveHoldersOfRole(pool, role);
    expect(holders).toContain(PERSON);
    expect(holders).not.toContain(AGENT);
    expect(await rolesHeldBy(pool, PERSON)).toContain(role);
    expect(await rolesHeldBy(pool, AGENT)).toEqual([]);
  });

  it("the final call's holders leave the agent account out", async () => {
    const finalCall = await finalCallHolders(pool);
    expect(finalCall).toContain(PERSON);
    expect(finalCall).not.toContain(AGENT);
  });

  it("a seating whose user has no users row still counts: nobody real is dropped", async () => {
    expect(await liveHoldersOfRole(pool, role)).toContain(NO_ROW);
    expect(await rolesHeldBy(pool, NO_ROW)).toContain(role);
  });
});
