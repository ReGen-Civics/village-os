/**
 * WHERE EACH TOKEN LIVES, as the send and spend doors ask it.
 *
 * A token whose home is Hypha is still issued here by every rule the village
 * has. What changes is what a member does with it: it is sent on to their own
 * wallet there, and here they neither send it nor spend it. The doors that take
 * a member's tokens all ask `onlyThereRefusal`.
 *
 * IT CLOSES A DOOR ONLY WHILE THE OTHER ONE IS OPEN. The refusal holds while the
 * module is on for members, the bridge is live, and the token is linked and
 * started, which is some days after everybody who holds it was told (0485). With any of those off the token works here as it always did, because
 * a member must never hold something they can use in neither place. A pause is
 * short, and a stopped token is being looked at, so neither opens it here again.
 *
 * AND ONLY FOR WHOEVER CAN GO THROUGH THE OTHER ONE. A member with no wallet
 * linked has nowhere to send theirs on to, so it works here for them as before.
 * So it does for somebody whose wallet is new, or was linked by a steward and
 * they have not said it is theirs: nothing goes to it by itself until they have,
 * and the days they were given to look at it are over (`goesFrom`).
 *
 * Kept in memory like the token registry, and read again after each change and
 * by the bridge's job. This file imports no other part of the bridge, so the
 * doors in `../spending.ts` can ask it without a loop of imports.
 */
import type { Pool } from "mysql2/promise";
import { isTokenHome, type TokenHome } from "../../../shared/hyphaHomes";
import { homeRows, linkedFor, type HomeRow } from "../../repos/hyphaHomes";
import { refusalWords, type RefusalWords } from "../refuse";
import { boolVar, numberVar, stringVar } from "../variables";

const homes = new Map<string, HomeRow>();
/** For each wallet its member said is theirs: since when they have it, and the day fixed when it was linked. */
const linkedAt = new Map<string, { since: number; from: number }>();
let servesMembers: () => boolean = () => false;

/** The server says how to ask whether the Hypha module is on for members. Until it does, nothing is closed. */
export function hyphaServesMembersWhen(ask: () => boolean): void {
  servesMembers = ask;
}

/** Read both again. Whoever changes a home or a wallet calls this, and so does the bridge's job. */
export async function loadTokenHomes(pool: Pool): Promise<void> {
  const [rows, linked] = [await homeRows(pool), await linkedFor(pool)];
  homes.clear();
  for (const r of rows) homes.set(r.slug, r);
  linkedAt.clear();
  for (const w of linked) linkedAt.set(w.userId, { since: Date.now() - w.seconds * 1000, from: Date.now() + w.left * 1000 });
}

const DAY = 24 * 60 * 60 * 1000;
/** How long people are told ahead, of a token that goes and of a wallet it would go to. A figure nobody can read is the usual three. */
export const noticeDays = (): number => {
  const n = numberVar("hypha.home_notice_days");
  return Number.isFinite(n) && n >= 0 ? n : 3;
};

/** From when what this member holds may go to their wallet by itself. Null while they have none they said is theirs. Today's setting can make it later and never sooner. */
export function goesFrom(userId: string): Date | null {
  const w = linkedAt.get(userId);
  return w ? new Date(Math.max(w.from, w.since + noticeDays() * DAY)) : null;
}

/** The dial: where a new token lives unless the person making it says otherwise. */
export function homeForNewTokens(): TokenHome {
  const v = stringVar("hypha.tokens_home");
  return isTokenHome(v) ? v : "village";
}

/** Members of this village can reach Hypha through the bridge right now. */
export const bridgeServes = (): boolean => servesMembers() && stringVar("hypha.bridge_mode") === "live";

/** Chosen, on Hypha, and with a day set for its balances to start going. */
export const isSetToGo = <R extends HomeRow>(r: R | null | undefined): r is R & { startsAt: Date } => !!r && r.home === "hypha" && r.canMove && r.state !== "pending" && !!r.startsAt;

/** Started, for a row just read under a lock. Its day came, and its holders were told before it. */
export const isOnlyThere = (r: HomeRow | null | undefined): boolean => isSetToGo(r) && r.startsAt.getTime() <= Date.now() && bridgeServes();

/** On Hypha only, or in both places with the way there open or closed. */
export type PlaceOnHypha = "only" | "open" | "closed";

/** What a member's wallet says of a token that is on Hypha too. Null for one that is in the village and nowhere else. */
export function placeOnHypha(r: HomeRow | null | undefined): PlaceOnHypha | null {
  if (!r || r.state === "pending" || r.home === "village") return null;
  if (isOnlyThere(r)) return "only";
  return r.state === "linked" && r.canMove && bridgeServes() && !boolVar("hypha.bridge_paused") ? "open" : "closed";
}

/** Whether it is used on Hypha and not here: for this member, or for the village as a whole when nobody is named. */
export function livesOnlyOnHypha(slug: string, userId?: string): boolean {
  if (!isOnlyThere(homes.get(slug))) return false;
  if (userId === undefined) return true;
  const from = goesFrom(userId);
  return from !== null && from.getTime() <= Date.now();
}

/** Why this member cannot send or spend this token here, or null when they can. */
export function onlyThereRefusal(slug: string, name: string, userId: string): RefusalWords | null {
  if (!livesOnlyOnHypha(slug, userId)) return null;
  return refusalWords("hypha.onlyThere", "{name} lives on Hypha in this village. Send or spend it there, from your own wallet", { name });
}
