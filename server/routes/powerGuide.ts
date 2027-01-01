/**
 * ASK THE GUIDE WHICH POWER FITS (6B item 4; the lead, 1 Dec 2026: "Yes for everyone, then they can use Scarlet to
 * plain language say what they're wanting and she'll say what powers they need to request").
 *
 *   POST /api/guide/powers   a member says what they want to do; the guide names the powers or roles that fit
 *
 * The Fire's "Want more to do here?" door opens it, for every member. The guide reads THIS member's own capability
 * catalogue, read as them from GET /api/game/progression (the same rows their profile draws) (what they hold, the rung that opens a key, what is
 * put to them, a hand of theirs that is up), and the roles' names and aims as they read GET /api/org. She names powers and roles
 * from those lists only (each one checked here before it is sent), says how each opens, and points at /powers and
 * /roles, where the member asks. She has no tools: she never grants, never raises a hand and never promises a yes.
 *
 * WHAT IT SEES: the member's own catalogue, the roles' names and aims, and this conversation. Nobody else's anything.
 *
 * LIMITS: signed-in members only (401), 30 turns an hour per member here, then the engine's per-member burst and the
 * `powerHelp` mode's day budget.
 */
import type express from "express";
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { DEFAULT_ASSISTANT_MODEL, callAssistant, parseJsonReply, readReplyFields, sanitizeMessages, type AssistantResult } from "../lib/assistant";
import { seraGuideAsk } from "../lib/seraGuideCall";
import { guideStateFor } from "./guideChoice";
import { POWER_REPLY_MAX, namedPowers, namedRoles, powerGuidePrompt, type PowerGuideAnswer, type PowerGuideRole, type PowerGuideRow } from "../../shared/powerGuide";
import { refuse, refuseWith } from "../lib/refuse";
import { carriedReadOnlyHeaders, carryWriteRefused } from "../lib/readOnlyMark";

export interface PowerGuideDeps extends Pick<AppDeps, "authedUser" | "clientIp" | "overLimit"> {
  villageName(): string;
  /** The village guide's stored name (`workWithUs.assistantName`). */
  villageGuideName(): unknown;
  noteAssistantUsage(mode: string, model: string, call: AssistantResult, userId: string | null): Promise<void>;
  /** The port this server listens on, for reading as the person asking. */
  port(): number;
  /** For tests: a read in place of the loopback. */
  read?: (req: express.Request, path: string) => Promise<unknown>;
}

/** A GET of this same server as the person asking, so every read answers them exactly as it would on their own page. */
async function loopback(req: express.Request, deps: PowerGuideDeps, path: string): Promise<unknown> {
  if (deps.read) return deps.read(req, path);
  try {
    const r = await fetch(`http://127.0.0.1:${deps.port()}${path}`, { // module-review-ok: the loopback to this same process, read as the person asking, never an outside host
      headers: { authorization: String(req.headers.authorization ?? ""), accept: "application/json", ...carriedReadOnlyHeaders() },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    carryWriteRefused(r.headers);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** This member's own catalogue, from `GET /api/game/progression` as they read it (`capabilityCatalogue`). */
export function catalogueRows(progression: unknown): PowerGuideRow[] {
  const rows: PowerGuideRow[] = [];
  for (const x of Array.isArray(obj(progression)?.capabilityCatalogue) ? (obj(progression)!.capabilityCatalogue as unknown[]) : []) {
    const r = obj(x);
    const key = text(r?.key, 60);
    if (!r || !/^[a-z][a-z0-9_.-]*$/.test(key)) continue;
    const opens = obj(r.opens);
    rows.push({
      key,
      label: text(r.label, 80) || key,
      held: r.held === true,
      opens: opens?.via === "stage" && text(opens.stage, 40) ? { via: "stage", stage: text(opens.stage, 40) } : { via: "appointment" },
      recommended: r.recommended === true,
      handUp: !!obj(r.hand),
    });
  }
  return rows;
}

/** The roles a member may ask to sit in, from `GET /api/org` as they read it: names and aims only. */
export function roleRows(org: unknown): PowerGuideRole[] {
  const out: PowerGuideRole[] = [];
  for (const x of Array.isArray(obj(org)?.roles) ? (obj(org)!.roles as unknown[]) : []) {
    const r = obj(x);
    const name = text(r?.name, 80);
    if (!r || !name || r.listed === false) continue;
    out.push({ name, aim: text(r.aim, 160) });
    if (out.length >= 60) break;
  }
  return out;
}

const HOUR_MS = 60 * 60 * 1000;
const TURNS_PER_HOUR = 30;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, n) : "");
const GONE = "The guide can't answer right now. The powers page lists every power and how it opens.";

export function register(app: Express, deps: PowerGuideDeps): void {
  const { authedUser, clientIp, overLimit } = deps;

  app.post("/api/guide/powers", async (req, res) => {
    const me = await authedUser(req);
    if (!me) return res.status(401).json({ error: "auth_required" });
    const uid = String(me.id);
    if (await overLimit(`power-guide:${uid}`, TURNS_PER_HOUR, HOUR_MS)) {
      return refuse(res, 429, "power.sLotAskingOneHour", "That's a lot of asking for one hour. The powers page lists every power and how it opens.");
    }
    const clean = sanitizeMessages(req.body?.messages);
    if (!clean.ok) return refuseWith(res, 400, clean);

    const state = guideStateFor(me, me.prefs?.guide, deps.villageGuideName());
    const sera = state.answering === "saberra" ? seraGuideAsk() : null;
    const answering = state.options.find((o) => o.id === (sera ? "saberra" : "village"));
    if (!answering || (!sera && !answering.available)) return refuse(res, 503, "power.guideCantAnswerRightNow", GONE);

    const [progression, org] = await Promise.all([loopback(req, deps, "/api/game/progression"), loopback(req, deps, "/api/org")]);
    const rows = catalogueRows(progression);
    const roles = roleRows(org);
    const call = await callAssistant({
      mode: "powerHelp",
      system: powerGuidePrompt({ guide: answering.name, village: deps.villageName(), rows, roles }),
      messages: clean.messages,
      model: DEFAULT_ASSISTANT_MODEL,
      clientIp: clientIp(req),
      burstKey: `assist-powers:${uid}`,
      burstPerHour: TURNS_PER_HOUR,
      userId: uid,
      sera,
    });
    await deps.noteAssistantUsage("powerHelp", DEFAULT_ASSISTANT_MODEL, call, uid);
    if (!call.ok) return call.status === 503 ? refuse(res, call.status, "power.guideCantAnswerRightNow", GONE) : refuse(res, call.status, "common.guideCouldNotAnswerJust", "The guide could not answer just now. Try again in a moment.");

    // The words through the engine's own reader (it salvages a reply from a cut-off answer); the two lists from the
    // JSON when it parses, and nothing named when it does not.
    const read = readReplyFields(call.text, ["reply"] as const, { stopReason: call.stopReason, proseField: "reply" });
    const lists = parseJsonReply<Record<string, unknown> | null>(call.text, null);
    const answer: PowerGuideAnswer = {
      reply: clip(read?.reply, POWER_REPLY_MAX) || "Tell me a little more about what you want to do here.",
      powers: namedPowers(lists && typeof lists === "object" ? lists.powers : null, rows),
      roles: namedRoles(lists && typeof lists === "object" ? lists.roles : null, roles),
      guide: { id: answering.id as "village" | "saberra", name: answering.name },
    };
    res.json(answer);
  });
}
