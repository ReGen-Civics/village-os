/**
 * THE DIAL WRITE, as one callable function (moved out of server/index.ts by
 * the canvas-frames-server lane, 2026-09-28).
 *
 *   PUT  /api/admin/variables/:key          server/index.ts calls `writeDial`
 *   POST /api/canvas/proposals/:id/adopt    server/routes/canvasFrames.ts calls
 *                                           `writeDial` for a dial door, before
 *                                           the Birthing
 *
 * ── WHY IT MOVED, AND WHY NOTHING IN IT CHANGED ────────────────────────────
 *
 * Plan 2.3 ("Make it real") has adopting a canvas answer before the Birthing
 * write the setting it names by calling that setting's OWN logic, so the
 * setting keeps its own guard. The dial write's guard is not one line: it is
 * `dial.set` asked of the one gate, the ring floor, the override hatch, the
 * two unenforced stays dials, the Hypha secret precondition and the weight
 * keys a started Game keeps for itself. A canvas route that re-spelled any of
 * it would be a second dial write with a different set of refusals, which is
 * the twin every one of those comments exists to prevent.
 *
 * So the handler body moved here verbatim, its comments with it, and both
 * doors call it with the request in hand: the gate sees the same person
 * whichever door they came through. It answers a status and a body instead of
 * writing to a response, because the canvas door has to read the answer
 * before it records anything.
 *
 * The collaborators it needs are handed in, the way `AppDeps` hands them to
 * every extracted route module: `mayAct` and `overrideRefusal` close over the
 * gate's caches in server/index.ts, and `checkVoiceSecret` is passed so this
 * file does not import the voice-claim module and its chain reader.
 */
import { settingsPulseLine } from "./pulseWords";
import type express from "express";
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import { ringOf, VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { floorDialRefusal } from "./villageFloors";
import { QUORUM_FALLBACK_KEY, ADMIN_ROUTE_REFUSAL as QUORUM_FALLBACK_ADMIN_ROUTE } from "../../shared/quorumFallback";
import type { CapabilityVerdict } from "./appDeps";
import { readGameStart } from "./gameStart";
import { closedAtLaunchRefusal, closesAtLaunch, voteRuleDialClosed } from "./launchDoors";
import { setVariable, stringVar } from "./variables";
import { SOURCE_CAP_KEYS, WEIGHT_CAP_ON_KEY, WEIGHT_CAP_PCT_KEY } from "./governanceWeights";
import { refusalWords } from "./refuse";
import { minYesesAboveAsked, minYesesWanted, ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_MIN_CONSENTS_KEY } from "../../shared/proposalAskedRoles";
import { peopleAskable } from "./roleProposals";

/** The dials a started Game answers for itself: the mode and token by a governance_mode ballot, the caps by a proposal. */
export const WEIGHT_KEYS_AFTER_START = new Set<string>(["governance.weight_mode", "governance.weight_token", WEIGHT_CAP_ON_KEY, WEIGHT_CAP_PCT_KEY, ...SOURCE_CAP_KEYS]);

export const FOUNDER_RING_HELD =
  "This dial is not one the village governs, and the village holds the power to turn dials, " +
  "so nobody can change this one here while it does. An override does not reach it.";

export interface DialWriteDeps {
  mayAct(req: express.Request, cap: Capability): Promise<CapabilityVerdict>;
  overrideRefusal(cap: Capability, verdict: CapabilityVerdict): Record<string, unknown> | null;
  authedUser(req: express.Request): Promise<any | null>;
  adminActor(req: express.Request): { id: string; name?: string } | null;
  getPool(): Pool;
  recordMechanicsChange(
    key: string,
    result: { value?: string; previous?: string | null },
    actorUserId: string | null,
    source: "admin" | "governance" | "platform",
  ): Promise<void>;
  addActivity(
    kind: string,
    text: string,
    extra?: { actorUserId?: string | null; entityType?: string | null; entityRef?: string | null; audience?: "public" | "admin" },
  ): Promise<unknown>;
  checkVoiceSecret(): { ok: boolean; fatal?: boolean; error?: string };
}

/** What the write answered: the status and body the route sends. */
export interface DialWriteAnswer {
  status: number;
  body: Record<string, unknown>;
}

/**
 * WHO MAY CHANGE A DIAL, as the write itself decides it (design GREENHOUSE.md, 2.8 and Q2).
 *
 * `writeDial` calls this for every refusal that does not depend on the value typed, and the variables list reads the
 * same function for each dial, so the page and the server can never disagree about who may change it. It adds no gate
 * and changes no answer: the facts are the ones `writeDial` already gathers (the gate's verdict on `dial.set`, the
 * village's floors, whether the Game has started), and the answers are the ones it already gave, in the same order.
 *
 *   held                 the gate refuses this reader `dial.set` (someone else holds the power, or nobody signed in)
 *   deployment           a dial the village does not govern, refused to anyone acting through the capability
 *   village              the village decides it now: only a proposal changes it
 *   yours-until-launch   yours to set now; once the Game starts only the village's vote changes it
 *   yours                yours to set
 *
 * Pure: no I/O, no clock.
 */
export type DialPath = "held" | "deployment" | "village" | "yours-until-launch" | "yours";

export interface DialPathFacts {
  /** The gate's verdict on `dial.set` for this reader. */
  verdict: CapabilityVerdict;
  /** The village floor's refusal for this dial, or null (`floorDialRefusal`). */
  floorRefusal: string | null;
  /** Whether the Game has started (`readGameStart`). Only read for the dials it decides. */
  started: boolean;
}

export interface DialPathAnswer {
  path: DialPath;
  /** The refusal the write sends before it looks at the value, or null. */
  before: DialWriteAnswer | null;
  /** The refusal the write sends after the value's own checks, or null. */
  after: DialWriteAnswer | null;
}

/** Whether a dial's path needs to know if the Game has started. */
export const pathNeedsStart = (key: string): boolean => closesAtLaunch(key) || WEIGHT_KEYS_AFTER_START.has(key);

export function dialWritePath(f: DialPathFacts, key: string): DialPathAnswer {
  const def = VARIABLES_BY_KEY[key];
  if (!f.verdict.ok) return { path: "held", before: null, after: null };
  if (f.floorRefusal) return { path: "village", before: { status: 409, body: { error: f.floorRefusal, proposeInstead: true } }, after: null };
  if (f.verdict.source !== "admin" && def && ringOf(def) !== "open") {
    return {
      path: "deployment",
      before: {
        status: 403,
        body: { ...refusalWords("dial.dialNotOneVillageGoverns", "This dial is not one the village governs. It belongs to whoever runs the deployment, and it stays with them.") },
      },
      after: null,
    };
  }
  if (key === QUORUM_FALLBACK_KEY) return { path: "village", before: { status: 409, body: { ...refusalWords("dial.quorumFallbackItsOwnDoor", QUORUM_FALLBACK_ADMIN_ROUTE), proposeInstead: true } }, after: null };
  if (closesAtLaunch(key) && voteRuleDialClosed(key, f.started, f.verdict.reachedPast)) {
    return { path: "village", before: null, after: { status: 409, body: { error: closedAtLaunchRefusal(key), code: "vote_rule_dial_closed_at_launch", proposeInstead: true } } };
  }
  if (WEIGHT_KEYS_AFTER_START.has(key) && f.started) {
    return { path: "village", before: null, after: { status: 409, body: { ...refusalWords("dial.villageStartedItsGameHow", "The village started its Game, so how a vote is weighed is the village's to decide. Raise it as a proposal.") } } };
  }
  // Not started, and the same dial closes once it starts (the vote rules, the issuance cap, how a vote is weighed): the
  // founder's line. Read off the same two checks above, asked as if the Game had started.
  if (!f.started && ((closesAtLaunch(key) && voteRuleDialClosed(key, true, f.verdict.reachedPast)) || WEIGHT_KEYS_AFTER_START.has(key))) {
    return { path: "yours-until-launch", before: null, after: null };
  }
  return { path: "yours", before: null, after: null };
}

/**
 * The request as a read asks the gate: the same person, with no override asked by the `x-capability-override` header or
 * by `override` in the body. The gate reads both (`wantsOverride` in server/index.ts) and, when either is set, records the
 * break-glass as used; a read must never do that. The original request is untouched.
 */
export function asRead(req: express.Request): express.Request {
  const headers = { ...req.headers };
  delete headers["x-capability-override"];
  const body = req.body && typeof req.body === "object" ? { ...(req.body as Record<string, unknown>) } : req.body;
  if (body && typeof body === "object") delete (body as Record<string, unknown>).override;
  return Object.create(req, { headers: { value: headers, enumerable: true, writable: true }, body: { value: body, enumerable: true, writable: true } }) as express.Request;
}

/**
 * Every dial's path for the person reading the list (`GET /api/admin/variables`): the same facts `writeDial` gathers,
 * asked once for the reader, then `dialWritePath` per dial. A read only: it writes nothing and refuses nothing.
 */
export async function readDialPaths(deps: Pick<DialWriteDeps, "mayAct" | "getPool">, req: express.Request, keys: readonly string[]): Promise<Record<string, DialPath>> {
  // Asked as a read: an override sent with the GET (header or body) is never passed on, so the gate cannot write the
  // break-glass trail and its public event for a mere read (second reader on #1958).
  const verdict = await deps.mayAct(asRead(req), "dial.set");
  const started = verdict.ok && keys.some(pathNeedsStart) ? (await readGameStart(deps.getPool())).started : false;
  const out: Record<string, DialPath> = {};
  for (const key of keys) {
    const floorRefusal = verdict.ok ? await floorDialRefusal(deps.getPool(), key) : null;
    out[key] = dialWritePath({ verdict, floorRefusal, started: pathNeedsStart(key) ? started : false }, key).path;
  }
  return out;
}

/** What the form says to a launch number below three. */
export const LAUNCH_NUMBER_BELOW_THREE = "The launch vote needs at least three yeses, so this number cannot be below three.";

export async function writeDial(
  deps: DialWriteDeps,
  req: express.Request,
  key: string,
  raw: unknown,
): Promise<DialWriteAnswer> {
  const { mayAct, overrideRefusal, authedUser, adminActor, getPool, recordMechanicsChange, addActivity, checkVoiceSecret } = deps;
  /*
   * 0098: `dial.set`, and THE RING BECOMES A FLOOR AS WELL AS A CEILING.
   *
   * `ringOf(def)` says who may govern a dial. The proposal path has always
   * enforced it (server/lib/mechanics.ts, and the mechanics route's "This
   * dial is no longer community-governable"), and this route enforced it
   * nowhere. So the ring was a ceiling on the VILLAGE and never a floor
   * under it: the village could not propose a founder-ring change, and
   * anybody who reached this route could make one silently. That asymmetry
   * is the handover problem written in one function.
   *
   * Now: an actor whose path here is the capability, and not the admin
   * short-circuit, is refused a founder-ring key exactly the way the
   * proposal path refuses it. An admin acting AS an admin keeps the
   * founder ring, because a fork's operator has to be able to set an RPC
   * url and a session length. Once the village holds `dial.set`, an admin
   * falls through and is judged as anybody else, and a founder-ring key is
   * refused to every path here, the break-glass included (measured
   * 2026-09-21); handing `dial.set` back to the panel is what reopens it.
   */
  const verdict = await mayAct(req, "dial.set");
  const def = VARIABLES_BY_KEY[key];
  // Who may change this dial, decided once by the function the variables list reads too (dialWritePath above), so the
  // page and this write can never disagree. Its facts are the ones this write always gathered, in the same order.
  const floorRefusal = verdict.ok ? await floorDialRefusal(getPool(), key) : null;
  const started = verdict.ok && pathNeedsStart(key) ? (await readGameStart(getPool())).started : false;
  const decided = dialWritePath({ verdict, floorRefusal, started }, key);
  if (decided.path === "held") {
    // 0103: through `overrideRefusal`, so this route and the eleven the
    // same commit converted write ONE 409 body between them. It used to
    // build its own off `message !== "auth_required"`, which is a copy edit
    // away from being a different permission answer.
    const hatch = overrideRefusal("dial.set", verdict);
    // The ring check below refuses a founder-ring dial to an override too,
    // so no question is offered that would refuse after it was answered.
    if (hatch && def && ringOf(def) !== "open") {
      return { status: 409, body: { ...hatch, overrideAvailable: false, error: FOUNDER_RING_HELD } };
    }
    if (hatch) return { status: 409, body: hatch };
    return { status: 401, body: { error: "auth_required" } };
  }
  // An everyday power's stage the village sets changes only by its vote, for every path here (server/lib/villageFloors.ts).
  // A dial the village does not govern stays with the deployment for anyone acting through the capability. 0334: the
  // quorum fallback's ON is the failsafe door's, OFF is the village's vote (Rye, 2026-11-06). All three: dialWritePath.
  if (decided.before) return decided.before;
  if (raw === undefined || raw === null) return { status: 400, body: { ...refusalWords("dial.valueRequired", "A value is required") } };
  // The launch vote needs three yeses (Rye, 2026-11-28). A smaller number was stored and never applied, so it is refused.
  if (key === "governance.launch_min_electorate" && Number(String(raw).trim()) < 3) {
    return { status: 400, body: { ...refusalWords("dial.launchVoteNeedsLeastThree", LAUNCH_NUMBER_BELOW_THREE) } };
  }
  // D2a (server/lib/launchDoors.ts): after launch the dials that decide how votes pass, and the
  // issuance cap, move only by the village's vote. The founder seated as a steward who broke the glass keeps the door.
  // After the Birthing, what a vote MEANS is the village's, and the one door
  // to it is a governance_mode ballot. This route is how a village is set up,
  // not how it is governed (dispatcher lane). Both: dialWritePath.
  if (decided.after) return decided.after;
  /*
   * A KNOB THAT CANNOT ACT MUST NOT ACCEPT A VALUE.
   *
   * Two stays variables are shipped policy with no enforcement behind them
   * (V2_PLAN ranks 66, S1+S2) and both are deliberately legal-blocked: the
   * plan says in terms not to write the expiry sweep before Gate F blesses
   * it, because "the default of 0 is what keeps the platform out of
   * escheatment, and building the mechanism creates pressure to use it".
   *
   * That reasoning holds. What does not hold is the form silently accepting
   * "365 days" and leaving an admin believing credits expire when nothing
   * will ever sweep them — a belief they might pass on to members. Until
   * the mechanism exists, the honest answer is to refuse the change and say
   * why, rather than to store a number nobody reads.
   */
  const unenforced: Record<string, string> = {
    "stay.credit_expiry_days":
      "Credits cannot expire yet. Nothing sweeps them, so any value here would be a promise the platform does not keep. " +
      "Expiring member-held value is a legal question (gift-certificate and escheatment rules) that has to be answered before the sweep is written, not after. Leave it at 0.",
    "stay.credits_transferable":
      "Credit transfers between members are not built, and turning this on would not enable them. " +
      "Freely transferable credits also drift toward regulated e-money, which is a decision to take with counsel before the surface exists.",
  };
  const blocked = unenforced[key];
  if (blocked) {
    const v = String(raw).trim().toLowerCase();
    const isOff = v === "0" || v === "false" || v === "";
    if (!isOff) return { status: 409, body: { error: blocked } };
  }

  /*
   * NAMING A HYPHA SPACE IS A PRECONDITION CHECK, NOT JUST A VALUE.
   *
   * `economy.hypha_space` lives in the database and the secret that guards its
   * receiver lives in the process environment, so this one field is the only
   * place where an admin edit can put the deployment into a state its own boot
   * check refuses. Before this branch existed, typing a slug here with a
   * short or borrowed secret meant the next restart threw and kept throwing,
   * with the panel that could undo it served by the process that would not
   * start. The refusal belongs in front of the person who can act on it.
   *
   * An EMPTY secret is not refused here and is not fatal at boot: the receiver
   * answers 503 without one, so the village is unreachable rather than
   * exposed, and a founder should be able to save the slug the moment they
   * have it. The panel says what is still missing.
   */
  if (key === "economy.hypha_space" && String(raw).trim()) {
    const secret = checkVoiceSecret();
    if (!secret.ok && secret.fatal) {
      return { status: 409, body: { error: `${secret.error} Fix the secret on the deployment before naming a space, or the server will refuse to start.` } };
    }
    const slug = String(raw).trim();
    // varchar(120) in `voice_claims`.`hypha_space` (0072). The registry's text
    // validator allows 255, so without this a slug between the two saves
    // cleanly here and then fails the claim INSERT under strict mode, which
    // is a refusal the member meets and the admin never sees.
    if (slug.length > 120) return { status: 400, body: { ...refusalWords("dial.hyphaSpaceSlugCannotLonger", "A Hypha space slug cannot be longer than 120 characters.") } };
  }

  // A minimum of yeses above the most people a round can ask leaves every round open for good (the lead, 8 Dec 2026).
  if (key === ROLE_PROPOSAL_MIN_CONSENTS_KEY && minYesesWanted(raw) !== null) {
    const asked = await peopleAskable(getPool(), stringVar(ROLE_PROPOSAL_CONSENT_ROLES_KEY));
    const above = minYesesAboveAsked(raw, asked.count, asked.byRole);
    if (above) {
      const v = above.values;
      const words =
        above.kind === "rolesOne"
          ? refusalWords("dial.minYesesAboveAskedRolesOne", "Only 1 person holds the roles asked, so a round can never reach {value} yeses. Choose 1 or fewer, or ask more roles.", { asked: v.asked, value: v.value })
          : above.kind === "roles"
            ? refusalWords("dial.minYesesAboveAskedRoles", "Only {asked} people hold the roles asked, so a round can never reach {value} yeses. Choose {asked} or fewer, or ask more roles.", { asked: v.asked, value: v.value })
            : above.kind === "circleOne"
              ? refusalWords("dial.minYesesAboveCircleOne", "Only 1 person holds a role in the village's circles, so a round can never reach {value} yeses. Choose 1 or fewer, or give roles to more people.", { asked: v.asked, value: v.value })
              : refusalWords("dial.minYesesAboveCircle", "Only {asked} people hold roles in the village's circles, so a round can never reach {value} yeses. Choose {asked} or fewer, or give roles to more people.", { asked: v.asked, value: v.value });
      return { status: 400, body: { ...words, asked: asked.count } };
    }
  }

  const result = await setVariable(getPool(), key, String(raw));
  if (!result.ok) return { status: 400, body: { error: result.error } };
  if (result.previous !== result.value) {
    const actor = (await authedUser(req))?.id ?? adminActor(req)?.id ?? null;
    await recordMechanicsChange(key, result, actor, "admin");
    /*
     * THE VALUE DOES NOT GO IN THE PUBLIC LINE. This used to read
     * `${key} is now ${result.value}`, and `/api/game/pulse` is
     * UNAUTHENTICATED and renders on the home page, so every game variable's
     * value was narrated to visitors. QA found the homepage publishing
     *
     *     tokens.base_rpc_url is now https://base-mainnet.g.alchemy.com/v2/<key>
     *
     * to signed-out readers. A variable's value is admin state; a variable
     * CHANGING is village news. Those are different audiences and this line
     * only ever needed the second.
     *
       * The record keeps before and after (recordMechanicsChange above; a key in
       * either is removed on write, lib/credentialRedaction.ts, and the public
       * feed withholds the rest). Redacting by pattern was the other option and it is the
     * weaker one, because it needs a list of what looks secret and a URL with
     * a key in the path defeats most such lists.
     */
    // Public news in the setting's own words; a setting with no label, or a sensitive one, is admin-only (server/lib/pulseWords.ts).
    const line = settingsPulseLine(key);
    await addActivity("settings", line.text, { actorUserId: actor, entityType: "variable", entityRef: key, audience: line.audience });
  }
  return { status: 200, body: result as unknown as Record<string, unknown> };
}
