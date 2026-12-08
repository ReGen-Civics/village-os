/**
 * The words of the "module" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "module.cardImagesComeVillageS": msg({ message: "Card images come from this village's own uploads. Upload the picture first, then set the address it came back with.", context: "server message: module" }),
  "module.coreCannotChangeLifecycleV": msg({ message: "\"{name}\" is core and cannot change lifecycle in v1", context: "server message: modules" }),
  "module.goesNoWiderThan": msg({ message: "\"{name}\" goes no wider than {bound}.", context: "server message: modules" }),
  "module.lifecycleMustOffPreviewMembers": msg({ message: "lifecycle must be off, preview, members or public", context: "server message: modules" }),
  "module.moduleTouchesFundsCannotEnabled": msg({ message: "This module touches funds and cannot be enabled while a shared password is the only admin credential. Bootstrap per-admin identities first (economy invariants #11-#12).", context: "server message: modules" }),
  "module.noSuchModule": msg({ message: "No such module", context: "server message: module" }),
  "module.openStateSettleFirstThen": msg({ message: "\"{name}\" has open state: {description}. Settle it first, then disable.", context: "server message: modules" }),
  "module.requiresEnabledFirst": msg({ message: "\"{name}\" requires {missing} to be enabled first", context: "server message: modules" }),
  "module.someExampleRowsCouldNot": msg({ message: "Some example rows could not be cleared, so nothing was marked retired. Try again in a moment", context: "server message: module" }),
  "module.unknownModule": msg({ message: "Unknown module \"{id}\"", context: "server message: modules" }),
};
