/**
 * The words of the "archetype" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "archetype.everyEntryKeysClassKey": msg({ message: "Every entry in keys has to be a class key. Send strings only.", context: "server message: archetypes" }),
  "archetype.keyLowercaseLettersOnlyThem": msg({ message: "A key is lowercase letters only, 1 to {KEY_MAX} of them, with no spaces, digits or punctuation. It is permanent, so the village's own wording belongs in the name.", context: "server message: archetypes" }),
  "archetype.newClassNeedsKeyPermanent": msg({ message: "A new class needs a key. It is the permanent identifier the game joins on, and it can never be changed.", context: "server message: archetypes" }),
  "archetype.orderNameEveryClassExactly": msg({ message: "The order has to name every class exactly once. This one {parts}.", context: "server message: archetypes" }),
  "archetype.villageAlreadyClassKeyedCalled": msg({ message: "This village already has a class keyed \"{key}\", called {name}. Keys are permanent, so pick a different one or edit that class.", context: "server message: archetypes" }),
  "archetype.villageAlreadyClassKeyedKeys": msg({ message: "This village already has a class keyed \"{key}\". Keys are permanent, so pick a different one or edit that class.", context: "server message: archetypes" }),
  "archetype.villageNoClassKeyed": msg({ message: "This village has no class keyed \"{key}\".", context: "server message: archetypes" }),
};
