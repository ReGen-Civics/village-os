/**
 * The words of the "season" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "season.cardSavesGoalsServedSeasonal": msg({ message: "The card saves goals served, seasonal goals and card words. The rest is saved on Your season.", context: "server message: season plans" }),
  "season.kindEntityidRequired": msg({ message: "A kind and an entityId are required", context: "server message: season" }),
  "season.movingGoalLinksFailedNothing": msg({ message: "Moving the goal links failed and nothing moved. Try again.", context: "server message: season goal links" }),
  "season.noSeasonIdBegun": msg({ message: "No season by that id has begun.", context: "server message: season summary" }),
  "season.nothingSave": msg({ message: "Nothing to save.", context: "server message: season plans" }),
  "season.onlyHandBackRoleHold": msg({ message: "You can only hand back a role you hold.", context: "server message: season plans" }),
  "season.seasonIdTooLong": msg({ message: "That season id is too long.", context: "server message: season summary" }),
  "season.somebodyDecidedProposalMomentAgo": msg({ message: "Somebody decided this proposal a moment ago.", context: "server message: season places" }),
};
