/**
 * The words of the "wallet" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "wallet.lotSendingOneDayPick": msg({ message: "That is a lot of sending for one day. Pick it up tomorrow", context: "server message: wallet" }),
  "wallet.noMemberHereAddress": msg({ message: "No member here has that address", context: "server message: wallet" }),
  "wallet.ownAccountSendingYourselfMoves": msg({ message: "That is your own account. Sending to yourself moves nothing", context: "server message: wallet" }),
  "wallet.standingExampleNotMemberCredits": msg({ message: "That is a standing example, not a member. Credits go to real people", context: "server message: wallet" }),
  "wallet.tenChallengesHourPlenty": msg({ message: "Ten challenges an hour is plenty", context: "server message: wallet" }),
  "wallet.tokenMovesToHypha": msg({ message: "Nobody claims that token. Move it to Hypha on your Wallet page, under Move tokens to Hypha and back.", context: "server message: wallet" }),
  "wallet.tokenStaysVillageThereNothing": msg({ message: "That token stays in the village. There is nothing to claim on Hypha.", context: "server message: wallet" }),
  "wallet.walletAlreadyBoundAnotherMember": msg({ message: "That wallet is already bound to another member", context: "server message: wallet" }),
  "wallet.who": msg({ message: "Who is it for?", context: "server message: wallet" }),
};
