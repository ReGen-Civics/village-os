/**
 * THE SEAL, WITH NOTHING BEHIND IT: no database and no server, which is how an
 * outsider meets it. Each way of bending a file is its own case.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ABOUT_FILE, NO_SEAL_BEFORE, SEAL_FORMAT, accountCode, checkChain, checkFile, checkMine, checkRow, headerText, keyCode, leavesOf, lineOf, pathsFor, readHeader, readLine, rootOf,
  sealIn, sealOf, sealWords, type MyMoon, type SealedFile, type SealedRow,
} from "./hyphaSeal";

const plain = (s: string) => createHash("sha256").update(s).digest("hex");
const row = (n: number, over: Partial<SealedRow> = {}): SealedRow => ({
  id: `led-${n}`, at: "2026-12-01T10:00:00.000Z", from: "sys:mint", to: "a".repeat(32), token: "beans", amount: String(100 + n), key: "b".repeat(32), ...over,
});
async function make(rows: SealedRow[], over: { moon?: string; previous?: string } = {}): Promise<SealedFile> {
  const pairs = rows.map((r, i): [string, string] => [`salt${i}`, lineOf(r)]);
  const header = headerText({ moon: over.moon ?? "lunar-1", until: "2026-12-10T00:00:00.000Z", rows: pairs.length, root: await rootOf(await leavesOf(pairs)), previous: over.previous ?? NO_SEAL_BEFORE });
  return { format: SEAL_FORMAT, about: [...ABOUT_FILE], header, seal: await sealOf(header), rows: pairs };
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i));

describe("a sealed file", () => {
  it("is what its own instructions say, worked out with nothing but sha256", async () => {
    const f = await make(rows(5));
    let level = f.rows.map(([salt, line]) => plain(`leaf\n${salt}\n${line}`));
    while (level.length > 1) {
      const up: string[] = [];
      for (let i = 0; i < level.length; i += 2) up.push(i + 1 < level.length ? plain(`node\n${level[i]}\n${level[i + 1]}`) : level[i]);
      level = up;
    }
    expect(f.header).toContain(`root: ${level[0]}`);
    expect(plain(f.header)).toBe(f.seal);
    expect(await checkFile(JSON.parse(JSON.stringify(f)))).toMatchObject({ ok: true, problems: [], seal: f.seal, header: { moon: "lunar-1", rows: 5 } });
  });

  it("holds for no rows, one row and every awkward number of them", async () => {
    for (const n of [0, 1, 2, 3, 7, 8, 9, 33]) expect((await checkFile(await make(rows(n)))).ok, `${n} rows`).toBe(true);
  });

  it("says so when a row is changed, taken out, added, swapped or given twice", async () => {
    const f = await make(rows(6));
    const bent = async (change: (c: SealedFile) => void) => {
      const c: SealedFile = JSON.parse(JSON.stringify(f));
      change(c);
      const got = await checkFile(c);
      expect(got.ok).toBe(false);
      return got.problems;
    };
    expect(await bent((c) => { c.rows[2][1] = lineOf(row(2, { amount: "999" })); })).toEqual(["root-differs"]);
    expect(await bent((c) => { c.rows[2][0] = "another"; })).toEqual(["root-differs"]);
    expect(await bent((c) => { c.rows.splice(1, 1); })).toEqual(["row-count-differs", "root-differs"]);
    expect(await bent((c) => { c.rows.push(["s", lineOf(row(99))]); })).toEqual(["row-count-differs", "root-differs"]);
    expect(await bent((c) => { [c.rows[0], c.rows[1]] = [c.rows[1], c.rows[0]]; })).toEqual(["root-differs"]);
    expect(await bent((c) => { c.rows.push([...c.rows[5]] as [string, string]); })).toContain("row-twice");
    expect(await bent((c) => { c.header = c.header.replace("rows: 6", "rows: 5"); })).toEqual(["seal-differs", "row-count-differs"]);
    expect(await bent((c) => { c.seal = NO_SEAL_BEFORE; })).toEqual(["seal-differs"]);
  });

  it("does not let a repeated last row share a root with the rows it repeats", async () => {
    const leaves = await leavesOf((await make(rows(3))).rows);
    expect(await rootOf([...leaves, leaves[2]])).not.toBe(await rootOf(leaves));
  });

  it("answers, and does not throw, for anything that is not one", async () => {
    for (const junk of [null, undefined, 7, "x", [], {}, { format: SEAL_FORMAT }, { format: "other", rows: [] }]) expect(await checkFile(junk)).toMatchObject({ ok: false, problems: ["not-a-sealed-file"] });
    expect(await checkFile({ format: SEAL_FORMAT, rows: [], header: "hello" })).toMatchObject({ problems: ["header-unreadable"] });
    const f = await make(rows(2));
    for (const line of [null, {}, ["a"], ["a", 1], ["s", "not json"], ["s", "[1,2]"], ["s", lineOf(row(1, { amount: "-5" }))], ["s", lineOf(row(1, { amount: "0100" }))], ["s", ` ${lineOf(row(1))}`]]) {
      expect((await checkFile({ ...f, rows: [f.rows[0], line] })).problems, JSON.stringify(line)).toContain("row-unreadable");
    }
  });

  it("names the seal before it, so a moon cannot be dropped or put in later", async () => {
    const one = await make(rows(2), { moon: "m1" });
    const two = await make([row(7)], { moon: "m2", previous: one.seal });
    const three = await make([row(8)], { moon: "m3", previous: two.seal });
    expect((await checkChain([one, two, three])).map((c) => c.ok)).toEqual([true, true, true]);
    expect((await checkChain([one, three]))[1].problems).toEqual(["chain-broken"]);
  });
});

describe("one line against a seal", () => {
  it("holds for every row at every size, and for no other row or seal", async () => {
    for (const n of [1, 2, 5, 8, 13]) {
      const f = await make(rows(n));
      const paths = await pathsFor(await leavesOf(f.rows), f.rows.map((_, i) => i));
      for (let i = 0; i < n; i++) {
        const proof = { salt: f.rows[i][0], line: f.rows[i][1], path: paths[i] };
        expect(await checkRow(f.header, f.seal, proof), `${i} of ${n}`).toBe(true);
        expect(await checkRow(f.header, f.seal, { ...proof, line: lineOf(row(i, { amount: "1" })) })).toBe(false);
        expect(await checkRow(f.header, NO_SEAL_BEFORE, proof)).toBe(false);
        if (n > 1) expect(await checkRow(f.header, f.seal, { ...proof, path: paths[i].slice(1) })).toBe(false);
      }
    }
  });

  it("never takes a joined pair for a line", async () => {
    const f = await make(rows(4));
    const leaves = await leavesOf(f.rows);
    expect(await checkRow(f.header, f.seal, { salt: leaves[0], line: leaves[1], path: [] })).toBe(false);
  });
});

describe("what a member is handed", () => {
  const account = "mem:ana";
  async function moon(): Promise<MyMoon> {
    const mine = await accountCode("my-salt", account);
    const all = [row(0, { to: mine }), row(1), row(2, { from: mine, to: "c".repeat(32) })];
    const f = await make(all);
    const paths = await pathsFor(await leavesOf(f.rows), [0, 2]);
    return { moon: "lunar-1", header: f.header, seal: f.seal, publishedRef: null, account, codeSalt: "my-salt", lines: [0, 2].map((i, k) => ({ salt: f.rows[i][0], line: f.rows[i][1], path: paths[k] })) };
  }

  it("says which lines are theirs, which way each went, and that all hold", async () => {
    const got = await checkMine([await moon()]);
    expect(got).toMatchObject({ lines: 2, good: 2 });
    expect(got.rows.map((r) => [r.id, r.came])).toEqual([["led-0", true], ["led-2", false]]);
  });

  it("does not count a line that was altered, or one written with somebody else's code", async () => {
    const m = await moon();
    m.lines[0].line = m.lines[0].line.replace('"100"', '"900"');
    expect(await checkMine([m])).toMatchObject({ lines: 2, good: 1 });
    expect(await checkMine([{ ...(await moon()), account: "mem:ben" }])).toMatchObject({ lines: 2, good: 0 });
    expect(await checkMine([{ ...(await moon()), codeSalt: "other" }])).toMatchObject({ good: 0 });
  });
});

describe("the words and the codes", () => {
  it("puts a seal in a sentence and finds it again", () => {
    const seal = plain("x");
    expect(sealIn(`Agreement 7.\n${sealWords("lunar-9", seal).toUpperCase()}\nThank you`)).toBe(seal);
    expect(sealIn("0x" + seal)).toBe(seal);
    expect(sealIn(seal + "ab")).toBeNull();
    expect(sealIn("nothing here")).toBeNull();
  });

  it("gives one account another code under another salt, and keys their own kind of code", async () => {
    expect(await accountCode("s", "mem:a")).toMatch(/^[0-9a-f]{32}$/);
    expect(await accountCode("s", "mem:a")).not.toBe(await accountCode("t", "mem:a"));
    expect(await accountCode("s", "mem:a")).not.toBe(await keyCode("s", "mem:a"));
  });

  it("reads back only what it would write", () => {
    expect(readLine(lineOf(row(1)))).toEqual(row(1));
    const h = { moon: "m", until: "u", rows: 3, root: plain("r"), previous: NO_SEAL_BEFORE };
    expect(readHeader(headerText(h))).toEqual(h);
    expect(readHeader(headerText(h) + "\n")).toBeNull();
    expect(readHeader(headerText({ ...h, moon: "m\nrows: 9" }))).toBeNull();
  });
});
