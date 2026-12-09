/**
 * The words of the "badge" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "badge.alreadyWears": msg({ message: "{firstName} already wears {name}.", context: "server message: badge grants" }),
  "badge.badgeCarriesPowerNeverYours": msg({ message: "A badge that carries a power is never yours to give yourself. Another administrator can award it, or open a badge_grant ballot (POST /api/governance/badge-grants) and let the village decide.", context: "server message: badges" }),
  "badge.badgeIdAlreadyExists": msg({ message: "A badge with id \"{id}\" already exists", context: "server message: badges" }),
  "badge.badgeSIdTooLong": msg({ message: "That badge's id is too long for the record to hold beside the member. Give the badge a shorter name first.", context: "server message: badge grants" }),
  "badge.badgeidsRequiredMayEmptyClean": msg({ message: "badgeIds required (may be empty; a clean byline is a choice)", context: "server message: badges" }),
  "badge.badgesSwitchedOffVillageThere": msg({ message: "Badges are switched off in this village, so there is no badge to vote on.", context: "server message: badge grants" }),
  "badge.doesNotWearThereNothing": msg({ message: "{firstName} does not wear {name}, so there is nothing to take back.", context: "server message: badge grants" }),
  "badge.earnedBadgesBelongEngineAdjust": msg({ message: "Earned badges belong to the engine. Adjust the rule, then evaluate", context: "server message: badges" }),
  "badge.noSuchAward": msg({ message: "No such award", context: "server message: badges" }),
  "badge.noSuchBadge": msg({ message: "No such badge", context: "server message: badges" }),
  "badge.noSuchSelfBadge": msg({ message: "No such self badge", context: "server message: badges" }),
  "badge.onlyFeatureBadgesActivelyHold": msg({ message: "You can only feature badges you actively hold", context: "server message: badges" }),
  "badge.pickMost": msg({ message: "Pick at most {max}", context: "server message: badges" }),
  "badge.sayWhatMatchBadgeId": msg({ message: "say what to match: ?badge=<id> or ?skill=<tag>", context: "server message: badges" }),
  "badge.sayWhyBadgePersonWhole": msg({ message: "Say why, for this badge and this person. The whole roll reads it before voting.", context: "server message: badge grants" }),
  "badge.selfBadgesMembersOwnDeclaration": msg({ message: "Self badges are the member's own declaration, not yours to make", context: "server message: badges" }),
  "badge.skillCharactersLettersNumbersDashes": msg({ message: "A skill is 2-40 characters: letters, numbers, dashes", context: "server message: badges" }),
  "badge.termSeasonsCannotSetBadge": msg({ message: "A term in seasons cannot be set on a badge by a vote yet. Leave it blank: the village can take the badge back by another vote.", context: "server message: badge grants" }),
  "badge.thereNoBadgeName": msg({ message: "There is no badge by that name.", context: "server message: badge grants" }),
  "badge.twentySkillsPortfolioRetireOne": msg({ message: "Twenty skills is a portfolio. Retire one to add another", context: "server message: badges" }),
  "badge.villageVotingBadgeStaysRoll": msg({ message: "The village is voting on this badge, so it stays as the roll read it until that vote is over.", context: "server message: badges" }),
  "badge.warningNeedsNoteMemberDeserves": msg({ message: "A warning needs a note. The member deserves to know why", context: "server message: badges" }),
};
