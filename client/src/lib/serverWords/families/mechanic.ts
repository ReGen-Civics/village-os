/**
 * The words of the "mechanic" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "mechanic.changeSetProblems": msg({ message: "The change-set has problems", context: "server message: mechanics propose" }),
  "mechanic.giveProposalTitle": msg({ message: "Give the proposal a title", context: "server message: mechanics propose" }),
  "mechanic.notSettingVillage": msg({ message: "That is not a setting this village has", context: "server message: mechanics history" }),
  "mechanic.openedProposalSCycleVillage": msg({ message: "You have opened {opened} proposal(s) this cycle. The village's ceiling is {cap}. Supporting others' proposals is never limited.", context: "server message: mechanics propose" }),
  "mechanic.sayWhyVillageVotesReasons": msg({ message: "Say why. The village votes on reasons, not numbers", context: "server message: mechanics propose" }),
  "mechanic.someTheseChangesCouldNot": msg({ message: "Some of these changes could not be applied, so the proposal is not recorded as applied. The registry has moved since the vote", context: "server message: mechanic" }),
  "mechanic.standingWarningCurrentlySuspendsProposal": msg({ message: "A standing warning currently suspends your proposal rights. Talk to a steward", context: "server message: mechanics propose" }),
  "mechanic.villageStartedItsGameCarried": msg({ message: "The village started its Game, so a carried change lands on its own instant and a steward can stop it until then. This door is closed.", context: "server message: mechanic" }),
};
