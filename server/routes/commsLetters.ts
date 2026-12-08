/**
 * LETTERS AND OUTCOMES, `/api/admin/comms/letters*` and
 * `/api/admin/comms/outcomes/:journeyKey` (the comms build spec 5.12 and 6).
 * Registered from server/routes/comms.ts. The behaviour is
 * server/lib/comms/letters.ts and server/lib/comms/outcomes.ts.
 *
 *   GET  /api/admin/comms/letters                 every letter with its numbers,
 *                                                 the audiences to choose from,
 *                                                 and today's sending limit
 *   POST /api/admin/comms/letters                 a new draft
 *   PUT  /api/admin/comms/letters/:id             a draft's new words
 *   POST /api/admin/comms/letters/:id/preview     the audience now, the letter as
 *                                                 its first reader sees it, and
 *                                                 the confirmation
 *   POST /api/admin/comms/letters/:id/test        the letter to yourself
 *   POST /api/admin/comms/letters/:id/send        confirm: send now, or schedule
 *   POST /api/admin/comms/letters/:id/cancel      a scheduled letter taken back
 *   POST /api/admin/comms/letters/:id/reschedule  a scheduled letter moved
 *   GET  /api/admin/comms/outcomes/:journeyKey    each step's numbers, for the
 *                                                 Journeys screen
 *
 * ── THE GATES ───────────────────────────────────────────────────────────────
 *
 * Behind `requireModule("comms")`, one route at a time, the way the comms
 * module's registry entry says its automation routes are gated: letters are
 * off while the module is off (5.16), and a village rehearsing in preview
 * writes and sends letters that go to its rehearsal inbox. Then the one
 * capability gate for `comms.manage`: every change and the preview (it writes
 * the snapshot) through `guardCapability`, which carries the break-glass and
 * the public record; a look through `mayStillSee`.
 *
 * A LETTER TO PEOPLE WHO PROPOSED FOR A ROLE (the lead, 1 Dec 2026) asks more,
 * on every route that touches one, whether its audience is posted or stored:
 * the same gate for `intake.moderate` as well, because the picker lists
 * applicants by name; and a person, because an agent may draft the words but
 * never choose who gets them or send them. A request through the connector or
 * an agent token is refused `person_only`, an agent account `agent_account`.
 * The picker's names are in the list only for a person who holds both.
 *
 * ── THE JOB ─────────────────────────────────────────────────────────────────
 *
 * `comms-letters` runs every minute on the scheduler: it picks up any send
 * that stopped part way and sends the scheduled letters whose time came.
 * "Run now" drives it as `{ job: "letters" }` (server/routes/comms.ts).
 */
import type { Express, Request, Response } from "express";
import { DEFAULT_LETTERS_PER_DAY, isApplicantAudience, LETTERS_EVERY_MS, LETTERS_JOB, readLetterDraft, type LetterAudience } from "../../shared/comms/letters";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";
import { letterApplicants, roleNamesOf } from "../repos/letterApplicants";
import { villagePathChoices } from "../lib/villagePaths";
import type { AppDeps } from "../lib/appDeps";
import { journeyStatus } from "../lib/comms/journeyDefinitions";
import {
  cancelLetter,
  createLetter,
  letterHistory,
  lettersJobLine,
  moveLetter,
  previewLetter,
  runLettersJob,
  saveLetter,
  sendLetter,
  testLetter,
  type LettersDeps,
  type LettersJobSummary,
} from "../lib/comms/letters";
import { journeyOutcomes } from "../lib/comms/outcomes";
import { suppressionsPortFor } from "../lib/comms/permissions";
import { effectiveLifecycle, requireModule } from "../lib/modules";
import { registerJob } from "../lib/scheduler";
import { numberVar } from "../lib/variables";
import { villageTimezone } from "../lib/villageReaders";
import { gatheringChoices, gatheringSizes, letterById, lettersWindow, pathSizes } from "../repos/commsLetters";
import { refusalWords, refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "authedUser" | "guardCapability" | "mayStillSee" | "getPool" | "commsPostOffice" | "members">;

const REFUSAL = { status: 403, body: { ...refusalWords("common.sendingVillageSLettersAppointment", "Sending the village's letters is an appointment") } };
/** The words of the applicant audiences' refusals. */
export const APPLICANT_LETTER_WORDS = {
  intake: "A letter to people who proposed for a role needs the applicant desk as well as the village's letters.",
  personOnly: "A person chooses who a letter to applicants goes to, and sends it. An agent may draft the words.",
  agentAccount: "An agent account never chooses or sends a letter to applicants.",
} as const;
const INTAKE_REFUSAL = { status: 403, body: { ...refusalWords("comms.letterPeopleWhoProposedRole", APPLICANT_LETTER_WORDS.intake) } };
const ID = /^ltr_[a-f0-9]{24}$/;
const JOURNEY_KEY = /^[a-z][a-z0-9_.-]{0,99}$/;

/** The letters' dependencies on the running server. */
export function lettersDepsOf(deps: Pick<AppDeps, "getPool" | "commsPostOffice" | "members">): LettersDeps {
  const { getPool, commsPostOffice, members } = deps;
  return {
    getPool,
    postOffice: commsPostOffice,
    people: { getPool, members, suppressions: suppressionsPortFor(getPool) },
    lifecycle: () => effectiveLifecycle("comms"),
  };
}

/** "Run now" for the letters job. */
export function runLettersNow(deps: Pick<AppDeps, "getPool" | "commsPostOffice" | "members">): Promise<LettersJobSummary> {
  return runLettersJob(lettersDepsOf(deps));
}

function perDayDial(): number {
  try {
    const v = numberVar("comms.letters_per_day");
    return Number.isFinite(v) && v > 0 ? v : DEFAULT_LETTERS_PER_DAY;
  } catch {
    return DEFAULT_LETTERS_PER_DAY;
  }
}

export function register(app: Express, deps: Deps): void {
  const { authedUser, guardCapability, mayStillSee, getPool } = deps;
  const moduleGate = requireModule("comms");
  const letters = lettersDepsOf(deps);

  registerJob(LETTERS_JOB, LETTERS_EVERY_MS, () => lettersJobLine(letters));

  async function mayLook(req: Request, res: Response): Promise<boolean> {
    if (!(await authedUser(req))) {
      refuse(res, 401, "comms.signSeeVillageSLetters", "Sign in to see the village's letters");
      return false;
    }
    if (!(await mayStillSee(req, "comms.manage"))) {
      res.status(REFUSAL.status).json(REFUSAL.body);
      return false;
    }
    return true;
  }

  /**
   * A letter whose audience names applicants: a person, holding the applicant desk as well. True when the request may
   * go on; every other audience goes on as it always did.
   */
  async function mayTouchApplicants(req: Request, res: Response, ...audiences: Array<LetterAudience | null | undefined>): Promise<boolean> {
    if (!audiences.some((a) => isApplicantAudience(a))) return true;
    if (cameThroughAnAgent(req)) {
      res.status(403).json({ error: "person_only", message: APPLICANT_LETTER_WORDS.personOnly });
      return false;
    }
    const user = await authedUser(req);
    if (user?.id != null && (await isAgentAccount(getPool(), String(user.id)).catch(() => true))) {
      res.status(403).json({ error: "agent_account", message: APPLICANT_LETTER_WORDS.agentAccount });
      return false;
    }
    return guardCapability(req, res, "intake.moderate", INTAKE_REFUSAL);
  }

  /** The stored letter's audience, for the routes that act on one by its id. */
  async function storedAudience(id: string): Promise<LetterAudience | null> {
    return (await letterById(getPool(), id))?.audience ?? null;
  }

  /**
   * The applicant audiences' choices: each role with how many proposed for it, and each person by name with their
   * roles and stage, in the order they arrived. Only for a person who holds the applicant desk too; nobody else sees
   * an applicant's name here.
   */
  async function applicantChoices(req: Request): Promise<{ roles: Array<{ id: string; name: string; count: number }>; people: Array<{ ref: string; name: string; roles: string[]; stage: string }> } | null> {
    if (cameThroughAnAgent(req)) return null;
    const user = await authedUser(req);
    if (user?.id == null || (await isAgentAccount(getPool(), String(user.id)).catch(() => true))) return null;
    if (!(await mayStillSee(req, "intake.moderate"))) return null;
    const all = await letterApplicants(getPool());
    const counts = new Map<string, number>();
    for (const p of all) for (const r of p.roleIds) counts.set(r, (counts.get(r) ?? 0) + 1);
    const names = await roleNamesOf(getPool(), Array.from(counts.keys()));
    return {
      roles: Array.from(counts.entries()).filter(([id]) => names.has(id)).map(([id, count]) => ({ id, name: names.get(id) as string, count })).sort((a, b) => a.name.localeCompare(b.name)),
      people: all.map((p) => ({ ref: p.ref, name: p.name, roles: p.roleIds.map((r) => names.get(r)).filter((x): x is string => !!x), stage: p.stage })),
    };
  }

  /** The letter id from the path, refused with a 404 when it is not one. */
  function idFrom(req: Request, res: Response): string | null {
    const id = String(req.params.id ?? "");
    if (!ID.test(id)) {
      refuse(res, 404, "comms.thereNoSuchLetter", "There is no such letter.");
      return null;
    }
    return id;
  }

  app.get("/api/admin/comms/letters", moduleGate, async (req, res) => {
    if (!(await mayLook(req, res))) return;
    const pool = getPool();
    const [history, gatherings, window, applicants, walking] = await Promise.all([letterHistory(letters), gatheringChoices(pool), lettersWindow(pool), applicantChoices(req), pathSizes(pool)]);
    const sizes = await gatheringSizes(pool, gatherings.map((g) => g.id));
    res.json({
      letters: history,
      choices: {
        // Each group's size, said as a size (the Tower's chooser): who a letter reaches is what the check counts.
        paths: villagePathChoices().map((p) => ({ ...p, size: walking.get(p.id) ?? 0 })),
        gatherings: gatherings.map((g) => ({ ...g, size: sizes.get(g.id)?.size ?? 0, came: sizes.get(g.id)?.came ?? false })),
        // Absent for anybody who may not choose applicants: the screen draws no applicant audience for them.
        ...(applicants ? { applicants } : {}),
      },
      limit: { perDay: perDayDial(), today: window.today, minutesSinceLast: window.minutesSinceLast },
      ready: deps.commsPostOffice.hasApiKey() && deps.commsPostOffice.sender() !== "",
    });
  });

  app.post("/api/admin/comms/letters", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const read = readLetterDraft(req.body);
    if ("problems" in read) return res.status(400).json({ error: read.problems[0], problems: read.problems });
    if (!(await mayTouchApplicants(req, res, read.draft.audience))) return;
    const user = await authedUser(req);
    const letter = await createLetter(letters, read.draft, String(user?.id ?? "admin"));
    res.json({ letter: { id: letter.id, state: letter.state } });
  });

  app.put("/api/admin/comms/letters/:id", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    const read = readLetterDraft(req.body);
    if ("problems" in read) return res.status(400).json({ error: read.problems[0], problems: read.problems });
    if (!(await mayTouchApplicants(req, res, read.draft.audience, await storedAudience(id)))) return;
    const saved = await saveLetter(letters, id, read.draft);
    if (!saved.ok) return res.status(saved.status).json({ error: saved.error });
    res.json({ letter: { id: saved.letter.id, state: saved.letter.state } });
  });

  app.post("/api/admin/comms/letters/:id/preview", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    if (!(await mayTouchApplicants(req, res, await storedAudience(id)))) return;
    const user = await authedUser(req);
    const answer = await previewLetter(letters, id, { name: user?.name ?? null });
    if (!answer.ok) return res.status(answer.status).json({ error: answer.error });
    res.json(answer);
  });

  app.post("/api/admin/comms/letters/:id/test", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    if (!(await mayTouchApplicants(req, res, await storedAudience(id)))) return;
    const user = await authedUser(req);
    const answer = await testLetter(letters, id, { email: String(user?.email ?? ""), name: user?.name ?? null, userId: user?.id ?? null });
    if (!answer.ok) return res.status(answer.status).json({ error: answer.error });
    res.json({ status: answer.result.status, reason: answer.result.reason ?? null, messageId: answer.result.messageId, sentTo: answer.sentTo });
  });

  app.post("/api/admin/comms/letters/:id/send", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    if (!(await mayTouchApplicants(req, res, await storedAudience(id)))) return;
    const b = req.body ?? {};
    const answer = await sendLetter(letters, id, { confirmToken: b.confirmToken, sendKey: b.idempotencyKey, scheduledFor: b.scheduledFor });
    if (!answer.ok) return res.status(answer.status).json({ error: answer.error });
    res.json({
      state: answer.state,
      duplicate: answer.duplicate,
      counts: answer.counts,
      scheduledFor: answer.scheduledFor == null ? null : new Date(answer.scheduledFor * 1000).toISOString(),
    });
  });

  app.post("/api/admin/comms/letters/:id/cancel", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    if (!(await mayTouchApplicants(req, res, await storedAudience(id)))) return;
    const answer = await cancelLetter(letters, id);
    if (!answer.ok) return res.status(answer.status).json({ error: answer.error });
    res.json({ state: "cancelled" });
  });

  app.post("/api/admin/comms/letters/:id/reschedule", moduleGate, async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSAL))) return;
    const id = idFrom(req, res);
    if (!id) return;
    if (!(await mayTouchApplicants(req, res, await storedAudience(id)))) return;
    const answer = await moveLetter(letters, id, req.body?.scheduledFor);
    if (!answer.ok) return res.status(answer.status).json({ error: answer.error });
    res.json({ state: "scheduled", scheduledFor: new Date(answer.scheduledFor * 1000).toISOString() });
  });

  app.get("/api/admin/comms/outcomes/:journeyKey", moduleGate, async (req, res) => {
    if (!(await mayLook(req, res))) return;
    const key = String(req.params.journeyKey ?? "");
    const status = JOURNEY_KEY.test(key) ? await journeyStatus({ getPool }, key) : null;
    if (!status) return refuse(res, 404, "comms.thereNoJourneyCalled", "There is no journey called \"{slice}\".", { slice: key.slice(0, 100) });
    res.json(await journeyOutcomes({ getPool, villageZone: () => villageTimezone() }, status.definition));
  });
}
