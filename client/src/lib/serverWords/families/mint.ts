/**
 * The words of the "mint" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "mint.anotherRuleTookRuleS": msg({ message: "Another rule took this rule's place while the vote was landing. Nothing was written.", context: "server message: mint rule create" }),
  "mint.noSuchGrant": msg({ message: "No such grant", context: "server message: mint requests" }),
  "mint.puttingGrantVillageMemberWho": msg({ message: "Putting a grant to the village is for a member who holds proposal.open", context: "server message: mint request votes" }),
  "mint.villageAlreadyVotingGrant": msg({ message: "The village is already voting on this grant.", context: "server message: mint requests" }),
};
