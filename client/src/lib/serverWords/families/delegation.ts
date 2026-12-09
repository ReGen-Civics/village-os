/**
 * The words of the "delegation" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "delegation.agentAccountDoesNotVote": msg({ message: "An agent account does not vote, so it neither hands its voice to anybody nor holds anybody's", context: "server message: delegation" }),
  "delegation.delegationNamesMemberHandingVoice": msg({ message: "A delegation names the member you are handing your voice to", context: "server message: delegation" }),
  "delegation.leftVillageCannotCarryAnybody": msg({ message: "You have left the village, so you cannot carry anybody's voice here now", context: "server message: delegation" }),
  "delegation.leftVillageThereNoVoice": msg({ message: "You have left the village, so there is no voice here to hand on now", context: "server message: delegation" }),
  "delegation.noMemberHereName": msg({ message: "No member here by that name", context: "server message: delegation" }),
  "delegation.takingVoteBackNamesVote": msg({ message: "Taking a vote back names the vote it is on", context: "server message: delegation" }),
  "delegation.votingNotOpenAccountMoment": msg({ message: "Voting is not open to your account at the moment, so there is no voice here to hand on yet", context: "server message: delegation" }),
  "delegation.votingNotOpenAccountMomentCannotCarry": msg({ message: "Voting is not open to your account at the moment, so you cannot carry anybody's voice yet", context: "server message: delegation" }),
};
