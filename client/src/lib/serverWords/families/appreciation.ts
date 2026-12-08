/**
 * The words of the "appreciation" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "appreciation.send.acknowledged": msg({ message: "You have already acknowledged this", context: "server message: sending appreciation" }),
  "appreciation.send.budgetLeft": msg({ message: "Only {left} left in your budget this cycle", context: "server message: sending appreciation" }),
  "appreciation.send.budgetLocked": msg({ message: "Your sending budget unlocks as you progress on the path", context: "server message: sending appreciation" }),
  "appreciation.send.example": msg({ message: "That is a standing example, not a member. Appreciation flows to real people.", context: "server message: sending appreciation" }),
  "appreciation.send.needRecipient": msg({ message: "Recipient and a positive amount are required", context: "server message: sending appreciation" }),
  "appreciation.send.needWords": msg({ message: "A few words of appreciation are required", context: "server message: sending appreciation" }),
  "appreciation.send.noHandle": msg({ message: "No villager with that handle. A member's handle sits under their name on their profile page.", context: "server message: sending appreciation" }),
  "appreciation.send.noMember": msg({ message: "No such member", context: "server message: sending appreciation" }),
  "appreciation.send.noMemberEmail": msg({ message: "No member found with that email", context: "server message: sending appreciation" }),
  "appreciation.send.noMemberId": msg({ message: "No member here with that id", context: "server message: sending appreciation" }),
  "appreciation.send.toOthers": msg({ message: "Send {token} to others", context: "server message: sending appreciation" }),
  "appreciation.send.wholeAmounts": msg({ message: "Send {token} in whole amounts, such as {examples}.", context: "server message: sending appreciation" }),
};
