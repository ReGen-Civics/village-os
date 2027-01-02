/**
 * No invisible character in the contract's own source (the coordinator, v1.2.9). A control, format or combining
 * character typed into a source file is the very class K28 refuses in names, and it hides in review: escape it
 * (\uFEFF), never type it. Tab, line feed and carriage return are the only controls a source file holds.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = __dirname;
const INVISIBLE_IN_SOURCE = /[\p{Cc}\p{Cf}\p{M}]/u;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out.sort();
}

describe("the contract's source holds no invisible character (v1.2.9) [SPEC-C164]", () => {
  it("no control, format or combining character but tab, line feed and carriage return, in any file here", () => {
    const files = sourceFiles(DIR);
    expect(files.length).toBeGreaterThan(10);
    const found: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      let offset = 0;
      for (const ch of text) {
        if (ch !== "\t" && ch !== "\n" && ch !== "\r" && INVISIBLE_IN_SOURCE.test(ch)) {
          found.push(`${path.relative(DIR, file)}:${offset} U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`);
        }
        offset += ch.length;
      }
    }
    expect(found).toEqual([]);
  });
});
