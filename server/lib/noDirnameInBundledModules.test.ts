/**
 * The server ships as ONE ES-module bundle (scripts/build-server.mjs, format "esm"), where `__dirname` and `__filename`
 * do not exist. server/index.ts declares its own, and esbuild renames that declaration, so a free `__dirname` in any other
 * module reaches for a global that is not there and throws a ReferenceError in production only: every unit test runs
 * the source, which has one. It cost a built server answering 500 to every visitor (server/lib/uiWords.ts, found by the
 * browser rehearsal) and the Spanish catalog reader (server/lib/catalogSpeech.ts). A module that needs its own folder
 * takes it from `import.meta.url`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
/** server/index.ts makes its own; the testkit is never bundled. */
const ALLOWED = new Set(["server/index.ts"]);
const SKIP_DIRS = new Set(["node_modules", "testkit", "__fixtures__"]);

function walk(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(path.join(dir, entry.name));
    }
  }
}

/** The code without its comments, so a sentence that names `__dirname` is not a use of it. */
function codeOf(src: string): string {
  return src
    .replace(/\r/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

describe("a bundled server module never reads __dirname or __filename", () => {
  it("finds none outside server/index.ts", () => {
    const files: string[] = [];
    walk(path.join(ROOT, "server"), files);
    walk(path.join(ROOT, "shared"), files);
    expect(files.length).toBeGreaterThan(100);
    const offenders = files
      .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => /\b__(dirname|filename)\b/.test(codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8"))));
    expect(offenders).toEqual([]);
  });
});
