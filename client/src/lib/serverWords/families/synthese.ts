/**
 * The words of the "synthese" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "synthese.alreadyPublishedOneThreadPer": msg({ message: "Already published. One thread per synthesis, ever", context: "server message: synthese" }),
  "synthese.bodyCannotEmpty": msg({ message: "The body cannot be empty", context: "server message: synthese" }),
  "synthese.enableForumLeastMembersFirst": msg({ message: "Enable the forum (at least to members) first. The synthesis publishes as a thread", context: "server message: synthese" }),
  "synthese.forumNoCategoriesConfigured": msg({ message: "The forum has no categories configured", context: "server message: synthese" }),
  "synthese.noSuchSynthesis": msg({ message: "No such synthesis", context: "server message: synthese" }),
};
