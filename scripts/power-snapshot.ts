/**
 * THE BEFORE-AND-AFTER PROOF FOR ANY CHANGE TO WHO HOLDS WHICH POWER
 * (docs/POWER_SOURCES.md, "The proof"; server/lib/powerSnapshot.ts).
 *
 *   npx tsx scripts/power-snapshot.ts snapshot --out before.json [--season <id>]
 *   npx tsx scripts/power-snapshot.ts diff before.json after.json [--expect named.json] [--strict]
 *
 * `snapshot` reads the database DATABASE_URL names and writes every person's
 * powers, each with its sources, to a JSON file. It only reads, and the whole
 * read runs inside `runReadOnly`, so the guarded pool refuses a write even if
 * a later edit to the read tried one.
 *
 * `diff` compares two snapshots and prints every difference. Exit codes:
 *
 *   0  nobody gained or lost a power (or, with --expect, exactly the named
 *      people gained and lost exactly the named powers);
 *   1  somebody gained or lost a power the change did not name, a named
 *      change did not happen, or, with --strict, anything at all differs;
 *   2  the command could not run.
 *
 * `--strict` is the way-back proof: a snapshot taken after rolling a change
 * back must match the one taken before it, sources, counters, doors and all.
 *
 * `--expect` reads `{ "gained": [{ "userId", "capability" }], "lost": [...] }`.
 *
 * Point it at a scratch or staging copy first. Reading a production database
 * is the operator's act, and nothing here does it on its own.
 */
import "dotenv/config";
import fs from "node:fs";
import { checkExpected, diffIsEmpty, diffLines, diffSnapshots, type ExpectedChanges, type PowerSnapshot } from "../server/lib/powerSnapshotDiff";

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

async function snapshot(args: string[]): Promise<number> {
  const out = arg(args, "--out");
  if (!out) {
    console.error("Name the file to write: --out <file.json>");
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Point it at the database to read.");
    return 2;
  }
  const seasonArg = arg(args, "--season");
  // Loaded here and only here, so `diff` never loads a module that reads a database.
  const { getPool } = await import("../server/db/pool");
  const { runReadOnly } = await import("../server/db/readOnlyRequest");
  const { readPowerSnapshot } = await import("../server/lib/powerSnapshot");
  const snap = await runReadOnly("power snapshot", () =>
    readPowerSnapshot(getPool(), seasonArg !== undefined ? { seasonId: seasonArg === "none" ? null : seasonArg } : {}),
  );
  fs.writeFileSync(out, JSON.stringify(snap, null, 2) + "\n");
  const powers = snap.people.reduce((n, p) => n + p.powers.filter((x) => x.held).length, 0);
  console.log(`Wrote ${out}: ${snap.people.length} people, ${powers} held powers, ${snap.village.length} village holdings.`);
  for (const l of snap.limits) console.log(`  limit: ${l}`);
  if (snap.disagreements.length) {
    console.log(`  ${snap.disagreements.length} place(s) where the holder count and the gate disagree:`);
    for (const d of snap.disagreements) console.log(`    ${d.userId}  ${d.capability}  gate ${d.held}, counted ${d.counted}`);
  }
  return 0;
}

function diff(args: string[]): number {
  const files: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--expect") i += 1;
    else if (args[i] !== "--strict") files.push(args[i]);
  }
  if (files.length !== 2) {
    console.error("Name two snapshot files: diff <before.json> <after.json>");
    return 2;
  }
  const d = diffSnapshots(readJson<PowerSnapshot>(files[0]), readJson<PowerSnapshot>(files[1]));
  const lines = diffLines(d);
  for (const l of lines) console.log(l);
  if (lines.length === 0) console.log("The two snapshots agree on everything this tool records.");
  const expectFile = arg(args, "--expect");
  if (args.includes("--strict") && !diffIsEmpty(d)) {
    console.log("Strict: the snapshots differ, so this is no way-back proof.");
    return 1;
  }
  if (expectFile) {
    const v = checkExpected(d, readJson<ExpectedChanges>(expectFile));
    for (const u of v.unexpected) console.log(`NOT NAMED  ${u.change}  ${u.userId}  ${u.capability}`);
    for (const m of v.missing) console.log(`DID NOT HAPPEN  ${m.change}  ${m.userId}  ${m.capability}`);
    console.log(v.ok ? "Every gained and lost power is one the change named." : "The change moved powers it did not name.");
    return v.ok ? 0 : 1;
  }
  return d.gained.length === 0 && d.lost.length === 0 ? 0 : 1;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "snapshot") {
    try {
      return await snapshot(rest);
    } finally {
      await (await import("../server/db/pool")).closePool();
    }
  }
  if (command === "diff") return diff(rest);
  console.error("Use: snapshot --out <file> [--season <id>], or diff <before> <after> [--expect <file>] [--strict]");
  return 2;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e);
    process.exit(2);
  },
);
