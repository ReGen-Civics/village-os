/**
 * The words of the "resource" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "resource.aboveRuleSCeilingAsk": msg({ message: "That is above this rule's ceiling. Ask for the ceiling or split the purchase into decisions", context: "server message: resource" }),
  "resource.alreadyAskOpen": msg({ message: "You already have this ask open", context: "server message: resource" }),
  "resource.forumOffThereNowhereOpen": msg({ message: "The forum is off, so there is nowhere to open the decision. Ask a steward directly", context: "server message: resource" }),
  "resource.noApprovalNeededUnderRule": msg({ message: "No approval is needed under this rule. Spend it well", context: "server message: resource" }),
  "resource.noSuchCircle": msg({ message: "No such circle", context: "server message: resource" }),
  "resource.noSuchFundingSource": msg({ message: "No such funding source", context: "server message: resource" }),
  "resource.noSuchRole": msg({ message: "No such role", context: "server message: resource" }),
  "resource.noSuchSpendingRule": msg({ message: "No such spending rule", context: "server message: resource" }),
  "resource.ruleDoesNotNameRole": msg({ message: "This rule does not name a role you hold", context: "server message: resource" }),
  "resource.sayHowMuchMinorUnits": msg({ message: "Say how much, in minor units of the rule's own currency", context: "server message: resource" }),
  "resource.sayWhatMoney": msg({ message: "Say what the money is for", context: "server message: resource" }),
};
