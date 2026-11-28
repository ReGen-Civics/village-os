/**
 * THE IMAGE BUILD READS PROSE AS CODE, so the launch's words are held to it here.
 *
 * The image build scans the built server bundle for imports with text patterns
 * (the long `RUN node -e` line of the Dockerfile). The first pattern starts a
 * match at the word "import" or "export" after any whitespace and runs to the
 * next `from "` it can reach, and it has no word boundary, so "important",
 * "exports" and the Spanish "importación" start one too. A sentence can
 * therefore fail the image build, days later, on a check that does not run on
 * every pull request. It has done so twice.
 *
 * The launch's read models carry whole tables of sentences in two languages,
 * and the road adds a sheet to bring in and one to download, which are exactly
 * the words that trip it. So every line of copy in the files below is held to
 * a rule stricter than the probe: no whitespace followed by "import" or
 * "export" anywhere outside a real import or export statement.
 *
 * The probe's own trigger is read out of the Dockerfile, so if the gate ever
 * changes shape this fails and says to look again.
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");

/** Every file of this lane whose strings reach the server bundle. Add a file here when it carries copy. */
const FILES = [
  "server/lib/launchCarryChanges.ts",
  "server/lib/launchPreflight.ts",
  "server/routes/launchCarryChanges.ts",
  "server/routes/launchPreflight.ts",
  "server/lib/roadView.ts",
  "server/routes/road.ts",
  "shared/roadStones.ts",
];

/** What starts a match in the probe's first pattern. */
const TRIGGER = /(?:^|[\s;}])(?:import|export)/;

/** A line that is a statement or a comment, never copy. */
function isNotCopy(line: string): boolean {
  const t = line.trim();
  return t === "" || t.startsWith("import ") || t.startsWith("export ") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("//");
}

describe("the image build's import probe, held against the launch's words", () => {
  it("still starts a match where this test thinks it does", () => {
    const docker = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    const line = docker.split(/\r?\n/).find((l) => l.startsWith("RUN node -e") && l.includes("dist/index.js"));
    expect(line, "the probe line is in the Dockerfile").toBeTruthy();
    // The first pattern, as written there. If this changes, read the new patterns and widen the rule below.
    expect(line).toContain('/(?:^|[\\s;}])(?:import|export)[^;]*?from\\s*"([^"]+)"/g');
  });

  for (const file of FILES) {
    it(`${file}: no line of copy holds "import" or "export" after a space`, () => {
      const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/);
      const hits = lines
        .map((line, i) => ({ line, n: i + 1 }))
        .filter(({ line }) => !isNotCopy(line) && TRIGGER.test(line))
        .map(({ line, n }) => `${file}:${n} ${line.trim().slice(0, 140)}`);
      expect(hits, "put the word first (\"Import a sheet\") or use another (\"bring in\", \"download\")").toEqual([]);
    });
  }

  it("THE CONTROL: the rule catches the sentences that have failed the image build before", () => {
    for (const bad of ['  after: "Its next import waits for review.",', '  x: "registry: import it, confirm",', '  es: "Su siguiente importación espera",', '  y: "This is important.",', '  z: "Every row the sheet exports is listed.",']) {
      expect(!isNotCopy(bad) && TRIGGER.test(bad), bad).toBe(true);
    }
    // And lets a real statement, a comment and a capital at the start of a label through.
    for (const fine of ['import { a } from "./b";', "export function f() {}", " * the import probe reads prose", '  label: "Import a sheet",', '  label: "Bring in a sheet",']) {
      expect(!isNotCopy(fine) && TRIGGER.test(fine), fine).toBe(false);
    }
  });
});
