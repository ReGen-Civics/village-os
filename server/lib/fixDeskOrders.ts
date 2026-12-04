/**
 * THE DESK'S ORDERS: what a builder reads, how it claims and reports, and how a village learns a fix is live
 * (docs/FIX_DESK_SPEC.md sections 8.1 and 8.4). The routes are server/routes/fixDeskOrders.ts; the SQL is
 * server/repos/fixDeskOrders.ts; the contract is shared/fixDeskOrders.ts.
 *
 * Rye, 4 Dec 2026: "Both so that others who are working on this don't have to use claude - while I will and want
 * that route we also want the github or general route for other maintainers (and this is a part of the general
 * village OS tooling that other villages will run and this upgrade path will serve them too with whatever agents
 * they use)". So the door is one token and a handful of routes, and nothing here knows who is knocking.
 *
 * THE TOKEN (secret slot `fix_desk_token`, server/lib/secrets.ts): sealed at rest, typed by the founder under
 * Integrations, never printed, never logged, never returned. It is compared here and nowhere else, in constant time,
 * over SHA-256 digests of both sides so not even the length is compared directly. A token shorter than
 * `DESK_TOKEN_MIN` counts as no token. It signs nobody in: it opens these routes and reaches nothing else.
 *
 * Rye, 4 Dec 2026, on the picture: "4. yes to showing the images if possible or whatever the builder needs." So a
 * builder holding the token may fetch a report's picture, and only when the reporter was told so at Send
 * (`picture_to_builders`), the village still allows it now (`buildersSeePicture`), and the file is there.
 *
 * Rye, 4 Dec 2026, on hearing back: "4. Yes love this and can give an update in their notifications that connects
 * to the page". So the live job tells each reporter of the root and of its repeats, with the link to their page.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { buildersSeePicture, feedbackShotName } from "./feedback";
import { serverStamp, tellReporters, type FixDeskDeps } from "./fixDesk";
import { insertNote, markLive } from "../repos/fixDesk";
import {
  claimOrder,
  lapseClaim,
  lapsedClaimIds,
  markGaveUp,
  markInReview,
  orderById,
  plannedRootsAmong,
  queuedOrderRows,
  releaseOrder,
  type OrderRow,
} from "../repos/fixDeskOrders";
import { TOKEN_PREFIX as AGENT_TOKEN_PREFIX } from "./agentTokens";
import { cleanWords, liveEventKey, NOTE_MAX } from "../../shared/fixDesk";
import { blankSecretsInAddress, blankStoredContextSecrets, cleanContextPath, readStoredContext, scrubContextText, SECRET_MARK } from "../../shared/fixDeskContext";
import {
  CLAIM_BY_MAX,
  CLAIM_LAPSE_HOURS,
  DESK_ERRORS,
  DESK_TOKEN_MIN,
  ORDER_LIST_MAX,
  landedEntry,
  landedIds,
  landedSet,
  titleOfBrief,
  WORK_REF_MAX,
  type DeskError,
  type FixOrder,
  type ReportState,
} from "../../shared/fixDeskOrders";
import { FIX_DESK_LANDED } from "../../shared/fixDeskLanded";

// ── The token ───────────────────────────────────────────────────────────────

/** Whether a stored token opens the desk at all. A short one counts as none. */
export function deskTokenUsable(token: string): boolean {
  return typeof token === "string" && token.length >= DESK_TOKEN_MIN;
}

/** The bearer the request carries, read from the raw header, or null. Never logged. */
export function bearerOf(header: unknown): string | null {
  if (typeof header !== "string") return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return m ? m[1] : null;
}

const digest = (v: string): Buffer => crypto.createHash("sha256").update(v, "utf8").digest();

/**
 * Whether `given` is the desk's token, in constant time: both sides are hashed to 32 bytes first, so the comparison
 * never depends on where they differ or how long either is. An unusable token matches nothing.
 */
export function deskTokenMatches(given: string | null, token: string): boolean {
  if (!deskTokenUsable(token)) return false;
  const same = crypto.timingSafeEqual(digest(given ?? ""), digest(token));
  return same && given !== null;
}

/**
 * THE SAVE-TIME REFUSAL, held at `PUT /api/admin/integrations/:key` the way the Hypha voice secret's is: a desk token
 * the desk could never use is refused when the founder saves it, with one sentence saying why. Clearing ("") always
 * passes. Null for any other slot, and for a value the desk can use. Never carries any part of the value.
 */
/** What a founder reads when the desk key they saved has a space in it. */
export const DESK_KEY_HAS_SPACES = "A desk key cannot have spaces in it. Join the words with dashes, or use a password manager's generator, and make it at least 32 characters.";

export function fixDeskTokenWriteRefusal(key: string, value: string): string | null {
  if (key !== "fix_desk_token") return null;
  const candidate = value.trim();
  if (!candidate) return null;
  if (candidate.length < DESK_TOKEN_MIN) {
    return `That desk key is too short to keep the village safe. Make it longer: at least ${DESK_TOKEN_MIN} characters, with no spaces. A password manager's generator makes a good one.`;
  }
  // A bearer value cannot carry a space, so a key with whitespace inside it could never open the desk
  // (bearerOf stays strict). Refused here, where the founder meets it.
  if (/\s/.test(candidate)) return DESK_KEY_HAS_SPACES;
  if (candidate.startsWith(AGENT_TOKEN_PREFIX)) {
    return `That starts with ${AGENT_TOKEN_PREFIX}, so it looks like an agent's own key, which is a different thing and would never reach the desk. Make up a new key for the desk instead: a long random string with no spaces, at least ${DESK_TOKEN_MIN} characters long.`;
  }
  return null;
}

// ── An order, built from named columns through one function ────────────────

/**
 * The pathname a report came from: its stored address, else the captured context's path. Whole, by Rye's word (4 Dec
 * 2026: "The public github issue can have the whole address"), with one exception: a secret segment (a door code, a
 * link made for one person, a share key) is blanked, because `page_url` is the older column and a row stored before
 * that rule may still hold one. `cleanContextPath` blanks it (shared/fixDeskContext.ts, SECRET_PATH_SEGMENTS); it is
 * applied to the raw address before the URL parser percent-encodes anything, and again after.
 */
function pagePathOf(row: Pick<OrderRow, "pageUrl">, contextPath: string | null): string | null {
  if (row.pageUrl) {
    let p: string | null = null;
    try {
      p = new URL(blankSecretsInAddress(row.pageUrl), "http://village.invalid").pathname;
    } catch {
      p = null;
    }
    // The parser wrote the mark as %E2%80%A6; read back as the mark itself.
    if (p) p = p.split("/").map((seg) => (seg === encodeURIComponent(SECRET_MARK) ? SECRET_MARK : seg)).join("/");
    const clean = cleanContextPath(p);
    if (clean) return clean;
  }
  return contextPath ? cleanContextPath(contextPath) : null;
}

/**
 * The picture's file, only when a builder may have it right now: the reporter was told so at Send, the village lets
 * builders see pictures now, a picture was stored under a name the form minted, and the file is there. Else null.
 */
export function pictureFileFor(row: Pick<OrderRow, "pictureToBuilders" | "screenshotFile">, shotsDir: string): string | null {
  if (!row.pictureToBuilders) return null;
  if (!buildersSeePicture()) return null;
  const name = feedbackShotName(row.screenshotFile);
  if (!name) return null;
  const file = path.join(shotsDir, name);
  return fs.existsSync(file) ? file : null;
}

/** THE ONE PLACE AN ORDER IS MADE. Every key is named; nothing is spread from a row. */
export function buildOrder(row: OrderRow, shotsDir: string): FixOrder {
  // A context stored before the secret-segment rule is blanked again on its way out (shared/fixDeskContext.ts).
  const stored = readStoredContext(row.contextJson);
  const context = stored ? blankStoredContextSecrets(stored) : null;
  const view = context?.view ?? null;
  return {
    id: row.id,
    state: row.state,
    claimedBy: row.claimedBy,
    kind: row.kind === "idea" ? "idea" : "bug",
    lane: row.lane === "green" ? "green" : "yellow",
    title: titleOfBrief(row.brief),
    brief: row.brief,
    pagePath: pagePathOf(row, context?.path ?? null),
    view: view ? { ...view } : null,
    context,
    hasPicture: pictureFileFor(row, shotsDir) !== null,
    acceptedHow: row.acceptedHow === "founder" ? "founder" : row.acceptedHow === "green" ? "green" : "person",
    village: serverStamp(),
    createdAt: row.createdAt,
  };
}

/** Whether the brief has words to build from. SQL only asks that one is there; blank lines are decided here. */
export function hasBrief(row: Pick<OrderRow, "brief">): boolean {
  return row.brief.trim().length > 0;
}

/** THE ONE READ OF ONE ORDER: its row when it is an order, else null. Every route and act reads through this. */
export async function readOrder(pool: Pool, id: string): Promise<OrderRow | null> {
  const row = await orderById(pool, id);
  return row && hasBrief(row) ? row : null;
}

/** The queued orders, oldest first, `ORDER_LIST_MAX` at most, read from a bounded surplus so blank briefs never shorten it. */
export async function listQueued(pool: Pool): Promise<OrderRow[]> {
  return (await queuedOrderRows(pool)).filter(hasBrief).slice(0, ORDER_LIST_MAX);
}

// ── Claim and report ────────────────────────────────────────────────────────

/** A refusal: the status a route answers with, and the body a person reads (shared/fixDeskOrders.ts `DESK_ERRORS`). */
export type DeskRefusal = { ok: false; status: 400 | 404 | 409; body: DeskError };

export type ClaimResult = { ok: true; order: FixOrder } | DeskRefusal;

/** CLAIM AN ORDER for the builder labelled `by`: atomic, and only while it is queued. */
export async function claimFor(pool: Pool, id: string, rawBy: unknown, shotsDir: string): Promise<ClaimResult> {
  const by = cleanWords(rawBy, CLAIM_BY_MAX);
  if (!by) return { ok: false, status: 400, body: DESK_ERRORS.nameNeeded };
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  if (!(await claimOrder(pool, id, by))) return { ok: false, status: 409, body: DESK_ERRORS.alreadyTaken };
  const after = await readOrder(pool, id);
  if (!after) return { ok: false, status: 409, body: DESK_ERRORS.alreadyTaken };
  return { ok: true, order: buildOrder(after, shotsDir) };
}

export type ReportResult = { ok: true; state: ReportState; order: FixOrder | null } | DeskRefusal;

/** A builder's note, as the desk keeps it: scrubbed of addresses, phone numbers and long digit runs, bounded. */
function builderNote(raw: unknown): string | null {
  return typeof raw === "string" ? cleanWords(scrubContextText(raw), NOTE_MAX) : null;
}

/**
 * REPORT ON AN ORDER the builder holds (claimed or in review). `in_review` stores the pull request in `work_ref`;
 * `gave_up` sends the report back to the Fire with the builder's note; `released` puts it back in the queue. Any
 * note is written as a `builder` note, never shown to the reporter, never put in an order.
 */
export async function reportFor(pool: Pool, id: string, state: ReportState, rawRef: unknown, rawNote: unknown, shotsDir: string): Promise<ReportResult> {
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  const note = builderNote(rawNote);
  let moved = false;
  if (state === "in_review") {
    const ref = cleanWords(rawRef, WORK_REF_MAX);
    if (!ref) return { ok: false, status: 400, body: DESK_ERRORS.pullRequestNeeded };
    if (before.state === "queued") return { ok: false, status: 409, body: DESK_ERRORS.notTakenYet };
    moved = await markInReview(pool, id, ref);
  } else {
    if (before.state === "queued") return { ok: false, status: 409, body: DESK_ERRORS.notTakenYet };
    moved = state === "gave_up" ? await markGaveUp(pool, id) : await releaseOrder(pool, id);
  }
  if (!moved) return { ok: false, status: 409, body: DESK_ERRORS.movedMeanwhile };
  const body = state === "gave_up" ? (note ?? "The builder gave up and left no reason.") : note;
  if (body) await insertNote(pool, { feedbackId: id, authorKind: "builder", authorId: null, body });
  const after = await readOrder(pool, id);
  return { ok: true, state, order: after ? buildOrder(after, shotsDir) : null };
}

// ── The two jobs ────────────────────────────────────────────────────────────

/** THE STALLED-CLAIM JOB (`fix-desk-claims`, hourly): a claim with no report for 48 hours goes back to the queue. */
export async function runFixDeskClaims(pool: Pool): Promise<string> {
  let n = 0;
  for (const id of await lapsedClaimIds(pool)) {
    if (!(await lapseClaim(pool, id))) continue;
    n++;
    await insertNote(pool, {
      feedbackId: id,
      authorKind: "builder",
      authorId: null,
      body: `The claim lapsed: no report came in ${CLAIM_LAPSE_HOURS} hours, so the order is back in the queue.`,
    });
  }
  return n ? `${n} lapsed claim(s) back in the queue` : "no claim lapsed";
}

const thingOf = (kind: string) => (kind === "idea" ? "idea" : "report");

/**
 * THE LIVE JOB (`fix-desk-live`, every 15 minutes and once at boot): each planned root whose line is in the landed
 * list this code carries (`<id>`, or `<id>#<n>` after n reopenings) becomes live, and its reporters and the reporters
 * of its repeats are told, with the link to their page and the question "Is it fixed?". A row whose line is absent
 * is never touched. A second run finds the row done and tells nobody, and every notice has its own key besides.
 */
export async function runFixDeskLive(deps: FixDeskDeps, landed: readonly string[] = FIX_DESK_LANDED): Promise<string> {
  const lines = landedSet(landed);
  if (lines.size === 0) return "nothing landed";
  const pool = deps.getPool();
  let live = 0;
  let told = 0;
  for (const root of await plannedRootsAmong(pool, landedIds(lines))) {
    if (!lines.has(landedEntry(root.id, root.reopenCount))) continue;
    if (!(await markLive(pool, root.id))) continue;
    live++;
    told += await tellReporters(deps, root.id, liveEventKey(root.reopenCount), (r) => ({
      title: `Live now: ${r.title.slice(0, 120)}`,
      body: `The change for your ${thingOf(r.kind)} is live on the village. Is it fixed? Open it and say Yes or Not yet.`,
    }));
  }
  return live ? `${live} fix(es) live, ${told} reporter(s) told` : "nothing new is live";
}
