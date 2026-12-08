/**
 * The words of the "quest" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "quest.claim.already": msg({ message: "Already claimed", context: "server message: quest claim" }),
  "quest.claim.closed": msg({ message: "This quest is closed, so it is not taking new claims. The board has others open.", context: "server message: quest claim" }),
  "quest.claim.role": msg({ message: "This quest is reserved for {role}. Ask a founder about joining.", context: "server message: quest claim" }),
  "quest.claim.stage": msg({ message: "This quest opens at the {stage} stage. Keep walking the path and it will unlock.", context: "server message: quest claim" }),
  "quest.notFound": msg({ message: "Quest not found", context: "server message: quest board" }),
  "quest.submit.evidence": msg({ message: "Share a link or a few words as evidence of your work", context: "server message: quest turn-in" }),
  "quest.submit.noClaim": msg({ message: "No active claim for this quest", context: "server message: quest turn-in" }),
  "quest.submit.stepOwed": msg({ message: "Step {step} needs something from you before you turn this in.", context: "server message: quest turn-in" }),
  "quest.submit.stepsOwed": msg({ message: "Steps {steps} need something from you before you turn this in.", context: "server message: quest turn-in" }),
};
