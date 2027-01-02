/**
 * The words of the "game" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "game.draftNeedsSomeoneElseS": msg({ message: "A draft needs someone ELSE's standing behind it", context: "server message: game" }),
  "game.onlyProposerAdminWithdrawProposal": msg({ message: "Only the proposer or an admin can withdraw a proposal", context: "server message: game" }),
  "game.hyphaNumberTaken": msg({ message: "That proposal on Hypha is already tied to another change here. Look for the one that carries yours", context: "server message: game" }),
  "game.onlyProposerLinksTheirProposal": msg({ message: "Only the proposer links their proposal", context: "server message: game" }),
  "game.onlyProposerReportsTheirProposal": msg({ message: "Only the proposer reports their proposal's outcome", context: "server message: game" }),
  "game.onlyProposerTakesTheirProposal": msg({ message: "Only the proposer takes their proposal to the vote", context: "server message: game" }),
  "game.pasteHyphaProposalLinkId": msg({ message: "Paste the Hypha proposal link (or id) so the pass can be verified", context: "server message: game" }),
  "game.pasteHyphaProposalSUrl": msg({ message: "No proposal number found in that. Hypha's page address does not carry it: paste the number, or ask a steward to find it under Decisions on the Hypha page of Admin", context: "server message: game" }),
  "game.sponsoringDraftTakesFullProposer": msg({ message: "Sponsoring a draft takes full proposer standing", context: "server message: game" }),
};
