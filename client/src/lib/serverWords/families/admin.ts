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
  "admin.helperAnsweredAllTodayStarts": msg({ message: "The helper has answered all it can today. It starts again tomorrow.", context: "server message: admin helper" }),
  "admin.reviewPageCouldNotReached": msg({ message: "The review page could not be reached just now. Try again in a moment.", context: "server message: admin helper" }),
  "admin.seraCouldNotAnswerJust": msg({ message: "Sera could not answer just now. Try again in a moment.", context: "server message: admin helper" }),
  "admin.signAdminSearchAdmin": msg({ message: "Sign in as an admin to search Admin.", context: "server message: admin search" }),
};
