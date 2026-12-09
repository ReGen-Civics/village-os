/**
 * The words of the "confidentiality" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "confidentiality.attachAgreementPdf": msg({ message: "Attach the agreement as a PDF.", context: "server message: confidentiality" }),
  "confidentiality.documentCouldNotAttachedNothing": msg({ message: "The document could not be attached. Nothing was changed.", context: "server message: confidentiality" }),
  "confidentiality.fileLargerThanMb": msg({ message: "That file is larger than 10 MB.", context: "server message: confidentiality" }),
  "confidentiality.giveDocumentTitle": msg({ message: "Give the document a title.", context: "server message: confidentiality" }),
  "confidentiality.pickAgreementSPdfAttach": msg({ message: "Pick the agreement's PDF to attach.", context: "server message: confidentiality" }),
};
