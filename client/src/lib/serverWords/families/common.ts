/**
 * The words of the "common" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "common.accountCouldNotFound": msg({ message: "Your account could not be found.", context: "server message: several places" }),
  "common.askedRedeemManyTimesToday": msg({ message: "You have asked to redeem many times today. Try again tomorrow.", context: "server message: several places" }),
  "common.bodyRequired": msg({ message: "Body required", context: "server message: several places" }),
  "common.cannotRsvpYet": msg({ message: "You cannot RSVP yet", context: "server message: several places" }),
  "common.cardBeingReadVeryOften": msg({ message: "The card is being read very often. Try again in a little while.", context: "server message: several places" }),
  "common.cardPaymentsNotSetUp": msg({ message: "Card payments are not set up yet", context: "server message: several places" }),
  "common.coSignSecondPersonSigned": msg({ message: "A co-sign is a second person, signed in with their own login. An agent cannot give one.", context: "server message: several places" }),
  "common.consentingFinishedWorkStewards": msg({ message: "Consenting to finished work is for stewards", context: "server message: several places" }),
  "common.figureOutsideSuggestionSBand": msg({ message: "This figure is outside the suggestion's band, so give a reason for it.", context: "server message: several places" }),
  "common.fileCouldNotReadPicture": msg({ message: "That file could not be read as a picture.", context: "server message: several places" }),
  "common.fileKeptItsMetadataThrough": msg({ message: "That file kept its metadata through the re-encode, so it was not stored.", context: "server message: several places" }),
  "common.imagesMustComeThroughVillage": msg({ message: "Images must come through the village's own upload", context: "server message: several places" }),
  "common.keepUnderCharacters": msg({ message: "Keep it under {RECAP_ANSWER_MAX} characters.", context: "server message: several places" }),
  "common.missingFile": msg({ message: "Missing file", context: "server message: several places" }),
  "common.nameRequired": msg({ message: "A name is required", context: "server message: several places" }),
  "common.noOpenReportId": msg({ message: "No open report with that id", context: "server message: several places" }),
  "common.noSuchMember": msg({ message: "no such member", context: "server message: several places" }),
  "common.notFound": msg({ message: "Not found", context: "server message: several places" }),
  "common.nothingBatchWaitingDecision": msg({ message: "Nothing in that batch is waiting for a decision", context: "server message: several places" }),
  "common.redemptionJustBeenDecidedSomebody": msg({ message: "This redemption has just been decided by somebody else", context: "server message: several places" }),
  "common.rsvpsClosedVillage": msg({ message: "RSVPs are closed for this village", context: "server message: several places" }),
  "common.sayFigureSetting": msg({ message: "Say the figure you are setting.", context: "server message: several places" }),
  "common.slowDownMomentThenKeep": msg({ message: "Slow down a moment, then keep going.", context: "server message: several places" }),
  "common.statusMustResolvedDismissed": msg({ message: "status must be resolved or dismissed", context: "server message: several places" }),
  "common.thereNoRoleId": msg({ message: "There is no role by that id.", context: "server message: several places" }),
  "common.tooManyAttempts": msg({ message: "Too many attempts.", context: "server message: several places" }),
  "common.tooManyRequestsPleaseTry": msg({ message: "Too many requests. Please try again shortly.", context: "server message: several places" }),
  "common.tryAgainLittleWhile": msg({ message: "Try again in a little while.", context: "server message: several places" }),
  "common.unauthorized": msg({ message: "Unauthorized", context: "server message: several places" }),
  "common.unknownToken": msg({ message: "unknown token \"{tokenSlug}\"", context: "server message: several places" }),
};
