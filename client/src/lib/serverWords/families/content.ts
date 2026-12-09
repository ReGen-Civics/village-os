/**
 * The words of the "content" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "content.canvassPublicLinesReadGet": msg({ message: "The canvas's public lines are read at GET /api/canvas/public and written one block at a time at PUT /api/canvas/public/:block, which checks each line for members' names.", context: "server message: content" }),
  "content.kindMustOne": msg({ message: "kind must be one of: {CONTENT_KINDS}", context: "server message: content translations" }),
  "content.localeMustOne": msg({ message: "locale must be one of: {translatableLocales}", context: "server message: content translations" }),
  "content.nameField": msg({ message: "Name the field.", context: "server message: content translations" }),
  "content.nameRolePageRef": msg({ message: "Name the role or page (ref).", context: "server message: content translations" }),
  "content.sectionNotFound": msg({ message: "Section not found", context: "server message: content" }),
};
