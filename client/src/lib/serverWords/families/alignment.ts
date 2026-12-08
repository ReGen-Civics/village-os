/**
 * The words of the "alignment" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "alignment.accountCannotConfirmedRightNow": msg({ message: "This account cannot be confirmed right now.", context: "server message: alignments" }),
  "alignment.nameMemberTheirHandle": msg({ message: "Name the member by their handle.", context: "server message: alignments" }),
  "alignment.nameNoticeAskItsId": msg({ message: "Name the notice or the ask by its id.", context: "server message: alignments" }),
  "alignment.nameTextHashWordsRead": msg({ message: "Name the text and the hash of the words you read.", context: "server message: alignments" }),
  "alignment.nameTextItsId": msg({ message: "Name the text by its id.", context: "server message: alignments" }),
  "alignment.thereNoKindTermsName": msg({ message: "There is no kind of terms by that name.", context: "server message: alignments" }),
  "alignment.thereNoTextId": msg({ message: "There is no text by that id.", context: "server message: alignments" }),
};
