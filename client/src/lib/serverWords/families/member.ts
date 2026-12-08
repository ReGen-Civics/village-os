/**
 * The words of the "member" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "member.accountCannotHoldAddresses": msg({ message: "This account cannot hold addresses.", context: "server message: member emails" }),
  "member.accountNoLongerHoldAssistant": msg({ message: "This account can no longer hold an assistant key", context: "server message: member secrets" }),
  "member.addConfirmAnotherAddressFirst": msg({ message: "Add and confirm another address first.", context: "server message: member emails" }),
  "member.addressAlreadyItsOwnAccount": msg({ message: "That address already has its own account here. Sign in with it to use that account. Two accounts are never joined from this page, so if both are yours, ask a steward.", context: "server message: member emails" }),
  "member.addressNotAttachedAccount": msg({ message: "That address is not attached to your account.", context: "server message: member emails" }),
  "member.askAlreadyClosed": msg({ message: "This ask is already closed.", context: "server message: member asks" }),
  "member.askingOpensOnceVillageLet": msg({ message: "Asking opens once the village has let you in.", context: "server message: member asks" }),
  "member.baseUrlMustNotCarry": msg({ message: "The base URL must not carry credentials", context: "server message: member secrets" }),
  "member.baseUrlMustStartHttps": msg({ message: "The base URL must start with https://", context: "server message: member secrets" }),
  "member.baseUrlNotReachableHere": msg({ message: "That base URL is not reachable from here. It must be a public https host", context: "server message: member secrets" }),
  "member.baseUrlNotValidUrl": msg({ message: "The base URL is not a valid URL", context: "server message: member secrets" }),
  "member.chooseMainOtherBoth": msg({ message: "Choose main, other or both.", context: "server message: member emails" }),
  "member.doesNotLookLikeApi": msg({ message: "That does not look like an API key", context: "server message: member secrets" }),
  "member.handOnePersonOneRole": msg({ message: "Hand it to one person or one role.", context: "server message: member task bridge" }),
  "member.keyDidNotSave": msg({ message: "The key did not save", context: "server message: member secrets" }),
  "member.libraryReturnedNoTasksPerson": msg({ message: "The library returned no tasks for that person and phrase.", context: "server message: member tasks" }),
  "member.lotAsksOneHourTry": msg({ message: "That is a lot of asks in one hour. Try again a little later.", context: "server message: member asks" }),
  "member.mainAddressCannotRemovedMake": msg({ message: "Your main address cannot be removed. Make another address the main one first.", context: "server message: member emails" }),
  "member.memberNotLinkedSeraSera": msg({ message: "This member is not linked to Sera, so Sera holds no tasks under them that we know of.", context: "server message: member task bridge" }),
  "member.memberTTakeTasksYet": msg({ message: "That member can't take tasks yet.", context: "server message: member task bridge" }),
  "member.moreThanTasksSplit": msg({ message: "That is more than 2000 tasks. Split it.", context: "server message: member tasks" }),
  "member.noMemberId": msg({ message: "No member with that id.", context: "server message: member tasks" }),
  "member.noSuchAccount": msg({ message: "No such account.", context: "server message: member emails" }),
  "member.noTasksFoundWhatPasted": msg({ message: "No tasks found in what was pasted.", context: "server message: member tasks" }),
  "member.notConnected": msg({ message: "Not connected: {gap}", context: "server message: member task bridge" }),
  "member.notImportBatch": msg({ message: "That is not an import batch.", context: "server message: member tasks" }),
  "member.notTimeZoneNameUse": msg({ message: "That is not a time zone name. Use a place name such as America/Costa_Rica.", context: "server message: member time zone" }),
  "member.openaiCompatibleProviderNeedsBase": msg({ message: "An OpenAI-compatible provider needs a base URL", context: "server message: member secrets" }),
  "member.openaiCompatibleProviderNeedsModel": msg({ message: "An OpenAI-compatible provider needs a model name", context: "server message: member secrets" }),
  "member.organisationalMemoryOff": msg({ message: "Organisational Memory is off.", context: "server message: member task bridge" }),
  "member.pickReason": msg({ message: "Pick a reason.", context: "server message: member task bridge" }),
  "member.runDryRunAgainFirst": msg({ message: "Run the dry run again first; the confirmation has expired or does not match.", context: "server message: member task bridge" }),
  "member.sayWhichTimeZoneSuch": msg({ message: "Say which time zone, such as Europe/Lisbon, or null to clear it.", context: "server message: member time zone" }),
  "member.seraDidNotOpenSession": msg({ message: "Sera did not open a session. Try again in a few minutes.", context: "server message: member task bridge" }),
  "member.seraDoesNotOfferIts": msg({ message: "Sera does not offer its task list (list_voice_tasks) yet.", context: "server message: member task bridge" }),
  "member.sourceNotOneMemberSet": msg({ message: "That source is not one a member can set.", context: "server message: member tasks" }),
  "member.thereNoAskHere": msg({ message: "There is no ask here for you.", context: "server message: member asks" }),
  "member.thereNoCurrentMemberName": msg({ message: "There is no current member by that name to ask.", context: "server message: member asks" }),
  "member.tooManyAttemptsTryAgain": msg({ message: "Too many attempts. Try again in an hour.", context: "server message: member emails" }),
  "member.tooManyChangesOnceTry": msg({ message: "Too many changes at once. Try again in a while.", context: "server message: member commitment" }),
  "member.tooManyCodesAskedTry": msg({ message: "Too many codes asked for. Try again in an hour.", context: "server message: member emails" }),
  "member.unknownProvider": msg({ message: "Unknown provider", context: "server message: member secrets" }),
  "member.whichMember": msg({ message: "Which member?", context: "server message: member tasks" }),
  "member.whichPersonLibraryPasteTheir": msg({ message: "Which person in the library? Paste their owner id.", context: "server message: member tasks" }),
};
