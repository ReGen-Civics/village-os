/**
 * REVIEW, INTERVIEWS AND SELECTION (role journey L5): the doors.
 * Registered by part A's module (server/routes/openProposals.ts) beside part
 * B's, so server/index.ts keeps one line for the whole feature. The rules are
 * shared/applicationReview.ts and the work is server/lib/applicationReview.ts.
 *
 *   GET  /api/application-status/:ref?token=                   the applicant's page, by the emailed link
 *   GET  /api/governance/applications/:ref/status              the applicant's page, signed in
 *   POST /api/application-status/:ref/split?token=             the applicant asks for the conversations over days (D30)
 *   POST /api/application-status/:ref/new-invitation?token=    the applicant's invitation expired: tell the holders, never reissue
 *   POST /api/application-status/:ref/erase?token=             "Erase my details": the member erasure's own path, for one proposal
 *   POST /api/application-status/link-again                   "send me my link again": mailed to the address on file only
 *   POST /api/governance/applications/:ref/split               the same, signed in as the applicant or a holder
 *   GET  /api/governance/applications/:ref/scorecards          what this reader may read, and what they may write
 *   POST /api/governance/applications/:ref/interviews/:id/score  one interviewer's scorecard
 *   POST /api/governance/applications/:ref/recuse              one click, recorded
 *   POST /api/governance/applications/:ref/first-reply         a person sent the first reply
 *   POST /api/governance/open-proposals/:id/to-the-village     the ballot fallback (G12)
 *   ...and the onboarding doors (shortlist, references, follow-ups, final call): server/routes/applicantOnboarding.ts
 *
 * ── NOBODY BUT PEOPLE ───────────────────────────────────────────────────────
 *
 * No door here adopts, declines or seats. The hourly job reminds and nothing
 * more. No AI reads a score: this file imports no model client, and no tool a
 * companion holds reaches these doors (server/lib/applicationReview.refusal.test.ts).
 *
 * ── THE APPLICANT READS STEPS, NEVER SCORES ─────────────────────────────────
 *
 * The status doors answer the step, who acts next and by when, by role. The
 * scorecard door answers 404 to the applicant, as to anyone who is not on it.
 */
import multer from "multer";
import { PROPOSAL_JSON_MAX_BYTES } from "../../shared/applyLimits";
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "../lib/applicantDoorGuard";
import type { Express } from "express";
import { kindOfRef, REVIEW_WORDS } from "../../shared/applicationReview";
import { DECIDE_WORDS, OPEN_PROPOSAL_ID, openProposalHref } from "../../shared/openProposalDecide";
import { OPEN_WORDS } from "../../shared/openProposals";
import { applicationHref } from "../../shared/seatApplications";
import {
  hasRecused,
  isApplicant,
  recuse,
  requestSplit,
  reviewClockTick,
  scorecardsFor,
  stampFirstReply,
  closedByToken, statusByToken,
  statusOf,
  submitScore,
  type ReviewDeps,
} from "../lib/applicationReview";
import { decideRule, placeOnRoles } from "../lib/openProposalDecide";
import { welcomesPeople } from "../lib/onboardingRole";
import { readsApplicants, writesAsInterviewer } from "../lib/applicantReaders";
import { addressAccount } from "../lib/applicantAccount";
import { askForNewInvitation } from "../lib/applicantFollowups";
import { registerJob } from "../lib/scheduler";
import { boolVar, stringVar } from "../lib/variables";
import * as repo from "../repos/applicationReview";
import * as store from "../repos/openProposals";
import type { DecideRouteDeps } from "./openProposalDecide";
import { eraseOpenProposal } from "../lib/applicantErasure";
import { framedLetter, makeApplicantTeller, statusLinkFor } from "../lib/applicantUpdates";
import { addressProblem } from "../../shared/comms/address";
import { limiterAddressKey } from "../../shared/openProposals";
import { greetingName } from "../../shared/openProposalDecide";
import { wordsIn } from "../../shared/applicantWords";
import { languageOf } from "../lib/applicantLanguage";
import { applicantOffer, applicantOfferTrail, replyOffer } from "../lib/counterOffer";
import { registerApplicantOnboarding } from "./applicantOnboarding";
import { applicantStagesOf, bookedByApplicant, editProposal, ownAnswersOf, refineProposal, sendToCircle, withdrawApplication, type EditPlan, type EditRefused } from "../lib/applicantOnboarding";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import type { StoredOpenProposal } from "../repos/openProposals";
import { emailKeyOf } from "../../shared/comms/address";
import { REFINE_ERRORS } from "../../shared/proposalRefine";
import { EDIT_REFUSALS } from "../../shared/proposalEdits";
import path from "node:path";
import { letterAnswered } from "../lib/letterWatch";
import { APPLICANT_LETTER_WORDS, readApplicantLetter } from "../../shared/applicantLetter";
import { sendApplicantLetter } from "../lib/applicantLetter";
import { refuse } from "../lib/refuse";

/** A status token: the first email's random one is 32 characters, a signed link's is about 130. */
const TOKEN_MAX = 300;
const MINUTE = 60_000;
const CLOCK_EVERY_MS = 60 * MINUTE;
export const REVIEW_CLOCK_JOB = "application-review-clock";

const NOT_HERE = { error: "not_found", message: REVIEW_WORDS.notFound };

/**
 * The form's own checks for an edit (server/routes/openProposals.ts `prepareEdit`), and the removal of files and
 * recordings an edit wrote or took off. Absent: the edit doors answer as if they were not here.
 */
export interface EditDoorDeps {
  prepareEdit?: (req: any, raw: Record<string, unknown>, stored: StoredOpenProposal) => Promise<{ ok: true; plan: EditPlan } | EditRefused>;
  discardEditParts?: (ref: string, parts: ReadonlyArray<{ id: string; kind: string }>) => Promise<void>;
  /** The address this device proved at the entrance, as its key (EntranceHandle.verifiedAddress): a visitor edits their own. */
  verifiedAddress?: (req: any) => Promise<string | null>;
}

export function registerApplicationReview(app: Express, deps: DecideRouteDeps & EditDoorDeps & { overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>; clientIp?(req: any): string }): void {
  // Applicants' data and decisions: no agent account, and no write through the connector (server/lib/applicantDoorGuard.ts).
  app.use([...APPLICANT_DOOR_PREFIXES.applicationReview], applicantDoorGuard(deps));
  const { authedUser, guardCapability, getPool, overLimit } = deps;
  const now = () => (deps.now ? deps.now() : new Date());
  const work: ReviewDeps = {
    getPool,
    notify: deps.notify,
    notifyAdmins: deps.notifyAdmins,
    liveHoldersOf: deps.liveHoldersOf,
    calendar: deps.seatCalendar,
    now,
    members: deps.members,
    consentAfterInterviews: () => boolVar("org.consent_after_interviews"),
    onboardingRole: () => stringVar("org.onboarding_role"),
    tellApplicant: makeApplicantTeller({ getPool, members: deps.members, notify: deps.notify, postEmail: deps.postEmail, projectName: deps.projectName, siteUrl: () => deps.deploymentOrigin() }),
  };
  /** The post office, as a person's own letter to an applicant goes through it (server/lib/applicantLetter.ts). */
  const tellDeps = { getPool, members: deps.members, notify: deps.notify, postEmail: deps.postEmail, projectName: deps.projectName, siteUrl: () => deps.deploymentOrigin() };

  /** The signed-in member holding `terms.read`, or null after answering 401. */
  async function reader(req: any, res: any): Promise<any | null> {
    if (!(await guardCapability(req, res, "terms.read", { status: 401, body: { error: "auth_required", message: DECIDE_WORDS.membersOnly } }))) return null;
    const viewer = await authedUser(req);
    if (!viewer) {
      res.status(401).json({ error: "auth_required", message: DECIDE_WORDS.membersOnly });
      return null;
    }
    return viewer;
  }

  const refOf = (req: any): string | null => {
    const ref = String(req.params.ref ?? "");
    return kindOfRef(ref) ? ref : null;
  };

  // ── The applicant's page ──────────────────────────────────────────────────

  app.get("/api/application-status/:ref", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-status:${deps.clientIp ? deps.clientIp(req) : "x"}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const s = ref && token ? await statusByToken(work, ref, token) : null;
    // A proven link to an application since closed and cleared says so (QA round 5).
    if (!s && ref && token && (await closedByToken(work, ref, token))) return res.status(410).json({ error: "closed" });
    // One answer for an unknown ref and a wrong token, so a ref cannot be probed.
    if (!s) return res.status(404).json(NOT_HERE);
    // The six stages (the lead, 27 Nov 2026): stage keys and states, and the refine form's state. Never a note.
    res.set("Cache-Control", "no-store").json({ status: { ...s, sixStages: await applicantStagesOf(work, ref as string) } });
  });

  /** The applicant refines their proposal at References and proposal, by their status link (shared/proposalRefine.ts). */
  app.post("/api/application-status/:ref/proposal", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-refine:${deps.clientIp ? deps.clientIp(req) : "x"}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await refineProposal(work, ref, req.body);
    out.ok ? res.json({ success: true, versions: out.versions }) : res.status(out.status).json({ error: out.error, message: REFINE_ERRORS[out.error] });
  });

  /**
   * A LONG APPLICATION, as the form sends one past the ordinary JSON limit: the answers as the multipart post's one
   * field, the files already sent ahead as parts (client/src/components/voice/VoiceInvite.tsx). Read only after the
   * applicant is proved. Null when the post is not that shape, with the refusal answered.
   */
  const longAnswers = (req: any, res: any): Promise<Record<string, unknown> | null> =>
    new Promise((resolve) => {
      multer({ limits: { files: 0, fields: 1, fieldSize: PROPOSAL_JSON_MAX_BYTES } }).none()(req, res, (err: unknown) => {
        let body: unknown = null;
        try {
          body = err ? null : JSON.parse(String(req.body?.proposal ?? ""));
        } catch {
          body = null;
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          res.status(400).json({ error: "unreadable", message: "Your changes could not be read. Try saving again." });
          return resolve(null);
        }
        resolve(body as Record<string, unknown>);
      });
    });

  // ── The applicant edits their whole application (the lead, 8 Dec 2026) ───────────
  /* "Can we change it that they can edit EVERYTHING and this is accessible in their profile - and that any edits are
     noted." (shared/proposalEdits.ts). By the emailed link or a verified visit here; signed in as a member below, under
     the guarded prefix. The body is the form's own answers; a key it does not carry keeps what is kept. */
  const editAnswer = async (req: any, res: any, ref: string) => {
    if (!deps.prepareEdit || !deps.discardEditParts) return res.status(404).json(NOT_HERE);
    const raw = req.is?.("multipart/form-data") ? await longAnswers(req, res) : req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
    if (!raw) return;
    const out = await editProposal(work, ref, (stored) => deps.prepareEdit!(req, raw, stored), (parts) => deps.discardEditParts!(ref, parts));
    if (out.ok) return res.json({ success: true, changed: out.changed, edits: out.edits });
    if (out.answer) return out.answer(res);
    res.status(out.status).json({ error: out.error, ...(out.field ? { field: out.field } : {}), ...(out.message ? { message: out.message } : {}) });
  };

  /**
   * The applicant, by the emailed link or this device's verified visit at the application's own address: the ref when
   * either proves it, else null with nothing here answered. The same proof for reading their answers and changing them.
   */
  const ownByLinkOrVisit = async (req: any, res: any): Promise<string | null> => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (!ref || kindOfRef(ref) !== "open") {
      res.status(404).json(NOT_HERE);
      return null;
    }
    // The link proves who edits, as it does for the status page; else this device's verified visit at the same address.
    if (token) {
      if (!(await statusByToken(work, ref, token))) { res.status(404).json(NOT_HERE); return null; }
      return ref;
    }
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    const own = proved ? await store.readOpenProposal(getPool(), ref) : null;
    if (!proved || !own?.email || emailKeyOf(own.email) !== proved) { res.status(404).json(NOT_HERE); return null; }
    return ref;
  };
  /** The applicant signed in, on their own application: the ref, else null with the refusal answered. */
  const ownSignedIn = async (req: any, res: any, bucket: string, max: number): Promise<string | null> => {
    const viewer = await authedUser(req);
    if (!viewer) { res.status(401).json({ error: "auth_required" }); return null; }
    if (await overLimit(`${bucket}:${String(viewer.id)}`, max, 10 * MINUTE)) { res.status(429).json({ error: "too_many", message: EDIT_REFUSALS.too_many }); return null; }
    const ref = refOf(req);
    if (!ref || kindOfRef(ref) !== "open" || !(await isApplicant(work, ref, String(viewer.id)))) { res.status(404).json(NOT_HERE); return null; }
    return ref;
  };
  /** Their own answers for the form to open on, and their own record of edits (OwnAnswers). Never cached. */
  const answerOwn = async (req: any, res: any, ref: string) => {
    res.setHeader("Cache-Control", "no-store");
    const own = await ownAnswersOf(work, ref, { faces: !cameThroughAnAgent(req) });
    return own ? res.json({ success: true, ...own }) : res.status(404).json(NOT_HERE);
  };

  app.post("/api/application-status/:ref/edit", async (req, res) => {
    if (await overLimit(`application-edit:${deps.clientIp ? deps.clientIp(req) : "x"}`, 30, 10 * MINUTE)) return res.status(429).json({ error: "too_many", message: EDIT_REFUSALS.too_many });
    const ref = await ownByLinkOrVisit(req, res);
    if (ref) await editAnswer(req, res, ref);
  });

  app.post("/api/governance/applications/:ref/edit", async (req, res) => {
    const ref = await ownSignedIn(req, res, "application-edit", 30);
    if (ref) await editAnswer(req, res, ref);
  });

  app.get("/api/application-status/:ref/answers", async (req, res) => {
    if (await overLimit(`application-answers:${deps.clientIp ? deps.clientIp(req) : "x"}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many", message: EDIT_REFUSALS.too_many });
    const ref = await ownByLinkOrVisit(req, res);
    if (ref) await answerOwn(req, res, ref);
  });

  app.get("/api/governance/applications/:ref/answers", async (req, res) => {
    const ref = await ownSignedIn(req, res, "application-answers", 60);
    if (ref) await answerOwn(req, res, ref);
  });

  /* THEIR OFFER TRAIL (the lead, 8 Dec 2026, 59a: "make a process in the profile for tracking their offers and
     counters"): their proposal, each of our offers, their replies, and what waits on whom. The same proofs as their
     answers, so the amounts in it reach only them. Never cached. */
  const trailOwn = async (res: any, ref: string) => {
    res.setHeader("Cache-Control", "no-store");
    const trail = await applicantOfferTrail(getPool(), ref);
    return trail ? res.json({ success: true, trail }) : res.status(404).json(NOT_HERE);
  };

  app.get("/api/application-status/:ref/offers", async (req, res) => {
    if (await overLimit(`application-offers:${deps.clientIp ? deps.clientIp(req) : "x"}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many", message: EDIT_REFUSALS.too_many });
    const ref = await ownByLinkOrVisit(req, res);
    if (ref) await trailOwn(res, ref);
  });

  app.get("/api/governance/applications/:ref/offers", async (req, res) => {
    const ref = await ownSignedIn(req, res, "application-offers", 60);
    if (ref) await trailOwn(res, ref);
  });

  // ── The applicant withdraws (the lead, 27 Nov 2026) ────────────────────────
  /* By the emailed link, or signed in as the applicant. One receipt letter goes (the lead, 30 Nov 2026). */
  app.post("/api/application-status/:ref/withdraw", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-withdraw:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await withdrawApplication(work, ref);
    out.ok ? res.json({ success: true }) : res.status(out.status).json({ error: out.error });
  });

  app.post("/api/governance/applications/:ref/withdraw", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-withdraw:${String(viewer.id)}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    const out = await withdrawApplication(work, ref);
    out.ok ? res.json({ success: true }) : res.status(out.status).json({ error: out.error });
  });

  // ── The applicant erases their details (the lead, 30 Nov 2026) ─────────────
  /* "Erase my details", asked once on the page. The same path a member's whole erasure takes for each of their
     applications (server/lib/applicantErasure.ts): closed if it still waits, anonymised, its files, recordings and the
     review's words gone. A proposal still waiting is stamped decided as withdrawn first, so the record says it closed
     by the applicant's own hand. No letter goes: the address is among what is erased. The link stops opening the page
     after this, which then reads as closed and cleared. */
  const eraseOwn = async (ref: string) => {
    const at = now();
    const p = await store.readOpenProposal(getPool(), ref);
    // Nothing left to erase: the details are already gone (the page then reads as closed).
    if (!p || (await store.isAnonymised(getPool(), ref))) return false;
    const steps = await repo.stepsOf(getPool(), ref);
    if (p.status === "confirmed" && steps.some((s) => s.kind === "confirmed") && !steps.some((s) => s.kind === "decided")) {
      await repo.stampStep(getPool(), { ref, kind: "decided", at, detail: { how: "withdrawn", byApplicant: true, erased: true } });
    }
    await eraseOpenProposal(getPool(), ref, at, deps.proposalFileDir);
    return true;
  };

  app.post("/api/application-status/:ref/erase", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-erase:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || kindOfRef(ref) !== "open" || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    (await eraseOwn(ref)) ? res.json({ success: true }) : res.status(404).json(NOT_HERE);
  });

  app.post("/api/governance/applications/:ref/erase", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-erase:${String(viewer.id)}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || kindOfRef(ref) !== "open" || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    (await eraseOwn(ref)) ? res.json({ success: true }) : res.status(404).json(NOT_HERE);
  });

  // ── Send it to the anchor circle (ruling 7, the lead, 27 Nov 2026) ────────
  /* After the final conversation is written up: the applicant by their link or account, or Ops or the Visionary
     signed in from the walkthrough. The proposal is fixed from that moment. */
  app.post("/api/application-status/:ref/to-circle", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-to-circle:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await sendToCircle(work, ref, { applicant: true });
    out.ok ? res.json({ success: true }) : res.status(out.status).json({ error: out.error });
  });

  app.post("/api/governance/applications/:ref/to-circle", letterAnswered, async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-to-circle:${String(viewer.id)}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref) return res.status(404).json(NOT_HERE);
    const own = await isApplicant(work, ref, String(viewer.id));
    const out = await sendToCircle(work, ref, own ? { applicant: true } : { viewerId: String(viewer.id) });
    out.ok ? res.json({ success: true }) : res.status(out.status).json({ error: out.error });
  });

  // ── "I've booked it" (the lead, 27 Nov 2026; shared/callBooked.ts) ─────────
  /* The applicant says when the call they booked is, for the conversation open now. By the emailed link, or signed in. */
  app.post("/api/application-status/:ref/booked", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-booked:${deps.clientIp ? deps.clientIp(req) : "x"}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await bookedByApplicant(work, ref, req.body?.at);
    out.ok ? res.json({ success: true, at: out.at }) : res.status(out.status).json({ error: out.error });
  });

  app.post("/api/governance/applications/:ref/booked", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-booked:${String(viewer.id)}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    const out = await bookedByApplicant(work, ref, req.body?.at);
    out.ok ? res.json({ success: true, at: out.at }) : res.status(out.status).json({ error: out.error });
  });

  /** The same, signed in as the applicant. */
  app.post("/api/governance/applications/:ref/proposal", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-refine:${String(viewer.id)}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    const out = await refineProposal(work, ref, req.body);
    out.ok ? res.json({ success: true, versions: out.versions }) : res.status(out.status).json({ error: out.error, message: REFINE_ERRORS[out.error] });
  });

  /**
   * THE APPLICANT'S NEXT STEP ON THEIR OWN PROFILE (the lead, 27 Nov 2026: "show them clearly their next step in
   * their profile"). The signed-in member's newest application still waiting, read through the same proof as the
   * signed-in status page (`isApplicant`: an account the application is trusted to be), with the same served shape.
   * No application of theirs waiting: `{ next: null }`, and the profile draws nothing.
   */
  app.get("/api/me/application-next", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-next:${String(viewer.id)}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const email = typeof viewer.email === "string" ? viewer.email : "";
    for (const p of email ? await store.waitingAllFromAddress(getPool(), emailKeyOf(email)) : []) {
      if (!(await isApplicant(work, p.id, String(viewer.id)))) continue;
      const s = await statusOf(work, p.id);
      if (!s) continue;
      return res.set("Cache-Control", "no-store").json({ next: { ref: p.id, status: { ...s, sixStages: await applicantStagesOf(work, p.id) } } });
    }
    res.set("Cache-Control", "no-store").json({ next: null });
  });

  app.get("/api/governance/applications/:ref/status", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-status:${String(viewer.id)}`, 60, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    const s = await statusOf(work, ref);
    if (!s) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "no-store").json({ status: { ...s, sixStages: await applicantStagesOf(work, ref) } });
  });

  // ── The applicant answers the terms we changed (joining lane PR 4) ────────
  /* Accept or talk again, for the changed settings only; saved into the proposal. Same proof of who as the status page. */

  app.post("/api/application-status/:ref/terms", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-terms:${deps.clientIp ? deps.clientIp(req) : "x"}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await replyOffer(getPool(), ref, req.body?.replies, now());
    if (!out.ok) return res.status(out.status).json({ error: "terms_not_saved", message: out.error, ...(out.key ? { field: out.key } : {}) });
    res.json({ success: true, offer: await applicantOffer(getPool(), ref) });
  });

  app.post("/api/governance/applications/:ref/terms", async (req, res) => {
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`application-terms:${String(viewer.id)}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || !(await isApplicant(work, ref, String(viewer.id)))) return res.status(404).json(NOT_HERE);
    const out = await replyOffer(getPool(), ref, req.body?.replies, now());
    if (!out.ok) return res.status(out.status).json({ error: "terms_not_saved", message: out.error, ...(out.key ? { field: out.key } : {}) });
    res.json({ success: true, offer: await applicantOffer(getPool(), ref) });
  });

  // ── "Send me my link again" (the lead, 30 Nov 2026) ─────────────────────────
  /* Under a link that does not open. The page's link goes ONLY to the address on file, as a fresh signed link, one
     letter per proposal that still has a page. The answer is the same whether or not the address has a proposal, and
     it is given before any letter is written, so neither the words nor the time it takes say which. Capped per
     connection (a refusal says nothing about any address) and per address (over it, nothing more goes, silently). */
  app.post("/api/application-status/link-again", async (req, res) => {
    if (await overLimit(`application-link-again:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 60 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const email = typeof req.body?.email === "string" ? req.body.email.trim().slice(0, 320) : "";
    if (!email || addressProblem(email)) return res.status(400).json({ error: "email_invalid" });
    res.json({ sent: true });
    const key = emailKeyOf(email);
    void (async () => {
      if (await overLimit(`application-link-again:email:${limiterAddressKey(key)}`, 3, 24 * 60 * MINUTE)) return;
      const hour = Math.floor(now().getTime() / (60 * MINUTE));
      for (const p of await store.pagesAtAddress(getPool(), key)) {
        if (!p.email) continue;
        const link = await statusLinkFor({ siteUrl: () => deps.deploymentOrigin(), getPool }, p.id);
        if (!link) continue;
        const lang = languageOf(p);
        const w = wordsIn(lang);
        // The frame draws the link as its "See your page" button, and adds it to the plain text itself.
        const text = [w.hello(greetingName(p.name)), "", w.status.linkAgain.text].join("\n");
        const framed = await framedLetter({ getPool, projectName: deps.projectName, siteUrl: () => deps.deploymentOrigin() }, lang, { subject: w.status.linkAgain.subject, text }, link);
        await deps.postEmail({
          idempotencyKey: `open-proposal:${p.id}:link-again:${hour}`,
          kind: "essential",
          origin: "open_proposal.link_again",
          to: { email: p.email, ...(greetingName(p.name) ? { name: greetingName(p.name) as string } : {}) },
          subject: w.status.linkAgain.subject,
          ...framed,
          html: framed.html,
        });
      }
    })().catch((e) => console.error("[application-status] a link-again letter was not sent", e instanceof Error ? e.message : "unknown"));
  });

  // ── The applicant asks for a new invitation (applicant follow-ups, 15 Nov 2026) ──
  /* Only when their invitation expired unused. It tells the holders who make invitations, once; it never makes one. */

  app.post("/api/application-status/:ref/new-invitation", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-new-invitation:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    // The link proves who asks, the way it does for the status page.
    if (!ref || kindOfRef(ref) !== "open" || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await askForNewInvitation({ getPool, notify: deps.notify, notifyAdmins: deps.notifyAdmins, now, rule: () => decideRule(work) }, ref);
    if (!out.ok) return res.status(out.status).json(out.status === 404 ? NOT_HERE : { error: "no_expired_invitation" });
    res.json({ success: true, invitation: out.door });
  });

  // ── Splitting the conversations over days (D30) ───────────────────────────

  app.post("/api/application-status/:ref/split", async (req, res) => {
    const ref = refOf(req);
    const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
    if (await overLimit(`application-split:${deps.clientIp ? deps.clientIp(req) : "x"}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    // The link proves who asks, the way it does for the status page.
    if (!ref || !token || !(await statusByToken(work, ref, token))) return res.status(404).json(NOT_HERE);
    const out = await requestSplit(work, ref);
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true, message: REVIEW_WORDS.splitAsked });
  });

  app.post("/api/governance/applications/:ref/split", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    const userId = String(viewer.id);
    if (await overLimit(`application-split:${userId}`, 10, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref) return res.status(404).json(NOT_HERE);
    // The applicant, or somebody who holds one of the conversation roles, may ask.
    const mine = new Set(await repo.rolesHeldBy(getPool(), userId));
    const holds = (await repo.interviewsOf(getPool(), ref)).some((i) => mine.has(i.roleId));
    if (!holds && !(await isApplicant(work, ref, userId))) return res.status(404).json(NOT_HERE);
    const out = await requestSplit(work, ref);
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true, message: REVIEW_WORDS.splitAsked });
  });

  // ── Scorecards ────────────────────────────────────────────────────────────

  app.get("/api/governance/applications/:ref/scorecards", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-scorecards:${String(viewer.id)}`, 120, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    // The welcome guide reads every scorecard, read only (`applicants.read`, server/lib/applicantReaders.ts).
    const view = ref ? await scorecardsFor(work, ref, String(viewer.id), { guide: await readsApplicants(req, deps), interviewer: await writesAsInterviewer(req, deps) }) : null;
    // The applicant and a stranger get the same answer: nothing is here.
    if (!view) return res.status(404).json(NOT_HERE);
    res.set("Cache-Control", "no-store").json({ scorecards: view, words: view.mayRead ? null : REVIEW_WORDS.mayNotRead });
  });

  app.post("/api/governance/applications/:ref/interviews/:id/score", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-score:${String(viewer.id)}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    const interviewId = Number(req.params.id);
    if (!ref || !Number.isInteger(interviewId) || interviewId < 1) return res.status(404).json(NOT_HERE);
    // The interviewer badge writes its holder's own scorecard (Rye, 29 Nov 2026: "Yes"): a person, never the connector.
    const out = await submitScore(work, { ref, interviewId, scorerId: String(viewer.id), body: req.body, interviewer: await writesAsInterviewer(req, deps) });
    if (!out.ok) return res.status(out.status).json({ error: out.error, ...(out.field ? { field: out.field } : {}) });
    res.json({ success: true, scoresIn: out.scoresIn });
  });

  // ── Recusal ───────────────────────────────────────────────────────────────

  app.post("/api/governance/applications/:ref/recuse", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    if (await overLimit(`application-recuse:${String(viewer.id)}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref) return res.status(404).json(NOT_HERE);
    const reason = typeof req.body?.reason === "string" ? req.body.reason : null;
    const out = await recuse(work, { ref, userId: String(viewer.id), reason });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true, message: REVIEW_WORDS.recusalRecorded });
  });

  // ── The first reply ───────────────────────────────────────────────────────

  app.post("/api/governance/applications/:ref/first-reply", letterAnswered, async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    const userId = String(viewer.id);
    if (await overLimit(`application-first-reply:${userId}`, 30, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref) return res.status(404).json(NOT_HERE);
    // The people holding the role named in the village's settings (never an agent, never through the connector:
    // server/lib/onboardingRole.ts), or the power to fill roles.
    const mayReply = (await welcomesPeople(req, getPool(), viewer)) || (await deps.liveHoldersOf("org.seat")).includes(userId);
    if (!mayReply) return res.status(403).json({ error: "not_a_holder", message: "The first reply is for the role that welcomes people." });
    if (await isApplicant(work, ref, userId)) return res.status(403).json({ error: "own", message: REVIEW_WORDS.own });
    const stamped = await stampFirstReply(work, ref, userId);
    // Told once, on the stamp that made it: a retry stamps nothing and tells nobody again.
    if (stamped && kindOfRef(ref) === "open") await work.tellApplicant?.(ref, "first_reply");
    res.json({ success: true, stamped });
  });

  // ── A person's own letter ("Write to <name>", the lead, 30 Nov 2026) ───────

  app.post("/api/governance/applications/:ref/write", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    const userId = String(viewer.id);
    if (await overLimit(`application-write:${userId}`, 20, 10 * MINUTE)) return res.status(429).json({ error: "too_many" });
    const ref = refOf(req);
    if (!ref || kindOfRef(ref) !== "open") return res.status(404).json(NOT_HERE);
    // The people who send the first reply write the rest too: the welcoming role (a person, never through the
    // connector or an agent's account: server/lib/onboardingRole.ts), or the power to fill roles.
    const mayWrite = (await welcomesPeople(req, getPool(), viewer)) || (await deps.liveHoldersOf("org.seat")).includes(userId);
    if (!mayWrite) return res.status(403).json({ error: "not_a_holder", message: APPLICANT_LETTER_WORDS.notAllowed });
    if (await isApplicant(work, ref, userId)) return res.status(403).json({ error: "own", message: APPLICANT_LETTER_WORDS.own });
    const read = readApplicantLetter(req.body);
    if (!read.ok) return res.status(400).json({ error: read.problem, message: APPLICANT_LETTER_WORDS[read.problem] });
    const out = await sendApplicantLetter(tellDeps, ref, { id: userId, firstName: String(viewer.name ?? "").trim().split(/\s+/)[0] || null }, read.value);
    if (!out.ok) return res.status(out.status).json({ error: out.code, message: APPLICANT_LETTER_WORDS.noAddress });
    res.json({ success: true, letter: out.answer, again: out.again });
  });

  // ── The ballot fallback (G12) ─────────────────────────────────────────────
  /*
   * Nobody can adopt at the door: the village holds the power that seats people,
   * nobody holds it live, or its only holder is the applicant. The proposal
   * becomes an ordinary role application for the applicant's account, waiting on
   * the village, and the member door's own "send to the village" opens the
   * `role_application` ballot. It needs an account: a ballot is cast on a member,
   * and a stranger has none until an invitation is used, so the answer says so.
   */
  app.post("/api/governance/open-proposals/:id/to-the-village", async (req, res) => {
    const viewer = await reader(req, res);
    if (!viewer) return;
    const actorId = String(viewer.id);
    if (await overLimit(`open-proposal-decide:${actorId}`, 10, 10 * MINUTE)) return refuse(res, 429, "common.lotDecisionsFewMinutesWait", DECIDE_WORDS.tooMany);
    const id = String(req.params.id ?? "");
    const pool = getPool();
    const p = OPEN_PROPOSAL_ID.test(id) ? await store.readOpenProposal(pool, id) : null;
    if (!p || p.status !== "confirmed") return res.status(404).json({ error: "not_found", message: DECIDE_WORDS.missing });
    if (await hasRecused(work, p.id, actorId)) return res.status(403).json({ error: "recused", message: REVIEW_WORDS.recused });
    const decide = { ...work, stageOf: deps.stageOf, recordStageEvent: deps.recordStageEvent, lapse: deps.lapse };
    const rule = await decideRule(decide);
    const deciders = rule.who === "live-holders" ? rule.holders : [];
    const own = await addressAccount(deps.members, p.email, pool);
    if (deciders.some((h) => h !== own)) return res.status(409).json({ error: "someone_can_adopt", message: "A holder of the power to fill roles can adopt this at its page, so it does not go to a vote." });
    if (!own) return res.status(409).json({ error: "needs_an_account", message: "A vote is cast on a member, and this person has no account yet. It can go to the village once they have one." });
    // Kept when our confirmation email failed (server/lib/openProposalKept.ts): the account is only the address's once the address answers.
    if (p.addressUnconfirmed) return res.status(409).json({ error: "address_unconfirmed", message: OPEN_WORDS.addressUnconfirmedAccount });
    const placed = await placeOnRoles(decide, { account: own, proposal: p, adopterId: actorId, authority: "village-vote", adopt: false });
    if (!placed.ok) return res.status(409).json({ error: placed.code === "pending" ? DECIDE_WORDS.pending : placed.error, ...(placed.code === "pending" ? { applicationId: placed.applicationId } : {}) });
    res.json({ success: true, application: { id: placed.applicationId, href: applicationHref(placed.applicationId) }, ...(placed.applicationIds ? { applications: placed.applicationIds.map((id) => ({ id, href: applicationHref(id) })) } : {}), next: placed.applicationIds ? "Send them to the village from any of their application pages: one vote decides every role." : "Send it to the village from its application page.", back: openProposalHref(p.id) });
  });

  // ── Shortlist, references, follow-ups and the final call (server/routes/applicantOnboarding.ts) ──
  // The conversations' files (0444) sit beside the proposals' private files, outside the public uploads volume.
  const noteFilesDir = deps.proposalFileDir ? path.join(path.dirname(deps.proposalFileDir), "private-conversation-notes") : undefined;
  registerApplicantOnboarding(app, { work, authedUser, guardCapability, overLimit, clientIp: deps.clientIp, noteFilesDir, mailReady: deps.mailReady, mayAct: deps.mayAct });

  // ── The clock: reminders only ─────────────────────────────────────────────
  registerJob(REVIEW_CLOCK_JOB, CLOCK_EVERY_MS, async () => {
    const t = await reviewClockTick(work);
    return `${t.due} first replies due, ${t.reminded} reminded, ${t.stale} stale`;
  });
}
