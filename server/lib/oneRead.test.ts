import type { Pool } from "mysql2/promise";
import { describe, expect, it, vi } from "vitest";
import { askOnce, fewAtOnce, oneRead } from "./oneRead";

/** A pool that answers every SELECT with one row holding how many questions it had been asked, and counts them. */
function countingPool() {
  let n = 0;
  const query = vi.fn(async (_sql: unknown, _values?: unknown) => [[{ n: ++n, at: new Date(0) }], ["fields"]]);
  const getConnection = vi.fn(async () => ({ release() {} }));
  return { pool: { query, execute: query, getConnection, end: () => "ended" } as unknown as Pool, query, getConnection };
}
const first = async (p: Pool, sql: string, values?: unknown[]) => ((await p.query(sql, values)) as unknown as [Array<Record<string, unknown>>])[0];

describe("one answer asks each question once", () => {
  it("asks once for the same words and values, also when both ask at the same moment", async () => {
    const { pool, query } = countingPool();
    const p = oneRead(pool);
    const [a, b] = await Promise.all([first(p, "SELECT id FROM org_roles WHERE id = ?", ["x"]), first(p, "SELECT id FROM org_roles WHERE id = ?", ["x"])]);
    expect(a).toEqual(b);
    expect(query).toHaveBeenCalledTimes(1);
    // Other values, and other words, are other questions.
    await first(p, "SELECT id FROM org_roles WHERE id = ?", ["y"]);
    await first(p, "SELECT name FROM org_roles WHERE id = ?", ["x"]);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("gives every asker rows of its own", async () => {
    const { pool } = countingPool();
    const p = oneRead(pool);
    const mine = await first(p, "SELECT 1");
    mine[0].n = "changed";
    mine.push({ n: "added" });
    const theirs = await first(p, "SELECT 1");
    expect(theirs).toEqual([{ n: 1, at: new Date(0) }]);
  });

  it("asks again after a read that failed", async () => {
    const { pool, query } = countingPool();
    query.mockRejectedValueOnce(new Error("lost the connection"));
    const p = oneRead(pool);
    await expect(first(p, "SELECT 1")).rejects.toThrow("lost the connection");
    expect((await first(p, "SELECT 1"))[0].n).toBe(1);
  });

  it("never reads past a write, a lock or a connection somebody took", async () => {
    const { pool, query, getConnection } = countingPool();
    const p = oneRead(pool);
    const now = async () => (await first(p, "SELECT 1"))[0].n;
    expect(await now()).toBe(1);
    expect(await now()).toBe(1);
    await p.query("UPDATE org_roles SET name = ?", ["x"]);
    expect(await now()).toBe(3);
    await p.query("SELECT id FROM org_roles FOR UPDATE");
    expect(await now()).toBe(5);
    await p.getConnection();
    expect(getConnection).toHaveBeenCalledTimes(1);
    expect(await now()).toBe(6);
    // A SELECT that locks or answers something new each time is asked every time.
    const before = query.mock.calls.length;
    for (const sql of ["SELECT id FROM t FOR UPDATE", "SELECT UUID()", "SELECT GET_LOCK('a', 1)"]) for (const _ of [1, 2]) await p.query(sql);
    expect(query.mock.calls.length - before).toBe(6);
  });

  it("leaves everything else of the pool as it is", () => {
    expect((oneRead(countingPool().pool) as unknown as { end(): string }).end()).toBe("ended");
  });

  it("forgets with the answer it was made for", async () => {
    const { pool, query } = countingPool();
    await first(oneRead(pool), "SELECT 1");
    await first(oneRead(pool), "SELECT 1");
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe("a question that is no SQL", () => {
  it("is asked once for each name, and again after it failed", async () => {
    const ask = vi.fn(async (name: string) => [name]);
    const once = askOnce(ask);
    expect(await Promise.all([once("org.seat"), once("org.seat"), once("org.run")])).toEqual([["org.seat"], ["org.seat"], ["org.run"]]);
    expect(ask).toHaveBeenCalledTimes(2);
    ask.mockRejectedValueOnce(new Error("no"));
    await expect(once("later")).rejects.toThrow("no");
    expect(await once("later")).toEqual(["later"]);
  });
});

describe("a few at a time", () => {
  it("keeps every answer in its place and never works on more than it may", async () => {
    let busy = 0;
    let most = 0;
    const out = await fewAtOnce([5, 1, 4, 2, 3, 6, 7], 3, async (n) => {
      most = Math.max(most, ++busy);
      await new Promise((done) => setTimeout(done, n));
      busy--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 60, 70]);
    expect(most).toBe(3);
    expect(await fewAtOnce([], 3, async () => 1)).toEqual([]);
  });

  it("fails when one of them fails, as a loop would", async () => {
    await expect(fewAtOnce([1, 2, 3], 2, async (n) => { if (n === 2) throw new Error("two"); return n; })).rejects.toThrow("two");
  });
});
