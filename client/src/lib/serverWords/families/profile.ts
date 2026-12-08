/**
 * The words of the "profile" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "profile.handleTaken": msg({ message: "That handle is taken", context: "server message: profile" }),
  "profile.handlesCharactersLettersNumbersDashes": msg({ message: "Handles are 3-30 characters: letters, numbers, dashes", context: "server message: profile" }),
  "profile.handlesStartingDepartedKeptMembers": msg({ message: "Handles starting with \"departed-\" are kept for members who have left. Pick another one.", context: "server message: profile" }),
  "profile.nothingKeptProposalYoursEdit": msg({ message: "Nothing was kept from a proposal of yours to edit.", context: "server message: profile" }),
};
