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
 * Kept in memory like the token registry, and read again after each change and
 * by the bridge's job. This file imports no other part of the bridge, so the
 * doors in `../spending.ts` can ask it without a loop of imports.
 */
import type { Pool } from "mysql2/promise";
import { isTokenHome, type TokenHome } from "../../../shared/hyphaHomes";
import { homeRows, type HomeRow } from "../../repos/hyphaHomes";
import { refusalWords, type RefusalWords } from "../refuse";
import { boolVar, stringVar } from "../variables";

const homes = new Map<string, HomeRow>();
let servesMembers: () => boolean = () => false;

/** The server says how to ask whether the Hypha module is on for members. Until it does, nothing is closed. */
export function hyphaServesMembersWhen(ask: () => boolean): void {
  servesMembers = ask;
}

export async function loadTokenHomes(pool: Pool): Promise<void> {
  const rows = await homeRows(pool);
  homes.clear();
  for (const r of rows) homes.set(r.slug, r);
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

export const livesOnlyOnHypha = (slug: string): boolean => isOnlyThere(homes.get(slug));

/** Why a member cannot send or spend this token here, or null when they can. */
export function onlyThereRefusal(slug: string, name: string): RefusalWords | null {
  if (!livesOnlyOnHypha(slug)) return null;
  return refusalWords("hypha.onlyThere", "{name} lives on Hypha in this village. Send or spend it there, from your own wallet", { name });
}
