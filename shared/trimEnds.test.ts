/**
 * The one-pass trims give the same answer as the `replace` calls they took
 * over from, on every string, and stay quick on a long text.
 */
import { describe, expect, it } from "vitest";
import { trimEnd, trimEnds, withoutTrailingSlashes } from "./trimEnds";

/** The spellings the callers used, kept here only to be compared against. */
const oldTrailingSlashes = (s: string) => s.replace(/\/+$/, "");
const oldHyphenEnds = (s: string) => s.replace(/^-+|-+$/g, "");

/** Every string of the given alphabet up to a length: small, and it holds every edge. */
function everyString(alphabet: string[], max: number): string[] {
  let level = [""];
  const all = [""];
  for (let n = 0; n < max; n += 1) {
    level = level.flatMap((s) => alphabet.map((c) => s + c));
    all.push(...level);
  }
  return all;
}

describe("trimming one character from the ends", () => {
  it("drops trailing slashes, same answer as before", () => {
    for (const s of everyString(["/", "a", "\n"], 6)) expect(withoutTrailingSlashes(s), JSON.stringify(s)).toBe(oldTrailingSlashes(s));
    expect(withoutTrailingSlashes("https://hub.example///")).toBe("https://hub.example");
    expect(withoutTrailingSlashes("https://hub.example/a//b")).toBe("https://hub.example/a//b");
    expect(withoutTrailingSlashes("///")).toBe("");
  });

  it("drops hyphens from both ends, same answer as before", () => {
    for (const s of everyString(["-", "a", "\n"], 6)) expect(trimEnds(s, "-"), JSON.stringify(s)).toBe(oldHyphenEnds(s));
    expect(trimEnds("--plan--2026--", "-")).toBe("plan--2026");
    expect(trimEnds("----", "-")).toBe("");
    expect(trimEnd("a--", "-")).toBe("a");
  });

  it("stays quick on a long text", () => {
    const many = 200_000;
    const started = performance.now();
    for (const ch of ["/", "-"]) {
      const row = ch.repeat(many);
      expect(trimEnd(row, ch)).toBe("");
      expect(trimEnd(`a${row}`, ch)).toBe("a");
      expect(trimEnd(`${row}a`, ch)).toBe(`${row}a`);
      expect(trimEnd(`a${row}a`, ch)).toBe(`a${row}a`);
      expect(trimEnds(row, ch)).toBe("");
      expect(trimEnds(`a${row}`, ch)).toBe("a");
      expect(trimEnds(`${row}a`, ch)).toBe("a");
      expect(trimEnds(`a${row}a`, ch)).toBe(`a${row}a`);
      expect(trimEnds(`a${ch}`.repeat(many / 2), ch)).toBe(`a${ch}`.repeat(many / 2).slice(0, -1));
    }
    expect(performance.now() - started).toBeLessThan(500);
  });
});
