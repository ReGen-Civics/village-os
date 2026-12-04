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
 *   2. The model (mode `fixJudge`, no tools, its own day's budget) reads the report fenced as data, the page's path
 *      and state, and the ids and titles of up to twenty open reports on the same page. It answers a lane, a reason,
 *      a work order, a possible repeat, and whether the words alone suffice.
 *   3. An answer that cannot be read leaves the row unjudged, tried again on a later run, at most JUDGE_ATTEMPTS_MAX
 *      times (server/repos/fixDeskJudge.ts says how that is counted without a new column).
 *   4. A repeat is linked to its root and judged no further: never a lane, never accepted. Only an id the judge was
 *      shown, and only while that report is still an open root.
 *   5. The floors run in code (shared/fixDeskJudge.ts `applyFloors`) and only ever raise a lane.
 *   6. Who is accepted without a wait, decided as the judgment lands (spec 6.4): the reporter acts as a founder and the
 *      lane is green or yellow, as `founder`; else a green lane while `feedback.green_lane` is `auto`, as `green`; else
 *      it waits for a person. Only a report sent in the last 24 hours, by the database's clock: a backlog is judged and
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
import { callAssistant, DEFAULT_ASSISTANT_MODEL, parseJsonReply, type AssistantResult } from "./assistant";
import { acceptFeedback, type FixDeskDeps } from "./fixDesk";
import { fenceForPrompt } from "./villageReaders";
import { registerJob } from "./scheduler";
import { boolVar, stringVar } from "./variables";
import { actsAsFounder } from "../repos/agentAccounts";
import { deskRowById, roleOf, setDuplicateOf } from "../repos/fixDesk";
import { openRoots, recordUnreadableTry, rowsToJudge, sentWithinHours, writeJudgment, writeRepeatNote, type JudgeRow } from "../repos/fixDeskJudge";
import { cleanWords, readStoredAnswers } from "../../shared/fixDesk";
import { cleanContextPath, readStoredContext, scrubContextText } from "../../shared/fixDeskContext";
import {
  applyFloors,
  FEEDBACK_KIND_NOTE,
  FLOOR_WORDS,
  JUDGE_NOTE_MAX,
  JUDGE_OPEN_ROOTS_MAX,
  judgeSystemPrompt,
  readJudgeAnswer,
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

/** The report as the model reads it: fenced as data. Never the reporter's name or id. */
export function judgeMessage(row: JudgeRow, open: Array<{ id: string; title: string }>): string {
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
    openReportsOnThisPage: open,
  });
}

type Asked = { ok: true; text: string } | { ok: false };

async function ask(deps: JudgeDeps, row: JudgeRow, open: Array<{ id: string; title: string }>): Promise<Asked> {
  const pending = callAssistant({
    mode: "fixJudge",
    system: judgeSystemPrompt(),
    messages: [{ role: "user", content: judgeMessage(row, open) }],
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
async function acceptIfAllowed(deps: JudgeDeps, id: string): Promise<boolean> {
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

/** One run of the judge. Reads nothing at all while `feedback.fix_desk` is off. */
export async function runFixDeskJudge(deps: JudgeDeps): Promise<JudgeRunSummary> {
  const s: JudgeRunSummary = { off: false, judged: 0, accepted: 0, linked: 0, left: 0, unreadable: 0, modelAway: false, failed: 0 };
  if (!boolVar("feedback.fix_desk")) return { ...s, off: true };
  const pool = deps.getPool();
  const rows = await rowsToJudge(pool, JUDGE_BATCH);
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
      const open = path
        ? (await openRoots(pool, row.id)).filter((r) => pathOf(r) === path).slice(0, JUDGE_OPEN_ROOTS_MAX).map((r) => ({ id: r.id, title: r.title.slice(0, 200) }))
        : [];

      // 2. The model. Unreachable for any reason: stop asking, every row left waits.
      const asked = await ask(deps, row, open);
      if (!asked.ok) {
        s.modelAway = true;
        s.left++;
        continue;
      }

      // 3. An answer out of shape leaves the row unjudged, and counts one try.
      const answer = readJudgeAnswer(parseJsonReply<unknown>(asked.text, null));
      if (!answer) {
        await recordUnreadableTry(pool, row.id, "The judge's answer could not be read, so this report was left unjudged. It is tried again on a later run, a few times at most, and then it waits for a person.");
        s.unreadable++;
        s.left++;
        continue;
      }

      // 4. A repeat: only an id it was shown, only while that report is still an open root. Linked, and judged no further.
      if (answer.duplicateOf && open.some((o) => o.id === answer.duplicateOf)) {
        const root = await deskRowById(pool, answer.duplicateOf);
        if (root && !root.duplicateOf && root.id !== row.id && ["new", "seen", "planned"].includes(root.status)) {
          await setDuplicateOf(pool, row.id, root.id);
          await writeRepeatNote(pool, row.id, noteOf(answer.note) || "The judge found the same report already open.");
          s.linked++;
          continue;
        }
      }

      // 5. The floors, in code.
      const floors = applyFloors({
        kind: row.kind,
        lane: answer.lane,
        brief: answer.brief,
        wordsSuffice: answer.wordsSuffice,
        pagePath: path,
        hasPicture: row.hasPicture,
        reporterName: row.reporterName,
      });
      const note = [noteOf(answer.note), ...floors.raised.map((r) => FLOOR_WORDS[r])].filter(Boolean).join(" ").slice(0, JUDGE_NOTE_MAX + 600);
      if (!(await writeJudgment(pool, { id: row.id, lane: floors.lane, note, brief: floors.brief }))) {
        // A person moved it while the model read it: theirs now.
        s.left++;
        continue;
      }
      s.judged++;

      // 6. Accepted without a wait, or it waits.
      if (await acceptIfAllowed(deps, row.id)) s.accepted++;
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
