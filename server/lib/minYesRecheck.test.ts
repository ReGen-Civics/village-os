/**
 * FINDING 57 (the lead, 8 Dec 2026, "Go with all suggestions"): a stored minimum of yeses is checked again whenever the
 * asked group changes. Narrowing the consenting roles is refused, a change set runs the same check before it writes
 * anything, and an open round a departed holder leaves unreachable is shown on the proposal and told to the circle,
 * never decided. Counted as distinct live holders, never the proposer.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole, seatHolder } from "./orgChart";
import { usersRepo } from "../repos/users";
import * as store from "../repos/roleProposals";
import { writeDial, type DialWriteDeps } from "./dialWrite";
import { validateElements, type ChangesetDeps } from "./changeset";
import { loadVariables, setVariable } from "./variables";
import { askRolesFor, consentView, runStuckRounds, stuckRound, STUCK_NOTICE } from "./roleProposals";
import { ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_MIN_CONSENTS_KEY, sureYeses } from "../../shared/proposalAskedRoles";
import { emptyBody } from "../../shared/roleProposals";

const configured = testDbConfigured();
if (!configured) console.warn("[minYesRecheck] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ask = (userId: string, answer: "consent" | "object" | null = null) => ({
  proposalId: "p", userId, circleId: "c-anchor", askedAt: new Date(0), closesAt: new Date(0), answer, reason: answer === "object" ? "why" : null, answeredAt: null, circleEntryId: null,
});

describe("the proposer rule and a stuck round, pure", () => {
  it("every round can reach one fewer than hold the roles, a lone holder excepted", () => {
    expect([0, 1, 2, 3, 5].map(sureYeses)).toEqual([0, 1, 1, 2, 4]);
  });
  it("counts a yes given and an unanswered ask whose holder still holds a role there, and only on an open round under a minimum", () => {
    const live = (u: string) => u !== "gone";
    expect(stuckRound([ask("a", "consent"), ask("gone"), ask("b")], "open", 3, live)).toEqual({ needs: 3, canAnswer: 2 });
    // A yes given before its holder left still stands.
    expect(stuckRound([ask("gone", "consent"), ask("b")], "open", 2, live)).toBeNull();
    expect(stuckRound([ask("gone"), ask("b")], "open", 0, live)).toBeNull();
    expect(stuckRound([ask("gone"), ask("b", "object")], "objected", 2, live)).toBeNull();
  });
});

function dialDeps(pool: mysql.Pool): DialWriteDeps {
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

describe.skipIf(!configured)("the asked group moves under a stored minimum", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let steward = "";
  let keeper = "";
  let grower = "";
  const csDeps = (): ChangesetDeps => ({ pool, recordMechanicsChange: async () => undefined, reloadCaches: async () => loadVariables(pool), sharedPasswordPosture: () => false });

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const users = usersRepo(pool);
    for (const id of ["u-a", "u-b", "u-c", "u-d"]) await users.add({ id, name: `Person ${id}`, email: `${id}@example.test`, passwordHash: "x", paths: [] } as any);
    await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-anchor', 'Hearth Circle', '[]', 0), ('c-garden', 'Garden Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    steward = await createOrgRole(pool, { id: "rc-role-steward", name: "Hearth Steward", seats: 2, circleId: "c-anchor", aim: "Keep the hearth." });
    keeper = await createOrgRole(pool, { id: "rc-role-keeper", name: "Record Keeper", seats: 1, circleId: "c-anchor", aim: "Keep the record." });
    grower = await createOrgRole(pool, { id: "rc-role-grower", name: "Seed Grower", seats: 1, circleId: "c-garden", aim: "Grow the seeds." });
    const end = new Date("2036-12-01T00:00:00Z");
    // Steward and keeper: u-a, u-b, u-c (three people). Keeper alone: u-c. Grower: u-d.
    for (const [role, userId] of [[steward, "u-a"], [steward, "u-b"], [keeper, "u-c"], [grower, "u-d"]] as const) {
      const seated = await seatHolder(pool, role, { userId, seasonId: "s-now", termEndsAt: end });
      expect(seated.ok, seated.reason).toBe(true);
    }
  });

  beforeEach(async () => {
    await loadVariables(pool);
    expect((await setVariable(pool, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "0")).ok).toBe(true);
    expect((await setVariable(pool, ROLE_PROPOSAL_CONSENT_ROLES_KEY, `${steward}, ${keeper}`)).ok).toBe(true);
    expect((await setVariable(pool, ROLE_PROPOSAL_MIN_CONSENTS_KEY, "2")).ok).toBe(true);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("refuses narrowing the consenting roles below the stored minimum, says why, and keeps the roles", async () => {
    const a = await writeDial(dialDeps(pool), {} as any, ROLE_PROPOSAL_CONSENT_ROLES_KEY, steward);
    expect(a.status).toBe(400);
    expect(a.body).toMatchObject({
      code: "dial.askedRolesBelowMinYes",
      error: "These roles are held by 2 people, and nobody is asked about their own proposal, so a round one of them proposes could never reach the 2 yeses the village sets. Lower the fewest yeses to 1 first, or name more roles.",
    });
    const [rows] = await pool.query<any[]>("SELECT value FROM game_variables WHERE config_key = ?", [ROLE_PROPOSAL_CONSENT_ROLES_KEY]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect(String(rows[0]?.value)).toBe(`${steward}, ${keeper}`);
    // Widening, and blank (every circle's holders: four people), both stand.
    expect((await writeDial(dialDeps(pool), {} as any, ROLE_PROPOSAL_CONSENT_ROLES_KEY, `${steward}, ${keeper}, ${grower}`)).status).toBe(200);
    expect((await writeDial(dialDeps(pool), {} as any, ROLE_PROPOSAL_CONSENT_ROLES_KEY, "")).status).toBe(200);
  });

  it("a change set is judged at its final values before anything is written", async () => {
    const high = await validateElements(csDeps(), [{ kind: "dial", key: ROLE_PROPOSAL_MIN_CONSENTS_KEY, to: "3" }]);
    expect(high.ok).toBe(false);
    if (!high.ok) expect(high.problem).toBe("3 people hold the roles asked, and nobody is asked about their own proposal, so a round one of them proposes can never reach 3 yeses. Choose 2 or fewer, or ask more roles.");
    const narrow = await validateElements(csDeps(), [{ kind: "dial", key: ROLE_PROPOSAL_CONSENT_ROLES_KEY, to: keeper }]);
    expect(narrow.ok).toBe(false);
    // Both moving together: four people, so 3 stands.
    const both = await validateElements(csDeps(), [
      { kind: "dial", key: ROLE_PROPOSAL_MIN_CONSENTS_KEY, to: "3" },
      { kind: "dial", key: ROLE_PROPOSAL_CONSENT_ROLES_KEY, to: `${steward}, ${keeper}, ${grower}` },
    ]);
    expect(both.ok).toBe(true);
  });

  it("an open round a holder leaves is shown stuck on the proposal and told to the circle once, never decided", async () => {
    const at = new Date("2026-12-08T12:00:00Z");
    await store.insertProposal(pool, { id: "rp-stuck", userId: "u-d", targetSeasonId: null, body: emptyBody(), now: at });
    await pool.query( // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      "INSERT INTO seat_applications (id, candidate_user_id, proposed_by, seat_ids, settings_json, settings_hash, term_ends_at, status) VALUES ('app-stuck', 'u-d', 'u-d', '[]', '{}', REPEAT('0', 64), '2036-12-01', 'awaiting-holder')",
    );
    expect(await store.markSubmitted(pool, "rp-stuck", "app-stuck", at)).toBe(true);
    await store.insertAsks(pool, ["u-a", "u-b"].map((userId) => ({ proposalId: "rp-stuck", userId, circleId: "c-anchor", askedAt: at, closesAt: at })));
    const told: Array<{ userId: string; type: string; dedupeKey: string; body: string }> = [];
    const notify = async (n: any) => {
      told.push(n);
      return { fresh: true };
    };
    expect(await runStuckRounds({ pool, minYes: 2, notify })).toEqual({ stuck: 0, told: 0 });

    // u-b leaves the steward role: only u-a can still answer, under a minimum of 2.
    await pool.query("UPDATE org_role_assignments SET ended_at = NOW() WHERE user_id = 'u-b' AND ended_at IS NULL"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    const asks = (await store.asksFor(pool, ["rp-stuck"])).get("rp-stuck") ?? [];
    const view = consentView(asks, at, "UTC", "u-a", await askRolesFor(pool, asks), 2);
    expect(view.state).toBe("open");
    expect(view.stuck).toEqual({
      needs: 2,
      canAnswer: 1,
      words: "The village's fewest yeses is 2, and only 1 of the people asked can still answer, so this round cannot pass. It waits until more people hold the roles asked or the fewest yeses is lowered. Nothing decides it on its own.",
    });

    expect(await runStuckRounds({ pool, minYes: 2, notify })).toEqual({ stuck: 1, told: 2 });
    expect(told.map((n) => [n.userId, n.type, n.dedupeKey]).sort()).toEqual([
      ["u-a", STUCK_NOTICE, "rp:rp-stuck:stuck:2:u-a"],
      ["u-d", STUCK_NOTICE, "rp:rp-stuck:stuck:2:u-d"],
    ]);
    // Nothing decided it: the application still waits, and the proposal is still submitted.
    const [apps] = await pool.query<any[]>("SELECT status FROM seat_applications WHERE id = 'app-stuck'"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
    expect(apps[0].status).toBe("awaiting-holder");
    expect((await store.readProposal(pool, "rp-stuck"))?.decidedWords ?? null).toBeNull();
  });
});
