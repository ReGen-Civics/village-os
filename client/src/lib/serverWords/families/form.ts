/**
 * The words of the "form" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "form.letterBody": msg({ message: "Write the letter, up to {most} characters.", context: "server message: form" }),
  "form.letterNoAddress": msg({ message: "This form has no address to write to.", context: "server message: form" }),
  "form.letterNotAllowed": msg({ message: "Letters to people who sent a form are written by whoever can open that form and answer it.", context: "server message: form" }),
  "form.letterOwn": msg({ message: "You sent this form, so somebody else writes to you.", context: "server message: form" }),
  "form.letterSubject": msg({ message: "Give the letter a subject, up to {most} characters.", context: "server message: form" }),
  "form.letterTooMany": msg({ message: "That is a lot of letters in a few minutes. Wait a little, then send this one.", context: "server message: form" }),
  "form.letterUnread": msg({ message: "That letter could not be read. Open the box again and send it once more.", context: "server message: form" }),
  "form.missingTypeData": msg({ message: "Missing type or data", context: "server message: form" }),
  "form.tooManySubmissionsPleaseTry": msg({ message: "Too many submissions. Please try again shortly.", context: "server message: form" }),
};
