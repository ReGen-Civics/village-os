/**
 * THE COMPARISON'S REFUSALS AND ITS TABLE (server/lib/voiceCompare.ts; scripts/voice-providers-compare.ts).
 *
 *   - It runs only when told `--test-village`, and takes no argument that could carry a key.
 *   - It refuses a village whose accounts look like real people's: test addresses and agents pass, and one real
 *     account (the founder's) is allowed.
 *   - The same five takes, by name; and the table names services and numbers, never a key or any words.
 */
import { describe, expect, it } from "vitest";
import { COMPARE_REAL_ACCOUNTS_ALLOWED, chooseTakes, compareTable, isTestAddress, parseCompareArgs, realVillageRefusal } from "./voiceCompare";

describe("the arguments", () => {
  it("runs only with --test-village and a folder of takes", () => {
    expect(parseCompareArgs(["--test-village", "--takes", "takes"])).toEqual({ ok: true, args: { testVillage: true, takes: "takes" } });
    expect(parseCompareArgs(["--takes", "takes"]).ok).toBe(false);
    expect(parseCompareArgs(["--test-village"]).ok).toBe(false);
    expect(parseCompareArgs(["--test-village", "--takes"]).ok).toBe(false);
  });

  it("refuses anything else, so a key can never be passed on the command line", () => {
    const got = parseCompareArgs(["--test-village", "--takes", "takes", "--groq-key", "gsk_placeholder"]);
    expect(got.ok).toBe(false);
    expect(!got.ok && got.error).toContain("never from the command line");
    expect(!got.ok && got.error).not.toContain("gsk_placeholder");
    expect(parseCompareArgs(["--test-village", "--takes", "takes", "stray"]).ok).toBe(false);
  });
});

describe("a test village only", () => {
  it("knows the addresses reserved for tests, and nothing else", () => {
    for (const a of ["ana@example.com", "B@Sub.Example.org", "c@example.net", "d@village.test", "e@x.invalid", "f@here.localhost", "g@site.example"]) expect(isTestAddress(a)).toBe(true);
    for (const a of ["ana@gmail.com", "b@example.com.evil.org", "c@notexample.com", "test@company.org", "", null, "no-at-sign", "@example.com"]) expect(isTestAddress(a)).toBe(false);
  });

  it("passes test accounts, agents and the founder's own account", () => {
    expect(realVillageRefusal([{ email: "a@example.com", isAgent: 0 }, { email: "agent@company.org", isAgent: 1 }, { email: "founder@gmail.com", isAgent: null }])).toBeNull();
  });

  it("refuses a village with more real accounts than the founder's, by count, naming nobody", () => {
    const accounts = [{ email: "founder@gmail.com", isAgent: 0 }, { email: "member@gmail.com", isAgent: null }, { email: "t@example.com", isAgent: 0 }];
    const got = realVillageRefusal(accounts);
    expect(got).toContain(`${COMPARE_REAL_ACCOUNTS_ALLOWED + 1} accounts with real addresses`);
    expect(got).not.toContain("gmail");
  });

  it("CONTROL: an account with no address counts as real (fails closed)", () => {
    expect(realVillageRefusal([{ email: null, isAgent: 0 }, { email: undefined, isAgent: 0 }])).not.toBeNull();
  });
});

describe("the takes and the table", () => {
  it("takes the first five recordings by name, and refuses fewer", () => {
    expect(chooseTakes(["e.webm", "notes.txt", "a.ogg", "c.m4a", "b.webm", "d.mp4", "f.webm"])).toEqual({ ok: true, takes: ["a.ogg", "b.webm", "c.m4a", "d.mp4", "e.webm"] });
    expect(chooseTakes(["a.webm", "b.wav", "c.txt"]).ok).toBe(false);
  });

  it("prints each take's stop-to-words for every service, whole and in pieces", () => {
    const table = compareTable(
      [{ name: "a.webm", seconds: 12 }, { name: "b.webm", seconds: 290 }],
      ["groq", "local"],
      [
        [{ ms: 900, words: 30 }, { ms: 3100, words: 29 }],
        [{ ms: 4200, words: 560, lastPieceMs: 700 }, { ms: 0, words: null, failed: "failed local:exit=1:20ms" }],
      ],
    );
    const lines = table.split("\n");
    expect(lines[0]).toMatch(/^take\s+length\s+groq: whole\s+local: whole\s+groq: in pieces\s+local: in pieces$/);
    expect(lines[1]).toMatch(/^a\.webm\s+12 s\s+0\.9 s, 30 words\s+3\.1 s, 29 words\s+0\.9 s\s+3\.1 s$/);
    expect(lines[2]).toMatch(/^b\.webm\s+290 s\s+4\.2 s, 560 words\s+failed \(failed local:exit=1:20ms\)\s+0\.7 s\s+-$/);
  });
});
