/**
 * The boot answer (`GET /api/game/config`) carries the words' versions, and every visitor waits on it. These pin that
 * a slow or hanging database costs a visitor at most half a second, that callers share one read, and that a read which
 * began before a publish cannot put the old words back in the cache after it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { forgetLiveWords, liveWords, replaceWordsList, wordsVersions, type UiWordsDeps } from "./uiWords";

const LIST = { version: "t", messages: { hello1: { m: ["Hello"], c: "", o: ["client/src/pages/Fixes.tsx"] } } } as never;

function poolOf(answer: () => Promise<unknown>) {
  let calls = 0;
  return {
    pool: { query: () => (calls++, answer()) } as never,
    calls: () => calls,
  };
}
const rowsOf = (words: unknown[]) => async () => [[{ msg_id: "hello1", words_json: JSON.stringify(words) }]];
const depsOf = (pool: unknown): UiWordsDeps => ({ pool, locales: () => ["en"] }) as unknown as UiWordsDeps;

describe("the words' versions in the boot answer", () => {
  afterEach(() => replaceWordsList(undefined));

  it("a hanging database answers null within the wait, never holding the boot", async () => {
    replaceWordsList(LIST);
    const { pool } = poolOf(() => new Promise(() => undefined));
    const started = Date.now();
    expect(await wordsVersions(depsOf(pool))).toEqual({ en: null, es: null });
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it("a database that fails answers null and does not throw", async () => {
    replaceWordsList(LIST);
    const { pool } = poolOf(async () => {
      throw new Error("pool exhausted");
    });
    expect(await wordsVersions(depsOf(pool))).toEqual({ en: null, es: null });
  });

  it("callers at the same moment share one read, and a second boot answers from the cache", async () => {
    replaceWordsList(LIST);
    const { pool, calls } = poolOf(rowsOf(["Hi"]));
    const [a, b] = await Promise.all([wordsVersions(depsOf(pool)), wordsVersions(depsOf(pool))]);
    expect(a.en).toMatch(/^[0-9a-f]{12}$/);
    expect(b.en).toBe(a.en);
    const before = calls();
    expect((await wordsVersions(depsOf(pool))).en).toBe(a.en);
    expect(calls()).toBe(before);
  });

  it("a read that began before a publish does not store the old words after it", async () => {
    replaceWordsList(LIST);
    let release: (v: unknown) => void = () => undefined;
    const slow = poolOf(() => new Promise((r) => (release = r)));
    const old = liveWords(depsOf(slow.pool), "en");
    forgetLiveWords(); // a publish lands while the read is out
    release([[{ msg_id: "hello1", words_json: JSON.stringify(["Old"]) }]]);
    expect((await old).messages.hello1).toEqual(["Old"]);
    const fresh = poolOf(rowsOf(["New"]));
    expect((await liveWords(depsOf(fresh.pool), "en")).messages.hello1).toEqual(["New"]);
    expect(fresh.calls()).toBe(1);
  });
});
