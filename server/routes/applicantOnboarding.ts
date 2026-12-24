/**
 * TAKING AN APPLICANT TO A DECISION: the doors. Registered by the review's own
 * module (server/routes/applicationReview.ts), so server/index.ts keeps one line
 * for the whole feature. The rules are shared/applicantOnboarding.ts and the
 * work is server/lib/applicantOnboarding.ts.
 *
 *   GET  /api/governance/applications/:ref/walkthrough             the stage track, references and scorecards this reader may read
 *                                                                  (the welcome guide, `applicants.read`, reads all of it, read only)
 *   POST /api/governance/applications/:ref/shortlist               shortlist, or not (one answer a round)
 *   POST /api/governance/applications/:ref/shortlist/reopen        reopen a "no", recorded; the next answer stands
 *   POST /api/governance/applications/:ref/references/ask          ask the applicant for references (the letter goes once)
 *   POST /api/governance/applications/:ref/references/:id/owner    give a reference to a role or a member
 *   POST /api/governance/applications/:ref/references/:id/notes    the owner's follow-up notes
 *   POST /api/governance/applications/:ref/final-conversation      add the final conversation for the final-call role
 *   GET  /api/governance/applications/next-steps                   every open application with an act waiting on this reader
 *   GET  /api/governance/applications/:ref/move-on?to=             what that move would do, in words; writes nothing
 *   POST /api/governance/applications/:ref/move-on                 move it on to a later step, done offline; that step's letter goes
 *   POST /api/application-status/:ref/references?token=            the applicant gives their references, by the emailed link
 *   POST /api/governance/applications/:ref/references              the same, signed in as the applicant
 *   GET  /api/governance/applications/:ref/references/mine         a member's own first-role application: asked, and a count once given
 *   GET  /api/governance/applications/:ref/conversations           the conversations this reader may read, without their notes'
 *                                                                  words, for a person's own agent (shared/agentNotes.ts)
 *   POST /api/governance/applications/:ref/interviews/:id/notes    a written note, or one file, on one conversation (0444); the
 *                                                                  interviewer badge writes its holder's own (Rye, 29 Nov 2026);
 *                                                                  a person's own agent adds notes or a transcript on their
 *                                                                  quoted word (the lead, 15 Dec 2026)
 *   DELETE /api/governance/applications/:ref/conversation-notes/:id         the author takes their note or file off
 *   GET  /api/governance/applications/:ref/conversation-notes/:id/file      one note's file, read again through who may read it
 *   GET  /api/governance/applications/:ref/conversation-notes/:id/text      every word of one long note, asked the same way: the
 *                                                                  walkthrough carries only its opening (shared/wholeCall.ts)
 *
 * THE CONVERSATIONS' NOTES ARE NEVER THE APPLICANT'S (the lead, 27 Nov 2026: "a link is sent to me and other
 * interviewers (never the applicant)"). Every notes door is a member door under /api/governance; the applicant's
 * own doors (/api/application-status/...) read none of it, and the walkthrough answers the applicant 404.
 *
 * Every member door asks the gate on `terms.read` first, as the review's own
 * doors do; who may do what past that is the power to place people in roles
 * (read through the gate, `liveHoldersOf("org.seat")`), the circle's ask, the
 * final-call role and the reference's owner (server/lib/applicantOnboarding.ts).
 *
 * NOBODY BUT PEOPLE. No door here adopts, declines or seats, and no AI reads
 * what these doors serve: no tool a companion holds reaches them
 * (server/lib/applicationReview.refusal.test.ts).
 */
import { APPLICANT_DOOR_PREFIXES, APPLICANT_DOOR_WORDS, applicantDoorGuard, quotedApproval } from "../lib/applicantDoorGuard";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { recordEvent } from "../lib/events";
import fs from "node:fs";
import path from "node:path";
import type { Express } from "express";
import multer from "multer";
import { kindOfRef } from "../../shared/applicationReview";
import { ONBOARDING_WORDS } from "../../shared/applicantOnboarding";
import { isApplicant, statusByToken, type ReviewDeps } from "../lib/applicationReview";
import { moveOn, previewMoveOn } from "../lib/applicationMoveOn";
import { MOVE_ON_ASK_WORDS, moveOnAgentAuditText, moveOnEchoOf } from "../../shared/moveOnAsk";
import { AGENT_NOTES_WORDS, isAgentNoteKind } from "../../shared/agentNotes";
import { echoHash } from "../lib/agentTokens";
import { confirmationById, decideConfirmation, spendConfirmation } from "../repos/agentWriteConfirmations";
import { isMoveOnTarget, MOVE_ON_WORDS } from "../../shared/moveOn";
import { readerLocale } from "../lib/contentTranslationRead";
import { addFinalConversation, answerShortlist, directStartNow, nextStepsFor, reopenShortlist, askForReferences, claimReference, giveReferences, ownReferencesFor, saveFollowUp, saveGuideNote, walkthroughFor, type GiveOutcome } from "../lib/applicantOnboarding";
import { addConversationFile, addConversationNoteFromAgent, addConversationText, bookedByTeam, conversationsForAgent, conversationFileFor, conversationTextFor, mayAddConversationFile, removeConversationNote } from "../lib/applicantOnboarding";
import { CONVERSATION_FILE_MAX_BYTES, CONVERSATION_NOTES_PER_HOUR, NOTES_WORDS, isConversationNoteKind, storedExtension } from "../../shared/conversationNotes";
import { CarriesLocationData, LocationDataSurvived, sanitiseForVolume } from "../lib/uploads";
import { noteFilePath, setNoteFilesDir, writeNoteFile } from "../lib/conversationNoteFiles";
import { letterAnswered, letterSoFar } from "../lib/letterWatch";
import type { MailReadiness } from "../../shared/letterAnswer";
import { answersFrom } from "../../shared/said";
import { readsApplicants, writesAsInterviewer, type ApplicantReaderDeps } from "../lib/applicantReaders";

const TOKEN_MAX = 300;
const MINUTE = 60_000;
const NOT_HERE = { error: "not_found", message: ONBOARDING_WORDS.notFound };
/** An act's answer both ways (shared/said.ts): the sentence in English, and its name, for a page to say in its reader's language. */
const answered = answersFrom(ONBOARDING_WORDS);

export interface OnboardingRouteDeps {
  work: ReviewDeps;
  authedUser(req: any): Promise<any | null>;
  guardCapability(req: any, res: any, capability: string, refusal?: { status: number; body: unknown }): Promise<boolean>;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  clientIp?(req: any): string;
  /** The private folder the conversations' files live in, outside the uploads volume. Absent refuses file uploads. */
  noteFilesDir?: string;
  /** Whether this village can send email at all, served on the walkthrough so a page says it before a press (P4-3). Absent: not known. */
  mailReady?: () => boolean;
  /** The one gate's verdict, for the welcome guide's read (`applicants.read`, server/lib/applicantReaders.ts). Absent: nobody reads through it. */
  mayAct?: ApplicantReaderDeps["mayAct"];
}

export function registerApplicantOnboarding(app: Express, deps: OnboardingRouteDeps): void {
  // Applicants' data and decisions: no agent account, and no write through the connector (server/lib/applicantDoorGuard.ts).
  app.use([...APPLICANT_DOOR_PREFIXES.applicantOnboarding], applicantDoorGuard({ getPool: deps.work.getPool, authedUser: deps.authedUser }));
  const { work, authedUser, guardCapability, overLimit } = deps;
  setNoteFilesDir(deps.noteFilesDir ?? null);

  /** The signed-in member holding `terms.read`, or null after answering 401. */
  async function reader(req: any, res: any): Promise<any | null> {
    if (!(await guardCapability(req, res, "terms.read", { status: 401, body: { error: "auth_required" } }))) return null;
    const viewer = await authedUser(req);
    if (!viewer) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    return viewer;
  }

  /** The welcome guide (`applicants.read`): asked by the two reads below, the walkthrough and a note's file, and no act. */
  const guideOf = (req: any): Promise<boolean> => readsApplicants(req, { getPool: work.getPool, authedUser, mayAct: deps.mayAct });
  /**
   * The interviewer badge's own writes (Rye, 29 Nov 2026: "Yes"): a note, a file, taking their own note off. A person
   * only, never through the connector, never an agent account (`writesAsInterviewer`). No stage move asks it.
   */
  const interviewerOf = async (req: any): Promise<{ interviewer: boolean }> => ({ interviewer: await writesAsInterviewer(req, { getPool: work.getPool, authedUser, mayAct: deps.mayAct }) });

  const refOf = (req: any): string | null => {
    const ref = String(req.params.ref ?? "");
    return kindOfRef(ref) ? ref : null;
  };
  const idOf = (req: any): number | null => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  /** One member act, counted per member: twenty in ten minutes. */
  async function acting(req: any, res: any, bucket: string): Promise<{ viewerId: string; ref: string } | null> {
    const viewer = await reader(req, res);
    if (!viewer) return null;
    const viewerId = String(viewer.id);
    if (await overLimit(`application-onboarding-${bucket}:${viewerId}`, 20, 10 * MINUTE)) {
      res.status(429).json({ error: "too_many" });
      return null;
    }
    const ref = refOf(req);
    if (!ref) {
      res.status(404).json(NOT_HERE);
      return null;
    }
    return { viewerId, ref };
  }

  const answer = (res: any, out: { ok: true } | { ok: false; status: number; error: string; code: string }, ok: Record<string, unknown> = {}) =>
    out.ok ? res.json({ success: true, ...ok }) : res.status(out.status).json({ error: out.code, message: out.error });

  // ── The walkthrough ───────────────────────────────────────────────────────

  app.get("/api/governance/applications/:ref/walkthrough", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-walkthrough:${String(viewer.id)}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    // A page is sent a long note's opening; `?text=whole` is the guide's own read, as this same reader (guideComments.ts).
    const view = ref ? await walkthroughFor(work, ref, String(viewer.id), { guide: await guideOf(req), ...(await interviewerOf(req)), lang: readerLocale(req) === "es" ? "es" : "en", wholeNotes: req.query?.text === "whole" }) : null;
    // The applicant and a stranger get the same answer: nothing is here.
    if (!view) return res.status(404).json(NOT_HERE);
    // Whether a letter this page promises can go at all (QA P4-3): "ready", "not_connected", or "unknown" when not known.
    const mail: MailReadiness = deps.mailReady ? (deps.mailReady() ? "ready" : "not_connected") : "unknown";
    res.set("Cache-Control", "private, no-store").json({ walkthrough: view, mail });
  });

  /**
   * MY NEXT STEPS (14 Dec 2026): the open applications with an act waiting on this reader, read through each
   * walkthrough's own rules without marking anything read. Nothing for a reader with no act anywhere.
   */
  app.get("/api/governance/applications/next-steps", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-next-steps:${String(viewer.id)}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    res.set("Cache-Control", "private, no-store").json({ rows: await nextStepsFor(work, String(viewer.id)) });
  });

  // ── The team's acts ───────────────────────────────────────────────────────

  /** Move it on to a later step, done offline, and send that step's letter (shared/moveOn.ts). */
  /**
   * WHAT A MOVE WOULD DO (the lead, 15 Dec 2026; shared/moveOnAsk.ts): the move's own checks for this reader, and the
   * first name, the roles marked done offline, the role the letter books and the letter in words. Writes nothing. A
   * person's own agent reads it before it asks them, through the connector, which reads here for its holder only.
   */
  app.get("/api/governance/applications/:ref/move-on", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-move-preview:${String(viewer.id)}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref) return res.status(404).json(NOT_HERE);
    if (!isMoveOnTarget(req.query?.to)) return res.status(400).json({ error: "to", message: MOVE_ON_WORDS.to });
    const out = await previewMoveOn(work, ref, String(viewer.id), req.query.to);
    if (!out.ok) return answer(res, out);
    const { ok: _ok, ...preview } = out;
    res.set("Cache-Control", "private, no-store").json({ preview });
  });

  app.post("/api/governance/applications/:ref/move-on", letterAnswered, async (req, res) => {
    const a = await acting(req, res, "move-on");
    if (!a) return;
    if (!isMoveOnTarget(req.body?.to)) return res.status(400).json({ error: "to", message: MOVE_ON_WORDS.to });
    // A MOVE THE PERSON'S AGENT MAKES ON THEIR QUOTED WORD (the lead, 15 Dec 2026, item 116; the opening is
    // server/lib/applicantDoorGuard.ts). Only as its holder, who must be able to press this move themselves (moveOn's
    // own checks), only while the move reads exactly as the agent showed it (`shown`), and never by pressing a waiting
    // ask: an agent's call never carries the person's Yes. The approval is stamped on the step and kept in the audit.
    if (cameThroughAnAgent(req)) {
      const approval = quotedApproval(req.body);
      if (!approval) return res.status(403).json({ error: "person_only", message: APPLICANT_DOOR_WORDS.personOnly });
      const shown = typeof req.body?.shown === "string" ? req.body.shown.slice(0, 200) : "";
      if (!shown) return res.status(400).json({ error: "shown", message: MOVE_ON_ASK_WORDS.shownNeeded });
      const now = await previewMoveOn(work, a.ref, a.viewerId, req.body.to);
      if (!now.ok) return answer(res, now);
      if (echoHash(moveOnEchoOf(now)) !== shown) return res.status(409).json({ error: "shown_changed", message: MOVE_ON_ASK_WORDS.shownChanged });
      const out = await moveOn(work, a.ref, a.viewerId, req.body.to, approval);
      if (!out.ok) return answer(res, out);
      await recordEvent(work.getPool(), { kind: "application.moved_by_agent", text: moveOnAgentAuditText(a.ref, out.plan.to, approval.approvedBy, approval.approvalNote), actorUserId: a.viewerId, actorKind: "agent", entityType: "open_proposal", entityRef: a.ref, audience: "admin" });
      return res.json({ success: true, to: out.plan.to, from: out.plan.from, skipped: out.skippedRoles, shortlisted: out.plan.shortlist, message: MOVE_ON_WORDS.moved });
    }
    // A MOVE THE PERSON'S AGENT ASKED FOR (shared/moveOnAsk.ts): run by the person's own Yes, only on their own waiting
    // ask for exactly this application and this step, and only while the move still reads as the agent showed it.
    const askId = typeof req.body?.confirmation === "string" ? req.body.confirmation.slice(0, 40) : null;
    if (askId !== null) {
      const ask = await confirmationById(work.getPool(), askId);
      const move = ask?.detail?.move;
      if (!ask || ask.holderUserId !== a.viewerId || ask.kind !== "move_on" || ask.status !== "waiting" || Date.parse(ask.expiresAt) <= Date.now() || move?.ref !== a.ref || move?.to !== req.body.to) {
        return res.status(404).json({ error: "ask_not_found", message: MOVE_ON_ASK_WORDS.notYours });
      }
      const now = await previewMoveOn(work, a.ref, a.viewerId, req.body.to);
      if (!now.ok) return answer(res, now);
      if (echoHash(moveOnEchoOf(now)) !== ask.echoHash) return res.status(409).json({ error: "ask_changed", message: MOVE_ON_ASK_WORDS.changed });
      // The press claims the ask first, so two presses move it once.
      if (!(await decideConfirmation(work.getPool(), askId, a.viewerId, "confirmed"))) return res.status(404).json({ error: "ask_not_found", message: MOVE_ON_ASK_WORDS.notYours });
      const out = await moveOn(work, a.ref, a.viewerId, req.body.to);
      await spendConfirmation(work.getPool(), askId);
      if (!out.ok) return answer(res, out);
      return res.json({ success: true, to: out.plan.to, from: out.plan.from, skipped: out.skippedRoles, shortlisted: out.plan.shortlist, message: MOVE_ON_WORDS.moved });
    }
    const out = await moveOn(work, a.ref, a.viewerId, req.body.to);
    if (!out.ok) return answer(res, out);
    res.json({ success: true, to: out.plan.to, from: out.plan.from, skipped: out.skippedRoles, shortlisted: out.plan.shortlist, message: MOVE_ON_WORDS.moved });
  });


  app.post("/api/governance/applications/:ref/shortlist", letterAnswered, async (req, res) => {
    const a = await acting(req, res, "shortlist");
    if (!a) return;
    const out = await answerShortlist(work, a.ref, a.viewerId, req.body?.answer);
    if (!out.ok) return answer(res, out);
    res.json({ success: true, answer: out.answer, ...answered({ says: out.answer === "yes" ? "shortlisted" : "notShortlisted" }) });
  });

  /** A shortlist "no" reopened, as a person's recorded act (the lead, 30 Nov 2026). The next answer stands. */
  app.post("/api/governance/applications/:ref/shortlist/reopen", async (req, res) => {
    const a = await acting(req, res, "shortlist-reopen");
    if (!a) return;
    const out = await reopenShortlist(work, a.ref, a.viewerId);
    if (!out.ok) return answer(res, out);
    res.json({ success: true, ...answered({ says: "reopened" }) });
  });

  /** Ops directs "start now" (ruling 8): Ops's own act, never a placer's. */
  app.post("/api/governance/applications/:ref/start-now", async (req, res) => {
    const a = await acting(req, res, "start-now");
    if (!a) return;
    answer(res, await directStartNow(work, a.ref, a.viewerId), answered({ says: "startNow.chosen" }));
  });

  app.post("/api/governance/applications/:ref/references/ask", letterAnswered, async (req, res) => {
    const a = await acting(req, res, "ask");
    if (!a) return;
    const out = await askForReferences(work, a.ref, a.viewerId);
    // "The letter went" only when it did: with the village's mail not connected (or a send that failed) the ask still
    // stands, and the answer's `letter` says why nothing went (QA P4-3). A stage letter that went earlier is "none".
    const went = letterSoFar()?.state;
    answer(res, out, answered({ says: went === "sent" ? "referencesAskedNow" : "referencesAsked" }));
  });

  app.post("/api/governance/applications/:ref/references/:id/claim", async (req, res) => {
    const a = await acting(req, res, "claim");
    if (!a) return;
    const id = idOf(req);
    if (!id) return res.status(404).json(NOT_HERE);
    answer(res, await claimReference(work, a.ref, a.viewerId, id), answered({ says: "claimed" }));
  });

  app.post("/api/governance/applications/:ref/references/:id/notes", async (req, res) => {
    const a = await acting(req, res, "notes");
    if (!a) return;
    const id = idOf(req);
    if (!id) return res.status(404).json(NOT_HERE);
    answer(res, await saveFollowUp(work, a.ref, a.viewerId, id, req.body), answered({ says: "notesSaved" }));
  });

  app.post("/api/governance/applications/:ref/guide-notes", async (req, res) => {
    const a = await acting(req, res, "guide");
    if (!a) return;
    answer(res, await saveGuideNote(work, a.ref, a.viewerId, req.body), answered({ says: "notesSaved" }));
  });

  app.post("/api/governance/applications/:ref/final-conversation", letterAnswered, async (req, res) => {
    const a = await acting(req, res, "final");
    if (!a) return;
    const out = await addFinalConversation(work, a.ref, a.viewerId);
    if (!out.ok) return answer(res, out);
    res.json({ success: true, opened: out.opened, ...answered({ says: "finalAdded" }) });
  });

  // ── The applicant gives their references ──────────────────────────────────

  const given = (res: any, out: GiveOutcome) =>
    out.ok ? res.json({ success: true, given: out.given }) : res.status(out.status).json({ error: out.error, ...(out.row !== null ? { row: out.row } : {}), ...("field" in out && out.field ? { field: out.field } : {}) });

  app.post("/api/application-status/:ref/references", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-references:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    // The link proves who gives them, the way it does for the status page.
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    given(res, await giveReferences(work, ref, req.body?.references));
  });

  // A member's own application (a first long-term role): whether references are asked, a count once given. Never the details.
  app.get("/api/governance/applications/:ref/references/mine", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-references-mine:${String(viewer.id)}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    const mine = ref ? await ownReferencesFor(work, ref, String(viewer.id)) : null;
    res.set("Cache-Control", "private, no-store").json({ references: mine });
  });

  app.post("/api/governance/applications/:ref/references", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-references:${String(viewer.id)}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    given(res, await giveReferences(work, ref, req.body?.references));
  });

  // ── The conversations' notes (0444) ───────────────────────────────────────

  /** One notes act, counted per member: sixty in an hour, across every application. */
  async function noting(req: any, res: any): Promise<{ viewerId: string; ref: string } | null> {
    const viewer = await reader(req, res);
    if (!viewer) return null;
    const viewerId = String(viewer.id);
    if (await overLimit(`application-conversation-notes:${viewerId}`, CONVERSATION_NOTES_PER_HOUR, 60 * MINUTE)) {
      res.status(429).json({ error: "too_many" });
      return null;
    }
    const ref = refOf(req);
    if (!ref) {
      res.status(404).json(NOT_HERE);
      return null;
    }
    return { viewerId, ref };
  }

  /** The team sets or corrects a conversation's booked date from the walkthrough ("I've booked it", shared/callBooked.ts). */
  app.post("/api/governance/applications/:ref/interviews/:id/booked", async (req, res) => {
    const a = await noting(req, res);
    if (!a) return;
    const interviewId = idOf(req);
    if (!interviewId) return res.status(404).json(NOT_HERE);
    const out = await bookedByTeam(work, a.ref, a.viewerId, interviewId, req.body?.at);
    answer(res, out, out.ok ? { at: out.at } : {});
  });

  /**
   * AN APPLICATION'S CONVERSATIONS, FOR A PERSON'S OWN AGENT (shared/agentNotes.ts): the ones this reader may read,
   * each one's id, role, state, dates and how many notes it holds. Never a note's words. The same 404 as a stranger for
   * anybody who may read none.
   */
  app.get("/api/governance/applications/:ref/conversations", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-conversations:${String(viewer.id)}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    const view = ref ? await conversationsForAgent(work, ref, String(viewer.id)) : null;
    if (!view) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "private, no-store").json(view);
  });

  app.post("/api/governance/applications/:ref/interviews/:id/notes", async (req, res) => {
    const a = await noting(req, res);
    if (!a) return;
    const interviewId = idOf(req);
    if (!interviewId) return res.status(404).json(NOT_HERE);

    // NOTES OR A TRANSCRIPT FROM THE PERSON'S OWN AGENT, on their quoted word (shared/agentNotes.ts; the opening is
    // server/lib/applicantDoorGuard.ts). The interviewer badge is never the connector's, so only the conversation's own
    // readers may. A file never comes this way.
    if (cameThroughAnAgent(req)) {
      const approval = quotedApproval(req.body);
      if (!approval || !String(req.headers["content-type"] ?? "").startsWith("application/json")) return res.status(403).json({ error: "person_only", message: APPLICANT_DOOR_WORDS.personOnly });
      if (!isAgentNoteKind(req.body?.kind)) return res.status(400).json({ error: "kind", message: AGENT_NOTES_WORDS.kind });
      const out = await addConversationNoteFromAgent(work, a.ref, a.viewerId, interviewId, { kind: req.body.kind, body: req.body?.body, ...approval });
      return out.ok ? res.json({ success: true, id: out.id, message: NOTES_WORDS.saved }) : answer(res, out);
    }

    // A written note arrives as JSON.
    if (String(req.headers["content-type"] ?? "").startsWith("application/json")) {
      const out = await addConversationText(work, a.ref, a.viewerId, interviewId, req.body?.body, await interviewerOf(req));
      return out.ok ? res.json({ success: true, id: out.id, message: NOTES_WORDS.saved }) : answer(res, out);
    }

    // A file: who may write is asked before a byte is stored.
    const writer = await interviewerOf(req);
    const may = await mayAddConversationFile(work, a.ref, a.viewerId, interviewId, writer);
    if (!may.ok) return answer(res, may);
    const parse = multer({ storage: multer.memoryStorage(), limits: { fileSize: CONVERSATION_FILE_MAX_BYTES, files: 1 } }).single("file");
    parse(req as any, res as any, async (err: any) => {
      if (err) return res.status(400).json({ error: "file", message: String(err?.code ?? "") === "LIMIT_FILE_SIZE" ? NOTES_WORDS.tooBig : NOTES_WORDS.wrongType });
      const file = (req as any).file;
      const kind = String((req as any).body?.kind ?? "");
      if (!file?.buffer?.length || !isConversationNoteKind(kind) || kind === "text") return res.status(400).json({ error: "file", message: NOTES_WORDS.wrongType });
      const originalName = String(file.originalname ?? "").slice(0, 255);
      const ext = storedExtension(kind, originalName);
      if (!ext) return res.status(400).json({ error: "file", message: NOTES_WORDS.wrongType });
      let stored: string;
      try {
        // Through the strip: a picture loses its location data, a PDF holding a geotagged photo is refused.
        const clean = await sanitiseForVolume(file.buffer, originalName);
        stored = writeNoteFile(clean.bytes, clean.kind === "image" || clean.kind === "pdf" ? clean.ext || ext : ext);
      } catch (e: any) {
        if (e instanceof CarriesLocationData) return res.status(400).json({ error: "file", message: e.message });
        if (e instanceof LocationDataSurvived) return res.status(400).json({ error: "file", message: NOTES_WORDS.wrongType });
        return res.status(400).json({ error: "file", message: NOTES_WORDS.wrongType });
      }
      const out = await addConversationFile(work, a.ref, a.viewerId, interviewId, { kind, fileName: stored, originalName }, writer);
      if (!out.ok) {
        const p = noteFilePath(stored);
        if (p) fs.promises.unlink(p).catch(() => undefined);
        return answer(res, out);
      }
      res.json({ success: true, id: out.id, message: NOTES_WORDS.saved });
    });
  });

  app.delete("/api/governance/applications/:ref/conversation-notes/:id", async (req, res) => {
    const a = await noting(req, res);
    if (!a) return;
    const id = idOf(req);
    if (!id) return res.status(404).json(NOT_HERE);
    answer(res, await removeConversationNote(work, a.ref, a.viewerId, id, await interviewerOf(req)), { message: NOTES_WORDS.removed });
  });

  app.get("/api/governance/applications/:ref/conversation-notes/:id/file", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-conversation-file:${String(viewer.id)}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    const id = idOf(req);
    // Anybody who may not read this conversation gets the same 404 as a stranger, the applicant included.
    const file = ref && id ? await conversationFileFor(work, ref, String(viewer.id), id, { guide: await guideOf(req) }) : null;
    const where = file ? noteFilePath(file.fileName) : null;
    if (!file || !where || !fs.existsSync(where)) return res.status(404).json(NOT_HERE);
    const safeName = path.basename(file.originalName).replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", `attachment; filename="${safeName}"`);
    res.type("application/octet-stream");
    fs.createReadStream(where).pipe(res);
  });

  /** The whole of one written note, on the press that opens it. Who may read it is asked as it is for a file. */
  app.get("/api/governance/applications/:ref/conversation-notes/:id/text", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-conversation-text:${String(viewer.id)}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    const id = idOf(req);
    const body = ref && id ? await conversationTextFor(work, ref, String(viewer.id), id, { guide: await guideOf(req) }) : null;
    // The file door's own answer: whoever may not read this note cannot tell that it is there.
    if (body === null) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "private, no-store").json({ body });
  });
}
