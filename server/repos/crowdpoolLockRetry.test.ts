/**
 * K50 finding 1 (a) and finding 8, without a database: `underCampaignLock` on a pool runs its transaction again when it
 * lost a race (a deadlock, a lock wait, MariaDB's ER_CHECKREAD), three times at most, and never on anything else; and a
 * press that takes a lot holds the campaign row exclusively.
 */
import { describe, expect, it } from "vitest";
import { CAMPAIGN_LOCK_TRIES, underCampaignLock } from "./crowdpoolOffers";
import {
  CAMPAIGN_WRITE_TRIES,
  CampaignBusyError,
  CampaignGoneError,
  confirmLots,
  heldLockName,
  inTransaction,
  PRESS_LOCK_WAIT_SECONDS,
  replaceNeeds,
  replaceValueGuides,
  setCategoryDescription,
  setTestMark,
  shareCampaignIf,
  takeNamedLocks,
  withCampaignWrite,
} from "./crowdpool";
import { deliveryStore } from "./flowStore";
import { setDeliveryPaused } from "../lib/crowdpoolDelivery";

/**
 * A pool whose every connection records its statements and answers each lock with its row. K53 point 7: a press's own
 * lock-wait statements are kept apart (`session`), and how the connection went back (`released`, `destroyed`).
 */
function fakePool(o: { restoreFails?: boolean } = {}) {
  const sql: string[] = [];
  const session: string[] = [];
  const tx = { begun: 0, committed: 0, rolledBack: 0, released: 0, destroyed: 0 };
  const conn = {
    async query(q: string, args: unknown[] = []) {
      if (/innodb_lock_wait_timeout/.test(q)) {
        session.push(q);
        if (o.restoreFails && /= @crowdpool_lock_wait$/.test(q)) throw new Error("connection lost");
        return [{ affectedRows: 0 }, []];
      }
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
    release() {
      tx.released++;
    },
    destroy() {
      tx.destroyed++;
    },
  };
  return { pool: { getConnection: async () => conn, query: conn.query } as any, sql, session, tx };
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
    expect(tx).toEqual({ begun: 3, committed: 1, rolledBack: 2, released: 3, destroyed: 0 });
  });

  it("gives up after three lost races, with the race's own error", async () => {
    const { pool, tx } = fakePool();
    let runs = 0;
    await expect(
      underCampaignLock(pool, "camp", null, async () => {
        runs++;
        throw race("ER_LOCK_DEADLOCK");
      }),
    ).rejects.toMatchObject({ code: "ER_LOCK_DEADLOCK" });
    expect([runs, tx.committed]).toEqual([3, 0]);
  });

  it("K53 point 7: a lock wait that ran out is busy at once, never asked again (it already waited its 5 s)", async () => {
    const { pool, tx } = fakePool();
    let runs = 0;
    const out = await underCampaignLock(pool, "camp", "o1", async () => {
      runs++;
      throw race("ER_LOCK_WAIT_TIMEOUT");
    });
    expect([out, runs, tx.committed, tx.rolledBack]).toEqual([{ ok: false, gone: "busy" }, 1, 0, 1]);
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

describe("K53 points 6 and 7: a campaign write asks a lost race again, and every press caps its lock wait", () => {
  it("withCampaignWrite runs the whole transaction again after a lost race, three tries in all", async () => {
    const { pool, tx } = fakePool();
    let runs = 0;
    const out = await withCampaignWrite(pool, "camp", async () => {
      runs++;
      if (runs < CAMPAIGN_WRITE_TRIES) throw race(runs === 1 ? "ER_LOCK_DEADLOCK" : "ER_CHECKREAD");
      return "landed";
    });
    expect([out, runs, CAMPAIGN_WRITE_TRIES]).toEqual(["landed", 3, 3]);
    expect([tx.begun, tx.committed, tx.rolledBack]).toEqual([3, 1, 2]);
    // The last loss throws the race's own error.
    let lost = 0;
    await expect(withCampaignWrite(pool, "camp", async () => (lost++, Promise.reject(race("ER_LOCK_DEADLOCK"))))).rejects.toMatchObject({ code: "ER_LOCK_DEADLOCK" });
    expect(lost).toBe(3);
  });

  it("withCampaignWrite answers a lock wait that ran out as busy at once, never asked again", async () => {
    const { pool } = fakePool();
    let runs = 0;
    await expect(withCampaignWrite(pool, "camp", async () => (runs++, Promise.reject(race("ER_LOCK_WAIT_TIMEOUT"))))).rejects.toBeInstanceOf(CampaignBusyError);
    expect(runs).toBe(1);
  });

  it("caps the lock wait for the transaction and puts it back before the connection is released; one it cannot put back is destroyed", async () => {
    const kept = fakePool();
    await underCampaignLock(kept.pool, "camp", "o1", async () => "x");
    expect(kept.session).toEqual([
      "SET @crowdpool_lock_wait = @@SESSION.innodb_lock_wait_timeout",
      `SET SESSION innodb_lock_wait_timeout = ${PRESS_LOCK_WAIT_SECONDS}`,
      "SET SESSION innodb_lock_wait_timeout = @crowdpool_lock_wait",
    ]);
    expect([PRESS_LOCK_WAIT_SECONDS, kept.tx.released, kept.tx.destroyed]).toEqual([5, 1, 0]);
    const lost = fakePool({ restoreFails: true });
    await withCampaignWrite(lost.pool, "camp", async () => "x");
    expect([lost.tx.committed, lost.tx.released, lost.tx.destroyed]).toEqual([1, 0, 1]);
  });
});

describe("K50 finding 4: a campaign write on a campaign a TEST removal took", () => {
  /** A pool whose campaign row is gone: its exclusive lock finds nothing. */
  const gonePool = () => {
    const sql: string[] = [];
    const conn = {
      async query(q: string) {
        // K53 point 7: a press's own lock-wait statements, tested on their own above.
        if (/innodb_lock_wait_timeout/.test(q)) return [{ affectedRows: 0 }, []];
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
        // K56 point 5: a delivery press caps its own lock wait too; those statements are tested on their own below.
        if (/innodb_lock_wait_timeout/.test(q)) return [{ affectedRows: 0 }, []];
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

describe("K56 point 6 (the review's A7): every campaign write asks a lost race again", () => {
  /** A pool whose first transaction loses a race (a deadlock) at its first write, after the campaign row's lock. */
  const losesOnce = () => {
    const tx = { begun: 0, committed: 0, rolledBack: 0 };
    let lost = false;
    const conn = {
      async query(q: string, args: unknown[] = []) {
        if (/innodb_lock_wait_timeout/.test(q)) return [{ affectedRows: 0 }, []];
        if (/^SELECT/.test(q)) return [[{ id: args[0], n: 0, shared: 0 }], []];
        if (!lost) {
          lost = true;
          throw race("ER_LOCK_DEADLOCK");
        }
        return [{ affectedRows: 1, insertId: 0 }, []];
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
      destroy() {},
    };
    return { pool: { getConnection: async () => conn, query: conn.query } as any, tx };
  };
  const doors: Array<[string, (pool: any) => Promise<unknown>]> = [
    ["the needs", (p) => replaceNeeds(p, "camp", [])],
    ["the value guides", (p) => replaceValueGuides(p, "camp", {})],
    ["a category's description", (p) => setCategoryDescription(p, "camp", "cat-a", "Words.")],
    ["confirming lots", (p) => confirmLots(p, "camp", ["a1"], "u-steward")],
    ["the share switch", (p) => shareCampaignIf(p, "camp", false)],
    ["the TEST mark", (p) => setTestMark(p, "camp", false, "u-steward")],
  ];
  it.each(doors)("%s: the whole transaction again after a lost race, and it lands", async (_name, door) => {
    const { pool, tx } = losesOnce();
    await door(pool);
    expect([tx.begun, tx.rolledBack, tx.committed]).toEqual([2, 1, 1]);
  });
});

describe("K56 point 2 (the review's A2): named locks, one an account, released with the transaction", () => {
  /** A pool whose one connection grants a named lock as `granted` says, and records what it was asked. */
  const lockPool = (granted: (name: string) => boolean = () => true, o: { releaseFails?: boolean } = {}) => {
    const said: string[] = [];
    const tx = { committed: 0, rolledBack: 0, released: 0, destroyed: 0 };
    const conn = {
      async query(q: string, args: unknown[] = []) {
        if (/innodb_lock_wait_timeout/.test(q)) return [{ affectedRows: 0 }, []];
        if (/^SELECT GET_LOCK/.test(q)) {
          said.push(`GET_LOCK ${args[0]} ${args[1]}`);
          return [[{ got: granted(String(args[0])) ? 1 : 0 }], []];
        }
        said.push(q);
        if (o.releaseFails && /RELEASE_ALL_LOCKS/.test(q)) throw new Error("connection lost");
        return [[], []];
      },
      async beginTransaction() {},
      async commit() {
        tx.committed++;
      },
      async rollback() {
        tx.rolledBack++;
      },
      release() {
        tx.released++;
      },
      destroy() {
        tx.destroyed++;
      },
    };
    return { pool: { getConnection: async () => conn } as any, said, tx };
  };
  const RELEASE = "SELECT RELEASE_ALL_LOCKS()";

  it("takes each name once, in sorted order, waiting at most 5 s for each, and lets them all go once it commits", async () => {
    const { pool, said, tx } = lockPool();
    await inTransaction(pool, (conn) => takeNamedLocks(conn, ["n-b", "n-a", "n-b"]));
    expect(said).toEqual([`GET_LOCK n-a ${PRESS_LOCK_WAIT_SECONDS}`, `GET_LOCK n-b ${PRESS_LOCK_WAIT_SECONDS}`, RELEASE]);
    expect([tx.committed, tx.released]).toEqual([1, 1]);
  });

  it("one not granted is busy, and those taken go with the rollback; so do they when the press throws after them", async () => {
    const busy = lockPool((name) => name !== "n-b");
    await expect(inTransaction(busy.pool, (conn) => takeNamedLocks(conn, ["n-b", "n-a"]))).rejects.toBeInstanceOf(CampaignBusyError);
    expect(busy.said).toEqual([`GET_LOCK n-a ${PRESS_LOCK_WAIT_SECONDS}`, `GET_LOCK n-b ${PRESS_LOCK_WAIT_SECONDS}`, RELEASE]);
    expect([busy.tx.rolledBack, busy.tx.released]).toEqual([1, 1]);
    const thrown = lockPool();
    await expect(
      inTransaction(thrown.pool, async (conn) => {
        await takeNamedLocks(conn, ["n-a"]);
        throw new Error("the press's own error");
      }),
    ).rejects.toThrow("the press's own error");
    expect(thrown.said).toEqual([`GET_LOCK n-a ${PRESS_LOCK_WAIT_SECONDS}`, RELEASE]);
  });

  it("asks nothing when no account holds any, and destroys a connection whose locks it cannot let go", async () => {
    const none = lockPool();
    await inTransaction(none.pool, (conn) => takeNamedLocks(conn, []));
    expect(none.said).toEqual([]);
    const lost = lockPool(() => true, { releaseFails: true });
    await inTransaction(lost.pool, (conn) => takeNamedLocks(conn, ["n-a"]));
    expect([lost.tx.committed, lost.tx.released, lost.tx.destroyed]).toEqual([1, 0, 1]);
  });

  it("names an account's lock by a digest of its id, within the server's 64 characters", () => {
    const a = heldLockName("u-wren");
    expect(a).toBe(heldLockName("u-wren"));
    expect(a).not.toBe(heldLockName("u-ana"));
    expect(a).not.toContain("wren");
    expect(a.length).toBeLessThanOrEqual(64);
  });
});

describe("K56 point 5 (the review's A5): a delivery's transaction caps its lock wait as a campaign's does", () => {
  it("sets 5 s for the transaction and puts the connection's own wait back; one it cannot put back is destroyed", async () => {
    const run = async (restoreFails: boolean) => {
      const session: string[] = [];
      const tx = { released: 0, destroyed: 0 };
      const conn = {
        async query(q: string) {
          if (/innodb_lock_wait_timeout/.test(q)) {
            session.push(q);
            if (restoreFails && /= @crowdpool_lock_wait$/.test(q)) throw new Error("connection lost");
            return [{ affectedRows: 0 }, []];
          }
          return [[], []];
        },
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {
          tx.released++;
        },
        destroy() {
          tx.destroyed++;
        },
      };
      const pool = { query: async () => [[{ offer_id: "o1" }], []], getConnection: async () => conn } as any;
      expect(await setDeliveryPaused({ pool, store: deliveryStore } as any, { deliveryId: "d1", paused: true })).toEqual({ ok: false, code: "NOT_FOUND" });
      return { session, tx };
    };
    const kept = await run(false);
    expect(kept.session).toEqual([
      "SET @crowdpool_lock_wait = @@SESSION.innodb_lock_wait_timeout",
      `SET SESSION innodb_lock_wait_timeout = ${PRESS_LOCK_WAIT_SECONDS}`,
      "SET SESSION innodb_lock_wait_timeout = @crowdpool_lock_wait",
    ]);
    expect([kept.tx.released, kept.tx.destroyed]).toEqual([1, 0]);
    const lost = await run(true);
    expect([lost.tx.released, lost.tx.destroyed]).toEqual([0, 1]);
  });
});
