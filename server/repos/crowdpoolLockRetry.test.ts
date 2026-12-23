/**
 * K50 finding 1 (a) and finding 8, without a database: `underCampaignLock` on a pool runs its transaction again when it
 * lost a race (a deadlock, a lock wait, MariaDB's ER_CHECKREAD), three times at most, and never on anything else; and a
 * press that takes a lot holds the campaign row exclusively.
 */
import { describe, expect, it } from "vitest";
import { CAMPAIGN_LOCK_TRIES, underCampaignLock } from "./crowdpoolOffers";
import { CampaignGoneError, replaceNeeds, withCampaignWrite } from "./crowdpool";
import { deliveryStore } from "./flowStore";
import { setDeliveryPaused } from "../lib/crowdpoolDelivery";

/** A pool whose every connection records its statements and answers each lock with its row. */
function fakePool() {
  const sql: string[] = [];
  const tx = { begun: 0, committed: 0, rolledBack: 0 };
  const conn = {
    async query(q: string, args: unknown[] = []) {
      sql.push(q);
      return [[{ id: args[0] }], []];
    },
    async beginTransaction() {
      tx.begun++;
    },
    async commit() {
      tx.committed++;
    },
    async rollback() {
      tx.rolledBack++;
    },
    release() {},
  };
  return { pool: { getConnection: async () => conn, query: conn.query } as any, sql, tx };
}
const race = (code: string) => Object.assign(new Error(code), { code });

describe("underCampaignLock on a pool", () => {
  it("runs the whole transaction again after a lost race, and answers once it lands", async () => {
    const { pool, tx } = fakePool();
    let runs = 0;
    const out = await underCampaignLock(pool, "camp", "o1", async () => {
      runs++;
      if (runs < CAMPAIGN_LOCK_TRIES) throw race(runs === 1 ? "ER_LOCK_DEADLOCK" : "ER_CHECKREAD");
      return "landed";
    });
    expect([out, runs, CAMPAIGN_LOCK_TRIES]).toEqual([{ ok: true, value: "landed" }, 3, 3]);
    expect(tx).toEqual({ begun: 3, committed: 1, rolledBack: 2 });
  });

  it("gives up after three lost races, with the race's own error", async () => {
    const { pool, tx } = fakePool();
    let runs = 0;
    await expect(
      underCampaignLock(pool, "camp", null, async () => {
        runs++;
        throw race("ER_LOCK_WAIT_TIMEOUT");
      }),
    ).rejects.toMatchObject({ code: "ER_LOCK_WAIT_TIMEOUT" });
    expect([runs, tx.committed]).toEqual([3, 0]);
  });

  it("never runs again after an error that is no race", async () => {
    const { pool } = fakePool();
    let runs = 0;
    await expect(
      underCampaignLock(pool, "camp", "o1", async () => {
        runs++;
        throw Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
      }),
    ).rejects.toMatchObject({ code: "ER_DUP_ENTRY" });
    expect(runs).toBe(1);
  });

  it("holds the campaign row shared, or exclusively for a press that takes a lot, before the offer's", async () => {
    for (const exclusive of [false, true]) {
      const { pool, sql } = fakePool();
      await underCampaignLock(pool, "camp", "o1", async () => "x", { exclusive });
      expect(sql.map((q) => q.replace(/\s+/g, " ")), String(exclusive)).toEqual([
        `SELECT \`id\` FROM \`crowdpool_campaigns\` WHERE \`id\` = ? ${exclusive ? "FOR UPDATE" : "LOCK IN SHARE MODE"}`,
        "SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? AND `campaign_id` = ? FOR UPDATE",
      ]);
    }
  });
});

describe("K50 finding 4: a campaign write on a campaign a TEST removal took", () => {
  /** A pool whose campaign row is gone: its exclusive lock finds nothing. */
  const gonePool = () => {
    const sql: string[] = [];
    const conn = {
      async query(q: string) {
        sql.push(q.replace(/\s+/g, " "));
        return /^SELECT/.test(q) ? [[], []] : [{ affectedRows: 1, insertId: 0 }, []];
      },
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
    };
    return { pool: { getConnection: async () => conn } as any, sql };
  };

  it("throws CampaignGoneError once the lock finds no row, and writes nothing after it", async () => {
    const one = gonePool();
    let ran = false;
    await expect(withCampaignWrite(one.pool, "camp", async () => (ran = true))).rejects.toBeInstanceOf(CampaignGoneError);
    expect(ran).toBe(false);
    const two = gonePool();
    await expect(replaceNeeds(two.pool, "camp", [])).rejects.toBeInstanceOf(CampaignGoneError);
    expect(two.sql).toEqual(["SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE"]);
  });
});

describe("K50 finding 3: a delivery's press takes the offer's row first", () => {
  it("reads the delivery's offer before its transaction, then locks the offer before the delivery and its part", async () => {
    const said: string[] = [];
    const conn = {
      async query(q: string) {
        said.push(q.replace(/\s+/g, " ").slice(0, 60));
        return [[], []];
      },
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
    };
    const pool = {
      async query(q: string) {
        said.push(`pool: ${q.slice(0, 50)}`);
        return [[{ offer_id: "o1" }], []];
      },
      getConnection: async () => conn,
    } as any;
    const r = await setDeliveryPaused({ pool, store: deliveryStore } as any, { deliveryId: "d1", paused: true });
    expect(r).toEqual({ ok: false, code: "NOT_FOUND" });
    expect(said.slice(0, 4)).toEqual([
      "pool: SELECT offer_id FROM crowdpool_deliveries WHERE id",
      "BEGIN",
      "SELECT id FROM crowdpool_offers WHERE id = ? FOR UPDATE",
      "SELECT d.id, d.offer_id, d.part_id, d.due_on, d.value_minor,",
    ]);
  });
});
