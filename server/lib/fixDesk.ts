/**
 * THE FIX DESK'S ACTS (docs/FIX_DESK_SPEC.md sections 2.3, 5 and 6.4).
 *
 * Rye, 4 Dec 2026, on hearing back: "Yes love this and can give an update in their notifications that connects to
 * the page". So every act that changes what a reporter is waiting on tells them, in their notifications, with a
 * link to the page they reported from (server/lib/fixDeskLink.ts), and tells the reporters of every repeat with it.
 *
 * `acceptFeedback` and `askReporter` have NO route in this piece: their routes land with the Fire's view, their
 * one caller (the spec's piece 5), because an admin write route lands with its caller (scripts/check-admin-reach.mjs).
 * The judge (piece 4) calls `acceptFeedback` with `founder` or `green`.
 *
 * Notifications reuse the declared type `feedback` (shared/notificationKinds.ts), each with a stable key per
 * (report, event), so a retried act rings once: `feedback:<id>:accepted`, `feedback:<id>:ask:<note id>`, and the
 * status keys `feedback:<id>:<status>` the desk's PUT has always used.
 */
import type { Pool } from "mysql2/promise";
import type { NotifyInput } from "./notify";
import { boolVar, numberVar } from "./variables";
import { PLATFORM_VERSION } from "./identity";
import { reportLink, villageOrigin } from "./fixDeskLink";
import { actsAsFounder } from "../repos/agentAccounts";
import { acceptRow, deskRowById, insertNote, requeueRow, roleOf, rootAndRepeats, type DeskRow } from "../repos/fixDesk";
import { cleanWords, NOTE_MAX, type AcceptedHow, type AcceptRefusal } from "../../shared/fixDesk";
import { readStoredContext } from "../../shared/fixDeskContext";
import { clipToWord } from "../../shared/fixDeskOrders";

declare const __BUILD_MARKER__: string | undefined;

/** The running server's version and build, stamped beside every captured context (the build is never the client's). */
export function serverStamp(): { version: string; build: string } {
  return { version: PLATFORM_VERSION, build: typeof __BUILD_MARKER__ === "string" && __BUILD_MARKER__ ? __BUILD_MARKER__ : "dev" };
}

export interface FixDeskDeps {
  getPool: () => Pool;
  notify: (input: NotifyInput) => Promise<unknown>;
}

/** The link a notice about this report carries: its own page, its own anchor. */
export function linkFor(row: Pick<DeskRow, "id" | "pageUrl" | "contextJson">): string {
  return reportLink(row.id, row.pageUrl, villageOrigin(), readStoredContext(row.contextJson)?.view);
}

const thingOf = (kind: string) => (kind === "idea" ? "idea" : kind === "feedback" ? "feedback" : "report");

/**
 * Tell the reporter of a root report and the reporter of every repeat of it, each about their own report, each
 * with their own page's link and their own key. An anonymous report has nobody to tell. Returns how many were told.
 */
export async function tellReporters(
  deps: FixDeskDeps,
  rootId: string,
  event: string,
  words: (row: DeskRow) => { title: string; body: string },
): Promise<number> {
  let told = 0;
  for (const row of await rootAndRepeats(deps.getPool(), rootId)) {
    if (!row.submittedBy) continue;
    const w = words(row);
    await deps.notify({
      userId: row.submittedBy,
      type: "feedback",
      title: w.title.slice(0, 250),
      body: w.body,
      link: linkFor(row),
      dedupeKey: `feedback:${row.id}:${event}`,
    });
    told++;
  }
  return told;
}

/**
 * Why an acceptance did not land: the shared list, and `not_sorted` (a report the judge has not sorted yet, pressed by
 * somebody who is not a founder while the desk is on). `not_sorted` is the server's alone for now: the board's own
 * words for each reason (client/src/components/admin/fire/FixCard.tsx) do not name it yet, and until they do the board
 * says its general sentence for a refused press.
 */
export type AcceptRefusalReason = AcceptRefusal | "not_sorted";
export type AcceptResult = { ok: true; queued: boolean; told: number } | { ok: false; reason: AcceptRefusalReason };

/** Whether the person who pressed acts as a founder right now: role read fresh, never an agent's account. */
async function pressedByFounder(pool: Pool, byUserId: string | null): Promise<boolean> {
  if (!byUserId) return false;
  return actsAsFounder(pool, { id: byUserId, role: await roleOf(pool, byUserId) });
}

/**
 * ACCEPT A REPORT: status `planned`, who accepted it and how, and `work_state: queued` only while the fix desk is
 * on (`feedback.fix_desk`). A work order counts against `feedback.fix_desk_day_orders`, and 0 means none (caps fail
 * closed). A `red` report is accepted only by a person's own press who acts as a founder (`actsAsFounder`). A
 * `green` acceptance needs a report the judge called green. A repeat is never accepted itself: its root is.
 * Tells the reporter and the reporters of its repeats.
 */
export async function acceptFeedback(deps: FixDeskDeps, id: string, how: AcceptedHow, byUserId: string | null): Promise<AcceptResult> {
  const pool = deps.getPool();
  const row = await deskRowById(pool, id);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.duplicateOf) return { ok: false, reason: "is_repeat" };
  if (row.status !== "new" && row.status !== "seen") return { ok: false, reason: "not_waiting" };
  // A founder's own report, checked at the moment it lands: its sender is a person who acts as a founder right now,
  // role read fresh, never an agent's account. An anonymous report is never accepted this way.
  if (how === "founder") {
    const sender = row.submittedBy;
    const role = sender ? await roleOf(pool, sender) : null;
    if (!sender || !(await actsAsFounder(pool, { id: sender, role }))) return { ok: false, reason: "not_founder" };
  }
  if (row.judgeLane === "red") {
    if (how !== "person" || !(await pressedByFounder(pool, byUserId))) return { ok: false, reason: "red_needs_founder" };
  }
  if (how === "green" && row.judgeLane !== "green") return { ok: false, reason: "not_green" };

  // A REPORT OF HOW SOMETHING FELT NEVER BECOMES A WORK ORDER (docs/FIX_DESK_SPEC.md section 6.2: kind `feedback` "gets
  // no lane and never becomes an order"; the coordinator, 4 Dec 2026). Accepting it is acknowledging it: `planned`, and
  // no work state, whoever presses and whatever the dial says. So it needs no founder either: nothing is queued.
  const queue = boolVar("feedback.fix_desk") && row.kind !== "feedback";
  // A REPORT NOBODY HAS SORTED (the security review, 4 Dec 2026): with the desk on, an accepted report becomes a work
  // order, and a report with no lane has not met the red rule yet (Rye: "yes to your suggestions", a red item is
  // accepted only by a founder). So only a founder's own press accepts it before the judge has read it. With the desk
  // off nothing is queued and accepting stays plain triage.
  if (queue && !row.judgeLane && how === "person" && !(await pressedByFounder(pool, byUserId))) return { ok: false, reason: "not_sorted" };
  const dayCap = Math.max(0, Math.floor(numberVar("feedback.fix_desk_day_orders")));
  if (queue && dayCap <= 0) return { ok: false, reason: "day_cap" };
  const moved = await acceptRow(pool, { id, how, byUserId: how === "person" ? byUserId : null, queue, dayCap });
  if (!moved) {
    // The row moved under us, or the day's orders are spent: read which, so the desk is told the truth.
    const now = await deskRowById(pool, id);
    if (!now) return { ok: false, reason: "not_found" };
    if (now.status !== "new" && now.status !== "seen") return { ok: false, reason: "not_waiting" };
    if (now.duplicateOf) return { ok: false, reason: "is_repeat" };
    return { ok: false, reason: "day_cap" };
  }

  const told = await tellReporters(deps, id, "accepted", (r) => {
    const thing = thingOf(r.kind);
    return {
      title: `Your ${thing} is accepted: ${clipToWord(r.title, 120)}`,
      body: queue
        ? "It is on the list to build now. You will hear here when it is live, and you can say then whether it is fixed."
        : "It has a place in the work now. There is no date on it yet.",
    };
  });
  return { ok: true, queued: queue, told };
}

export type AskResult = { ok: true; noteId: string; told: number } | { ok: false; reason: "not_found" | "empty" | "anonymous" };

/**
 * THE DESK ASKS THE REPORTER A QUESTION: a `desk` note on the report, and a notice to its reporter and the reporters
 * of its repeats, linking to the report's card where they answer. A report nobody signed can be asked nothing,
 * because nothing reaches its sender.
 */
export async function askReporter(deps: FixDeskDeps, id: string, body: string, byUserId: string): Promise<AskResult> {
  const pool = deps.getPool();
  const words = cleanWords(body, NOTE_MAX);
  if (!words) return { ok: false, reason: "empty" };
  const row = await deskRowById(pool, id);
  if (!row) return { ok: false, reason: "not_found" };
  // The desk talks to the root: a question on a repeat goes to the report it repeats.
  const rootId = row.duplicateOf ?? row.id;
  const everyone = await rootAndRepeats(pool, rootId);
  if (!everyone.some((r) => r.submittedBy)) return { ok: false, reason: "anonymous" };
  const noteId = await insertNote(pool, { feedbackId: rootId, authorKind: "desk", authorId: byUserId, body: words });
  const told = await tellReporters(deps, rootId, `ask:${noteId}`, (r) => ({
    title: `A question about your ${thingOf(r.kind)}: ${clipToWord(r.title, 120)}`,
    body: words.slice(0, 300),
  }));
  return { ok: true, noteId, told };
}

/** Why "Build it again" did not land, for the board to say in plain words. */
export type RequeueRefusal = "not_found" | "is_repeat" | "how_it_felt" | "not_back" | "desk_off" | "red_needs_founder" | "not_sorted" | "day_cap";
export type RequeueResult = { ok: true; told: number } | { ok: false; reason: RequeueRefusal };

/** Whether a report came back to the desk in a shape "Build it again" takes (server/repos/fixDesk.ts `CAME_BACK`). */
const cameBack = (r: Pick<DeskRow, "status" | "workState">): boolean =>
  (r.status === "planned" && (r.workState === "reopened" || r.workState === "gave_up")) || (r.status === "seen" && r.workState === "gave_up");

/**
 * BUILD IT AGAIN: a report that came back (its reporter said "Not yet", or a builder gave it up) becomes a work order
 * again, in one press. Only while the fix desk is on (off, nothing would build). Counts against the day's orders as an
 * acceptance does; 0 means none. A red report only on a founder's own press. Tells the reporter and the reporters of its
 * repeats. Read, decide, then one guarded write (requeueRow), so a refused press changes nothing.
 */
export async function requeueFeedback(deps: FixDeskDeps, id: string, byUserId: string | null): Promise<RequeueResult> {
  const pool = deps.getPool();
  const row = await deskRowById(pool, id);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.duplicateOf) return { ok: false, reason: "is_repeat" };
  // How something felt is never built, so it is never built again either.
  if (row.kind === "feedback") return { ok: false, reason: "how_it_felt" };
  if (!cameBack(row)) return { ok: false, reason: "not_back" };
  if (!boolVar("feedback.fix_desk")) return { ok: false, reason: "desk_off" };
  if (row.judgeLane === "red" && !(await pressedByFounder(pool, byUserId))) return { ok: false, reason: "red_needs_founder" };
  // A report with no lane has never met the red rule: building it again is a founder's press, as accepting it is.
  if (!row.judgeLane && !(await pressedByFounder(pool, byUserId))) return { ok: false, reason: "not_sorted" };
  const dayCap = Math.max(0, Math.floor(numberVar("feedback.fix_desk_day_orders")));
  if (dayCap <= 0) return { ok: false, reason: "day_cap" };
  const moved = await requeueRow(pool, { id, byUserId, dayCap });
  if (!moved) {
    const now = await deskRowById(pool, id);
    if (!now) return { ok: false, reason: "not_found" };
    if (now.duplicateOf) return { ok: false, reason: "is_repeat" };
    return { ok: false, reason: cameBack(now) ? "day_cap" : "not_back" };
  }
  // A key of its own for each press: the state guard above already stops a second press from ringing twice.
  const told = await tellReporters(deps, id, `again:${Date.now()}`, (r) => ({
    title: `We are having another go at this: ${clipToWord(r.title, 120)}`,
    body: "You will hear here when it is live, and you can say then whether it is fixed.",
  }));
  return { ok: true, told };
}
