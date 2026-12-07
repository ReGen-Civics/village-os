/**
 * THE BACKFILL FOR EVERYONE ALREADY ACCEPTED (the lead, 1 Dec 2026: "have this be the case for everyone").
 *
 * Copies each accepted person's own words from their proposal into `member_joining_words` (0453), exactly as the
 * adoption does from now on (server/lib/seatApplicationCloser.ts `keepTheirWords`, server/lib/openProposalDecide.ts),
 * every part private, nothing published for anyone.
 *
 *   READS    seat_applications adopted or held-full, for a candidate who is not a tombstone, with the role proposal
 *            each came from (its season's Beyond the role); and open_role_proposals adopted and not anonymised, whose
 *            address is a real account here that owns it, never an agent's proposal
 *   WRITES   member_joining_words only: a new row per person, or the empty parts of their row filled. No other table
 *            is written, and no existing word in a row is overwritten
 *   AGAIN    idempotent: a second run makes nothing and fills nothing
 *
 * `dryRun` reads and counts and writes nothing: the counts the lead asked for before it ships.
 *
 * AT BOOT (the lead said yes on 2 Dec 2026, item 24): `keepJoiningWordsForEveryone` runs once per instance under
 * `JOINING_WORDS_BACKFILL` (server/index.ts `runOnce`), after the port is bound, and logs its counts. A failure logs
 * and boot carries on; a repeat is harmless, because a row is only made or its empty parts filled.
 */
import type { Pool } from "mysql2/promise";
import { fillEmpty, hasJoiningWords, wordsFromProposal, type JoiningWords } from "../../shared/joiningWords";
import { adoptedApplicationsForJoining, joiningCensus, keepJoiningWords, readJoiningWords } from "../repos/joiningWords";
import { proposalsForApplications } from "../repos/roleProposals";
import { adoptedOpenProposals } from "../repos/openProposals";
import { addressAccount, type AccountLookup } from "./applicantAccount";
import { recordEvent } from "./events";

export interface BackfillReport {
  dryRun: boolean;
  /** Rows read. */
  applicationsRead: number;
  openProposalsRead: number;
  /** Sources holding none of the person's own words: nothing to copy. */
  withoutWords: number;
  /** Open proposals skipped: an agent's, or an address with no account here that owns it. */
  openSkipped: number;
  /** Rows written, or that would be. */
  made: number;
  filled: number;
  unchanged: number;
  /** Distinct people who end up with a row from this run. */
  people: number;
}

export async function backfillJoiningWords(pool: Pool, members: AccountLookup, opts: { dryRun: boolean }): Promise<BackfillReport> {
  const report: BackfillReport = { dryRun: opts.dryRun, applicationsRead: 0, openProposalsRead: 0, withoutWords: 0, openSkipped: 0, made: 0, filled: 0, unchanged: 0, people: 0 };
  const people = new Set<string>();
  /**
   * In a dry run, what each person's row would hold after the sources read so far, so the dry run answers exactly
   * what the real run then does: a second source for a person fills or leaves alone the row the first would make.
   */
  const planned = new Map<string, JoiningWords>();
  const keep = async (userId: string, words: JoiningWords, ref: string) => {
    if (!hasJoiningWords(words)) {
      report.withoutWords += 1;
      return;
    }
    people.add(userId);
    if (opts.dryRun) {
      const current = planned.get(userId) ?? (await readJoiningWords(pool, userId))?.words;
      if (!current) {
        report.made += 1;
        planned.set(userId, words);
        return;
      }
      const next = fillEmpty(current, words);
      if (JSON.stringify(next) === JSON.stringify(current)) report.unchanged += 1;
      else report.filled += 1;
      planned.set(userId, next);
      return;
    }
    const did = await keepJoiningWords(pool, userId, words, ref);
    if (did === "made") report.made += 1;
    else if (did === "filled") report.filled += 1;
    else if (did === "unchanged") report.unchanged += 1;
  };

  const apps = await adoptedApplicationsForJoining(pool);
  report.applicationsRead = apps.length;
  const proposals = await proposalsForApplications(pool, apps.map((a) => a.id));
  for (const a of apps) {
    const ans = (a.answers && typeof a.answers === "object" ? a.answers : {}) as Record<string, unknown>;
    await keep(a.candidateUserId, wordsFromProposal({ about: ans.about, beyond: ans.beyond ?? proposals.get(a.id)?.body.season.beyond }), a.id);
  }

  const open = await adoptedOpenProposals(pool);
  report.openProposalsRead = open.length;
  for (const p of open) {
    const account = p.body.agent ? null : await addressAccount(members, p.email);
    if (!account) {
      report.openSkipped += 1;
      continue;
    }
    await keep(account, wordsFromProposal({ about: p.body.about }), p.id);
  }

  report.people = people.size;
  return report;
}

/** The runOnce id: once per instance. */
export const JOINING_WORDS_BACKFILL = "joining-words-backfill-2026-12-02";

/** The one line of counts, for the deploy log and the audit trail alike. Counts only: never a name, an id or a word. */
export function backfillCountsLine(r: BackfillReport, census?: { applications: Record<string, number>; openProposals: Record<string, number> }): string {
  const totals = (o: Record<string, number>) =>
    Object.keys(o)
      .sort()
      .map((k) => `${k} ${o[k]}`)
      .join(", ") || "none";
  return (
    `Joining words kept for people accepted before this release: ${r.made} kept, ${r.filled} filled, ${r.unchanged} unchanged, for ${r.people} people ` +
    `(${r.applicationsRead} applications and ${r.openProposalsRead} open proposals read, ${r.withoutWords} without words, ${r.openSkipped} open skipped). Every part private.` +
    (census ? ` On file: applications by status: ${totals(census.applications)}; open proposals by status: ${totals(census.openProposals)}.` : "")
  );
}

/**
 * The boot run: the real run, then its counts twice, so a village can read them without the host's deploy log
 * (the coordinator, 2 Dec 2026): one log line, and one admin-only health event (kind `audit`, entity type
 * `joining_words_backfill`), which the admin audit trail (`GET /api/admin/audit`) lists newest first. Both carry what
 * the reads stand on, by status (the coordinator, 7 Dec 2026), so a run that reads nothing says why.
 */
export async function keepJoiningWordsForEveryone(pool: Pool, members: AccountLookup, log: (line: string) => void = console.log): Promise<BackfillReport> {
  const r = await backfillJoiningWords(pool, members, { dryRun: false });
  const census = await joiningCensus(pool).catch(() => undefined);
  const line = backfillCountsLine(r, census);
  log(`[startup] ${line}`);
  await recordEvent(pool, { kind: "audit", text: line, actorUserId: null, actorKind: "system", entityType: "joining_words_backfill", entityRef: JOINING_WORDS_BACKFILL, audience: "admin" });
  return r;
}
