/**
 * WHICH OF A VILLAGE'S EMAIL WORDS ARE STILL THE PLATFORM'S (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 *   npx tsx scripts/comms-words-census.ts [--json]
 *
 * Reads the database `DATABASE_URL` names and counts, per template key, what the village holds: nothing (it sends the platform
 * default), an unedited copy of the current default, an adopted copy of an OLDER default, or its own edited words
 * (server/lib/comms/wordsCensus.ts says what each means and where the count is only a reading of provenance). A platform
 * translation reaches the first two and never the last two.
 *
 * READ ONLY. The whole read runs inside `runReadOnly`, so the guarded pool refuses a write even if a later edit tried one, and
 * the one statement is the repo's own `SELECT` of the live rows. It prints no word of any email, no address and no name: keys
 * and counts only. Point it at a scratch or staging copy first. Reading a production database is the operator's act, and nothing
 * here does it on its own.
 *
 * Exit codes: 0 counted; 2 could not run.
 */
import "dotenv/config";

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Point it at the database to read.");
    return 2;
  }
  // Loaded here and only here, so importing this file reads no database.
  const { getPool } = await import("../server/db/pool");
  const { runReadOnly } = await import("../server/db/readOnlyRequest");
  const { censusWords, WORDS_STATES } = await import("../server/lib/comms/wordsCensus");
  const census = await runReadOnly("comms words census", () => censusWords(getPool()));
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(census, null, 2));
  } else {
    const width = Math.max(...Object.keys(census.byKey).map((k) => k.length));
    for (const [key, state] of Object.entries(census.byKey)) console.log(`${key.padEnd(width)}  ${state}`);
    console.log("");
    for (const state of WORDS_STATES) console.log(`${state.padEnd(14)} ${census.totals[state]}`);
    console.log(`${"live rows".padEnd(14)} ${census.rows}`);
  }
  await getPool().end();
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  },
);
