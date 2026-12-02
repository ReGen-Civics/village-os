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
 * `dryRun` reads and counts and writes nothing: the counts the lead asked for before it ships. NOT wired to boot in
 * the PR that adds it; that is one line in server/index.ts once the counts are approved.
 */
import type { Pool } from "mysql2/promise";
import { fillEmpty, hasJoiningWords, wordsFromProposal, type JoiningWords } from "../../shared/joiningWords";
import { adoptedApplicationsForJoining, keepJoiningWords, readJoiningWords } from "../repos/joiningWords";
import { proposalsForApplications } from "../repos/roleProposals";
import { adoptedDecidedBefore } from "../repos/openProposals";
import { addressAccount, type AccountLookup } from "./applicantAccount";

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

  const open = await adoptedDecidedBefore(pool, new Date(Date.UTC(9999, 0, 1)));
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
