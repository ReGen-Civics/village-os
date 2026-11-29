/**
 * THE RATIFYING LAUNCH VOTE: for a village that is already issuing and never
 * held its launch vote.
 *
 * Rye, 27 Nov 2026 (the Admin Garden plan, section 2): the first village is
 * "issuing on purpose", and it holds "one ratifying launch vote that does not
 * restart issuance".
 *
 * ── THE STATE THIS IS FOR ───────────────────────────────────────────────────
 *
 * Migration 0112 recorded `game-start` for every village that was already
 * issuing before the launch vote existed, with no ballot behind it, and wrote
 * no launch state for them. So such a village has two facts that disagree:
 * issuance is open (`game-start`), and its launch vote never carried
 * (`launch-state.launchedByBallotId`). Until this file, `POST
 * /api/admin/launch/propose` answered 409 for it, because the route that must
 * never start a Game twice read the first fact alone. The village could never
 * hold the vote that seats its stewards and hands its powers over.
 *
 * ── WHAT A RATIFYING VOTE IS ────────────────────────────────────────────────
 *
 * The same launch vote, with the same rule, the same roll, the same document
 * sections and the same closer, minus the one thing that already happened:
 *
 *   IT NEVER STARTS ISSUANCE AND NEVER MOVES THE DAY ISSUANCE BEGAN.
 *
 * When it carries, the launch is recorded (`recordLaunchCarried`) and
 * `recordGameStart` is not called. `game-start` keeps its `startedAt`, and it
 * keeps its null ballot id, which is what `handTokenMintOverFor0112`
 * (server/lib/tokenMintHandover.ts) keys on: that boot step still reads the
 * village as one that started before the vote existed, which stays true.
 *
 * ── ONCE, AND NEVER FOR A VILLAGE THAT VOTED ────────────────────────────────
 *
 * `mayRatify` is true only while `game-start` is set with NO ballot id AND
 * the launch has no ballot on record. A village that started by its own vote
 * carries that ballot's id on `game-start`. A ratified village carries the
 * ratifying ballot on the launch state. Either reads false, so there is one
 * ratifying vote in a village's life, and none for a village that needs none.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { readGameStart, type GameStart } from "./gameStart";
import { launchedAtOf, launchedByBallotIdOf } from "./launch";

export interface RatifyStanding {
  /** A launch ballot may open on this village although it is already issuing. */
  mayRatify: boolean;
  /** The day issuance began, as `game-start` holds it. Null when the Game has not started. */
  issuingSince: string | null;
  /** The fact itself, so a caller that needs both does not read it twice. */
  gameStart: GameStart;
}

/** Whether this village may hold its one ratifying launch vote. Reads, and writes nothing. */
export async function ratifyStanding(pool: Pool | PoolConnection): Promise<RatifyStanding> {
  const gameStart = await readGameStart(pool);
  const mayRatify =
    gameStart.started && gameStart.ballotId === null && (await launchedByBallotIdOf(pool as Pool)) === null;
  return { mayRatify, issuingSince: gameStart.startedAt, gameStart };
}

/**
 * Whether the launch ballot being closed is a ratifying one: the Game had
 * already started, and this ballot is not the one that started it.
 *
 * Read from the fact and never from the ballot's title, so a re-run of the
 * closer answers the same way: a village this ballot started carries this
 * ballot's id on `game-start` and reads false, and a village that was issuing
 * before it reads true however many times it is asked.
 */
export function isRatifying(gameStart: GameStart, ballotId: string): boolean {
  return gameStart.started && gameStart.ballotId !== ballotId;
}

/** The civil day issuance began, for a sentence. Empty when unknown. */
export function issuingSinceDay(issuingSince: string | null | undefined): string {
  const iso = String(issuingSince ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "";
}

/**
 * THE LAUNCH VOTE IS STILL AHEAD OF THIS VILLAGE.
 *
 * True for a village that has not started its Game, and for one that was
 * issuing before the vote existed and has no launch on record: the two villages
 * `POST /api/admin/launch/propose` will open a vote for. False once a launch
 * vote has carried, and for a village marked launched by the old one-press act,
 * which the propose route also refuses (`launchVoteBlocked`).
 *
 * WHAT READS IT: who may be given the founder role. Rye, 28 Nov 2026, ruled
 * that a founder may give the founder role until the launch vote has carried.
 * Before that ruling the role closed the moment issuance began
 * (`founderPowerStands`), which left a village that was already issuing and
 * short of three founders with no way to name a third. The launch counts
 * founders, so the window in which a founder can be named has to stay open
 * for as long as the vote that counts them is still ahead.
 *
 * It widens nothing else. Every other power `founderPowerStands` ends at the
 * start of issuance still ends there.
 */
export async function launchVoteStillAhead(pool: Pool | PoolConnection): Promise<boolean> {
  const standing = await ratifyStanding(pool);
  if (!standing.gameStart.started) return true;
  return standing.mayRatify && (await launchedAtOf(pool as Pool)) === null;
}

/**
 * THE VOTE KEEPS ITS NAME, AND THE DAY IT CARRIES IS THE GAME'S BIRTHDAY.
 *
 * Rye, 28 Nov 2026, asked what a village already issuing should call this
 * vote: "Let's stay with start the game and have it as the 'birthday of the
 * game' going forward". So the ballot, its notices, the pulse line and the
 * steward seating all read exactly as a first launch's do. "Ratifying" is the
 * name of the mechanism in this file and is never shown to anybody.
 *
 * Two sentences still differ, because for this village one fact differs:
 * issuance was already open. A first launch says issuance opens today. This
 * village is told what was already running and that it did not move. They are
 * here, so the closer and the tests read the same words.
 */
export const RATIFY_WORDS = {
  /** To whoever opened the vote, when it carries. One line of ceremony, then the fact. */
  carriedBody: (villageName: string, issuingSince: string | null) => {
    const day = issuingSinceDay(issuingSince);
    const birthday = `The Game has begun. Happy birthday, ${villageName}.`;
    return day
      ? `${birthday} Token issuance was already open, since ${day}, and that day has not moved.`
      : `${birthday} Token issuance was already open, and nothing about it has moved.`;
  },
  /** To whoever opened the vote, when the window ended short of its yeses. */
  shortBody:
    "The window ended before enough of the roll had said yes. Nothing has changed, issuance carries on as it was, and it can be asked again whenever they are more gathered.",
} as const;
