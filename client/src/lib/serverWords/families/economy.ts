/**
 * The words of the "economy" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "economy.aboveRuleSCeiling": msg({ message: "{amount} is above this rule's ceiling of {ceiling}", context: "server message: economy" }),
  "economy.amountGreaterThanZeroNull": msg({ message: "an amount is greater than zero, or null to read it from the source", context: "server message: economy" }),
  "economy.amountMustGreaterThanZero": msg({ message: "amount must be greater than zero", context: "server message: economy" }),
  "economy.ceilingZeroMoreZeroMeans": msg({ message: "a ceiling is zero or more, and zero means zero", context: "server message: economy" }),
  "economy.claimCannotGoBackRequested": msg({ message: "a claim cannot go back to requested", context: "server message: economy" }),
  "economy.claimConfirmedCannotCanceledRefunded": msg({ message: "this claim is confirmed and cannot be canceled or refunded", context: "server message: economy" }),
  "economy.confirmationNeedsNamedSteward": msg({ message: "a confirmation needs a named steward", context: "server message: economy" }),
  "economy.giveWholePositiveHearts": msg({ message: "Give {recognitionName} in whole positive hearts", context: "server message: economy" }),
  "economy.governedHyphaOnlyMirroredHere": msg({ message: "{tokenSlug} is governed on Hypha and is only mirrored here", context: "server message: economy" }),
  "economy.itselfClawbackSourceMayNot": msg({ message: "{idempotency_key} is itself a clawback (source \"{source}\") and may not be reversed", context: "server message: economy" }),
  "economy.memberLeftVillage": msg({ message: "That member has left the village.", context: "server message: economy" }),
  "economy.noSuchRule": msg({ message: "no such rule", context: "server message: economy" }),
  "economy.occurrenceKeyRequired": msg({ message: "an occurrence key is required", context: "server message: economy" }),
  "economy.pairNeedsTwoDistinctKeys": msg({ message: "a pair needs two distinct keys, and these are the same one", context: "server message: economy" }),
  "economy.reversalCannotItselfReversed": msg({ message: "a reversal cannot itself be reversed", context: "server message: economy" }),
  "economy.someoneElseChecksAskSteward": msg({ message: "Someone else checks you in. Ask a steward.", context: "server message: economy" }),
  "economy.someoneElseWitnessesWorkAsk": msg({ message: "Someone else witnesses your work. Ask another steward.", context: "server message: economy" }),
  "economy.stillGiveMoon": msg({ message: "You can still give {remaining} this moon", context: "server message: economy" }),
  "economy.thanksAlreadySent": msg({ message: "That thanks is already sent", context: "server message: economy" }),
  "economy.thereNoPostingKeyedReverse": msg({ message: "there is no posting keyed {value} to reverse", context: "server message: economy" }),
  "economy.thereNoSuchPostingReverse": msg({ message: "there is no such posting to reverse", context: "server message: economy" }),
  "economy.villageDecidesWhatMintsPut": msg({ message: "This village decides what it mints. Put the change up on the Game Mechanics page and the village votes on it.", context: "server message: economy" }),
};
