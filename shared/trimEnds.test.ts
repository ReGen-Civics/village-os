/**
 * The one-pass trims give the same answer as the `replace` calls they took
 * over from, on every string.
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
});
