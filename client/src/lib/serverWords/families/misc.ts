/**
 * The words of the "misc" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "misc.databaseDidNotAnswerWithin": msg({ message: "the database did not answer within {DB_PROBE_BUDGET_MS}ms", context: "server message: the app" }),
  "misc.statusMustOne": msg({ message: "status must be one of {RSVP_STATUSES}", context: "server message: the app" }),
  "misc.tooManyRequestsHour": msg({ message: "Too many requests this hour", context: "server message: the app" }),
  "misc.villagesOwnActOpeningOne": msg({ message: "{act} is the village's own act. Opening one takes somebody who holds proposal.open as a member of this village, and your only path to it today is your administrator account. If you want this to happen, open an advisory vote and let a member carry it.", context: "server message: the app" }),
};
