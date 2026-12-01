/**
 * THE ROLE THAT WELCOMES PEOPLE, the one predicate (server/lib/onboardingRole.ts), on a real schema.
 *
 * What is pinned:
 *   - `onboardingPeople` is the live holders of the role `org.onboarding_role` names, never an agent account seated
 *     in it, and nobody when no role is named.
 *   - `welcomesPeople` refuses the connector and an agent token whatever the account holds.
 *   - THE ROLE IS NOT `org.seat`: read the way the gate reads it (the seat bridge, `liveHoldersOfCapability`), the
 *     power to place people stays with the seat that carries it, so every door `org.seat` keeps for itself (seating
 *     anyone in any role, ending seatings, seat claims and renewals) still refuses her. She is added to an
 *     application's deciders (`applicationDeciders`) and to nothing else.
 *   - `withOnboardingPeople`: beside the live holders when a role holds the power; the welcoming role alone when nobody
 *     holds it (Rye, 29 Nov 2026); and the village's own ballot stays a ballot once the village holds the power.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { whoMayPutHandToVillage } from "../../shared/powerHands";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { createOrgRole, seatHolder } from "./orgChart";
import { liveHoldersOfCapability } from "./roleGrants";
import { bridgedHoldings, readSeatGrantSnapshot } from "./seatGrants";
import { loadVariables } from "./variables";
import { applicantDeciderPeople, applicationDeciders, communityPeople, deciderAuthority, onboardingPeople, welcomesPeople, welcomesPeopleToRead, withOnboardingPeople } from "./onboardingRole";

const configured = testDbConfigured();
if (!configured) console.warn("[onboardingRole] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const WELCOMER = "u-or-welcomer";
const AGENT = "u-or-agent";
const MEMBER = "u-or-member";
const STEWARD = "u-or-steward";
const GROUP = "pg-or-placers";

describe.skipIf(!configured)("the role that welcomes people, the one predicate (Rye, 29 Nov 2026)", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let welcome = "";
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
  const variable = async (value: string) => {
    await q("INSERT INTO game_variables (config_key, value) VALUES ('org.onboarding_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
    await loadVariables(pool);
  };
  /** Who holds `org.seat` live, read the way the gate reads it: the seats' bridged powers over a group carrying it. */
  const seatPowerHolders = async (): Promise<string[]> => {
    const snap = await readSeatGrantSnapshot(pool, async () => null);
    const bridged = bridgedHoldings(snap, { currentSeasonId: "s-now", cadence: "season_turn" } as any);
    return liveHoldersOfCapability(bridged as any, [{ id: GROUP, capabilities: ["org.seat"] }], "org.seat");
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    for (const id of [WELCOMER, AGENT, MEMBER, STEWARD]) await q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, id, `${id}@example.test`]);
    welcome = await createOrgRole(pool, { id: "or-role-welcome", name: "Welcome Keeper", seats: 4, aim: "Welcome the people who apply." });
    const stewards = await createOrgRole(pool, { id: "or-role-stewards", name: "Stewards", seats: 2, aim: "Place people in roles." });
    expect(await seatHolder(pool, welcome, { userId: WELCOMER, seasonId: "s-now" })).toMatchObject({ ok: true });
    // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
    expect(await seatHolder(pool, welcome, { userId: AGENT, seasonId: "s-now" })).toMatchObject({ ok: true });
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]);
    expect(await seatHolder(pool, stewards, { userId: STEWARD, seasonId: "s-now" })).toMatchObject({ ok: true });
    // The stewards' seat carries the power that places people; the welcoming seat carries nothing.
    await q("INSERT INTO org_role_power_groups (org_role_id, role_id) VALUES (?, ?)", [stewards, GROUP]);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("names nobody while no role is named, then the people holding it, never the agent seated in it", async () => {
    await variable("");
    expect(await onboardingPeople(pool)).toEqual([]);
    await variable(welcome);
    expect(await onboardingPeople(pool)).toEqual([WELCOMER]);
  });

  it("the per-request check: the holder herself yes; a member without it, the agent, the connector and an agent token no", async () => {
    await variable(welcome);
    const plain = { headers: {} };
    expect(await welcomesPeople(plain, pool, { id: WELCOMER })).toBe(true);
    expect(await welcomesPeople(plain, pool, { id: MEMBER })).toBe(false);
    expect(await welcomesPeople(plain, pool, { id: AGENT })).toBe(false);
    expect(await welcomesPeople({ headers: { "x-village-connector": "1" } }, pool, { id: WELCOMER })).toBe(false);
    expect(await welcomesPeople({ headers: {}, agentToken: { id: "t" } }, pool, { id: WELCOMER })).toBe(false);
    expect(await welcomesPeople(plain, pool, null)).toBe(false);
  });

  it("the read check (Rye, 29 Nov 2026: agents may read when their role tells them to): the holder yes, however she calls; the agent account and a member no", async () => {
    await variable(welcome);
    expect(await welcomesPeopleToRead(pool, { id: WELCOMER })).toBe(true);
    expect(await welcomesPeopleToRead(pool, { id: AGENT })).toBe(false);
    expect(await welcomesPeopleToRead(pool, { id: MEMBER })).toBe(false);
    expect(await welcomesPeopleToRead(pool, null)).toBe(false);
  });

  it("is not org.seat: the gate's reading of the power leaves her out, and only an application's deciders take her in", async () => {
    await variable(welcome);
    // CONTROL: the bridge works, so the steward's seat does carry the power.
    expect(await seatPowerHolders()).toEqual([STEWARD]);
    const deciders = await applicationDeciders({ getPool: () => pool, liveHoldersOf: async (cap) => (cap === "org.seat" ? seatPowerHolders() : []) });
    expect(deciders.sort()).toEqual([STEWARD, WELCOMER].sort());
    // The agent seated in the welcoming role is in neither.
    expect(deciders).not.toContain(AGENT);
  });

  it("adds her beside a role that holds the power live, makes her the decider when nobody holds it, and leaves the village's ballot alone", () => {
    const held = withOnboardingPeople(whoMayPutHandToVillage(false, [STEWARD]), [WELCOMER]);
    expect(held).toMatchObject({ who: "live-holders", holders: [STEWARD, WELCOMER] });
    // Handed to the village: the village decides by its ballot (Rye: "the village does").
    const village = whoMayPutHandToVillage(true, [STEWARD]);
    expect(withOnboardingPeople(village, [WELCOMER])).toBe(village);
    // Nobody holds it, before any hand-off: the welcoming role decides (Rye: "Yes! Absolutely my operations role").
    const nobody = whoMayPutHandToVillage(false, []);
    expect(withOnboardingPeople(nobody, [WELCOMER])).toEqual({ who: "live-holders", because: "a-role-holds-it", holders: [WELCOMER] });
    // With nobody in the welcoming role either, it stays the ballot it was.
    expect(withOnboardingPeople(nobody, [])).toBe(nobody);
  });

  /*
   * THE COMMUNITY ROLE (Rye, 29 Nov 2026: "1. Community building steward"): `org.community_role`, empty by default. Its
   * people join the welcoming role's in the one union the deciders read (`applicantDeciderPeople`), by the same
   * people-only filter, and in nothing the welcoming role keeps for itself (`welcomesPeople`, `welcomesPeopleToRead`).
   */
  it("the community role: its people, never its agent, join the deciders' union and nothing the welcoming role keeps", async () => {
    const COMMONER = "u-or-commoner";
    const COMMUNITY_AGENT = "u-or-community-agent";
    for (const id of [COMMONER, COMMUNITY_AGENT]) await q("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [id, id, `${id}@example.test`]);
    const community = await createOrgRole(pool, { id: "or-role-community", name: "Community Building Steward", seats: 4, aim: "Build the community." });
    expect(await seatHolder(pool, community, { userId: COMMONER, seasonId: "s-now" })).toMatchObject({ ok: true });
    expect(await seatHolder(pool, community, { userId: COMMUNITY_AGENT, seasonId: "s-now" })).toMatchObject({ ok: true });
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [COMMUNITY_AGENT]);
    const named = async (value: string) => {
      await q("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
      await loadVariables(pool);
    };
    await variable(welcome);
    try {
      // The platform names no village's chart: nobody until a village names its role.
      await named("");
      expect(await communityPeople(pool)).toEqual([]);
      expect(await applicantDeciderPeople(pool)).toEqual([WELCOMER]);
      await named(community);
      expect(await communityPeople(pool)).toEqual([COMMONER]);
      expect((await applicantDeciderPeople(pool)).sort()).toEqual([COMMONER, WELCOMER].sort());
      const deciders = await applicationDeciders({ getPool: () => pool, liveHoldersOf: async (cap) => (cap === "org.seat" ? seatPowerHolders() : []) });
      expect(deciders.sort()).toEqual([COMMONER, STEWARD, WELCOMER].sort());
      expect(deciders).not.toContain(COMMUNITY_AGENT);
      // Handed to the village: the community role decides "before the village is handed the placing power", so its
      // people move no stage once the village holds org.seat. The welcoming role and the power's holders stay.
      await q("INSERT INTO capability_holding (capability, holder_role_id) VALUES ('org.seat', 'village')");
      const handed = await applicationDeciders({ getPool: () => pool, liveHoldersOf: async (cap) => (cap === "org.seat" ? seatPowerHolders() : []) });
      expect(handed.sort()).toEqual([STEWARD, WELCOMER].sort());
      await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
      // The welcoming role's own doors: never hers.
      expect(await welcomesPeople({ headers: {} }, pool, { id: COMMONER })).toBe(false);
      expect(await welcomesPeopleToRead(pool, { id: COMMONER })).toBe(false);
      // The record names the role each decided through, the welcoming role first, and nothing for the power's holder.
      expect(await deciderAuthority(pool, COMMONER, [STEWARD])).toMatchObject({ authority: `org.community_role@${community}`, roleName: "Community Building Steward" });
      expect(await deciderAuthority(pool, WELCOMER, [STEWARD])).toMatchObject({ authority: `org.onboarding_role@${welcome}` });
      expect(await deciderAuthority(pool, STEWARD, [STEWARD])).toBeNull();
      expect(await deciderAuthority(pool, COMMUNITY_AGENT, [STEWARD])).toBeNull();
    } finally {
      await q("DELETE FROM capability_holding WHERE capability = 'org.seat'");
      await named("");
    }
  });
});
