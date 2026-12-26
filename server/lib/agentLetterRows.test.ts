/** The rows kept between a letters preview and its second call: how many, how long, for whom, and never the token itself. */
import { describe, expect, it } from "vitest";
import { createKeptLetterRows, KEPT_IN_ALL, KEPT_PER_HOLDER } from "./agentLetterRows";

const row = (n: number) => ({ ref: `op-${String(n).padStart(20, "0")}`, act: "reply" as const, subject: "Hello", body: `Letter ${n}` });

describe("the rows of a letters preview, kept for its second call", () => {
  it("gives them back to the same holder and token, as they were, and to nobody else", () => {
    const k = createKeptLetterRows();
    const rows = [row(1)];
    k.keep("ana", "t1", rows);
    rows[0]!.body = "changed after";
    expect(k.take("ana", "t1")).toEqual([row(1)]);
    k.take("ana", "t1")![0]!.body = "changed in the answer";
    expect(k.take("ana", "t1")).toEqual([row(1)]);
    expect([k.take("ben", "t1"), k.take("ana", "t2")]).toEqual([null, null]);
    k.drop("ben", "t1");
    expect(k.take("ana", "t1")).not.toBeNull();
    k.drop("ana", "t1");
    expect(k.take("ana", "t1")).toBeNull();
  });

  it("forgets them when the token's time ends", () => {
    let t = 0;
    const k = createKeptLetterRows(() => t, 1000);
    k.keep("ana", "t1", [row(1)]);
    t = 999;
    expect(k.take("ana", "t1")).not.toBeNull();
    t = 1000;
    expect([k.take("ana", "t1"), k.size()]).toEqual([null, 0]);
  });

  it("holds a few for each person and a bounded number in all, dropping the oldest first", () => {
    const k = createKeptLetterRows();
    for (let i = 0; i <= KEPT_PER_HOLDER; i++) k.keep("ana", `t${i}`, [row(i)]);
    expect([k.size(), k.take("ana", "t0"), k.take("ana", "t1") !== null]).toEqual([KEPT_PER_HOLDER, null, true]);
    for (let i = 0; i < KEPT_IN_ALL + 5; i++) k.keep(`p${i}`, "t", [row(i)]);
    expect([k.size(), k.take("ana", `t${KEPT_PER_HOLDER}`), k.take(`p${KEPT_IN_ALL + 4}`, "t") !== null]).toEqual([KEPT_IN_ALL, null, true]);
  });
});
