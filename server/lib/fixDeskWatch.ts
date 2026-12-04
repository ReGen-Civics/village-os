/**
 * WHEN A FIX MAKES THINGS WORSE: the `fix-desk-watch` job (docs/FIX_DESK_SPEC.md section 7c; piece 10).
 *
 * Rye, 4 Dec 2026, answering the spec writer's list ("a warning when a fix makes errors rise" among them): "4. yes go
 * with all of them." The spec's words: "it compares that page's recorded crashes (`client_crash_sightings`) in the two
 * days after `live_at` with the two days before. When they rose (at least three more, and at least double), the card says
 * so in plain words with both numbers, and the report shows in the Fire's list as needing a person. Nothing is reverted
 * by a job; a person decides."
 *
 * HOURLY, AND ONLY WHILE `feedback.fix_desk` IS ON. Off, it reads nothing and writes nothing. On, for each root report
 * that is live (`done`, work state `live`), went live in the last WATCH_DAYS days, has a page, and was never watched
 * (`watch_at` IS NULL):
 *
 *   - BEFORE is the full WATCH_HOURS before `live_at`; AFTER runs from `live_at` to the earlier of now and `live_at` plus
 *     WATCH_HOURS. The count after only grows, so the job may flag a fix before its two days are up.
 *   - When the errors rose (shared/fixDeskWatch.ts `watchRose`), it writes `watch_note` (the page and the two counts, as
 *     data: the card composes the sentence in the reader's language) and `watch_at`, once. Nothing else on the row moves,
 *     the status least of all.
 *   - A fix whose two days pass without a rise is left exactly as it was. It falls out of the seven days on its own.
 *
 * "SEEN" (`seeWatch`, the desk's press `POST /api/admin/feedback/:id/watch-seen`): the note goes and `watch_at` stays, so
 * the job never raises that fix again.
 *
 * WHICH PAGE. The report's page is the path the fix desk stores for it (server/lib/fixDeskJudge.ts `pathOf`: the
 * captured page state's path, else the stored address's path). A crash's page is what the crash route stores
 * (server/routes/clientCrash.ts `sanitizeCrash`): the path cut at `?` and `#`, then scrubbed by the crash list's rules,
 * which turn a run of five or more digits into `<number>`, a long token into `<token>` and an address into `<email>`.
 * `crashRouteOf` puts the report's path through the same scrub (shared/fixDeskContext.ts `scrubContextText`, the same
 * list), and the two are compared EXACTLY, byte for byte (the column's collation would ignore case, so the SQL compares
 * in binary): never a prefix, never ignoring case or a trailing slash. So two different
 * pages never mix, with one limit the crash table itself sets: where it already reduced an id to `<number>` (or
 * `<token>`), every page of that shape is one page to it (`/quests/123456` and `/quests/987654` both read
 * `/quests/<number>`), and the watch can only count what the table kept. A short id (`/quests/q-12`) is kept whole on both
 * sides and never mixed. A page whose secret segment the fix desk blanked (`/door/…`, shared/fixDeskContext.ts
 * SECRET_PATH_SEGMENTS) matches no crash, because the crash table keeps the segment; such a fix is watched on nothing,
 * which reads as no rise. A report with no page is skipped.
 */
import type { Pool } from "mysql2/promise";
import { registerJob } from "./scheduler";
import { boolVar } from "./variables";
import { pathOf } from "./fixDeskJudge";
import { clearWatchNote, crashesOnPage, reportExists, watchCandidates, writeWatch } from "../repos/fixDeskWatch";
import { scrubContextText } from "../../shared/fixDeskContext";
import { WATCH_DAYS, WATCH_HOURS, watchNoteText, watchRose } from "../../shared/fixDeskWatch";

const HOUR = 3_600_000;
/** How long the crash route keeps a path (server/routes/clientCrash.ts, `clean(b.route, 200)`). */
const ROUTE_MAX = 200;

export interface WatchDeps {
  getPool: () => Pool;
  /** The run's clock; the scheduler's runs use the real one. */
  now?: () => Date;
}

export interface WatchSummary {
  /** The dial was off, so nothing was read. */
  off: boolean;
  /** Live fixes with a page that the run compared. */
  looked: number;
  /** Of those, the ones whose page's errors rose, now written. */
  flagged: number;
  /** Live fixes skipped because no page came with them. */
  noPage: number;
}

/** A report's page as the crash table would hold it, so the two compare like with like (see WHICH PAGE above). Pure. */
export function crashRouteOf(path: string): string {
  return scrubContextText(path.split(/[?#]/)[0]).slice(0, ROUTE_MAX);
}

/** One run of the watch. Reads nothing at all while `feedback.fix_desk` is off. */
export async function runFixDeskWatch(deps: WatchDeps): Promise<WatchSummary> {
  const s: WatchSummary = { off: false, looked: 0, flagged: 0, noPage: 0 };
  if (!boolVar("feedback.fix_desk")) return { ...s, off: true };
  const pool = deps.getPool();
  const now = (deps.now ?? (() => new Date()))().getTime();
  for (const fix of await watchCandidates(pool, now - WATCH_DAYS * 24 * HOUR)) {
    const page = pathOf(fix);
    if (!page) {
      s.noPage++;
      continue;
    }
    if (fix.liveAtMs > now) continue; // a clock that disagrees: nothing after it has happened yet
    s.looked++;
    const route = crashRouteOf(page);
    const before = await crashesOnPage(pool, route, fix.liveAtMs - WATCH_HOURS * HOUR, fix.liveAtMs);
    const after = await crashesOnPage(pool, route, fix.liveAtMs, Math.min(now, fix.liveAtMs + WATCH_HOURS * HOUR));
    if (!watchRose(before, after)) continue;
    if (await writeWatch(pool, fix.id, watchNoteText({ page, before, after }), new Date(now))) s.flagged++;
  }
  return s;
}

/** The job's one line in `scheduled_jobs.last_result`. */
export function watchSummaryLine(s: WatchSummary): string {
  if (s.off) return "off: feedback.fix_desk is off, nothing read";
  return `looked at ${s.looked} live fix(es), ${s.flagged} with errors that rose${s.noPage ? `, ${s.noPage} with no page` : ""}`;
}

/** "Seen": a person read the warning. `seen` when a note was cleared, `nothing` when none was there, `not_found`. */
export async function seeWatch(pool: Pool, id: string): Promise<"seen" | "nothing" | "not_found"> {
  if (await clearWatchNote(pool, id)) return "seen";
  return (await reportExists(pool, id)) ? "nothing" : "not_found";
}

/** Register the job (server/index.ts, beside `fix-desk-live`). */
export function registerFixDeskWatch(deps: WatchDeps): void {
  registerJob("fix-desk-watch", HOUR, async () => watchSummaryLine(await runFixDeskWatch(deps)));
}
