/**
 * TELLING PEOPLE THAT AN APPLICATION'S CONFIRMATION LETTER WAS LOST (shared/confirmationLetter.ts says what and why).
 *
 * Run as a delivery report is applied (`whenEmailLost`, server/lib/comms/webhook.ts). WHO: the people who take applications
 * through their steps now (`applicationDeciders`), or the admins when there is nobody, as when an application arrives. Each
 * hears once for an application, whatever is reported about it later: the key is the application and the person.
 *
 * WHAT IT NEVER DOES: it changes no application, keeps none longer, sends no email, and says no name and no address. An
 * application whose address has answered since, or that was decided, raises nothing.
 */
import type { Pool } from "mysql2/promise";
import { applicationOfConfirmKey, LETTER_LOST_WORDS, letterLostOf } from "../../shared/confirmationLetter";
import { openProposalHref } from "../../shared/openProposalDecide";
import { waitsOnAddress } from "../repos/confirmationLetters";
import { readOpenProposal } from "../repos/openProposals";
import type { NoticeAbout, NotifyInput } from "./notify";
import { applicationDeciders, onboardingPeople } from "./onboardingRole";
import { applicationRoleNames } from "./roleWords";

export interface ConfirmationLostDeps {
  getPool(): Pool;
  notify(input: NotifyInput): Promise<unknown>;
  notifyAdmins(type: string, title: string, dedupeKey: string, link?: string, except?: readonly string[], about?: NoticeAbout): Promise<void>;
  liveHoldersOf(capability: string): Promise<string[]>;
}

/** The Gate's board, where an application nobody may open yet is one line with no name. */
const BOARD = "/admin?place=gate&view=board";

/** Tell them, once each, about the letter this ledger key names. How many people were told; 0 when nothing is to be said. */
export async function tellConfirmationLost(deps: ConfirmationLostDeps, letter: { key: string; status: string }): Promise<number> {
  const id = applicationOfConfirmKey(letter.key);
  // A delivery report is only ever about a letter that had gone.
  const lost = letterLostOf(letter.status, true);
  if (!id || !lost) return 0;
  const pool = deps.getPool();
  const p = await readOpenProposal(pool, id);
  if (!p || !waitsOnAddress(p)) return 0;
  const roles = await applicationRoleNames(pool, p.body.roles.map((r) => r.roleId), null);
  const names = roles.length ? roles : ["a role"];
  const kept = p.status === "confirmed";
  const spam = lost === "spam";
  const deciders = await applicationDeciders(deps);
  if (!deciders.length) {
    await deps.notifyAdmins("application_unconfirmed", LETTER_LOST_WORDS.title(spam, names), `op:${id}:confirm-lost:admins`, kept ? openProposalHref(id) : BOARD, undefined, {
      words: spam ? { key: "alert.confirmationSpam", params: { roles: names } } : { key: "alert.confirmationBounced", params: { roles: names } },
    });
    return 0;
  }
  // The board opens for the desk's readers. Somebody who only places people in roles hears it with no door that would refuse them.
  const readers = kept ? null : new Set([...(await deps.liveHoldersOf("intake.moderate")), ...(await onboardingPeople(pool))]);
  for (const userId of deciders) {
    await deps.notify({
      userId,
      type: "application_unconfirmed",
      title: LETTER_LOST_WORDS.title(spam, names),
      body: kept ? LETTER_LOST_WORDS.keptBody : LETTER_LOST_WORDS.unseenBody,
      link: kept ? openProposalHref(id) : readers!.has(userId) ? BOARD : null,
      actorUserId: null,
      dedupeKey: `op:${id}:confirm-lost:${userId}`,
      words: kept
        ? spam ? { key: "application.keptConfirmSpam", params: { roles: names } } : { key: "application.keptConfirmBounced", params: { roles: names } }
        : spam ? { key: "application.unseenConfirmSpam", params: { roles: names } } : { key: "application.unseenConfirmBounced", params: { roles: names } },
    });
  }
  return deciders.length;
}
