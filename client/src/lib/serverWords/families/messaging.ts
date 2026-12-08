/**
 * The words of the "messaging" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "messaging.chooseLeastOneOtherPerson": msg({ message: "Choose at least one other person", context: "server message: messaging" }),
  "messaging.chooseSomeoneAdd": msg({ message: "Choose someone to add", context: "server message: messaging" }),
  "messaging.directConversationHoldsExactlyTwo": msg({ message: "A direct conversation holds exactly two people. Start a group instead", context: "server message: messaging" }),
  "messaging.directConversationNoOwner": msg({ message: "A direct conversation has no owner", context: "server message: messaging" }),
  "messaging.directConversationTitledWho": msg({ message: "A direct conversation is titled by who is in it", context: "server message: messaging" }),
  "messaging.everyoneWorkChatWhileThey": msg({ message: "Everyone on the work is in this chat while they are on it. Mute it to quiet it", context: "server message: messaging" }),
  "messaging.giveConversationName": msg({ message: "Give the conversation a name", context: "server message: messaging" }),
  "messaging.groupConversationHoldsUpPeople": msg({ message: "A group conversation holds up to {cap} people", context: "server message: messaging" }),
  "messaging.lotNewConversationsOnceGive": msg({ message: "That is a lot of new conversations at once. Give it a few minutes", context: "server message: messaging" }),
  "messaging.messageHoldsUpCharacters": msg({ message: "A message holds up to {MAX_BODY_CHARS} characters", context: "server message: messaging" }),
  "messaging.messagingOpensMemberStage": msg({ message: "Messaging opens at the member stage", context: "server message: messaging" }),
  "messaging.messagingSuspendedAccount": msg({ message: "Messaging is suspended for this account", context: "server message: messaging" }),
  "messaging.nameAnotherMemberConversation": msg({ message: "Name another member of this conversation", context: "server message: messaging" }),
  "messaging.nameSomeoneElseWrite": msg({ message: "Name someone else to write to", context: "server message: messaging" }),
  "messaging.neitherPersonRemoveOtherDirect": msg({ message: "Neither person can remove the other from a direct conversation", context: "server message: messaging" }),
  "messaging.noMemberId": msg({ message: "No member with that id", context: "server message: messaging" }),
  "messaging.noMessageId": msg({ message: "No message with that id", context: "server message: messaging" }),
  "messaging.noMessageYoursId": msg({ message: "No message of yours with that id", context: "server message: messaging" }),
  "messaging.oneThoseMembersDoesNot": msg({ message: "One of those members does not exist", context: "server message: messaging" }),
  "messaging.onlyConversationSOwnerAdd": msg({ message: "Only the conversation's owner can add people", context: "server message: messaging" }),
  "messaging.onlyConversationSOwnerHand": msg({ message: "Only the conversation's owner can hand it on", context: "server message: messaging" }),
  "messaging.onlyConversationSOwnerRemove": msg({ message: "Only the conversation's owner can remove people", context: "server message: messaging" }),
  "messaging.onlyConversationSOwnerRename": msg({ message: "Only the conversation's owner can rename it", context: "server message: messaging" }),
  "messaging.personNotConversation": msg({ message: "That person is not in this conversation", context: "server message: messaging" }),
  "messaging.sharedWorkChatTitledWork": msg({ message: "A shared work chat is titled by the work", context: "server message: messaging" }),
  "messaging.slowDownLittleTryAgain": msg({ message: "Slow down a little. Try again in a minute", context: "server message: messaging" }),
  "messaging.useLeaveTakeYourselfOut": msg({ message: "Use leave to take yourself out", context: "server message: messaging" }),
};
