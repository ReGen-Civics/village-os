/**
 * WHICH TITLE AND DIRECT GRANTS CARRY A POWER RIGHT NOW (docs/POWER_SOURCES.md
 * 2.1 to 2.3; the lead, 28 Nov 2026: "if someone gets a badge or title they keep
 * that power until taken away").
 *
 * The rows live in `power_grants` (0446_titles_and_direct_grants, read by
 * server/repos/powerSources.ts). Every reader that answers "who holds a power"
 * asks THIS function about them, so the gate, the holder count and the proof
 * snapshot cannot disagree about a grant:
 *
 *   the gate        `capabilityCtx` in server/index.ts adds what this returns to
 *                   the role plane, so a grant is judged by the gate's role step:
 *                   a warning badge's deny still beats it, and the admin
 *                   short-circuit and the break-glass are untouched;
 *   the count       `liveHoldersNow` (server/lib/holdersNow.ts);
 *   the snapshot    `buildPowerSnapshot` (server/lib/powerSnapshot.ts).
 *
 * ── A GRANT NEVER REACHES ──────────────────────────────────────────────────
 *
 *   - `steward.veto`. The seat is its only source (Rye, 2026-09-23), filled by a
 *     vote; no title and no grant carries it.
 *   - a key that may not move (`TRANSFERABLE` false): personal acts and
 *     deployment plumbing are nobody's to give.
 *   - a key the village holds. A power the village holds stays the village's
 *     (the lead, 28 Nov 2026) and is reached through its holding role.
 *   - an agent account. An agent holds no power from a role, a badge, a title or
 *     a grant (0321).
 *   - a grant whose own end date has passed, decided on read like a role term.
 *
 * Two locks on each door, as `villageHeldCapabilities` keeps two: every writer
 * refuses these, and this read ignores them, so a row written by hand grants
 * nothing it should not.
 */
import type { Pool } from "mysql2/promise";
import { TRANSFERABLE, type Capability } from "../../shared/capabilities";
import { liveGrantRowsFor, type GrantRow } from "../repos/powerSources";
import { holdingHasLapsed } from "./stewardship";

export type { GrantRow };

/** The one key no title and no grant may carry: the seat's veto. */
export const NEVER_BY_GRANT: readonly string[] = ["steward.veto"];

export interface GrantContext {
  /** What the village holds now (`villageHeldCapabilities`). */
  villageHeld: readonly string[];
  /** Whether the person is an agent account. */
  agent: boolean;
  now?: Date;
}

/** May this grant carry its power at all: every rule above except its own end date. */
export function grantMayCarry(row: Pick<GrantRow, "capability">, ctx: Omit<GrantContext, "now">): boolean {
  if (ctx.agent) return false;
  if (NEVER_BY_GRANT.includes(row.capability)) return false;
  if (TRANSFERABLE[row.capability as Capability] !== true) return false;
  return !ctx.villageHeld.includes(row.capability);
}

/** Does this grant carry its power right now: it may, and its own end date has not passed. */
export function grantCounts(row: Pick<GrantRow, "capability" | "endsAt">, ctx: GrantContext): boolean {
  return grantMayCarry(row, ctx) && !holdingHasLapsed({ termEndsAt: row.endsAt }, ctx.now ?? new Date());
}

/**
 * THE POWERS AN ACCOUNT TITLE CARRIES BY NAME, with no row (docs/POWER_SOURCES.md, Q29; the lead, 28 Nov 2026:
 * "Immediately the treasurer has the power to set role pay (or any founders)"). A founder holds `role.pay` as a
 * named holder, so the pay door (`holderDoor`) lets them through after launch too, where the admin short-circuit
 * alone would not. It lasts while the account is a founder's, and it obeys every rule a grant does: never an
 * agent's, never a key the village holds.
 */
export const ACCOUNT_TITLE_POWERS: Readonly<Record<string, readonly string[]>> = { founder: ["role.pay"] };

/** What this account role carries by name, for this person, now. */
export function accountTitlePowers(role: unknown, ctx: Omit<GrantContext, "now">): string[] {
  return (ACCOUNT_TITLE_POWERS[String(role ?? "")] ?? []).filter((capability) => grantMayCarry({ capability }, ctx));
}

/** The powers one person's live grants carry, deduplicated, for the gate's role plane. */
export function namedGrantCapabilities(rows: readonly GrantRow[], ctx: GrantContext): string[] {
  return Array.from(new Set(rows.filter((r) => grantCounts(r, ctx)).map((r) => r.capability))).sort();
}

/**
 * The same, read for one person. A failed read grants nothing and says so: that
 * is exactly what every village had before these grants existed, so a database
 * hiccup can only ever take a named grant away for a moment, never give one.
 */
export async function namedGrantCapabilitiesFor(pool: Pool, userId: string, ctx: GrantContext): Promise<string[]> {
  if (ctx.agent) return [];
  try {
    return namedGrantCapabilities(await liveGrantRowsFor(pool, userId), ctx);
  } catch (e) {
    console.error("[powerSources] could not read the named grants, so this request counts none", e);
    return [];
  }
}
