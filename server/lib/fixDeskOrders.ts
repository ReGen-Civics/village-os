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
import { buildersSeePicture, feedbackShotName, liveNotice } from "./feedback";
import { serverStamp, tellReporters, type FixDeskDeps } from "./fixDesk";
import { insertNote, markLive } from "../repos/fixDesk";
import {
  attachPictureHeld,
  claimOrder,
  lapseClaim,
  lapsedClaimIds,
  markGaveUp,
  markInReview,
  orderById,
  orderIsHeld,
  clearDeskReview,
  pictureOn,
  picturesFor,
  plannedRootsAmong,
  queuedOrderRows,
  releaseOrder,
  removePicture,
  removePicturesOf,
  type OrderRow,
  type PictureRow,
} from "../repos/fixDeskOrders";
import { NotOneStill, sanitiseForVolume, sniffKind, stampedName, stampTail, TooManyPixels, writeToVolume, type Sanitised } from "./uploads";
import { MAX_INPUT_PIXELS } from "./uploadVariants";
import { TOKEN_PREFIX as AGENT_TOKEN_PREFIX } from "./agentTokens";
import { cleanWords, liveEventKey, NOTE_MAX } from "../../shared/fixDesk";
import { blankSecretsInAddress, blankStoredContextSecrets, cleanContextPath, readStoredContext, scrubContextText, SECRET_MARK } from "../../shared/fixDeskContext";
import {
  CLAIM_BY_MAX,
  CLAIM_LAPSE_HOURS,
  clipToWord,
  DESK_ERRORS,
  DESK_TOKEN_MIN,
  ORDER_LIST_MAX,
  PICTURE_CAPTION_MAX,
  isDeskReviewVerdict,
  isPictureWhich,
  landedEntry,
  landedIds,
  landedSet,
  readMeasure,
  titleOfBrief,
  WORK_REF_MAX,
  type DeskError,
  type DeskReview,
  type FixOrder,
  type FixPicture,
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

/** A stored review as an order carries it, or null when nobody has said anything (or what is stored is not a verdict). */
function deskReviewOf(row: Pick<OrderRow, "deskReview" | "deskReviewNote" | "deskReviewAt">): DeskReview | null {
  if (!isDeskReviewVerdict(row.deskReview)) return null;
  return { verdict: row.deskReview, note: row.deskReviewNote, at: row.deskReviewAt ?? "" };
}

/** A builder's picture as an order lists it: its id, which, and its caption. Never the file's name. */
const listedPicture = (p: PictureRow): FixPicture => ({ id: p.id, which: p.which, caption: p.caption });

/**
 * THE ONE PLACE AN ORDER IS MADE. Every key is named; nothing is spread from a row. `pictures` are the builder's own
 * (fix_desk_pictures), read by the caller; the member's picture is only ever `hasPicture`.
 */
export function buildOrder(row: OrderRow, shotsDir: string, pictures: readonly PictureRow[] = []): FixOrder {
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
    pictures: pictures.map(listedPicture),
    deskReview: deskReviewOf(row),
  };
}

/** Orders for these rows, each with its builder's pictures, in one read for them all. */
export async function ordersOf(pool: Pool, rows: readonly OrderRow[], shotsDir: string): Promise<FixOrder[]> {
  const pics = rows.length ? await picturesFor(pool, rows.map((r) => r.id)) : new Map<string, PictureRow[]>();
  return rows.map((r) => buildOrder(r, shotsDir, pics.get(r.id) ?? []));
}

/** One order with its builder's pictures. */
export async function orderOf(pool: Pool, row: OrderRow, shotsDir: string): Promise<FixOrder> {
  return (await ordersOf(pool, [row], shotsDir))[0];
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
export type DeskRefusal = { ok: false; status: 400 | 404 | 409 | 413 | 503; body: DeskError };

export type ClaimResult = { ok: true; order: FixOrder } | DeskRefusal;

/**
 * CLAIM AN ORDER for the builder labelled `by`: atomic, and only while it is queued. The new build starts clean: the
 * claim's own statement clears the last build's verdict and measure, and any picture an earlier builder left is taken
 * away, row and file, before the order is answered (decision D).
 */
export async function claimFor(pool: Pool, id: string, rawBy: unknown, shotsDir: string, picturesDir: string): Promise<ClaimResult> {
  const by = cleanWords(rawBy, CLAIM_BY_MAX);
  if (!by) return { ok: false, status: 400, body: DESK_ERRORS.nameNeeded };
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  if (!(await claimOrder(pool, id, by))) return { ok: false, status: 409, body: DESK_ERRORS.alreadyTaken };
  await dropLeftovers(pool, id, picturesDir);
  const after = await readOrder(pool, id);
  if (!after) return { ok: false, status: 409, body: DESK_ERRORS.alreadyTaken };
  return { ok: true, order: await orderOf(pool, after, shotsDir) };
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
 *
 * A BUILDER'S MEASURE (section 7b) rides with `in_review` only: `{ files, lines, migration }`, read by `readMeasure`
 * (shared/fixDeskOrders.ts) and kept as sent. A measure that is not well formed, or one sent with another report, is
 * refused before anything moves; a report with none is as it always was.
 *
 * `gave_up` and `released` end the build: their statement clears the verdict and the measure, and the builder's pictures
 * are taken away, rows and files (decision D), so nothing of this build reaches the next.
 */
export async function reportFor(
  pool: Pool,
  id: string,
  state: ReportState,
  rawRef: unknown,
  rawNote: unknown,
  dirs: { shotsDir: string; picturesDir: string },
  rawMeasure: unknown = undefined,
): Promise<ReportResult> {
  const { shotsDir, picturesDir } = dirs;
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  const measure = readMeasure(rawMeasure);
  if (measure === false) return { ok: false, status: 400, body: DESK_ERRORS.badMeasure };
  if (measure && state !== "in_review") return { ok: false, status: 400, body: DESK_ERRORS.measureInReviewOnly };
  const note = builderNote(rawNote);
  let moved = false;
  if (state === "in_review") {
    const ref = cleanWords(rawRef, WORK_REF_MAX);
    if (!ref) return { ok: false, status: 400, body: DESK_ERRORS.pullRequestNeeded };
    if (before.state === "queued") return { ok: false, status: 409, body: DESK_ERRORS.notTakenYet };
    moved = await markInReview(pool, id, ref, measure);
  } else {
    if (before.state === "queued") return { ok: false, status: 409, body: DESK_ERRORS.notTakenYet };
    moved = state === "gave_up" ? await markGaveUp(pool, id) : await releaseOrder(pool, id);
  }
  if (!moved) return { ok: false, status: 409, body: DESK_ERRORS.movedMeanwhile };
  if (state !== "in_review") await dropLeftovers(pool, id, picturesDir);
  const body = state === "gave_up" ? (note ?? "The builder gave up and left no reason.") : note;
  if (body) await insertNote(pool, { feedbackId: id, authorKind: "builder", authorId: null, body });
  const after = await readOrder(pool, id);
  return { ok: true, state, order: after ? await orderOf(pool, after, shotsDir) : null };
}

// ── A builder's before and after pictures (docs/FIX_DESK_SPEC.md 7b) ────────────────────────────────────────────────

/**
 * THE BUILDERS' PICTURE FOLDER, beside the uploads volume and never inside it, and never the member's folder.
 * `/api/uploads/:filename` answers anybody holding a name, so nothing here is ever written there. These are pictures a
 * builder made of a TEST village; the member's own picture keeps `private-feedback-shots` (server/lib/feedback.ts) and its
 * own promise, and no name, folder or route is shared between the two.
 */
export const BUILDER_PICTURE_DIRNAME = "private-fix-desk-pictures";
/** The prefix every stored builder's picture carries, so a door reads only names this route minted. */
export const BUILDER_PICTURE_PREFIX = "fixdeskpic";

export function builderPicturesDir(uploadsDir: string): string {
  return path.join(path.dirname(uploadsDir), BUILDER_PICTURE_DIRNAME);
}

/** A stored name this route minted, basenamed, or null. Strict: the prefix, a time, an eight-character tail, a picture's extension. Pure. */
export function builderPictureName(raw: unknown): string | null {
  const name = path.basename(String(raw ?? "").trim());
  return /^fixdeskpic-\d{10,16}-[a-z0-9]{8}\.(jpg|png|webp|avif|gif)$/.test(name) ? name : null;
}

/** The file behind a stored picture, when its name is one this route minted and it is there. Else null. */
export function builderPictureFile(p: Pick<PictureRow, "fileName">, dir: string): string | null {
  const name = builderPictureName(p.fileName);
  if (!name) return null;
  const file = path.join(dir, name);
  return fs.existsSync(file) ? file : null;
}

/** A caption as the desk keeps it: one line, scrubbed of addresses, phone numbers and long digit runs, bounded. */
export function pictureCaption(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  return cleanWords(scrubContextText(raw).replace(/\s+/g, " "), PICTURE_CAPTION_MAX);
}

/**
 * A BUILD'S PICTURES, GONE: every picture row on the report, and each file this route minted, from the builders' own
 * folder. The verdict and the measure are cleared by the statement that ended or started the build (server/repos).
 */
export async function dropLeftovers(pool: Pool, id: string, dir: string): Promise<void> {
  for (const stored of await removePicturesOf(pool, id)) {
    const name = builderPictureName(stored);
    if (!name) continue;
    try {
      fs.rmSync(path.join(dir, name), { force: true });
    } catch (e) {
      console.error(`[fix-desk] ${id}: an old build's picture file was not removed: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    }
  }
}

export type AttachResult = { ok: true; picture: FixPicture; order: FixOrder | null } | DeskRefusal;

/**
 * ATTACH ONE PICTURE to an order the builder holds. In this order: the order is one (404); it is held, never queued
 * (409); `which` is before or after (400); a picture came (400); the bytes are a picture, read from the bytes and never
 * from the name or the header, and SVG never is (400); it goes through the one door (`sanitiseForVolume`), which
 * re-encodes it so its metadata is gone and checks its own output (400 when it cannot be opened); the row is kept under
 * a lock on the order, never a fifth (409); and only then is the file written, into the builders' private folder. A
 * write that fails takes the row away again, so no row ever names a file that is not there.
 */
export async function attachPicture(
  pool: Pool,
  id: string,
  input: { bytes: Buffer | null; which: unknown; caption: unknown },
  dir: string,
  shotsDir: string,
): Promise<AttachResult> {
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  if (before.state === "queued") return { ok: false, status: 409, body: DESK_ERRORS.holdFirst };
  if (!isPictureWhich(input.which)) return { ok: false, status: 400, body: DESK_ERRORS.whichPicture };
  if (!input.bytes || input.bytes.length === 0) return { ok: false, status: 400, body: DESK_ERRORS.pictureMissing };
  if (sniffKind(input.bytes) !== "image") return { ok: false, status: 400, body: DESK_ERRORS.notAPicture };
  let clean: Sanitised;
  try {
    // The same pixel ceiling every other picture door holds (placePhotos.ts, shareCard.ts, uploadVariants.ts), read from
    // the header before a pixel is decoded, and one still picture: a before or an after is one moment of one page.
    clean = await sanitiseForVolume(input.bytes, "", { limitInputPixels: MAX_INPUT_PIXELS, stillOnly: true });
  } catch (e) {
    if (e instanceof TooManyPixels) return { ok: false, status: 400, body: DESK_ERRORS.pictureTooManyPixels };
    if (e instanceof NotOneStill) return { ok: false, status: 400, body: DESK_ERRORS.oneStillPicture };
    // A file sharp cannot open, or (never expected) metadata that survived the re-encode: either way nothing is kept.
    return { ok: false, status: 400, body: DESK_ERRORS.pictureUnreadable };
  }
  if (clean.kind !== "image" || !/^\.(jpg|png|webp|avif|gif)$/.test(clean.ext)) return { ok: false, status: 400, body: DESK_ERRORS.notAPicture };
  const which = input.which;
  const caption = pictureCaption(input.caption);
  const fileName = stampedName(BUILDER_PICTURE_PREFIX, clean.ext);
  // The time leads, so two pictures attached within one second still list in the order they came.
  const pictureId = `fdp-${Date.now()}-${stampTail()}`;
  const kept = await attachPictureHeld(pool, { id: pictureId, feedbackId: id, which, fileName, caption });
  if (!kept.ok) return kept.reason === "full" ? { ok: false, status: 409, body: DESK_ERRORS.picturesFull } : { ok: false, status: 409, body: DESK_ERRORS.movedMeanwhile };
  try {
    writeToVolume(dir, fileName, clean.bytes);
  } catch (e) {
    console.error(`[fix-desk] ${id}: a builder's picture was not stored: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    await removePicture(pool, id, pictureId);
    return { ok: false, status: 503, body: DESK_ERRORS.pictureNotKept };
  }
  const after = await readOrder(pool, id);
  return { ok: true, picture: { id: pictureId, which, caption }, order: after ? await orderOf(pool, after, shotsDir) : null };
}

export type DetachResult = { ok: true; order: FixOrder | null } | DeskRefusal;

/** TAKE ONE PICTURE OFF an order the builder holds: the row, then its file. Another order's picture is never reachable. */
export async function detachPicture(pool: Pool, id: string, pictureId: string, dir: string, shotsDir: string): Promise<DetachResult> {
  const before = await readOrder(pool, id);
  if (!before) return { ok: false, status: 404, body: DESK_ERRORS.notOnTheList };
  if (before.state === "queued" || !(await orderIsHeld(pool, id))) return { ok: false, status: 409, body: DESK_ERRORS.holdFirst };
  const pic = await pictureOn(pool, id, pictureId);
  if (!pic || !(await removePicture(pool, id, pictureId))) return { ok: false, status: 404, body: DESK_ERRORS.noSuchPicture };
  const name = builderPictureName(pic.fileName);
  if (name) fs.rmSync(path.join(dir, name), { force: true });
  // The desk's word was about the pictures it saw, and one of them is gone (decision D).
  await clearDeskReview(pool, id);
  const after = await readOrder(pool, id);
  return { ok: true, order: after ? await orderOf(pool, after, shotsDir) : null };
}

// ── The two jobs ────────────────────────────────────────────────────────────

/**
 * THE STALLED-CLAIM JOB (`fix-desk-claims`, hourly): a claim with no report for 48 hours goes back to the queue, and
 * its build's pictures, verdict and measure go with it (decision D). `picturesDir` is the builders' folder
 * (`builderPicturesDir(uploadsDir)`).
 */
export async function runFixDeskClaims(pool: Pool, picturesDir: string): Promise<string> {
  let n = 0;
  for (const id of await lapsedClaimIds(pool)) {
    if (!(await lapseClaim(pool, id))) continue;
    n++;
    await dropLeftovers(pool, id, picturesDir);
    await insertNote(pool, {
      feedbackId: id,
      authorKind: "builder",
      authorId: null,
      body: `The claim lapsed: no report came in ${CLAIM_LAPSE_HOURS} hours, so the order is back in the queue.`,
    });
  }
  return n ? `${n} lapsed claim(s) back in the queue` : "no claim lapsed";
}


/**
 * THE LIVE JOB (`fix-desk-live`): each planned root whose line is in the landed
 * list this code carries (`<id>`, or `<id>#<n>` after n reopenings) becomes live, and its reporters and the reporters
 * of its repeats are told, with the link to their page and the question "Is it fixed?". A row whose line is absent
 * is never touched. A second run finds the row done and tells nobody, and every notice has its own key besides.
 *
 * WHEN IT RUNS. The scheduler runs it when it finds it due (server/lib/scheduler.ts): it checks every 5 minutes, and
 * the job is due 15 minutes after its last run, on any process. That is not at boot: a deploy made soon after the old
 * release ran it waited out the rest of the quarter hour (about fifteen minutes on the live village, 4 Dec 2026). So
 * server/index.ts also runs it once shortly after `listen` (`fixDeskLiveAfterBoot` below), and a new release marks its
 * fixes live within a minute of starting.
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
    // The same words a person at the desk sends when they mark it done (liveNotice, feedback.ts).
    told += await tellReporters(deps, root.id, liveEventKey(root.reopenCount), (r) => {
      const words = liveNotice(r.kind);
      return { title: `${words.headline}: ${clipToWord(r.title, 120)}`, body: words.line };
    });
  }
  return live ? `${live} fix(es) live, ${told} reporter(s) told` : "nothing new is live";
}

/** How long after boot the one boot run of `fix-desk-live` waits: past the first health check, like the scheduler's own first tick. */
export const FIX_DESK_LIVE_BOOT_DELAY_MS = 20 * 1000;

/**
 * THE LIVE JOB ONCE AFTER BOOT (server/index.ts, after `listen`, beside the other boot work whose WHERE makes a repeat
 * a no-op). Runs `fix-desk-live` once, FIX_DESK_LIVE_BOOT_DELAY_MS after boot, only where background work runs at all
 * (`enabled` is `schedulerEnabled()`, so an e2e suite with SCHEDULER_ENABLED=0 sees nothing). Safe beside the
 * scheduler's own run and on two processes at once: `markLive` changes a row only while it is planned, and every
 * notice has its own key. A failure is logged and never reaches the boot. Answers the job's summary, or null.
 */
export function fixDeskLiveAfterBoot(o: { enabled: boolean; run: () => Promise<string>; delayMs?: number }): Promise<string | null> {
  if (!o.enabled) return Promise.resolve(null);
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      o.run()
        .then((summary) => {
          console.log(`[startup] fix-desk-live after boot: ${summary}`);
          resolve(summary);
        })
        .catch((e) => {
          console.error("[startup] fix-desk-live after boot failed (continuing; the scheduler runs it again when due)", e);
          resolve(null);
        });
    }, o.delayMs ?? FIX_DESK_LIVE_BOOT_DELAY_MS);
    // Never hold the process open just for this.
    t.unref?.();
  });
}
