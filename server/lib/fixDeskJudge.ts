/**
 * THE JUDGE (docs/FIX_DESK_SPEC.md section 6; piece 4): the `fix-desk-judge` job.
 *
 * Rye, 4 Dec 2026: "If that player is an admin everything sent is automatically processed. If not the agent will
 * judge it and if it's a simple fix/feature and the agent approves it will do it, if not it waits in a fixes and
 * features queue in the fire in admin." Asked who counts as admin here, he answered "1. founders only". Asked whether
 * the first twenty or so items should all go through one press so he sees the judge's calls, he answered "2. great!",
 * which is the dial `feedback.green_lane` and its default `hold`. And "yes to your suggestions", one of which: a red
 * item is accepted only by a founder.
 *
 * EVERY FIVE MINUTES, AND ONLY WHILE `feedback.fix_desk` IS ON. Off, the job reads nothing and writes nothing. On, it
 * takes up to ten reports that are `new`, no repeat and never judged, oldest first, and for each:
 *
 *   1. A report of how something felt (kind `feedback`) is never sent to a model: no lane, never an order.
 *   2. TWO CALLS, kept apart so one person's words never steer how another's report is sorted (the security review,
 *      4 Dec 2026). The REPEAT call, made only when open root reports sit on the same page and only for a report whose
 *      sender is not a founder, reads this report's title and the ids and titles of up to twenty of them, and answers
 *      only which one it repeats. A repeat is linked to its root and judged no further: never a lane, never accepted.
 *      Only an id it was shown, and only while that report is still an open root; a failed call links nothing. The
 *      SORTING call (mode `fixJudge`, no tools, its own day's budget, which both calls spend) reads only this report,
 *      fenced as data, with the page's path and state, and answers a lane, a reason, a work order, and whether the
 *      words alone suffice.
 *   3. An answer that cannot be read leaves the row unjudged, tried again on a later run, at most JUDGE_ATTEMPTS_MAX
 *      times (server/repos/fixDeskJudge.ts says how that is counted without a new column).
 *   4. A founder's own report is never linked as a repeat.
 *   5. The floors run in code (shared/fixDeskJudge.ts `applyFloors`) and only ever raise a lane. A work order that
 *      names any member, by display name or handle, is not kept. A lane a person set before the judge ran is kept
 *      when it is the stricter one, and raised when the judge's is (`stricterLane`).
 *   6. Who is accepted without a wait, decided as the judgment lands (spec 6.4): the reporter acts as a founder and the
 *      lane is green or yellow, as `founder`; else a green lane while `feedback.green_lane` is `auto`, as `green`; else
 *      it waits for a person. A report that calls itself a test is never accepted here, whoever sent it
 *      (`callsItselfATest`). Only a report sent in the last 24 hours, by the database's clock: a backlog is judged and
 *      never accepted without a press. `acceptFeedback` keeps its own refusals (the day's cap, not a founder, red), and on any
 *      refusal the row simply waits.
 *
 * WHEN THE MODEL CANNOT BE REACHED (no key, a spent day's budget, the burst guard, a refusal, a timeout) the run stops
 * asking and every row left simply waits for a person. Nothing about that throws out of the scheduler. The job's line
 * in `scheduled_jobs.last_result` says how many it judged, accepted, linked and left.
 *
 * WHOSE KEY. `callAssistant` with no member key and no user: the village's own key, else the platform's borrowed key
 * (PLATFORM_ASSISTANT_KEY, with its own smaller day), else none, and with none every row waits. A key is never logged
 * and never put in a result.
 */
import type { Pool } from "mysql2/promise";
import { callAssistant, DEFAULT_ASSISTANT_MODEL, parseJsonReply, type AssistantResult } from "./assistant";
import { acceptFeedback, type FixDeskDeps } from "./fixDesk";
import { fenceForPrompt } from "./villageReaders";
import { registerJob } from "./scheduler";
import { boolVar, stringVar } from "./variables";
import { actsAsFounder } from "../repos/agentAccounts";
import { deskRowById, roleOf, setDuplicateOf } from "../repos/fixDesk";
import { setJudgeSize } from "../repos/fixThanks";
import { judgeSizeFor } from "../../shared/fixThanks";
import {
  MEMBER_NAMES_MAX,
  memberNames,
  openRoots,
  recordUnreadableTry,
  rowsToJudge,
  sentWithinHours,
  writeJudgment,
  writeRepeatNote,
  type JudgeRow,
} from "../repos/fixDeskJudge";
import { cleanWords, readStoredAnswers } from "../../shared/fixDesk";
import { cleanContextPath, readStoredContext, scrubContextText } from "../../shared/fixDeskContext";
import {
  applyFloors,
  callsItselfATest,
  FEEDBACK_KIND_NOTE,
  FLOOR_WORDS,
  JUDGE_NOTE_MAX,
  JUDGE_OPEN_ROOTS_MAX,
  judgeSystemPrompt,
  memberNameCheck,
  readJudgeAnswer,
  readRepeatAnswer,
  repeatSystemPrompt,
} from "../../shared/fixDeskJudge";

/** Reports one run takes. */
export const JUDGE_BATCH = 10;
/** How long one answer may take before the row is left for a later run. */
export const JUDGE_TIMEOUT_MS = 45_000;
const EVERY_MS = 5 * 60 * 1000;
/** A report older than this is judged and never accepted without a wait (see `acceptIfAllowed`). */
export const JUDGE_ACCEPT_FRESH_HOURS = 24;

export interface JudgeDeps extends FixDeskDeps {
  /** Write down what one call cost (server/index.ts `noteAssistantUsage`). */
  noteUsage(mode: string, model: string, call: AssistantResult, userId: string | null): Promise<void>;
  /** For tests: a shorter wait. */
  timeoutMs?: number;
}

export interface JudgeRunSummary {
  off: boolean;
  judged: number;
  accepted: number;
  linked: number;
  /** Rows picked that still wait for a person: judged and not accepted, or not judged this run. */
  left: number;
  unreadable: number;
  /** True when the model could not be reached, so the run stopped asking. */
  modelAway: boolean;
  failed: number;
}

/** The page a report came from: the captured context's path, else the stored address's path. */
export function pathOf(row: { contextJson: string | null; pageUrl: string | null }): string | null {
  const fromContext = readStoredContext(row.contextJson)?.path;
  if (fromContext) return fromContext;
  if (!row.pageUrl) return null;
  try {
    return cleanContextPath(new URL(row.pageUrl, "http://x.invalid").pathname);
  } catch {
    return null;
  }
}

/**
 * The report as the SORTING call reads it: fenced as data, and only this report. Never the reporter's name or id, and
 * never another person's words: no other report's title is in it (the security review, 4 Dec 2026), so a stranger's
 * title on an open report cannot steer how this one is sorted.
 */
export function judgeMessage(row: JudgeRow): string {
  const ctx = readStoredContext(row.contextJson);
  return fenceForPrompt("fix-desk.report", {
    kind: row.kind,
    title: row.title.slice(0, 200),
    words: row.detail.slice(0, 4000),
    readBack: (row.understood ?? "").slice(0, 1000) || null,
    answers: readStoredAnswers(row.answersJson),
    page: pathOf(row),
    view: ctx?.view ?? null,
    pageState: ctx
      ? { viewport: ctx.viewport, touch: ctx.touch, theme: ctx.theme, locale: ctx.locale, browser: ctx.browser, errors: ctx.errors, failed: ctx.failed, trail: ctx.trail }
      : null,
    hasPicture: row.hasPicture,
  });
}

/**
 * What the REPEAT call reads: this report's title and the ids and titles of the open reports on its page, fenced as
 * data. Its answer can only link this report to one of them (`readRepeatAnswer`).
 */
export function repeatMessage(row: JudgeRow, open: Array<{ id: string; title: string }>): string {
  return fenceForPrompt("fix-desk.repeat", {
    thisReport: row.title.slice(0, 200),
    openReportsOnThisPage: open,
  });
}

type Asked = { ok: true; text: string } | { ok: false };

async function ask(deps: JudgeDeps, system: string, content: string): Promise<Asked> {
  const pending = callAssistant({
    mode: "fixJudge",
    system,
    messages: [{ role: "user", content }],
    model: DEFAULT_ASSISTANT_MODEL,
    // A job has no network and no person: its own burst bucket, and no user, so no member's share is spent.
    clientIp: "fix-desk-judge",
    burstKey: "fix-desk-judge",
    burstPerHour: 60,
    userId: null,
  }).then(async (call) => {
    await deps.noteUsage("fixJudge", DEFAULT_ASSISTANT_MODEL, call, null).catch(() => undefined);
    return call;
  });
  pending.catch(() => undefined);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), deps.timeoutMs ?? JUDGE_TIMEOUT_MS);
  });
  try {
    const call = await Promise.race([pending, timeout]);
    if (!call || !call.ok) return { ok: false };
    return { ok: true, text: call.text };
  } catch {
    return { ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const noteOf = (text: string): string => cleanWords(scrubContextText(text), JUDGE_NOTE_MAX) ?? "";

/**
 * WHO IS ACCEPTED WITHOUT A WAIT (spec 6.4), as the judgment lands. Rye: "If that player is an admin everything sent
 * is automatically processed", and "1. founders only". A founder's report, green or yellow, as `founder`; anyone
 * else's green report only while `feedback.green_lane` is `auto` ("2. great!": until then every one waits for a
 * press). Red never: "yes to your suggestions", a red item is accepted only by a founder's own press.
 *
 * NEVER FROM A BACKLOG (the coordinator's review, 4 Dec 2026). Turning `feedback.fix_desk` on judges every waiting
 * report, old ones included, and that is useful: a lane, a note and a work order on an old card at the Fire. But a
 * founder's months-old report becoming a work order the moment the dial goes on is not what a founder pressing the dial
 * expects. So only a report sent less than JUDGE_ACCEPT_FRESH_HOURS ago may be accepted here; an older one always waits
 * for a person's press. The age is read in SQL on the database's own clock (`sentWithinHours`), never a JS clock held
 * against a stored timestamp, because the two can sit in different offsets.
 */
async function acceptIfAllowed(deps: JudgeDeps, row: JudgeRow): Promise<boolean> {
  // A report that calls itself a test is never accepted without a person's press, not even a founder's (the live test
  // of 1.4.47, 4 Dec 2026): read again here from the reporter's own words, whatever lane the judgment landed on.
  if (callsItselfATest(row.title, row.detail)) return false;
  const id = row.id;
  const pool = deps.getPool();
  const now = await deskRowById(pool, id);
  if (!now || now.kind === "feedback" || now.duplicateOf) return false;
  if (!(await sentWithinHours(pool, id, JUDGE_ACCEPT_FRESH_HOURS))) return false;
  const lane = now.judgeLane;
  if (lane !== "green" && lane !== "yellow") return false;
  const sender = now.submittedBy;
  const founder = sender ? await actsAsFounder(pool, { id: sender, role: await roleOf(pool, sender) }) : false;
  if (founder) return (await acceptFeedback(deps, id, "founder", null)).ok;
  if (lane === "green" && stringVar("feedback.green_lane") === "auto") return (await acceptFeedback(deps, id, "green", null)).ok;
  return false;
}

/**
 * THE MEMBER NAME CHECK (the security review, 4 Dec 2026): a work order is read by builders and on GitHub it is public,
 * so before one is stored it is checked against every member's display name and handle (shared/fixDeskJudge.ts
 * `memberNameCheck` says how). The names are read in one bounded query (server/repos/fixDeskJudge.ts `memberNames`,
 * MEMBER_NAMES_MAX, newest members first). Past the cap, the members who joined earliest are not checked by this rule;
 * the reporter's own name is always checked (`containsName`), and the run says so once in the log.
 */
export async function loadMemberNameCheck(pool: Pool): Promise<(text: string) => boolean> {
  const { people, more } = await memberNames(pool);
  if (more) console.warn(`[fix-desk] the work-order name check read the newest ${MEMBER_NAMES_MAX} members; earlier members are not checked`);
  return memberNameCheck(people);
}

/** One run of the judge. Reads nothing at all while `feedback.fix_desk` is off. */
export async function runFixDeskJudge(deps: JudgeDeps): Promise<JudgeRunSummary> {
  const s: JudgeRunSummary = { off: false, judged: 0, accepted: 0, linked: 0, left: 0, unreadable: 0, modelAway: false, failed: 0 };
  if (!boolVar("feedback.fix_desk")) return { ...s, off: true };
  const pool = deps.getPool();
  const rows = await rowsToJudge(pool, JUDGE_BATCH);
  // The member name check, built once for the run and only when a work order needs it.
  let namesMember: ((text: string) => boolean) | null = null;
  const nameCheck = async () => (namesMember ??= await loadMemberNameCheck(pool));
  for (const row of rows) {
    if (s.modelAway) {
      s.left++;
      continue;
    }
    try {
      // 1. How something felt: no lane, never an order, and no model reads it.
      if (row.kind === "feedback") {
        if (await writeJudgment(pool, { id: row.id, lane: null, note: FEEDBACK_KIND_NOTE, brief: null })) s.judged++;
        s.left++;
        continue;
      }

      const path = pathOf(row);
      const sender = row.submittedBy;
      const fromFounder = sender ? await actsAsFounder(pool, { id: sender, role: await roleOf(pool, sender) }) : false;

      /*
       * 2. THE REPEAT CALL, apart from the sorting call (the security review, 4 Dec 2026): only when open root reports
       * sit on the same page, and never for a founder's own report, which is never linked as a repeat. It sees this
       * report's title and the listed ids and titles, and answers only which one this repeats. Only a listed id, and only
       * while that report is still an open root, is honoured. If the call fails for any reason, the report is simply not
       * linked and is sorted as usual. It counts against the judge's day like any other call.
       */
      if (path && !fromFounder) {
        const open = (await openRoots(pool, row.id)).filter((r) => pathOf(r) === path).slice(0, JUDGE_OPEN_ROOTS_MAX).map((r) => ({ id: r.id, title: r.title.slice(0, 200) }));
        if (open.length) {
          const asked = await ask(deps, repeatSystemPrompt(), repeatMessage(row, open));
          const dup = asked.ok ? readRepeatAnswer(parseJsonReply<unknown>(asked.text, null), open.map((o) => o.id)) : null;
          if (dup) {
            const root = await deskRowById(pool, dup);
            if (root && !root.duplicateOf && root.id !== row.id && ["new", "seen", "planned"].includes(root.status)) {
              await setDuplicateOf(pool, row.id, root.id);
              await writeRepeatNote(pool, row.id, "The judge found the same report already open, so this one was linked to it.");
              s.linked++;
              continue;
            }
          }
        }
      }

      // 3. THE SORTING CALL: this report alone. Unreachable for any reason: stop asking, every row left waits.
      const asked = await ask(deps, judgeSystemPrompt(), judgeMessage(row));
      if (!asked.ok) {
        s.modelAway = true;
        s.left++;
        continue;
      }

      // 4. An answer out of shape leaves the row unjudged, and counts one try.
      const answer = readJudgeAnswer(parseJsonReply<unknown>(asked.text, null));
      if (!answer) {
        await recordUnreadableTry(pool, row.id, "The judge's answer could not be read, so this report was left unjudged. It is tried again on a later run, a few times at most, and then it waits for a person.");
        s.unreadable++;
        s.left++;
        continue;
      }

      // 5. The floors, in code, with the member name check (built once for the run) on any work order.
      const floors = applyFloors({
        kind: row.kind,
        lane: answer.lane,
        brief: answer.brief,
        wordsSuffice: answer.wordsSuffice,
        pagePath: path,
        hasPicture: row.hasPicture,
        reporterName: row.reporterName,
        namesMember: answer.brief ? await nameCheck() : undefined,
        title: row.title,
        words: row.detail,
      });
      const note = [noteOf(answer.note), ...floors.raised.map((r) => FLOOR_WORDS[r])].filter(Boolean).join(" ").slice(0, JUDGE_NOTE_MAX + 600);
      if (!(await writeJudgment(pool, { id: row.id, lane: floors.lane, note, brief: floors.brief }))) {
        // A person moved it while the model read it: theirs now.
        s.left++;
        continue;
      }
      s.judged++;
      // 5a. THE SIZE (thanks for fixes, docs/FIX_DESK_SPEC.md 7a): green is always small, yellow is the model's word or
      // medium, red gets none. Its own guarded statement, after the judgment landed, and never over a size a person or a
      // builder set (server/repos/fixThanks.ts `setJudgeSize`). It changes no lane and no floor.
      const size = judgeSizeFor(floors.lane, row.kind, answer.size);
      if (size) await setJudgeSize(pool, row.id, size);

      // 6. Accepted without a wait, or it waits.
      if (await acceptIfAllowed(deps, row)) s.accepted++;
      else s.left++;
    } catch (e) {
      // One report's failure is that report's: it stays unjudged and the run goes on. The message carries no words.
      console.error(`[fix-desk-judge] ${row.id}: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      s.failed++;
      s.left++;
    }
  }
  return s;
}

/** The job's one line in `scheduled_jobs.last_result`. */
export function summaryLine(s: JudgeRunSummary): string {
  if (s.off) return "off: feedback.fix_desk is off, nothing read";
  const extra = [
    s.unreadable ? `${s.unreadable} answer(s) unreadable` : "",
    s.modelAway ? "the model could not be reached, the rest wait for a person" : "",
    s.failed ? `${s.failed} failed` : "",
  ].filter(Boolean);
  return `judged ${s.judged}, accepted ${s.accepted}, linked ${s.linked}, left ${s.left}${extra.length ? ` (${extra.join("; ")})` : ""}`;
}

/** Register the job (server/index.ts, beside `feedback-relay`). */
export function registerFixDeskJudge(deps: JudgeDeps): void {
  registerJob("fix-desk-judge", EVERY_MS, async () => summaryLine(await runFixDeskJudge(deps)));
}
