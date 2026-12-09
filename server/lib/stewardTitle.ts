/**
 * THE STEWARD TITLE, AND WHAT A NEW STEWARD HOLDS (docs/POWER_SOURCES.md 2.4
 * and 2.7; the lead, 28 Nov 2026).
 *
 * His words: "As a default stewards hold every power - when creating a new
 * steward we can scope what powers they have at that moment and they hold them
 * until they pass them off." Approved the same evening, the design's answers:
 * steward is a title (`person_titles`), its powers are rows in `power_grants`,
 * the reserved Steward seat keeps the veto, and a new steward is made by a
 * founder before the Game starts and by a village vote after it, never by an
 * admin alone (Q21).
 *
 * ── WHAT A STEWARD MAY HOLD ────────────────────────────────────────────────
 *
 * Every power that can be handed on (`HANDOVER_SET`) except:
 *   - `steward.veto`, which only the seat carries, voted in each season;
 *   - any power the village holds, which stays the village's.
 * The default is all of them. The person making the steward may leave any out,
 * and the choice is written beside the title, with who chose and when.
 *
 * ── NEVER AN AGENT ─────────────────────────────────────────────────────────
 *
 * An agent account is never made a steward. The write refuses it here, and the
 * read (`grantMayCarry`, server/lib/powerSources.ts) ignores an agent's grant
 * anyway, so a row written by hand gives an agent nothing.
 *
 * ── ONE ACT, RECORDED ──────────────────────────────────────────────────────
 *
 * The title, one grant per power and one history row per power are written in
 * one transaction (`insertTitleWithGrants`), or nothing is.
 */
import { randomBytes } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { HANDOVER_SET, type Capability } from "../../shared/capabilities";
import { isAgentAccount } from "../repos/agentAccounts";
import { insertTitleWithGrants, liveTitleOf, liveTitles, type TitleRow } from "../repos/powerSources";
import { NEVER_BY_GRANT } from "./powerSources";
import { refusalWords } from "./refuse";

export const STEWARD_TITLE = "steward";

/** The words a refusal says, one place for the route and the tests. */
export const STEWARD_TITLE_WORDS = {
  agent: "An agent account is never made a steward.",
  already: "This person is a steward already. Their powers change when they pass one on.",
  notAList: "Send the powers as a list of keys, or leave the list out to give every power.",
  notHandOn: (key: string) => `${key} is not a power a steward holds.`,
  veto: "The veto comes only with the Steward role, which the village fills by a vote.",
  villageHolds: (key: string) => `The village holds ${key}, so it stays the village's.`,
  nonePicked: "Choose at least one power, or leave the list out to give every power.",
} as const;

/** Every power a new steward may hold today: the hand-on powers, less the veto and what the village holds. */
export function stewardScopeAllowed(villageHeld: readonly string[]): Capability[] {
  return HANDOVER_SET.filter((c) => !NEVER_BY_GRANT.includes(c) && !villageHeld.includes(c));
}

/**
 * The powers a new steward will hold, or the sentence that refuses the choice.
 * `requested` absent means the default: every power a steward may hold.
 */
export function stewardScope(
  requested: unknown,
  villageHeld: readonly string[],
): { ok: true; capabilities: Capability[] } | { ok: false; error: string } {
  const allowed = stewardScopeAllowed(villageHeld);
  if (requested === undefined || requested === null) return { ok: true, capabilities: allowed };
  if (!Array.isArray(requested)) return { ok: false, ...refusalWords("steward.sendPowersListKeysLeave", STEWARD_TITLE_WORDS.notAList) };
  const keys = Array.from(new Set(requested.map(String)));
  for (const k of keys) {
    if (NEVER_BY_GRANT.includes(k)) return { ok: false, ...refusalWords("steward.vetoComesOnlyStewardRole", STEWARD_TITLE_WORDS.veto) };
    if (!HANDOVER_SET.includes(k as Capability)) return { ok: false, error: STEWARD_TITLE_WORDS.notHandOn(k) };
    if (villageHeld.includes(k)) return { ok: false, error: STEWARD_TITLE_WORDS.villageHolds(k) };
  }
  if (keys.length === 0) return { ok: false, ...refusalWords("steward.chooseLeastOnePowerLeave", STEWARD_TITLE_WORDS.nonePicked) };
  // In the platform's own order, so two stewards made with the same powers read the same.
  return { ok: true, capabilities: allowed.filter((c) => keys.includes(c)) };
}

export interface MakeSteward {
  userId: string;
  /** The keys chosen at this moment; absent gives every power a steward may hold. */
  capabilities?: unknown;
  /** The account that chose, or null when a vote did. */
  givenBy: string | null;
  /** The ballot, when a vote made the steward. */
  ballotId?: string | null;
  reason?: string | null;
  villageHeld: readonly string[];
}

export type MakeStewardResult =
  | { ok: true; titleId: string; capabilities: Capability[] }
  | { ok: false; status: number; error: string; code: "agent" | "already" | "scope" };

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`;

/** Make a steward, holding the chosen powers from this moment. Writes nothing when it refuses. */
export async function makeSteward(pool: Pool, input: MakeSteward): Promise<MakeStewardResult> {
  if (await isAgentAccount(pool, input.userId)) return { ok: false, status: 409, error: STEWARD_TITLE_WORDS.agent, code: "agent" };
  const scope = stewardScope(input.capabilities, input.villageHeld);
  if (!scope.ok) return { ok: false, status: 400, error: scope.error, code: "scope" };
  if (await liveTitleOf(pool, input.userId, STEWARD_TITLE)) return { ok: false, status: 409, error: STEWARD_TITLE_WORDS.already, code: "already" };
  const titleId = newId("title");
  const wrote = await insertTitleWithGrants(pool, {
    titleId,
    userId: input.userId,
    title: STEWARD_TITLE,
    givenBy: input.givenBy,
    givenByBallotId: input.ballotId ?? null,
    reason: input.reason ? String(input.reason).slice(0, 500) : null,
    grants: scope.capabilities.map((capability) => ({ id: newId("grant"), capability })),
    events: scope.capabilities.map((capability) => ({ id: newId("pev"), capability })),
  });
  // Two writers at once: the unique live slot let one of them through, and this one wrote nothing.
  if (!wrote) return { ok: false, status: 409, error: STEWARD_TITLE_WORDS.already, code: "already" };
  return { ok: true, titleId, capabilities: scope.capabilities };
}

/** Every live steward with the powers they hold by the title. */
export function stewardsByTitle(pool: Pool): Promise<TitleRow[]> {
  return liveTitles(pool, STEWARD_TITLE);
}
