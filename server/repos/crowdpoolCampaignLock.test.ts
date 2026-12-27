/**
 * K39 c (ADV round 6, Q5): the person's yes takes its campaign row under a SHARED lock before its offer's, so every write
 * that changes what the yes judges takes that row EXCLUSIVELY first: the row itself (one UPDATE), its lot table, its
 * categories, and which lots are live. One order everywhere, campaign then the rest, so no two wait on each other in a
 * ring. Held here without a database, on a stand-in pool whose connection records each statement in order; that the
 * locks block as MySQL says is the database's.
 */
import { describe, expect, it } from "vitest";
import { confirmLots, lockCampaignShared, mergeCategories, replaceLotTable } from "./crowdpool";

function standInPool() {
  const said: string[] = [];
  const conn = {
    async beginTransaction() {
      said.push("BEGIN");
    },
    async commit() {
      said.push("COMMIT");
    },
    async rollback() {
      said.push("ROLLBACK");
    },
    release() {},
    async query(sql: string, args: unknown[] = []) {
      // K53 point 7: a press's own lock-wait cap and its restore, tested on their own in crowdpoolLockRetry.test.ts.
      if (/innodb_lock_wait_timeout/.test(sql)) return [{ affectedRows: 0 }, []];
      said.push(sql.replace(/\s+/g, " ").trim());
      // K50 finding 4: the campaign row's exclusive lock finds its row (a campaign write refuses one that is gone).
      if (/FROM `crowdpool_campaigns` WHERE `id` = \? FOR UPDATE/.test(sql)) return [[{ id: args[0] }], []];
      if (/^SELECT/.test(sql)) return [[], []];
      return [{ affectedRows: 1 }, []];
    },
  };
  return { pool: { getConnection: async () => conn } as any, conn: conn as any, said };
}

const CAMPAIGN_FOR_UPDATE = "SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE";
/** The statements after BEGIN: the first must be the campaign row, taken exclusively. */
const afterBegin = (said: string[]) => said.slice(said.indexOf("BEGIN") + 1);

describe("K39 c: every settings write takes the campaign row first", () => {
  it("the yes's own lock is shared, on the campaign row", async () => {
    const { conn, said } = standInPool();
    await lockCampaignShared(conn, "camp");
    expect(said).toEqual(["SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? LOCK IN SHARE MODE"]);
  });

  it("rewriting the lot table takes the campaign row before it touches a category or a lot", async () => {
    const { pool, said } = standInPool();
    await replaceLotTable(pool, "camp", [{ id: "cat-a", label: "A", minimumMinor: 100 }] as any, [], "u-steward");
    expect(afterBegin(said)[0]).toBe(CAMPAIGN_FOR_UPDATE);
    expect(said.at(-1)).toBe("COMMIT");
  });

  it("merging categories takes the campaign row before the categories' own lock", async () => {
    const { pool, said } = standInPool();
    await mergeCategories(pool, "camp", [{ id: "cat-a", label: "A", minimumMinor: 100 }] as any);
    expect(afterBegin(said)[0]).toBe(CAMPAIGN_FOR_UPDATE);
    expect(afterBegin(said)[1]).toMatch(/FROM `crowdpool_lot_categories`.*FOR UPDATE$/);
  });

  it("confirming lots (they become live, and may move an assigned lot's minimum) takes the campaign row first", async () => {
    const { pool, said } = standInPool();
    expect(await confirmLots(pool, "camp", ["a1"], "u-steward")).toBe(1);
    expect(afterBegin(said)).toEqual([CAMPAIGN_FOR_UPDATE, expect.stringMatching(/^UPDATE `crowdpool_lots`/), "COMMIT"]);
    // Nothing to confirm takes no lock at all.
    const quiet = standInPool();
    expect(await confirmLots(quiet.pool, "camp", [], "u-steward")).toBe(0);
    expect(quiet.said).toEqual([]);
  });
});
