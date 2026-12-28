/**
 * The runOnce ledger (server/lib/runOnce.ts): fixups run side by side and every one of them is recorded, so none runs
 * again. CONTROL: the old write (the list read before the work, plus the id) loses ids under the same timing, which is
 * the defect that made the joining-words backfill run on every boot.
 */
import { describe, expect, it } from "vitest";
import { runOnceIn, type RunOnceLedger } from "./runOnce";

/** The `dbDocument` shape: get() reads a cache, put() replaces it wholesale after an awaited write. */
function ledger(): RunOnceLedger & { puts: number } {
  let cache: { applied: string[] } = { applied: ["older"] };
  const l = {
    puts: 0,
    load: async () => undefined,
    get: () => cache,
    put: async (doc: { applied: string[] }) => {
      await new Promise((r) => setTimeout(r, 5));
      l.puts += 1;
      cache = doc;
      return doc;
    },
  };
  return l;
}

const quiet = { log: () => undefined, error: () => undefined };
const work = (ms: number, ran: string[], id: string) => async () => {
  await new Promise((r) => setTimeout(r, ms));
  ran.push(id);
};

describe("the runOnce ledger", () => {
  /** A stored record behind a cache nobody has filled yet: what a fixup meets that runs early in the boot. */
  const unread = (stored: string[], failFirst = false) => {
    let cache: { applied: string[] } | null = null;
    const l = {
      stored,
      loads: 0,
      load: async () => {
        l.loads += 1;
        if (failFirst && l.loads === 1) throw new Error("no database yet");
        cache = { applied: [...l.stored] };
      },
      get: () => cache ?? { applied: [] as string[] },
      put: async (doc: { applied: string[] }) => { l.stored = doc.applied; cache = doc; },
    };
    return l;
  };

  it("reads the record before the first fixup, so an early one neither runs again nor wipes the others", async () => {
    const l = unread(["early", "later"]);
    const ran: string[] = [];
    await runOnceIn(l, "early", work(1, ran, "early"), quiet);
    await Promise.all(["later", "new"].map((id) => runOnceIn(l, id, work(1, ran, id), quiet)));
    expect(ran).toEqual(["new"]);
    expect(l.stored).toEqual(["early", "later", "new"]);
    expect(l.loads, "one read for the whole process").toBe(1);
  });

  it("runs nothing on a record it could not read, and reads again for the next fixup", async () => {
    const l = unread(["early"], true);
    const ran: string[] = [];
    await runOnceIn(l, "early", work(1, ran, "early"), quiet);
    expect([ran, l.stored]).toEqual([[], ["early"]]);
    await runOnceIn(l, "new", work(1, ran, "new"), quiet);
    expect([ran, l.stored]).toEqual([["new"], ["early", "new"]]);
  });

  it("records every fixup that ran side by side, and runs none of them a second time", async () => {
    const l = ledger();
    const ran: string[] = [];
    await Promise.all([runOnceIn(l, "a", work(15, ran, "a"), quiet), runOnceIn(l, "b", work(5, ran, "b"), quiet), runOnceIn(l, "c", work(10, ran, "c"), quiet)]);
    expect(new Set(l.get().applied)).toEqual(new Set(["older", "a", "b", "c"]));
    // The next boot: nothing runs.
    const again: string[] = [];
    await Promise.all(["a", "b", "c"].map((id) => runOnceIn(l, id, work(1, again, id), quiet)));
    expect(again).toEqual([]);
  });

  it("CONTROL: the old write, the list read before the work, drops the ids recorded meanwhile", async () => {
    const l = ledger();
    const old = async (id: string, fn: () => Promise<void>) => {
      const applied = l.get().applied ?? [];
      if (applied.includes(id)) return;
      await fn();
      await l.put({ applied: [...applied, id] });
    };
    const ran: string[] = [];
    await Promise.all([old("a", work(15, ran, "a")), old("b", work(5, ran, "b")), old("c", work(10, ran, "c"))]);
    expect(l.get().applied).toEqual(["older", "a"]);
  });

  it("a failed fixup is not recorded and runs again; a failed write does not stop the next one", async () => {
    const l = ledger();
    const errors: string[] = [];
    await runOnceIn(l, "boom", async () => { throw new Error("no"); }, { log: () => undefined, error: (m: string) => errors.push(m) });
    expect(l.get().applied).toEqual(["older"]);
    expect(errors).toEqual(["[MIGRATION] boom failed (continuing)"]);
    const failing = { ...l, put: async () => { throw new Error("down"); } };
    await runOnceIn(failing, "x", async () => undefined, quiet);
    await runOnceIn(l, "y", async () => undefined, quiet);
    expect(l.get().applied).toEqual(["older", "y"]);
  });

  it("the same id called again while it runs, or after, runs the fixup once", async () => {
    const l = ledger();
    let runs = 0;
    const fixup = async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 10));
    };
    await Promise.all([runOnceIn(l, "same", fixup, quiet), runOnceIn(l, "same", fixup, quiet)]);
    await runOnceIn(l, "same", fixup, quiet);
    expect(runs).toBe(1);
    expect(l.get().applied).toEqual(["older", "same"]);
  });
});
