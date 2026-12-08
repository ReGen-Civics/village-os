/**
 * The words of the "library" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "library.appraisalCreditsRequired": msg({ message: "An appraisal in credits is required", context: "server message: library" }),
  "library.awardWouldExceedPerMember": msg({ message: "This award would exceed the per-member intake cap for this lunation: {already} of {cap} already granted (library.intake_member_cycle_cap)", context: "server message: library" }),
  "library.awardWouldExceedPerMemberIntakeCap": msg({ message: "This award would exceed the per-member intake cap for this lunation ({already} of {cap})", context: "server message: library" }),
  "library.borrowingOpensStage": msg({ message: "Borrowing \"{name}\" opens at the {minStage} stage", context: "server message: library" }),
  "library.creditsMustNonZeroInteger": msg({ message: "Credits must be a non-zero integer (negative burns)", context: "server message: library" }),
  "library.dualSignOffMeansSecond": msg({ message: "Dual sign-off means a SECOND steward. You recorded this intake", context: "server message: library" }),
  "library.labelRequired": msg({ message: "A label is required", context: "server message: library" }),
  "library.nameItem": msg({ message: "Name the item", context: "server message: library" }),
  "library.needLibraryCreditSSet": msg({ message: "You need {escrow} library credit(s) set aside to borrow this. Earn them by contributing items or work", context: "server message: library" }),
  "library.noSuchItem": msg({ message: "No such item", context: "server message: library" }),
  "library.noSuchLoan": msg({ message: "No such loan", context: "server message: library" }),
  "library.outcomeClosedExpiredCancelledDisputed": msg({ message: "Outcome is closed, expired, cancelled or disputed", context: "server message: library" }),
  "library.reservedRole": msg({ message: "\"{name}\" is reserved for a role ({requiresRole})", context: "server message: library" }),
  "library.someoneJustBorrowedNoLonger": msg({ message: "Someone just borrowed \"{name}\". It is no longer on the shelf", context: "server message: library" }),
  "library.statusEditsHereAvailableWritten": msg({ message: "Status edits here are 'available' or 'written_off'. Loans drive the rest", context: "server message: library" }),
  "library.whoDonatedPickMember": msg({ message: "Who donated it? Pick the member", context: "server message: library" }),
};
