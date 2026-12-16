/**
 * The crowdpool source guard's own guard. It runs the real script against scratch trees in a temp directory, never
 * against this repository's files, and proves it red on ADV's planted file (an identifier made of a Hangul filler and
 * three blanks in a string) before it is trusted green anywhere.
 *
 * Run: node scripts/check-crowdpool-source.test.mjs
 */
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findHidden, inScope } from "./check-crowdpool-source.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-crowdpool-source.mjs");
const cp = (n) => String.fromCodePoint(n);

let run = 0;
const check = (name, fn) => {
  fn();
  run += 1;
  console.log(`  PASS  ${name}`);
};

check("reads every crowdpool path, and nothing else", () => {
  for (const rel of [
    "shared/crowdpool/share.ts",
    "shared/crowdpool/__fixtures__/campaign.ts",
    "server/routes/crowdpoolAdmin.ts",
    "server/lib/moneyIn.ts",
    "server/lib/money_in.test.ts",
    "client/src/pages/CrowdpoolRoom.tsx",
    "client/src/components/money-in/Receipt.tsx",
    "shared/moneyIn.ts",
    "drizzle/9999_crowdpool_offers.sql",
  ]) assert.strictEqual(inScope(rel), true, rel);
  for (const rel of ["server/lib/ledger.ts", "drizzle/0001_init.sql", "docs/modules/crowdpool.md", "scripts/crowdpool.mjs", "drizzle/sub/crowdpool.sql"]) {
    assert.strictEqual(inScope(rel), false, rel);
  }
});

check("refuses ADV's planted file: an invisible identifier and three blanks", () => {
  const planted = `export const ${cp(0x3164)} = 1;\nconst s = "a${cp(0x2800)}b${cp(0x303f)}c${cp(0x1d159)}d";\n`;
  assert.deepStrictEqual(
    findHidden(planted).map((h) => `${h.line}:${h.column} ${h.codePoint}`),
    ["1:14 U+3164", "2:13 U+2800", "2:15 U+303F", "2:17 U+1D159"],
  );
});

check("refuses every kind in the set: controls, format, default-ignorable, other spaces", () => {
  for (const n of [0x0007, 0x007f, 0x0085, 0x200b, 0x200d, 0x2060, 0xfeff, 0x00ad, 0x115f, 0x1160, 0xffa0, 0xe0041, 0x00a0, 0x2002, 0x2003, 0x202f, 0x3000]) {
    assert.strictEqual(findHidden(`a${cp(n)}b`).length, 1, `U+${n.toString(16)}`);
  }
});

check("lets tab, CRLF, the plain space and every visible character through", () => {
  assert.deepStrictEqual(findHidden("const a = 1;\r\n\tconst b = 'caf\u00e9 \u6797 \u2500\u2500';\r\n"), []);
});

function scratch(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "crowdpool-source-"));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return root;
}
const runOn = (root) => spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" });

check("the script exits 1 and names the planted file, line, column and code point", () => {
  const root = scratch({
    "shared/crowdpool/clean.ts": "export const a = 1;\n",
    "shared/crowdpool/planted.ts": `export const ${cp(0x3164)} = 1;\n`,
    "server/lib/other.ts": `const unrelated = "${cp(0x200b)}";\n`,
  });
  try {
    const r = runOn(root);
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /shared\/crowdpool\/planted\.ts:1:14  U\+3164/);
    assert.doesNotMatch(r.stderr, /other\.ts/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

check("the script exits 0 on clean crowdpool files, and 1 when it finds none to read", () => {
  const clean = scratch({ "shared/crowdpool/clean.ts": "export const a = 1;\n", "drizzle/9999_crowdpool_x.sql": "SELECT 1;\n" });
  const empty = scratch({ "server/lib/other.ts": "export const b = 2;\n" });
  try {
    const ok = runOn(clean);
    assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /2 crowdpool files, no hidden character/);
    assert.strictEqual(runOn(empty).status, 1);
  } finally {
    fs.rmSync(clean, { recursive: true, force: true });
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

console.log(`check-crowdpool-source.test: ${run} cases passed`);
