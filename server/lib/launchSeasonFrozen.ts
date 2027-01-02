/**
 * THE SEASON A LAUNCH VOTE'S DOCUMENT NAMED, kept beside the ballot.
 *
 * The frozen document says which season the carry begins and until when a
 * steward holds it (`seasonTurnLines`, ./launchSeasonTurn.ts). The carry used
 * to work that out again on the day the vote carried, so a calendar that moved
 * while the vote was open made the carry begin a season the document never
 * named. The composed review of train 149 (finding B2) did it with no edit at
 * all: the vote opened two days before the queued season's own date, a no held
 * it past that date, and when the no was withdrawn the carry began the season
 * after, seating the steward three months past the end the document gave.
 *
 * So the answer the document was written from is kept here when the vote
 * opens, and the carry reads it back (`seasonTurnAsNamed`). One document for
 * the one launch vote open at a time, naming its ballot, the shape the frozen
 * hand-over list already has (`LAUNCH_HANDOVER_FROZEN_KEY`, ./launchHandover.ts).
 * A vote opened before this existed has no copy, and its carry works the turn
 * out as it always did.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { readConfigDocument, writeConfigDocument } from "../repos/appConfigDocs";
import type { NamedTurn } from "./launchSeasonTurn";

export const LAUNCH_SEASON_FROZEN_KEY = "launch-season-frozen";

interface Stored {
  ballotId?: unknown;
  named?: unknown;
  frozenAt?: unknown;
}

export async function freezeLaunchSeason(conn: Pool | PoolConnection, ballotId: string, named: NamedTurn, at: Date = new Date()): Promise<void> {
  await writeConfigDocument(conn, LAUNCH_SEASON_FROZEN_KEY, { ballotId, named, frozenAt: at.toISOString() });
}

/** What this ballot's document named, or null when no copy names this ballot. A failed read throws, so a closer never guesses. */
export async function frozenLaunchSeason(pool: Pool, ballotId: string): Promise<NamedTurn | null> {
  const doc = await readConfigDocument<Stored>(pool, LAUNCH_SEASON_FROZEN_KEY);
  if (!doc || String(doc.ballotId ?? "") !== ballotId) return null;
  const named = doc.named as NamedTurn | null | undefined;
  return named && typeof named === "object" && (named.kind === "turn" || named.kind === "began_that_day" || named.kind === "none") ? named : null;
}

/**
 * A LAUNCH VOTE THAT CARRIED AND WAS REFUSED AT THE CARRY (above): the reason,
 * kept beside its ballot so the decision page, the launch card's history and
 * the notices say that it carried and the Game did not start, and why. The
 * ballot itself stays `passed`, because it did. One document per ballot.
 */
export const LAUNCH_HELD_KEY_PREFIX = "launch-held:";

export async function recordLaunchHeld(pool: Pool | PoolConnection, ballotId: string, sentence: string, at: Date = new Date()): Promise<void> {
  await writeConfigDocument(pool, `${LAUNCH_HELD_KEY_PREFIX}${ballotId}`, { ballotId, sentence, heldAt: at.toISOString() });
}

/** Why this launch ballot carried and the Game did not start, or null. */
export async function launchHeldOf(pool: Pool | PoolConnection, ballotId: string): Promise<string | null> {
  const doc = await readConfigDocument<{ ballotId?: unknown; sentence?: unknown }>(pool, `${LAUNCH_HELD_KEY_PREFIX}${ballotId}`);
  return doc && String(doc.ballotId ?? "") === ballotId && typeof doc.sentence === "string" && doc.sentence.trim() ? doc.sentence : null;
}
