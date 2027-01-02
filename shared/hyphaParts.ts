/**
 * WHAT HYPHA DOES FOR THIS VILLAGE, part by part: what the setup screen, the
 * readiness light and the server all mean by a part, its choice and what it
 * still waits for. Nothing here reads a database, a chain or a clock.
 */

export const HYPHA_PARTS = ["tokens", "decisions", "people", "books", "signals", "automatic"] as const;
export type HyphaPartId = (typeof HYPHA_PARTS)[number];

/**
 * What a chosen part still waits for.
 *   address   the village's space on Hypha is not set
 *   number    the space's number on Base is not set
 *   link      no token is made on Hypha and linked
 *   live      the token bridge is not live
 *   paused    the token bridge is paused
 *   stopped   a token was stopped, and a person has to look
 *   key       Hypha's key for the space is not saved
 *   refused   a note to the space's board did not go, and a person has to look
 *   contract  no delivery contract is checked and started
 */
export const PART_NEEDS = ["address", "number", "link", "live", "paused", "stopped", "key", "refused", "contract"] as const;
export type PartNeed = (typeof PART_NEEDS)[number];

/** What a person fills in before the module goes live. The rest is work the parts do once it is on. */
const BEFORE: readonly PartNeed[] = ["address", "number", "key"];

export interface HyphaPart {
  id: HyphaPartId;
  /** Village or off is the quiet choice, and every part starts there but tokens, which start at both (hypha.tokens_home). */
  choice: "village" | "both" | "hypha" | "off" | "on" | "people" | "automatic";
  /** On because another part needs it. Nobody chose it. */
  byItself?: boolean;
  needs: PartNeed[];
}

export interface HyphaParts {
  moduleOn: boolean;
  /** Members are served: the module is past its preview. */
  open: boolean;
  /** The space's name in its address on Hypha, for a hand-off. Null while it is not set. */
  spaceSlug: string | null;
  parts: HyphaPart[];
}

const QUIET: readonly HyphaPart["choice"][] = ["village", "off", "people"];

export const partInUse = (p: HyphaPart): boolean => !QUIET.includes(p.choice);

/**
 * Not used, waiting for something, ready but the module is off, ready but members are not served yet, or working.
 * In a preview only the books do their work: nothing is posted, recorded or sent on until members are served.
 */
export type PartState = "unused" | "waiting" | "ready" | "preview" | "working";
export const partState = (p: HyphaPart, at: { moduleOn: boolean; open: boolean }): PartState =>
  !partInUse(p) ? "unused" : p.needs.length ? "waiting" : !at.moduleOn ? "ready" : at.open || p.id === "books" ? "working" : "preview";

/**
 * May this module go live? Yes when one part somebody chose has what a person
 * fills in beforehand, or when the older readings are set up: an address, and a
 * token contract somebody confirmed. Otherwise, what is missing first.
 */
export function hyphaReadiness(parts: readonly HyphaPart[], readings: { address: boolean; contract: boolean }): { ready: boolean; missing: "choice" | "address" | "number" | "key" | null } {
  if (readings.address && readings.contract) return { ready: true, missing: null };
  const chosen = parts.filter((p) => partInUse(p) && !p.byItself);
  if (chosen.some((p) => !p.needs.some((n) => BEFORE.includes(n)))) return { ready: true, missing: null };
  const first = BEFORE.find((n) => chosen.some((p) => p.needs.includes(n)));
  return { ready: false, missing: (first as "address" | "number" | "key" | undefined) ?? "choice" };
}
