/**
 * The feedback domain (S66): what a member reports, and what the village does
 * with it.
 *
 *   GET  /api/feedback/config        what the form must disclose before anyone types
 *   POST /api/feedback               a bug, an idea or feedback, from a member or a stranger,
 *                                    with a screenshot when one is attached (the guide's panel)
 *   GET  /api/admin/feedback         the local queue, and whether the relay is real
 *   GET  /api/admin/feedback/:id/screenshot   the picture sent with an item, to an admin
 *   PUT  /api/admin/feedback/:id     triage, and the sentence the reporter gets back
 *
 * The fix desk (docs/FIX_DESK_SPEC.md sections 4 and 5) adds, here, so server/index.ts does not change:
 *
 *   GET  /api/feedback/mine          a person's own reports, where each stands, and how many others said the same
 *   POST /api/feedback/:id/notes     the reporter answers the desk's question
 *   POST /api/feedback/:id/verdict   the reporter says whether a live fix worked; "not yet" reopens it
 *
 * and, registered from here (server/routes/fixDeskChanges.ts, section 7d):
 *
 *   GET  /api/feedback/changes       every fix live on this village, for members
 *   POST /api/feedback/mine/show-name   a person's one choice to show their name beside fixes they reported
 *
 * and POST /api/feedback takes the page's state, the read-back and the guide's answers, GET /api/admin/feedback
 * returns them with the notes and the repeat count, and PUT /api/admin/feedback/:id takes duplicateOf, workBrief
 * and judgeLane.
 *
 * The Fire's board (the spec's piece 5, section 7) adds the desk's two presses, with their one caller:
 *
 *   POST /api/admin/feedback/:id/accept   accept a waiting report (acceptFeedback, a person's press)
 *   POST /api/admin/feedback/:id/ask      ask its reporter a question (askReporter)
 *   POST /api/admin/feedback/:id/requeue  build a report that came back again (requeueFeedback)
 *   POST /api/admin/feedback/:id/watch-seen  a person read the watch's warning on a live fix (section 7c, seeWatch)
 *   GET  /api/admin/feedback/helpers      who sent the reports the village acted on (section 7a), admins only
 *
 * and the builder's before and after pictures (section 7b), each its own block below requeue:
 *
 *   GET  /api/admin/feedback/:id/pictures             the pictures a builder attached, and the desk's word on them
 *   GET  /api/admin/feedback/:id/pictures/:pictureId  one of them, to an admin alone
 *   POST /api/admin/feedback/:id/review               Looks right, or Not yet with one sentence; it decides nothing else
 *
 * and the PUT takes `reply`, the desk's own sentence with a decline, and leaves an admin trace when a lane is corrected.
 *
 * MOVED OUT OF server/index.ts UNCHANGED. Every line of the four handlers
 * below is byte for byte what stood in the monolith, with one substitution:
 * `mergedConfig().project.name` is now `projectName()`, the same function under
 * the name AppDeps already gives it. Registration happens at exactly the point
 * these routes used to be registered, because Express matches in registration
 * order.
 *
 * WHY THE TWO RELAY QUESTIONS ARE NOT HERE. `feedbackIsShared` and
 * `feedbackHubUrl` moved to `server/lib/feedback.ts`, beside `recordFeedback`
 * and `relayFeedback` that answer to them. They were module-level helpers in
 * server/index.ts, and the relay job there still asks them, so a copy in this
 * module would have been a second answer to "is anything actually leaving",
 * which is the one question this domain must never answer two ways.
 */
import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response } from "express";
import multer from "multer";
import type { AppDeps } from "../lib/appDeps";
import { boolVar, stringVar } from "../lib/variables";
import { recordEvent } from "../lib/events";
import { feedbackTotals } from "../repos/feedbackTotals";
import { fixDeskHelpers } from "../repos/fixDeskHelpers";
import { thanksOfReporter } from "../repos/fixThanks";
import { tokenDef } from "../lib/ledger";
import {
  buildersSeePicture,
  FEEDBACK_SHOT_PREFIX,
  feedbackHubName,
  feedbackHubUrl,
  feedbackIsShared,
  feedbackShotName,
  feedbackShotsDir,
  feedbackStatusNotice,
  recordFeedback,
} from "../lib/feedback";
import { CarriesLocationData, LocationDataSurvived, sanitiseForVolume, stampedName, writeToVolume } from "../lib/uploads";
import { attachmentHeaders } from "../lib/submissionAttachments";
import { clearFeedbackShot } from "../repos/feedbackScreenshots";
import { actsAsFounder, isAgentAccount } from "../repos/agentAccounts";
import {
  deskRowById,
  insertNote,
  markLive,
  myReports,
  notesFor,
  ownDeskRow,
  reopenLive,
  repeatCounts,
  setDeskFields,
  setDuplicateOf,
  setVerdict,
  unlinkRepeat,
} from "../repos/fixDesk";
import { acceptFeedback, askReporter, requeueFeedback, serverStamp, tellReporters, type AcceptRefusalReason, type RequeueRefusal } from "../lib/fixDesk";
import { builderPictureFile, builderPicturesDir } from "../lib/fixDeskOrders";
import { deskBuildOf, deskReviewOf, pictureOn, picturesFor, setDeskReview } from "../repos/fixDeskOrders";
import { clipToWord, DESK_REVIEW_NOTE_MAX, isDeskReviewVerdict } from "../../shared/fixDeskOrders";
import { loadMemberNameCheck } from "../lib/fixDeskJudge";
import { seeWatch } from "../lib/fixDeskWatch";
import { nameCanShow, showNameOf } from "../repos/fixDeskChanges";
import { register as registerFixDeskChanges } from "./fixDeskChanges";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { FEEDBACK_DETAIL_MIN, FEEDBACK_SHOT_MAX_BYTES, FEEDBACK_TITLE_MIN, isFeedbackKind, suggestTitle } from "../../shared/feedbackItems";
import {
  cleanWords,
  FEEDBACK_ID_MAX,
  isFeedbackStatus,
  isJudgeLane,
  liveEventKey,
  NOTE_MAX,
  type MyReportItem,
  readStoredAnswers,
  sanitizeAnswers,
  UNDERSTOOD_MAX,
  WORK_BRIEF_MAX,
  type JudgeLane,
  CONNECTOR_DESK_WORDS,
  HOW_IT_FELT_WORDS,
  NAMES_A_MEMBER_WORDS,
  NOT_SORTED_LANE_WORDS,
  NOT_SORTED_WORDS,
} from "../../shared/fixDesk";
import { cleanContextPath, readStoredContext, sanitizeReportContext, scrubContextText, stampReportContext } from "../../shared/fixDeskContext";
import { refusalWords, refuse } from "../lib/refuse";

// The screenshot's folder and its names live beside the rest of the feedback spine (server/lib/feedback.ts),
// because erasure takes the files off too.
export { FEEDBACK_SHOT_DIRNAME, feedbackShotName, feedbackShotsDir } from "../lib/feedback";

type Deps = Pick<
  AppDeps,
  "isAdmin" | "authedUser" | "getPool" | "notify" | "overLimit" | "clientIp" | "projectName" | "uploadsDir"
>;

/** multipart/form-data with one `screenshot`; JSON goes on through as it always did. */
const takeShot = multer({ storage: multer.memoryStorage(), limits: { fileSize: FEEDBACK_SHOT_MAX_BYTES, files: 1 } }).single("screenshot");

function parseShot(req: Request, res: Response): Promise<string | null> {
  if (!String(req.headers["content-type"] ?? "").startsWith("multipart/form-data")) return Promise.resolve(null);
  return new Promise((resolve) => {
    takeShot(req as any, res as any, (err: any) => {
      if (!err) return resolve(null);
      resolve(String(err?.code ?? "") === "LIMIT_FILE_SIZE" ? "That screenshot is too large. Try a smaller one." : "That screenshot did not arrive. Try again, or send it without one.");
    });
  });
}

export function register(app: Express, deps: Deps): void {
  const { isAdmin, authedUser, getPool, notify, overLimit, clientIp, projectName, uploadsDir } = deps;
  const shotsDir = feedbackShotsDir(uploadsDir);

  /**
   * What the submission form needs to disclose, honestly, before anyone types.
   *
   * Two things decide it: the dial the village set, and whether this
   * deployment was told where the hub is. The hub is no longer defaulted to
   * anybody's address, so a deployment with the dial ON and `FEEDBACK_HUB_URL`
   * unset shares nothing. Reporting the dial on its own would promise a person
   * their words are travelling somewhere while they stay home.
   */
  app.get("/api/feedback/config", async (_req, res) => {
    const relayOn = feedbackIsShared();
    res.json({
      relayOn,
      villageName: projectName(),
      // Who receives the copy, named by where the relay sends (the hub's host), so the form can say it.
      hubName: relayOn ? feedbackHubName() : null,
      // Whether a picture sent now may be shown to the village's builders, so the form says so before Send.
      buildersSeePicture: buildersSeePicture(),
    });
  });

  app.post("/api/feedback", async (req, res) => {
    // Same anti-abuse posture as every public form: an IP limit and a honeypot. The limit is read BEFORE the
    // body is parsed, so an address over it never gets a screenshot buffered into memory (fold QA round 1).
    if (await overLimit(`feedback:${clientIp(req)}`, 5, 60 * 60 * 1000)) {
      return refuse(res, 429, "feedback.thankAllTheseManyOne", "Thank you for all of these. That is as many as one place can send in an hour, so try this one again in an hour.");
    }
    // The guide's panel sends a screenshot as multipart, with the words as fields beside it.
    const refused = await parseShot(req, res);
    if (refused) return res.status(400).json({ error: refused });
    if (typeof req.body?.hp === "string" && req.body.hp.length > 0) return res.json({ success: true });
    const kind = isFeedbackKind(req.body?.kind) ? req.body.kind : null;
    const detail = String(req.body?.detail ?? "").trim();
    // The member's title, or the guide's suggestion from their own first line when they left it empty.
    const typed = String(req.body?.title ?? "").trim();
    const suggested = suggestTitle(detail);
    const title = typed.length >= FEEDBACK_TITLE_MIN ? typed : suggested.length >= FEEDBACK_TITLE_MIN ? suggested : detail.slice(0, 72);
    if (!kind || title.length < FEEDBACK_TITLE_MIN || detail.length < FEEDBACK_DETAIL_MIN) {
      return refuse(res, 400, "feedback.sayWhatKindAddFew", "Say what kind it is, and add a few more words about what happened, then send it again.");
    }
    // The screenshot goes through the strip (no metadata, no location) before a byte is kept.
    let screenshotFile: string | null = null;
    let shotBytes: Buffer | null = null;
    const file = (req as any).file as { buffer?: Buffer; originalname?: string } | undefined;
    if (file?.buffer?.length) {
      try {
        const clean = await sanitiseForVolume(file.buffer, String(file.originalname ?? ""));
        if (clean.kind !== "image") return refuse(res, 400, "feedback.screenshotNotPictureTryPng", "That screenshot is not a picture. Try a PNG, JPEG or WebP.");
        screenshotFile = stampedName(FEEDBACK_SHOT_PREFIX, clean.ext || ".png");
        shotBytes = clean.bytes;
      } catch (e) {
        if (e instanceof CarriesLocationData || e instanceof LocationDataSurvived) {
          return refuse(res, 400, "feedback.screenshotCarriedHiddenDetailsCould", "That screenshot carried hidden details we could not remove, such as where it was taken, so it was not kept. Try another picture.");
        }
        return refuse(res, 400, "feedback.screenshotCouldNotReadTry", "That screenshot could not be read. Try a PNG, JPEG or WebP.");
      }
    }
    const user = await authedUser(req);
    // The disclosure the form showed IS the consent, so it is recorded with
    // the item rather than re-derived from the setting at relay time.
    const mayRelay = feedbackIsShared();
    /*
     * THE FIX DESK'S THREE FIELDS (docs/FIX_DESK_SPEC.md section 4). The page's state goes through the one sanitiser
     * (shared/fixDeskContext.ts) and gets the server's own version and build beside it; a context that fails it is
     * dropped and the report still lands. The read-back and the guide's answers are bounded the same way. A
     * multipart form carries the context and the answers as JSON strings, a JSON body as values; both are read.
     */
    const context = stampReportContext(sanitizeReportContext(req.body?.context), serverStamp());
    const answers = sanitizeAnswers(req.body?.answers);
    const r = await recordFeedback(getPool(), {
      kind, title, detail,
      pageUrl: typeof req.body?.pageUrl === "string" ? req.body.pageUrl : null,
      submittedBy: user?.id ?? null,
      screenshotFile,
      contextJson: context ? JSON.stringify(context) : null,
      understood: cleanWords(req.body?.understood, UNDERSTOOD_MAX),
      answersJson: answers ? JSON.stringify(answers) : null,
    }, mayRelay, buildersSeePicture()); // the promise about the picture, from the server's dials now, never the body
    /*
     * The file is written only once the row that names it exists (fold QA round 1), so a refused INSERT leaves
     * no picture nobody can find or erase. A write that fails after it takes the name off the row: the report
     * still lands, without a screenshot the admin view would then fail to open.
     */
    if (screenshotFile && shotBytes) {
      try {
        writeToVolume(shotsDir, screenshotFile, shotBytes);
      } catch (e) {
        console.error(`[feedback] ${r.id}: the screenshot was not stored: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
        await clearFeedbackShot(getPool(), r.id);
      }
    }
    void recordEvent(getPool(), {
      kind: "audit", text: `feedback:${kind}:${title.slice(0, 60)}`,
      actorUserId: user?.id ?? null, entityType: "feedback", entityRef: r.id, audience: "admin",
    });
    res.json({
      success: true,
      id: r.id,
      shared: feedbackIsShared(),
    });
  });

  /**
   * A REPORTER'S OWN (docs/FIX_DESK_SPEC.md section 5.1): a signed-in PERSON only, never an agent's account, and
   * only their own rows. Anybody else's id answers 404, never 403, so an id cannot be confirmed by asking.
   */
  async function reporter(req: Request, res: Response): Promise<{ id: string } | null> {
    // The connector or an agent token is never the person who sent a report, whoever's account it acts for (the
    // security review, 4 Dec 2026: the guide's route already refused it, these doors did not).
    if (cameThroughAnAgent(req)) {
      refuse(res, 403, "feedback.onlyPersonWhoSentReport", "Only the person who sent a report can read or answer it, from their own browser. Open the village yourself to see it.", undefined, { reason: "connector" });
      return null;
    }
    const user = await authedUser(req);
    if (!user?.id) {
      res.status(401).json({ error: "auth_required", message: "Sign in to see your reports, then try again." });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      refuse(res, 403, "feedback.onlyPersonWhoSentReportReadAnswer", "Only the person who sent a report can read or answer it. Sign in as yourself to see it.");
      return null;
    }
    return { id: String(user.id) };
  }

  /** One answer for a report that is not this person's and for one that does not exist, so an id cannot be confirmed. */
  const NOT_YOURS = { ...refusalWords("feedback.reportNotAmongYoursOpen", "That report is not among yours. Open Your reports to see the ones you sent.") };

  const HOUR = 60 * 60 * 1000;
  const reportId = (req: Request) => String(req.params.id ?? "").slice(0, FEEDBACK_ID_MAX);

  /**
   * "Your reports": the person's own reports, where each stands, the notes between them and the desk, their verdict,
   * and how many others reported the same thing. Never another person's words or name: a repeat's root is read for
   * where the work stands and for the desk's own notes, and the people behind the other reports are a count.
   */
  app.get("/api/feedback/mine", async (req, res) => {
    const me = await reporter(req, res);
    if (!me) return;
    if (await overLimit(`feedback-mine:${me.id}`, 120, HOUR)) return refuse(res, 429, "feedback.openedReportsManyTimesHour", "You have opened your reports many times this hour. Wait a little, then try again.");
    const pool = getPool();
    const rows = await myReports(pool, me.id);
    const rootOf = (r: { id: string; duplicateOf: string | null }) => r.duplicateOf ?? r.id;
    const [counts, notes, thanks, showName, canShow] = await Promise.all([
      repeatCounts(pool, rows.map(rootOf)),
      notesFor(pool, Array.from(new Set(rows.flatMap((r) => [r.id, rootOf(r)])))),
      thanksOfReporter(pool, me.id),
      showNameOf(pool, me.id),
      nameCanShow(pool, me.id),
    ]);
    // What they were thanked on each report: the amount and the token's name, and nothing else (no presser, no note).
    const thankedOn = new Map(thanks.map((t) => [t.feedbackId, { amount: t.amount, tokenName: tokenDef(t.tokenSlug)?.name ?? t.tokenSlug }]));
    const items = rows.map((r): MyReportItem => {
      const root = rootOf(r);
      const isRepeat = root !== r.id;
      // A root counts its repeats. A repeat counts the root and the other repeats, which is every repeat including itself.
      const others = Math.max(0, counts.get(root) ?? 0);
      let path = readStoredContext(r.contextJson)?.path ?? null;
      if (!path && r.pageUrl) {
        try {
          path = cleanContextPath(new URL(r.pageUrl, "http://x.invalid").pathname);
        } catch {
          path = null;
        }
      }
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        // Their own words, on their own row: a repeat reads back what THIS person wrote, never the root's reporter.
        words: r.detail,
        understood: r.understood,
        status: (isRepeat && r.rootStatus ? r.rootStatus : r.status) as MyReportItem["status"],
        workState: (isRepeat ? r.rootWorkState : r.workState) as MyReportItem["workState"],
        pagePath: path,
        notes: notes
          .filter((n) => (n.feedbackId === r.id && (n.authorKind === "reporter" || n.authorKind === "desk")) || (isRepeat && n.feedbackId === root && n.authorKind === "desk"))
          .map((n) => ({ id: n.id, authorKind: n.authorKind as "reporter" | "desk", body: n.body, createdAt: n.createdAt })),
        verdict: r.verdict as MyReportItem["verdict"],
        others,
        createdAt: r.createdAt,
        thanked: thankedOn.get(r.id) ?? null,
      };
    });
    // `showName`: their one choice, "Show my name beside fixes I reported" (docs/FIX_DESK_SPEC.md section 7d).
    // `nameCanShow`: whether the page of fixes may show their name yet, by the list's own rule (`nameCanShow`,
    // server/repos/fixDeskChanges.ts). One boolean, so the line under the switch can say so to a person not yet admitted.
    res.json({ items, showName, nameCanShow: canShow });
  });

  // What people's reports changed, and the switch above (server/routes/fixDeskChanges.ts).
  registerFixDeskChanges(app, { authedUser, getPool, overLimit });

  /** The reporter answers the desk's question, on their own report. */
  app.post("/api/feedback/:id/notes", async (req, res) => {
    const me = await reporter(req, res);
    if (!me) return;
    if (await overLimit(`feedback-note:${me.id}`, 20, HOUR)) return refuse(res, 429, "feedback.sentLotAnswersHourWait", "You have sent a lot of answers this hour. Wait a little, then send it again.");
    const row = await ownDeskRow(getPool(), reportId(req), me.id);
    if (!row) return res.status(404).json(NOT_YOURS);
    const body = cleanWords(req.body?.body, NOTE_MAX);
    if (!body) return refuse(res, 400, "feedback.answerEmptyWriteSayFew", "Your answer is empty. Write or say a few words, then send it.");
    const noteId = await insertNote(getPool(), { feedbackId: row.id, authorKind: "reporter", authorId: me.id, body });
    void recordEvent(getPool(), {
      kind: "audit", text: `feedback:answered:${row.title.slice(0, 60)}`,
      actorUserId: me.id, entityType: "feedback", entityRef: row.id, audience: "admin",
    });
    res.json({ success: true, id: noteId });
  });

  /**
   * "Is it fixed?": the reporter's word on a live fix, only while it is live. "Not yet" reopens it for the desk:
   * status back to `planned`, work state `reopened`. On a repeat it is the root that is live, so the root reopens.
   */
  app.post("/api/feedback/:id/verdict", async (req, res) => {
    const me = await reporter(req, res);
    if (!me) return;
    if (await overLimit(`feedback-verdict:${me.id}`, 20, HOUR)) return refuse(res, 429, "feedback.answeredLotHourWaitLittle", "You have answered a lot this hour. Wait a little, then answer again.");
    const pool = getPool();
    const row = await ownDeskRow(pool, reportId(req), me.id);
    if (!row) return res.status(404).json(NOT_YOURS);
    const fixed = req.body?.fixed;
    if (typeof fixed !== "boolean") return refuse(res, 400, "feedback.pressYesNotYetSay", "Press Yes or Not yet to say whether it is fixed.");
    const rootId = row.duplicateOf ?? row.id;
    const root = rootId === row.id ? row : await deskRowById(pool, rootId);
    if (!root || root.status !== "done") return refuse(res, 409, "feedback.fixNotLiveYetHear", "The fix is not live yet. You will hear in your notifications when it is, and you can say then whether it worked.");
    const verdict = fixed ? "fixed" : "not_fixed";
    await setVerdict(pool, row.id, verdict);
    const words = cleanWords(req.body?.words, NOTE_MAX);
    if (words) await insertNote(pool, { feedbackId: row.id, authorKind: "reporter", authorId: me.id, body: words });
    const reopened = fixed ? false : await reopenLive(pool, rootId);
    // The desk hears it on its own list: the row's work state and the note, and this line in the admin trail.
    void recordEvent(pool, {
      kind: "audit", text: `feedback:${fixed ? "fixed" : "not-fixed"}:${row.title.slice(0, 60)}`,
      actorUserId: me.id, entityType: "feedback", entityRef: rootId, audience: "admin",
    });
    res.json({ success: true, verdict, reopened });
  });

  app.get("/api/admin/feedback", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json(DESK_SIGN_IN);
    const [rows] = await getPool().query<any[]>(
      "SELECT f.*, u.name AS submitter_name FROM feedback_items f LEFT JOIN users u ON u.id = f.submitted_by " +
        "ORDER BY f.created_at DESC LIMIT 300",
    );
    // The fix desk's reads beside each row: its notes, how many reports repeat it, and its stored context and answers read back.
    const ids = rows.map((r) => String(r.id));
    const [notes, repeats] = await Promise.all([notesFor(getPool(), ids), repeatCounts(getPool(), ids)]);
    /*
     * Three facts, because two of them can disagree and an admin who cannot
     * see the disagreement cannot fix it. `relayOn` is whether anything is
     * actually leaving. `relayDialOn` is what the village set. `hubConfigured`
     * is whether the server was told where to send. A dial reading ON beside a
     * queue that is going nowhere needs a screen that says which half is
     * missing.
     */
    res.json({
      items: rows.map((r) => ({
        ...r,
        context: readStoredContext(r.context_json),
        answers: readStoredAnswers(r.answers_json),
        notes: notes.filter((n) => n.feedbackId === String(r.id)),
        repeats: repeats.get(String(r.id)) ?? 0,
        // What the form promised this person about their picture at Send (`picture_to_builders` is on the row too).
        pictureToBuilders: Number(r.picture_to_builders ?? 0) === 1,
      })),
      // How many items the queue holds and how many nobody has read, whatever the 300 above left out (the Review Hall
      // and the Feedback tab say how many are beyond the rows sent). Read-only, behind the same admin check.
      totals: await feedbackTotals(getPool()),
      relayOn: feedbackIsShared(),
      relayDialOn: boolVar("platform.feedback_relay"),
      hubConfigured: feedbackHubUrl().length > 0,
      // The Fire's board reads the two dials that change what it says: whether accepted work becomes a work order, and
      // whether a green report still waits for a person (docs/FIX_DESK_SPEC.md section 7).
      desk: { on: boolVar("feedback.fix_desk"), greenLane: stringVar("feedback.green_lane") === "auto" ? "auto" : "hold" },
    });
  });

  /** A report the board names that is not in the table (any more). */
  const NO_SUCH_REPORT = { ...refusalWords("feedback.reportNotHereAnyMore", "That report is not here any more. Reload the board.") };

  /** The desk's doors to anybody who is not signed in as someone who may triage. The machine code stays as it was. */
  const DESK_SIGN_IN = { error: "auth_required", message: "Sign in as someone who looks after the village's reports, then try again." };

  /**
   * THE CONNECTOR AT THE DESK'S DOORS (the security review, 4 Dec 2026): the connector or an agent token is never a
   * person at the desk, whoever's account it acts for. The guide's route already refused it; Accept, Ask, Build it
   * again, the PUT and the helpers tally now do too. Answers and returns true when it refused.
   */
  function refusedConnector(req: Request, res: Response): boolean {
    if (!cameThroughAnAgent(req)) return false;
    refuse(res, 403, "feedback.pressedPersonDeskOpenFire", CONNECTOR_DESK_WORDS, undefined, { reason: "connector" });
    return true;
  }

  /*
   * THE DESK'S TWO PRESSES (docs/FIX_DESK_SPEC.md section 5.2), each a thin door over the spine's function
   * (server/lib/fixDesk.ts). Open to whoever may triage today: `isAdmin`, which also lets a holder of the route's power
   * through (server/lib/operatorRoutes.ts, `intake.moderate`, as the PUT). An agent's account never presses either:
   * accepting puts work in the queue and asking writes to a member in the desk's name, and both are a person's.
   */
  async function deskPerson(req: Request, res: Response): Promise<{ id: string | null } | null> {
    if (!(await isAdmin(req))) {
      res.status(401).json(DESK_SIGN_IN);
      return null;
    }
    if (refusedConnector(req, res)) return null;
    const me = await authedUser(req);
    const id = me?.id != null ? String(me.id) : null;
    if (id && (await isAgentAccount(getPool(), id))) {
      refuse(res, 403, "feedback.personPressesDeskAgentS", "A person presses this at the desk. An agent's account cannot, so sign in as yourself.", undefined, { reason: "agent_account" });
      return null;
    }
    if (await overLimit(`feedback-desk:${id ?? clientIp(req)}`, 300, HOUR)) {
      refuse(res, 429, "feedback.lotPressesOneHourWait", "That is a lot of presses for one hour. Wait a little, then press it again.", undefined, { reason: "rate" });
      return null;
    }
    return { id };
  }

  /**
   * A report the judge has not sorted yet, pressed by somebody who is not a founder (the security review, 4 Dec 2026;
   * Rye: "yes to your suggestions", a red item is accepted only by a founder, and an unsorted report may yet be red).
   */
  const NOT_SORTED = NOT_SORTED_WORDS;

  /** What each refusal of `acceptFeedback` answers: a status that fits, and one plain sentence the board shows. */
  const ACCEPT_REFUSED: Record<AcceptRefusalReason, { status: number; error: string }> = {
    not_found: { status: 404, ...refusalWords("feedback.reportNotHereAnyMore", "That report is not here any more. Reload the board.") },
    is_repeat: { status: 409, ...refusalWords("feedback.reportRepeatsAnotherOneAccept", "This report repeats another one. Accept the first report instead.") },
    not_waiting: { status: 409, ...refusalWords("feedback.reportNoLongerWaitingSomebody", "This report is no longer waiting. Somebody has already moved it.") },
    not_founder: { status: 403, ...refusalWords("feedback.onlyFoundersOwnReportAccepted", "Only a founder's own report is accepted this way.") },
    red_needs_founder: { status: 403, ...refusalWords("feedback.redReportAcceptedOnlyFounderSpbp", "A red report is accepted only by a founder.") },
    not_green: { status: 409, ...refusalWords("feedback.onlyReportJudgeCalledGreen", "Only a report the judge called green is accepted this way.") },
    day_cap: { status: 409, ...refusalWords("feedback.todaysWorkOrdersUsedUp", "Today's work orders are used up. Try again later, or raise Work orders a day in the Greenhouse.") },
    not_sorted: { status: 403, error: NOT_SORTED },
  };

  app.post("/api/admin/feedback/:id/accept", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    const r = await acceptFeedback({ getPool, notify }, reportId(req), "person", me.id);
    if (!r.ok) {
      const no = ACCEPT_REFUSED[r.reason];
      return res.status(no.status).json({ error: no.error, reason: r.reason });
    }
    void recordEvent(getPool(), {
      kind: "audit", text: `feedback:accepted:${r.queued ? "queued" : "planned"}`,
      actorUserId: me.id, entityType: "feedback", entityRef: reportId(req), audience: "admin",
    });
    res.json({ success: true, queued: r.queued, told: r.told });
  });

  const ASK_REFUSED: Record<"not_found" | "empty" | "anonymous", { status: number; error: string }> = {
    not_found: { status: 404, ...refusalWords("feedback.reportNotHereAnyMore", "That report is not here any more. Reload the board.") },
    empty: { status: 400, ...refusalWords("feedback.writeQuestionFirst", "Write the question first.") },
    anonymous: { status: 409, ...refusalWords("feedback.nobodySignedReportQuestionCannot", "Nobody signed this report, so a question cannot reach anyone. Accept or decline it as it stands.") },
  };

  app.post("/api/admin/feedback/:id/ask", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    // The note names who asked. A desk with no account behind it has nobody to name, so it does not ask.
    if (!me.id) return refuse(res, 403, "feedback.signYourselfAskQuestion", "Sign in as yourself to ask a question.", undefined, { reason: "no_person" });
    const r = await askReporter({ getPool, notify }, reportId(req), String(req.body?.body ?? ""), me.id);
    if (!r.ok) {
      const no = ASK_REFUSED[r.reason];
      return res.status(no.status).json({ error: no.error, reason: r.reason });
    }
    void recordEvent(getPool(), {
      kind: "audit", text: "feedback:asked",
      actorUserId: me.id, entityType: "feedback", entityRef: reportId(req), audience: "admin",
    });
    res.json({ success: true, noteId: r.noteId, told: r.told });
  });

  /** What each refusal of `requeueFeedback` answers, in the same plain words. */
  const REQUEUE_REFUSED: Record<RequeueRefusal, { status: number; error: string }> = {
    not_found: { status: 404, ...refusalWords("feedback.reportNotHereAnyMore", "That report is not here any more. Reload the board.") },
    is_repeat: { status: 409, ...refusalWords("feedback.reportRepeatsAnotherOneBuild", "This report repeats another one. Build the first report again instead.") },
    not_back: { status: 409, ...refusalWords("feedback.reportNotComeBackDesk", "This report has not come back to the desk, so there is nothing to build again. Reload the board.") },
    desk_off: { status: 409, ...refusalWords("feedback.fixDeskOffNothingWould", "The fix desk is off, so nothing would be built. Turn it on in the Greenhouse first.") },
    red_needs_founder: { status: 403, ...refusalWords("feedback.redReportSentBuiltOnly", "A red report is sent to be built only by a founder. Ask a founder to press it.") },
    not_sorted: { status: 403, ...refusalWords("feedback.oneNeverBeenSortedOnly", "This one has never been sorted, so only a founder can send it to be built again. Ask a founder to press it.") },
    how_it_felt: { status: 409, error: HOW_IT_FELT_WORDS },
    day_cap: { status: 409, ...refusalWords("feedback.todaysWorkOrdersUsedUp", "Today's work orders are used up. Try again later, or raise Work orders a day in the Greenhouse.") },
  };

  /**
   * BUILD IT AGAIN (the coordinator's review, 4 Dec 2026): a report that came back ("Not yet", or a builder gave it up)
   * becomes a work order again in one press. Same door as accept and ask.
   */
  app.post("/api/admin/feedback/:id/requeue", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    const r = await requeueFeedback({ getPool, notify }, reportId(req), me.id);
    if (!r.ok) {
      const no = REQUEUE_REFUSED[r.reason];
      return res.status(no.status).json({ error: no.error, reason: r.reason });
    }
    void recordEvent(getPool(), {
      kind: "audit", text: "feedback:requeued",
      actorUserId: me.id, entityType: "feedback", entityRef: reportId(req), audience: "admin",
    });
    res.json({ success: true, queued: true, told: r.told });
  });

  /*
   * ── THE BUILDER'S BEFORE AND AFTER PICTURES, AND A PERSON'S WORD ON THEM (docs/FIX_DESK_SPEC.md 7b) ──────────────
   * Rye, 4 Dec 2026: "4. yes go with all of them" (before-and-after pictures on the card, so he can approve from the
   * board on his phone). These are pictures a builder made of a TEST village (fix_desk_pictures, in their own private
   * folder); the member's own picture is the screenshot route above, and the two never share a route, folder or name.
   *
   * The two reads are ADMINS ONLY, as the board is ("yes admins only for the board"): `isAdmin`, and deliberately not in
   * server/lib/operatorRoutes.ts, so no power widens them. The review is the desk's press behind the same door, and it
   * is not in that map either (decision C, 4 Dec 2026): whoever judges the pictures must be able to load them.
   */
  app.get("/api/admin/feedback/:id/pictures", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json(DESK_SIGN_IN);
    res.set("Cache-Control", "no-store");
    const id = reportId(req);
    const pictures = (await picturesFor(getPool(), [id])).get(id) ?? [];
    const build = await deskBuildOf(getPool(), id);
    res.json({
      pictures: pictures.map((p) => ({ id: p.id, which: p.which, caption: p.caption, attachedBy: p.attachedBy, at: p.createdAt })),
      review: await deskReviewOf(getPool(), id),
      // The builder's own count of its change, shown on the card as the builder's word (never checked here), and the
      // label of the builder who claimed the order: the desk key is shared, so the card says whose build it is.
      measure: build.measure,
      claimedBy: build.claimedBy,
    });
  });

  /** One builder's picture, to an admin alone, with the attachment door's private headers. Never a redirect. */
  app.get("/api/admin/feedback/:id/pictures/:pictureId", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json(DESK_SIGN_IN);
    const gone = { ...refusalWords("feedback.pictureNotHereAnyMore", "That picture is not here any more. Reload the board.") };
    const pic = await pictureOn(getPool(), reportId(req), String(req.params.pictureId ?? "").slice(0, 64));
    const file = pic ? builderPictureFile(pic, builderPicturesDir(uploadsDir)) : null;
    if (!file) return res.status(404).json(gone);
    res.set(attachmentHeaders(path.basename(file)));
    res.sendFile(file);
  });

  /**
   * LOOKS RIGHT, OR NOT YET: what a person saw in the builder's pictures, kept on the report (`desk_review`,
   * `desk_review_note`, `desk_review_at`) so the builder reads it on its order and the bridge writes it on the issue, and a
   * `for_builder` note so the board's history shows it. A person's press only (`deskPerson`: never an agent's account or
   * the connector), and an admin's alone (decision C): the same people who may load the pictures.
   *
   * THE SENTENCE IS PUBLISHED (decision A, 4 Dec 2026). The builder reads it, and on the GitHub route the bridge writes it
   * on a public issue. So it is scrubbed of addresses, phone numbers and long digit runs (`scrubContextText`), and a
   * sentence that names a member is REFUSED, by the same check the work order's edit runs (`loadMemberNameCheck`).
   *
   * THE REPORTER NEVER READS IT (decision B). It is the desk talking to the builder: a `for_builder` note, which
   * GET /api/feedback/mine never reads, and nobody is notified.
   *
   * IT DECIDES NOTHING ELSE. It does not accept, land, merge, mark live, notify anybody or move any value; the report's
   * status, work state and pull request are not in its statement (server/repos/fixDeskOrders.ts `setDeskReview`). Landing
   * the work stays the coordinator's.
   */
  app.post("/api/admin/feedback/:id/review", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    if (!me.id) return refuse(res, 403, "feedback.signYourselfSayWhatSaw", "Sign in as yourself to say what you saw, so the builder knows a person looked.", undefined, { reason: "no_person" });
    const verdict = req.body?.verdict;
    if (!isDeskReviewVerdict(verdict)) return refuse(res, 400, "feedback.pressLooksRightNotYet", "Press Looks right or Not yet to say what you saw.", undefined, { reason: "no_verdict" });
    const rawNote = req.body?.note;
    if (rawNote !== undefined && rawNote !== null && typeof rawNote !== "string") {
      return refuse(res, 400, "feedback.sentenceDidNotArriveWords", "Your sentence did not arrive as words. Write or say it again, then press Not yet.", undefined, { reason: "note_words" });
    }
    const note = typeof rawNote === "string" ? cleanWords(scrubContextText(rawNote).replace(/\s+/g, " "), DESK_REVIEW_NOTE_MAX) : null;
    if (verdict === "not_yet" && !note) {
      return refuse(res, 400, "feedback.sayOneSentenceWhatNot", "Say in one sentence what is not right yet, so the builder knows what to change.", undefined, { reason: "note_needed" });
    }
    const pool = getPool();
    if (note && (await loadMemberNameCheck(pool))(note)) {
      return refuse(res,
        400,
        "feedback.sentenceNamesMemberVillageBuilder",
        "Your sentence names a member of the village. The builder reads it, and so does anyone reading the public issue on GitHub. Say what is wrong on the page without anyone's name, then press Not yet again.", undefined, { reason: "names_member" });
    }
    const row = await deskRowById(pool, reportId(req));
    if (!row) return res.status(404).json({ error: NO_SUCH_REPORT.error, reason: "not_found" });
    const NOT_BUILDING = { ...refusalWords("feedback.reportNotBeingBuiltRight", "This report is not being built right now, so there is nothing to look at. Reload the board."), reason: "not_building" };
    if (row.duplicateOf) {
      return refuse(res, 409, "feedback.reportCountedFirstReportSame", "This report is counted with the first report of the same thing. Look at the pictures on that first report.", undefined, { reason: "is_repeat" });
    }
    if (row.status !== "planned" || (row.workState !== "claimed" && row.workState !== "in_review")) return res.status(409).json(NOT_BUILDING);
    if (!(await setDeskReview(pool, row.id, verdict, note))) {
      const pictures = (await picturesFor(pool, [row.id])).get(row.id) ?? [];
      if (pictures.length === 0) {
        return refuse(res, 409, "feedback.builderSentNoBeforeAfter", "The builder has sent no before and after pictures for this report yet, so there is nothing to look at. Wait for them, then press again.", undefined, { reason: "no_pictures" });
      }
      return res.status(409).json(NOT_BUILDING);
    }
    const said = verdict === "looks_right" ? "looks right" : "not yet";
    await insertNote(pool, { feedbackId: row.id, authorKind: "for_builder", authorId: me.id, body: `Looked at the builder's before and after pictures: ${said}.${note ? ` ${note}` : ""}` });
    void recordEvent(pool, {
      kind: "audit", text: `feedback:desk-review:${verdict}`,
      actorUserId: me.id, entityType: "feedback", entityRef: row.id, audience: "admin",
    });
    res.json({ success: true, review: await deskReviewOf(pool, row.id), noted: true });
  });

  /**
   * SEEN (docs/FIX_DESK_SPEC.md section 7c): a person read the watch's warning that a fix's page had more errors after it
   * went live. The note goes and `watch_at` stays, so the `fix-desk-watch` job never raises that fix again. It reverts
   * nothing and tells nobody: a person decides what to do about the fix. Same door as accept, ask and requeue.
   */
  app.post("/api/admin/feedback/:id/watch-seen", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    const r = await seeWatch(getPool(), reportId(req));
    if (r === "not_found") return res.status(404).json({ ...NO_SUCH_REPORT, reason: "not_found" });
    if (r === "nothing") return refuse(res, 409, "feedback.thereNoWarningReportAny", "There is no warning on this report any more. Reload the board.", undefined, { reason: "no_warning" });
    void recordEvent(getPool(), {
      kind: "audit", text: "feedback:watch-seen",
      actorUserId: me.id, entityType: "feedback", entityRef: reportId(req), audience: "admin",
    });
    res.json({ success: true, seen: true });
  });

  /**
   * WHO HELPED (docs/FIX_DESK_SPEC.md section 7a, the tracking half). Rye, 4 Dec 2026: "Also we want to track who's
   * giving fixes/feature requests and which ones are accepted so that we can give them tokens for helping evolve it."
   * Admins only, by his word ("yes admins only for the board"): deliberately NOT in server/lib/operatorRoutes.ts, so no
   * power widens it. An agent's account is refused as at the other desk doors. It reads every report and writes nothing.
   */
  app.get("/api/admin/feedback/helpers", async (req, res) => {
    const me = await deskPerson(req, res);
    if (!me) return;
    res.json({ people: await fixDeskHelpers(getPool()) });
  });

  /**
   * The screenshot a member sent with an item, to an admin alone, with the attachment door's
   * headers: `private, no-store`, nosniff and a sandboxing CSP, so no shared cache keeps it.
   */
  app.get("/api/admin/feedback/:id/screenshot", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json(DESK_SIGN_IN);
    const [[row]] = await getPool().query<any[]>("SELECT screenshot_file FROM feedback_items WHERE id = ? LIMIT 1", [req.params.id]);
    const name = feedbackShotName(row?.screenshot_file);
    const gone = { ...refusalWords("feedback.pictureNotHereAnyMore", "That picture is not here any more. Reload the board.") };
    if (!name) return res.status(404).json(gone);
    const file = path.join(shotsDir, name);
    if (!fs.existsSync(file)) return res.status(404).json(gone);
    res.set(attachmentHeaders(name));
    res.sendFile(file);
  });

  app.put("/api/admin/feedback/:id", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json(DESK_SIGN_IN);
    if (refusedConnector(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const hasStatus = body.status !== undefined;
    const status = String(body.status ?? "");
    /*
     * THE FIX DESK'S THREE FIELDS (docs/FIX_DESK_SPEC.md section 5.2). Each is optional and an absent one is left as
     * it is; null or an empty string clears it. `duplicateOf` links this report to the one it repeats, always the
     * root, never itself and never a chain. `judgeLane` is a person correcting the judge. `workBrief` is the order a
     * builder reads.
     */
    let workBrief: string | null | undefined;
    if (body.workBrief !== undefined) {
      if (body.workBrief === null || body.workBrief === "") workBrief = null;
      // Scrubbed of addresses, phone numbers and long digit runs before it is stored: a builder reads it, and on the
      // GitHub route it becomes a public issue (docs/FIX_DESK_SPEC.md section 6.3).
      else if (typeof body.workBrief === "string") workBrief = cleanWords(scrubContextText(body.workBrief), WORK_BRIEF_MAX);
      else return refuse(res, 400, "feedback.workOrderDidNotArrive", "The work order did not arrive as words. Write it again, then save.");
    }
    let judgeLane: JudgeLane | null | undefined;
    if (body.judgeLane !== undefined) {
      if (body.judgeLane === null || body.judgeLane === "") judgeLane = null;
      else if (isJudgeLane(body.judgeLane)) judgeLane = body.judgeLane;
      else return refuse(res, 400, "feedback.laneNotOneDeskKnows", "That lane is not one the desk knows. Choose green, yellow or red.");
    }
    let duplicateOf: string | null | undefined;
    if (body.duplicateOf !== undefined) {
      if (body.duplicateOf === null || body.duplicateOf === "") duplicateOf = null;
      else if (typeof body.duplicateOf === "string" && body.duplicateOf.trim().length <= FEEDBACK_ID_MAX) duplicateOf = body.duplicateOf.trim();
      else return refuse(res, 400, "feedback.thereNoReportIdReload", "There is no report with that id. Reload the board and choose the report again.");
    }
    /*
     * THE DESK'S OWN SENTENCE WITH A DECLINE (docs/FIX_DESK_SPEC.md sections 2.3 and 7: "Decline (asks for the sentence
     * the reporter will read)"). Optional: with none, a decline tells the reporter the stock line, as it always has.
     * With one, it is kept as a `desk` note on the report and it is the notice's body in place of the stock line.
     */
    let reply: string | null = null;
    if (body.reply !== undefined && body.reply !== null && body.reply !== "") {
      if (typeof body.reply !== "string") return refuse(res, 400, "feedback.sentenceReporterDidNotArrive", "The sentence to the reporter did not arrive as words. Write it again, then decline.");
      reply = cleanWords(body.reply, NOTE_MAX);
      if (reply && status !== "declined") return refuse(res, 400, "feedback.sentenceReporterGoesDeclineChoose", "A sentence to the reporter goes with a decline. Choose Decline, or send it without the sentence.");
    }
    const deskFields = workBrief !== undefined || judgeLane !== undefined || duplicateOf !== undefined;
    if ((hasStatus || !deskFields) && !isFeedbackStatus(status)) {
      return refuse(res, 400, "feedback.notPlaceReportMoveReload", "That is not a place a report can move to. Reload the board and try again.");
    }
    const pool = getPool();
    /*
     * A RED REPORT IS ACCEPTED ONLY BY A FOUNDER, on this door too (the coordinator's review of the Fire's board, 4 Dec
     * 2026; Rye: "yes to your suggestions"). Moving a red report to `planned` here is accepting it by another name, so it
     * asks what Accept asks (`actsAsFounder`). The lane it is judged by is the one it will have after this press: a lane
     * raised to red in the same press counts, and lowering red is the founder's already (below). Decided before any
     * write, so a refused press changes nothing.
     */
    if (hasStatus && status === "planned") {
      const row = await deskRowById(pool, req.params.id);
      if (!row) return res.status(404).json(NO_SUCH_REPORT);
      const lane = judgeLane !== undefined ? judgeLane : row.judgeLane;
      if (lane === "red" && row.status !== "planned" && !(await actsAsFounder(pool, await authedUser(req)))) {
        return refuse(res, 403, "feedback.redReportAcceptedOnlyFounder", "A red report is accepted only by a founder. Ask a founder to accept it.", undefined, { reason: "red_needs_founder" });
      }
    }
    let named: { namesSomeone: true; message: string } | null = null;
    if (deskFields) {
      const row = await deskRowById(pool, req.params.id);
      if (!row) return res.status(404).json(NO_SUCH_REPORT);
      /*
       * A LANE ON A REPORT THE JUDGE HAS NOT READ IS A FOUNDER'S TO SET (the security review, 4 Dec 2026). Before the
       * judge runs, a lane set here was the lane the report kept, and the judge's own red and the money floor were
       * thrown away; the judge now keeps the stricter of the two (server/repos/fixDeskJudge.ts `stricterLane`), and
       * setting any lane, or clearing one, on an unsorted report asks for a founder. Decided before any write.
       */
      if (judgeLane !== undefined && !row.judged && !(await actsAsFounder(pool, await authedUser(req)))) {
        return refuse(res, 403, "feedback.oneNotBeenSortedYet", NOT_SORTED_LANE_WORDS, undefined, { reason: "not_sorted" });
      }
      /*
       * A RED LANE IS LOWERED ONLY BY A FOUNDER (Rye, 4 Dec 2026: "yes to your suggestions"). Otherwise any admin could
       * set red to yellow and then accept, which walks around "a red item is accepted only by a founder". Decided
       * before any write, so a refused press changes nothing: not the lane, the work order or the link. Raising a
       * lane stays open to the desk.
       */
      if (row.judgeLane === "red" && judgeLane !== undefined && judgeLane !== "red") {
        const presser = await authedUser(req);
        if (!(await actsAsFounder(pool, presser))) {
          return refuse(res, 403, "feedback.onlyFounderMayMoveReport", "Only a founder may move a report out of the red lane. Ask a founder, or keep it red.");
        }
      }
      if (duplicateOf !== undefined) {
        if (duplicateOf === null) {
          /*
           * Unlinking a repeat. A repeat that was never judged goes back to `new` with no judgment, so the judge sorts it
           * on its next run; until then it has no lane, so only a founder may accept it into the queue (acceptFeedback,
           * `not_sorted`). A repeat judged before it was linked keeps its status and its lane (server/repos/fixDesk.ts).
           */
          await unlinkRepeat(pool, row.id);
        } else {
          if (duplicateOf === row.id) return refuse(res, 400, "feedback.reportCannotRepeatItselfChoose", "A report cannot repeat itself. Choose a different report to link it to.");
          const target = await deskRowById(pool, duplicateOf);
          if (!target) return refuse(res, 400, "feedback.thereNoReportIdReload", "There is no report with that id. Reload the board and choose the report again.");
          // Never a chain: a link to a repeat is a link to its root.
          const root = target.duplicateOf ? await deskRowById(pool, target.duplicateOf) : target;
          if (!root || root.duplicateOf) return refuse(res, 400, "feedback.reportLinkedWayCannotFollow", "That report is linked in a way this cannot follow. Link it to the first report instead.");
          if (root.id === row.id) return refuse(res, 400, "feedback.reportAlreadyRepeatsOneCannot", "That report already repeats this one, so it cannot be linked the other way. Leave it as it is.");
          await setDuplicateOf(pool, row.id, root.id);
        }
      }
      await setDeskFields(pool, row.id, { workBrief, judgeLane });
      /*
       * A WORK ORDER THAT NAMES A MEMBER (the security review, 4 Dec 2026). A person wrote it, so it is kept, but the
       * desk is told, because builders read it and on GitHub it is public. The same check the judge runs.
       */
      if (typeof workBrief === "string" && (await loadMemberNameCheck(pool))(workBrief)) {
        named = { namesSomeone: true, message: NAMES_A_MEMBER_WORDS };
      }
      // A corrected lane leaves a trace in the admin trail: from what to what, and by whom.
      if (judgeLane !== undefined && judgeLane !== row.judgeLane) {
        const presser = await authedUser(req);
        void recordEvent(pool, {
          kind: "audit", text: `feedback:lane:${row.judgeLane ?? "none"}->${judgeLane ?? "none"}:${row.title.slice(0, 60)}`,
          actorUserId: presser?.id != null ? String(presser.id) : null, entityType: "feedback", entityRef: row.id, audience: "admin",
        });
      }
      if (!hasStatus) return res.json({ success: true, notified: false, ...named });
    }
    /*
     * SWEEP (the incomplete loop). Triage moved and the member who reported
     * the problem was never told, so the honest answer to "did anyone see
     * this?" was "open the admin panel and find out", which is exactly the
     * door they do not have.
     *
     * Read first, for three reasons: to know WHO to write to, to know
     * whether the status actually moved, and because MySQL counts CHANGED
     * rows, so re-selecting the status an item already held reported zero
     * affected rows and answered 404 for an item that plainly exists.
     */
    const before = await deskRowById(pool, req.params.id);
    if (!before) return res.status(404).json(NO_SUCH_REPORT);
    if (before.status === status) return res.json({ success: true, notified: false, ...named });
    // Live: the one function that marks a fix live (it clears the verdicts of a fix reopened before), then the
    // status as the desk set it, which is what this route has always done from any status.
    if (status === "done") await markLive(pool, before.id);
    await getPool().query("UPDATE feedback_items SET status = ? WHERE id = ?", [status, req.params.id]);

    /*
     * The public form takes feedback from strangers too, and `submitted_by`
     * is null for those. There is no address on the row and no account to
     * put a notification in, so an anonymous report stays anonymous.
     *
     * The key is (item, status): one word per item per landing place, so a
     * founder who sets "planned" twice, or walks an item back and forward
     * again, rings once. It says the member's OWN title back to them,
     * because a village clearing a backlog produces a run of these and
     * "your report" alone would not tell them which.
     */
    /*
     * THE FIX DESK (docs/FIX_DESK_SPEC.md section 2.3): the notice links to the page the report came from, with
     * `#report-<id>`, where it used to link to /profile, and the reporters of every repeat of this report are told
     * with it, each about their own report, under their own row's key. The key is unchanged for the row itself.
     */
    let notified = false;
    let noted = false;
    if (reply) {
      const presser = await authedUser(req);
      await insertNote(pool, { feedbackId: before.id, authorKind: "desk", authorId: presser?.id != null ? String(presser.id) : null, body: reply });
      noted = true;
    }
    if (feedbackStatusNotice(status, before.kind)) {
      // Live rings once per going live: `done` the first time, `done:<n>` after the n-th "Not yet", counted on the ROOT.
      const root = before.duplicateOf ? await deskRowById(pool, before.duplicateOf) : before;
      const event = status === "done" ? liveEventKey(root?.reopenCount ?? 0) : status;
      const told = await tellReporters({ getPool, notify }, before.id, event, (r) => {
        const n = feedbackStatusNotice(status, r.kind)!;
        return { title: `${n.headline}: ${clipToWord(r.title, 120)}`, body: reply ?? n.line };
      });
      notified = told > 0;
    }
    res.json(reply ? { success: true, notified, noted, ...named } : { success: true, notified, ...named });
  });
}
