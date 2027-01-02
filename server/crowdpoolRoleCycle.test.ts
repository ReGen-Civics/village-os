/**
 * K5, ONE PERIOD, ONE POSTING (crowdpool program, PROGRAM.md K5). A seat held
 * on a crowdpooling-tagged application (server/lib/crowdpoolRoles.ts) is paid
 * its Earned Equity by the crowdpool's own delivery postings, and no Credits
 * (S2). So the hourly role-cycle mint (`runSettlement`, server/lib/economy.ts)
 * pays it neither, while an untagged seat on the same role is paid as always.
 *
 * Built on the harness server/flatRoleMint.test.ts uses. Every name is fake.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CREDITS, ensureVoiceToken, runSettlement, villageId } from "./lib/economy";
import { loadTokenRegistry, memberAccount } from "./lib/ledger";
import { loadVariables } from "./lib/variables";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";

const configured = testDbConfigured();

describe.skipIf(!configured)("K5: the role-cycle mint pays a crowdpool seat no Earned Equity and no Credits", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    await loadVariables(pool);
    await ensureVoiceToken(pool, "Village Voice");
    await loadTokenRegistry(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  const member = async (id: string) => {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
    await q("INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?,?,?,?,0)", [memberAccount(id), "member", id, id]);
  };
  /** A seat on an adopted application with no money in its terms, tagged or not. */
  const seatOn = async (seatId: string, roleId: string, userId: string, appId: string, tag: string | null) => {
    await q(
      "INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `settings_json`, `settings_hash`, `term_ends_at`, `status`, `tag`) VALUES (?,?,?,?,?,?,?, 'adopted', ?)",
      [appId, userId, userId, JSON.stringify([roleId]), JSON.stringify({ v: 1, clocks: { commitmentPct: 50 } }), "h", "2030-01-01 00:00:00", tag],
    );
    await q(
      "INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `is_example`, `application_id`) VALUES (?,?,'member',?,?,0,?)",
      [seatId, roleId, userId, userId, appId],
    );
  };
  const rolePayTo = async (userId: string) =>
    (await q("SELECT `token_type`, `amount` FROM `token_ledger` WHERE `source` = 'role_cycle' AND `to_account` = ?", [memberAccount(userId)])).map((r) => String(r.token_type));

  it("pays the untagged seat its role's Credits and the crowdpool seat nothing of it", async () => {
    // The role reads its amount from its own list: 100 Credits a seat a cycle.
    await q(
      "INSERT INTO `mint_rules` (`id`, `village_id`, `trigger`, `token_slug`, `amount`, `ceiling`, `recipient`, `enabled`, `effective_from_cycle`) VALUES ('k5-credits', ?, 'role.cycle', ?, NULL, 250, 'holder', 1, 0)",
      [villageId(), CREDITS],
    );
    await q("INSERT INTO `org_roles` (`id`, `name`, `value_tokens`) VALUES ('k5-role', 'k5-role', ?)", [JSON.stringify([{ token: CREDITS, amount: 100 }])]);
    await member("k5-plain");
    await member("k5-crowd");
    await seatOn("k5-seat-plain", "k5-role", "k5-plain", "sa-k5plainrc000001", null);
    await seatOn("k5-seat-crowd", "k5-role", "k5-crowd", "sa-k5crowdrc000001", "crowdpooling");

    await runSettlement(pool, new Date());
    // CONTROL: the same role, the same terms, untagged: paid as it always was.
    expect(await rolePayTo("k5-plain")).toEqual([CREDITS]);
    // The crowdpool seat: its work is paid once, by the crowdpool.
    expect(await rolePayTo("k5-crowd")).toEqual([]);
  });
});
