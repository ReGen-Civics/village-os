/**
 * The words of the "admin" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "admin.agentAccountReadsNoApplication": msg({ message: "An agent account reads no application.", context: "server message: admin helper" }),
  "admin.applicationsClosedAiAgentsHere": msg({ message: "Applications are closed to AI agents here until the Anchor records its approval of AI agents.", context: "server message: admin helper" }),
  "admin.draftNoLongerHereAsk": msg({ message: "That draft is no longer here. Ask the guide again and it will be drafted afresh.", context: "server message: admin helper" }),
  "admin.helperAnsweredAllTodayStarts": msg({ message: "The helper has answered all it can today. It starts again tomorrow.", context: "server message: admin helper" }),
  "admin.helperDoesNotReadStays": msg({ message: "The helper does not read {what}. It stays out of choosing people and out of member data.", context: "server message: admin helper" }),
  "admin.applicationPageCouldNotReached": msg({ message: "The application's page could not be reached just now. Try again in a moment.", context: "server message: admin helper" }),
  "admin.reviewPageCouldNotReached": msg({ message: "The review page could not be reached just now. Try again in a moment.", context: "server message: admin helper" }),
  "admin.seraCouldNotAnswerJust": msg({ message: "Sera could not answer just now. Try again in a moment.", context: "server message: admin helper" }),
  "admin.signAdminSearchAdmin": msg({ message: "Sign in as an admin to search Admin.", context: "server message: admin search" }),
};
