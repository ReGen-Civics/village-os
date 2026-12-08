/**
 * The words of the "ballot" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "ballot.vote.choice": msg({ message: "A vote is yes, no, or abstain", context: "server message: voting" }),
  "ballot.vote.consentReason": msg({ message: "A no in consent mode is an objection, and an objection carries its reasoning. Say why", context: "server message: voting" }),
  "ballot.vote.ended": msg({ message: "The voting period has ended. Votes are locked until a human closes the ballot", context: "server message: voting" }),
  "ballot.vote.noBallot": msg({ message: "No such ballot", context: "server message: voting" }),
  "ballot.vote.notOnRoll": msg({ message: "You are not on this ballot's roll. Voting is not open to your account at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
  "ballot.vote.outsideElectorate": msg({ message: "You are outside this ballot's electorate, so this vote is not open to you", context: "server message: voting" }),
  "ballot.vote.rollFrozen": msg({ message: "You are not on this ballot's roll. It froze when this vote opened and you were not on it then. A vote opened from now on takes the roll as it stands at that moment", context: "server message: voting" }),
  "ballot.vote.warning": msg({ message: "A warning on your account is holding voting back at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
};
