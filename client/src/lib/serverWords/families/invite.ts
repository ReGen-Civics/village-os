/**
 * The words of the "invite" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "invite.invitationAlreadyBeenUsedWithdrawn": msg({ message: "That invitation has already been used or withdrawn, or somebody else made it.", context: "server message: invites" }),
  "invite.invitationLinkNotMadeVillage": msg({ message: "This invitation link was not made by this village. Check the link, or ask for a new one.", context: "server message: invite door" }),
  "invite.invitationWithdrawnAskPersonWho": msg({ message: "This invitation was withdrawn. Ask the person who sent it for a new one.", context: "server message: invite door" }),
  "invite.invitationsNobodyUsedYetWithdraw": msg({ message: "You have 20 invitations nobody has used yet. Withdraw one you no longer need, and then make another.", context: "server message: invites" }),
  "invite.invitingSomebodyOpensContributorOnce": msg({ message: "Inviting somebody opens at Contributor: once you are a member and the village has paid you for something you brought it. An invitation is your vouch for the person you send it to.", context: "server message: invites" }),
  "invite.joiningVillageInvitationAskMember": msg({ message: "Joining this village is by invitation. Ask a member for an invitation link, or send a request to join and someone will be in touch.", context: "server message: invite door" }),
};
