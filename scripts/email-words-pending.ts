/**
 * THE PENDING LIST OF ENGLISH-ONLY EMAIL TEXT (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 *   npx tsx scripts/email-words-pending.ts --report     # what is pending, by family (the default)
 *   npx tsx scripts/email-words-pending.ts --update     # lower scripts/email-words-pending-baseline.json to what the tree holds
 *   npx tsx scripts/email-words-pending.ts --init       # write it for the first time (refuses when the file exists)
 *
 * The list only shrinks. `--update` refuses to add an entry or to raise a count: new English-only email text has to go through
 * the recipient's language (or be sorted into a list in scripts/email-words-scope.json with its reason), not onto this list.
 * server/lib/comms/emailWords.gate.test.ts holds the tree to it. `scripts/check-ratchet-baselines.mjs` fails a number that rises.
 */
import fs from "node:fs";
import path from "node:path";
import { baselineOf, familyTotals, gateProblems, measureTree, type PendingBaseline, type Scope } from "./lib/emailWords.mjs";
import { registryEntries } from "../server/lib/comms/emailWordsRegistry";

const ROOT = path.resolve(import.meta.dirname, "..");
const FILE = path.join(ROOT, "scripts", "email-words-pending-baseline.json");
const NOTE =
  "English-only text a recipient reads in an email, held per file as `entry: count`, where an entry is the first 48 characters of a string the email-words reader (scripts/lib/emailWords.mjs) finds in a file that scripts/email-words-scope.json lists as recipient-facing, or a default template key or footer reason line with no Spanish (the two tables). This list only ever shrinks: new email text goes through the recipient's language, and an entry that gets Spanish leaves the list. server/lib/comms/emailWords.gate.test.ts fails on a new English-only literal, on a new email producer on no list, and on an entry that no longer matches the source. scripts/check-ratchet-baselines.mjs fails a number that rises. Written by scripts/email-words-pending.ts --update.";

const scope = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "email-words-scope.json"), "utf8")) as Scope;
const measured = measureTree(ROOT, scope, registryEntries());
const mode = process.argv.includes("--update") ? "update" : process.argv.includes("--init") ? "init" : "report";

if (mode === "report") {
  const totals = familyTotals(measured);
  for (const [family, n] of Object.entries(totals)) console.log(`${String(n).padStart(5)}  ${family}`);
  console.log(`${String(Object.values(totals).reduce((a, b) => a + b, 0)).padStart(5)}  total`);
  const problems = gateProblems(measured, JSON.parse(fs.existsSync(FILE) ? fs.readFileSync(FILE, "utf8") : '{"total":0,"files":{}}') as PendingBaseline);
  if (problems.length) console.log(`\n${problems.length} problem(s) against the list:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(0);
}

const next = baselineOf(measured, NOTE);
if (mode === "init") {
  if (fs.existsSync(FILE)) {
    console.error("scripts/email-words-pending-baseline.json exists: --init writes it once. Use --update to lower it.");
    process.exit(1);
  }
} else {
  const was = JSON.parse(fs.readFileSync(FILE, "utf8")) as PendingBaseline;
  const rises: string[] = [];
  for (const [file, entries] of Object.entries(next.files)) {
    for (const [entry, n] of Object.entries(entries)) if (n > (was.files[file]?.[entry] ?? 0)) rises.push(`${file}: "${entry}" is ${n}, the list allows ${was.files[file]?.[entry] ?? 0}`);
  }
  if (rises.length || measured.unlisted.length || measured.problems.length) {
    console.error(`The list only shrinks, and the tree does not agree with its scope:\n${[...rises, ...measured.problems, ...measured.unlisted.map((u) => `${u.file}: a new email producer on no list`)].map((r) => `  ${r}`).join("\n")}`);
    process.exit(1);
  }
}
fs.writeFileSync(FILE, `${JSON.stringify(next, null, 1)}\n`);
console.log(`wrote ${path.relative(ROOT, FILE)}: ${next.total} pending`);
