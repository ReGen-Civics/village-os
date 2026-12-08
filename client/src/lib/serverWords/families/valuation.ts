/**
 * The words of the "valuation" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "valuation.figureNotWaitingSecondSigner": msg({ message: "This figure is not waiting for a second signer.", context: "server message: valuation" }),
  "valuation.noSuchFigure": msg({ message: "No such figure.", context: "server message: valuation" }),
  "valuation.sendRoleSEffortEstimate": msg({ message: "Send the role's effort estimate, so the figure is set beside a suggestion.", context: "server message: valuation" }),
  "valuation.sendWorkSEffortLines": msg({ message: "Send the work's effort lines to price.", context: "server message: valuation" }),
  "valuation.someoneSignedFigureMomentAgo": msg({ message: "Someone signed this figure a moment ago.", context: "server message: valuation" }),
  "valuation.tooManySuggestionsHourTry": msg({ message: "Too many suggestions in an hour. Try again shortly.", context: "server message: valuation" }),
  "valuation.tooManyTopUpsProposed": msg({ message: "Too many top-ups proposed in an hour. Try again shortly.", context: "server message: valuation" }),
};
