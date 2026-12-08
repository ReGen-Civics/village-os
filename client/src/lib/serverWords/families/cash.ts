/**
 * The words of the "cash" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "cash.alreadyBeenPaid": msg({ message: "This has already been paid.", context: "server message: cash owed" }),
  "cash.noCashOwedId": msg({ message: "No cash owed to you with that id.", context: "server message: cash owed" }),
  "cash.noCashOwedIdXzkn": msg({ message: "No cash owed with that id.", context: "server message: cash owed" }),
  "cash.paymentNoteMostCharacters": msg({ message: "A payment note is at most {CASH_PAID_NOTE_MAX} characters.", context: "server message: cash owed" }),
  "cash.sayHowPaidRecordChecked": msg({ message: "Say how it was paid, so the record can be checked later.", context: "server message: cash owed" }),
  "cash.someoneElseMarksOwnCash": msg({ message: "Someone else marks your own cash paid. Ask another holder.", context: "server message: cash owed" }),
  "cash.tooManyClaimsOnceTry": msg({ message: "Too many claims at once. Try again in a while.", context: "server message: cash owed" }),
};
