/**
 * THE FIX DESK'S GUIDE (docs/FIX_DESK_SPEC.md sections 2.2 and 5.1; piece 4).
 *
 *   POST /api/feedback/understand   a person's words in; a kind, a title, a read-back and at most two questions out
 *
 * Rye, 4 Dec 2026, answering the proposal of one spoken answer, the guide sorting fix from feature, at most two
 * follow-up questions, then a read-back: "3. Great".
 *
 * WHO: a signed-in PERSON only, by the rule dictation uses (`personOf`, server/routes/openProposalVoiceTranscribe.ts):
 * never the connector, never an agent token, never an agent's account. Anybody else is 401.
 *
 * THE FALLBACK IS THE ANSWER TO EVERYTHING ELSE. No key, a spent day's budget, this person's hour spent, a refusal, a
 * timeout, an answer that is not JSON or not in shape, a kind outside the three, a body the guide cannot use: each
 * answers `200 { fallback: true }`, and the form shows today's three kind tiles (spec 2.2: "The form never shows an
 * error for the guide's absence and never blocks a send on it"). It never answers 5xx and never says why.
 *
 * WHAT THE MODEL SEES: the person's words, the page's path and their answers, fenced as data that is never an
 * instruction (spec section 9, rule 1). Never their name or id. Mode `fixIntake`: member audience, its own day's
 * budget, no tools. What comes back is held to its shape, scrubbed (`scrubContextText`) and bounded before it is sent.
 */
import type { Express, Request } from "express";
import type { AppDeps } from "../lib/appDeps";
import { callAssistant, DEFAULT_ASSISTANT_MODEL, parseJsonReply, type AssistantResult } from "../lib/assistant";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { fenceForPrompt } from "../lib/villageReaders";
import { isAgentAccount } from "../repos/agentAccounts";
import { cleanWords, sanitizeAnswers } from "../../shared/fixDesk";
import { cleanContextPath } from "../../shared/fixDeskContext";
import { INTAKE_WORDS_MAX, intakeSystemPrompt, readIntakeAnswer } from "../../shared/fixDeskJudge";

export const FIX_INTAKE_ROUTE = "/api/feedback/understand";
/** One person's asks an hour. A report takes one or two. */
export const FIX_INTAKE_PER_HOUR = 20;
/** One person's asks a day, beside the hourly limit, so no one person spends the village's day budget for the guide. */
export const FIX_INTAKE_PER_DAY = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Spec 2.2: eight seconds of silence and the form falls back. The server gives up a little sooner. */
export const FIX_INTAKE_TIMEOUT_MS = 7_000;
const HOUR_MS = 60 * 60 * 1000;

type Deps = Pick<AppDeps, "authedUser" | "clientIp" | "overLimit" | "getPool"> & {
  noteAssistantUsage(mode: string, model: string, call: AssistantResult, userId: string | null): Promise<void>;
  /** Whether an account is an agent's. Left out everywhere but a test. */
  isAgent?: (userId: string) => Promise<boolean>;
  /** For tests: a shorter wait. */
  timeoutMs?: number;
};

const FALLBACK = { fallback: true } as const;

export function register(app: Express, deps: Deps): void {
  const { authedUser, clientIp, overLimit, getPool } = deps;
  const isAgent = deps.isAgent ?? ((id: string) => isAgentAccount(getPool(), id));

  /** The person asking, or null: the connector, an agent token and an agent's account are never a person. Fails closed. */
  const personOf = async (req: Request): Promise<string | null> => {
    if (cameThroughAnAgent(req)) return null;
    const me = await authedUser(req).catch(() => null);
    if (me?.id === undefined || me?.id === null) return null;
    const uid = String(me.id);
    const agent = await isAgent(uid).catch(() => true);
    return agent ? null : uid;
  };

  app.post(FIX_INTAKE_ROUTE, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const uid = await personOf(req);
    if (!uid) return res.status(401).json({ error: "auth_required" });
    try {
      // This person's hour spent is the guide resting, like a spent day: the form carries on without it.
      if (await overLimit(`fix-intake:${uid}`, FIX_INTAKE_PER_HOUR, HOUR_MS)) return res.json(FALLBACK);
      // And this person's day (the security review, 4 Dec 2026): twenty an hour against a village day of 150 let one
      // person spend the whole village's guide. Over it, the same fallback.
      if (await overLimit(`fix-intake-day:${uid}`, FIX_INTAKE_PER_DAY, DAY_MS)) return res.json(FALLBACK);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const words = typeof body.words === "string" && body.words.length <= INTAKE_WORDS_MAX * 2 ? cleanWords(body.words, INTAKE_WORDS_MAX) : null;
      if (!words) return res.json(FALLBACK);
      const page = cleanContextPath(body.pagePath);
      const answers = sanitizeAnswers(body.answers);
      const answered = !!answers?.length;

      const pending = callAssistant({
        mode: "fixIntake",
        system: intakeSystemPrompt(answered),
        messages: [{ role: "user", content: fenceForPrompt("fix-desk.words", { page, words, answers: answers ?? [] }) }],
        model: DEFAULT_ASSISTANT_MODEL,
        clientIp: clientIp(req),
        burstKey: `fix-intake:${uid}`,
        burstPerHour: FIX_INTAKE_PER_HOUR,
        userId: uid,
      }).then(async (call) => {
        await deps.noteAssistantUsage("fixIntake", DEFAULT_ASSISTANT_MODEL, call, uid).catch(() => undefined);
        return call;
      });
      pending.catch(() => undefined);
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<null>((done) => {
        timer = setTimeout(() => done(null), deps.timeoutMs ?? FIX_INTAKE_TIMEOUT_MS);
      });
      const call = await Promise.race([pending, timeout]).finally(() => timer && clearTimeout(timer));
      if (!call || !call.ok) return res.json(FALLBACK);
      const answer = readIntakeAnswer(parseJsonReply<unknown>(call.text, null), answered);
      return res.json(answer ?? FALLBACK);
    } catch {
      // Whatever went wrong, the form carries on with its own tiles. Nothing about why leaves the server.
      return res.json(FALLBACK);
    }
  });
}
