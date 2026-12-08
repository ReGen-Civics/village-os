/**
 * The words of the "assistant" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "assistant.askFullerQuestion": msg({ message: "Ask a fuller question", context: "server message: assistant" }),
  "assistant.assistantCannotCheckItsDaily": msg({ message: "The assistant cannot check its daily budget right now. Try again shortly.", context: "server message: assistant day cap" }),
  "assistant.assistantsDailyBudgetSpentTry": msg({ message: "The assistant's daily budget is spent. Try tomorrow", context: "server message: assistant day cap" }),
  "assistant.conciergeOff": msg({ message: "The concierge is off", context: "server message: assistant" }),
  "assistant.conversationTooLong": msg({ message: "conversation too long", context: "server message: assistant" }),
  "assistant.guideCannotCheckItsLimits": msg({ message: "The guide cannot check its limits right now. Try again shortly.", context: "server message: assistant" }),
  "assistant.lastMessageMustUser": msg({ message: "last message must be from the user", context: "server message: assistant" }),
  "assistant.messagesRequired": msg({ message: "messages required", context: "server message: assistant" }),
  "assistant.rolesPeopleAskHerPrioritize": msg({ message: "That is {roleCount} roles for {memberCount} people. Ask her to prioritize, or send overrideBatchCap to accept the batch anyway.", context: "server message: assistant" }),
  "assistant.tooManyQuestionsHourTake": msg({ message: "Too many questions this hour. Take a breath", context: "server message: assistant" }),
  "assistant.unknownProposalKind": msg({ message: "unknown proposal kind", context: "server message: assistant" }),
  "assistant.usedShareGuideTodayRests": msg({ message: "You have used your share of the guide for today. It rests until tomorrow.", context: "server message: assistant" }),
};
