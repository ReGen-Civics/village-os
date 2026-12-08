/**
 * The words of the "circle" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "circle.aliasAlreadyResolvesAnotherCircle": msg({ message: "Alias \"{alias}\" already resolves to another circle", context: "server message: circles" }),
  "circle.amountminorPositiveWholeNumberMinor": msg({ message: "amountMinor is a positive whole number of minor units", context: "server message: circle treasury" }),
  "circle.bonusPositiveNumberMinorUnits": msg({ message: "A bonus is a positive number of minor units", context: "server message: circle bonus" }),
  "circle.circleidNamesCircleAnswersAbout": msg({ message: "circleId names the circle this answers about", context: "server message: circle bonus gate" }),
  "circle.electorateVillageCircle": msg({ message: "electorate is village or circle", context: "server message: circle bonus gate" }),
  "circle.fundingPositiveNumberMinorUnits": msg({ message: "A funding is a positive number of minor units", context: "server message: circle treasury" }),
  "circle.gratitudeOnlyEverSentOne": msg({ message: "Gratitude is only ever sent from one member to another, so it cannot be minted, granted or paid here.", context: "server message: circle bonus" }), // village-ok: the sentence is the server's own, and names the platform's default recognition token as the server sends it
  "circle.holdsNothingThereNothingHand": msg({ message: "{circleName} holds nothing in {slug}, so there is nothing to hand back", context: "server message: circle treasury" }),
  "circle.issuedHyphaCannotMintedHere": msg({ message: "{tokenSlug} is issued on Hypha and cannot be minted here", context: "server message: circle treasury" }),
  "circle.mustIsoInstant": msg({ message: "at must be an ISO instant", context: "server message: circle bonus gate" }),
  "circle.nothingQueuedBudget": msg({ message: "Nothing is queued on this budget", context: "server message: circle treasury" }),
  "circle.periodidNamesPeriodAnswersAbout": msg({ message: "periodId names the period this answers about", context: "server message: circle bonus gate" }),
  "circle.reasonRequiredMintingIntoTreasury": msg({ message: "A reason is required. Minting into a treasury has to explain itself", context: "server message: circle treasury" }),
  "circle.returnPositiveNumberMinorUnits": msg({ message: "A return is a positive number of minor units", context: "server message: circle treasury" }),
  "circle.roleSStillOrbitCircle": msg({ message: "{stillHere} role(s) still orbit this circle, reassign them first", context: "server message: circles" }),
  "circle.signReadHowCircleS": msg({ message: "Sign in to read how a circle's period stands", context: "server message: circle bonus gate" }),
  "circle.signReadWhatCircleHolds": msg({ message: "Sign in to read what a circle holds", context: "server message: circle treasury" }),
  "circle.signReadWhatCircleLeft": msg({ message: "Sign in to read what a circle has left", context: "server message: circle burn" }),
  "circle.spendNamesWhoPaid": msg({ message: "A spend names who is paid", context: "server message: circle treasury" }),
  "circle.spendPositiveNumberMinorUnits": msg({ message: "A spend is a positive number of minor units", context: "server message: circle treasury" }),
  "circle.villageNowhereWriteDownWhat": msg({ message: "This village has nowhere to write down what a circle takes on for a period. Until it does, a completion vote would be asking members to agree with a memory, so this reading refuses to answer instead of guessing.", context: "server message: circle treasury" }),
};
