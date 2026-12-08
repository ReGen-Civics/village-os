/**
 * The words of the "stay" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "stay.amountsMustPositive": msg({ message: "Amounts must be positive", context: "server message: stays" }),
  "stay.audienceGuestMember": msg({ message: "Audience is guest or member", context: "server message: stays" }),
  "stay.cardPaymentsNotSetUp": msg({ message: "Card payments are not set up yet. Ask about the manual payment path", context: "server message: stays" }),
  "stay.creditsMustNonZeroInteger": msg({ message: "Credits must be a non-zero integer (negative removes)", context: "server message: stays" }),
  "stay.dayPlentyStewardsReply": msg({ message: "{requestCap} {requests} in a day is plenty. The stewards will reply", context: "server message: stays" }),
  "stay.howManyCredits": msg({ message: "How many credits?", context: "server message: stays" }),
  "stay.howManyNights": msg({ message: "How many nights?", context: "server message: stays" }),
  "stay.noOpenSuspensionId": msg({ message: "No open suspension with that id", context: "server message: stays" }),
  "stay.pickAccommodation": msg({ message: "Pick an accommodation", context: "server message: stays" }),
  "stay.postRateRoomBeforeActivating": msg({ message: "Post a {name} rate for this room before activating", context: "server message: stays" }),
  "stay.roomNoPostedCreditRate": msg({ message: "That room has no posted credit rate yet", context: "server message: stays" }),
  "stay.roomNoPostedUsdPrice": msg({ message: "That room has no posted USD price. Use the manual payment path", context: "server message: stays" }),
  "stay.stayRequestsOpenMembersRight": msg({ message: "Stay requests are open to members right now. Write to the village instead", context: "server message: stays" }),
};
