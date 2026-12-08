/**
 * The words of the "companion" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "companion.alreadyDecided": msg({ message: "That was already decided.", context: "server message: companions" }),
  "companion.alreadyFinishedWelcome": msg({ message: "You already finished your welcome.", context: "server message: companions" }),
  "companion.alreadyQuestIdeasWaitingReview": msg({ message: "You already have {OPEN_IDEAS_PER_MEMBER} quest ideas waiting for review. One needs a decision first.", context: "server message: companions" }),
  "companion.answerHoldsUpCharacters": msg({ message: "An answer holds up to {MAX_ANSWER} characters.", context: "server message: companions" }),
  "companion.bodyHoldsUpCharacters": msg({ message: "A body holds up to {MAX_BODY} characters.", context: "server message: companions" }),
  "companion.budgetSpendOutsideServiceNeeds": msg({ message: "A budget spend from the outside service needs a project-to-budget mapping this village does not have yet.", context: "server message: companion sera" }),
  "companion.chooseCharacterCompanion": msg({ message: "Choose a character for your companion.", context: "server message: companions" }),
  "companion.choosePetPaintedAnimalPlant": msg({ message: "Choose a pet, a painted animal or plant, or one of your own portraits.", context: "server message: companions" }),
  "companion.chooseQuestionsDay": msg({ message: "Choose from 0 to {MAX_QUESTIONS_PER_DAY} questions a day.", context: "server message: companions" }),
  "companion.companionActiveResting": msg({ message: "A companion is active or resting.", context: "server message: companions" }),
  "companion.draftAlreadyDecided": msg({ message: "That draft was already decided.", context: "server message: companions" }),
  "companion.draftConfirmedDeclinedOnlyQuestion": msg({ message: "A draft is confirmed or declined. Only a question takes an answer.", context: "server message: companions" }),
  "companion.draftNamesEditNameSomeone": msg({ message: "That draft names you. Edit it to name someone else.", context: "server message: companions" }),
  "companion.draftNamesNobody": msg({ message: "That draft names nobody.", context: "server message: companions" }),
  "companion.dueMustDate": msg({ message: "due_on must be a date.", context: "server message: companions" }),
  "companion.engineNotOneVillageKnows": msg({ message: "That engine is not one this village knows.", context: "server message: companions" }),
  "companion.fractionalAmountRefusedWhole": msg({ message: "A fractional amount is refused whole.", context: "server message: companion sera" }),
  "companion.gatheringNotCalendarMonthNothing": msg({ message: "That gathering is not on your calendar this month, so nothing was drafted.", context: "server message: companion maia" }),
  "companion.giveCompanionName": msg({ message: "Give your companion a name.", context: "server message: companions" }),
  "companion.guideDraftedKindVillageDoes": msg({ message: "The guide drafted a kind this village does not know.", context: "server message: companion maia" }),
  "companion.holdRoleYourselfWouldPay": msg({ message: "You hold that role yourself, so this would pay you.", context: "server message: companions" }),
  "companion.itemCouldNotStored": msg({ message: "That item could not be stored.", context: "server message: companions" }),
  "companion.itemMayNotCarryEmail": msg({ message: "An item may not carry an email address or a phone number.", context: "server message: companions" }),
  "companion.itemNeedsTitle": msg({ message: "An item needs a title.", context: "server message: companions" }),
  "companion.itemQuestionDraft": msg({ message: "An item is a question or a draft.", context: "server message: companions" }),
  "companion.itemTypeMustQuestionDraft": msg({ message: "item_type must be Question or Draft.", context: "server message: companion sera" }),
  "companion.kindNoDoor": msg({ message: "That kind has no door.", context: "server message: companions" }),
  "companion.leaveOutEmailAddressesPhone": msg({ message: "Leave out email addresses and phone numbers.", context: "server message: companions" }),
  "companion.lotChangesTryAgainLittle": msg({ message: "That is a lot of changes. Try again in a little while.", context: "server message: companions" }),
  "companion.lotChatOneHourPick": msg({ message: "That is a lot of chat for one hour. Pick it up in a little while.", context: "server message: companions" }),
  "companion.makePortraitPortraitStudioFirst": msg({ message: "Make that portrait in the portrait studio first, then choose it here.", context: "server message: companions" }),
  "companion.memberNoHandleSend": msg({ message: "That member has no handle to send to.", context: "server message: companions" }),
  "companion.messageHoldsUpCharacters": msg({ message: "A message holds up to {MAX_CHAT_MESSAGE} characters.", context: "server message: companions" }),
  "companion.moreThanOneHolderEdit": msg({ message: "{roleWithHolders} has more than one holder. Edit the draft to name one.", context: "server message: companions" }),
  "companion.moreThanOnePersonSpeaks": msg({ message: "More than one person speaks for this circle, so this cannot pick who pays you back. Ask one of them.", context: "server message: companions" }),
  "companion.nameHoldsUpCharacters": msg({ message: "A name holds up to {MAX_COMPANION_NAME} characters.", context: "server message: companions" }),
  "companion.nameMayNotCarryEmail": msg({ message: "A name may not carry an email address or a phone number.", context: "server message: companions" }),
  "companion.noHolderRightNowThere": msg({ message: "{name} has no holder right now, so there is nobody to send this to.", context: "server message: companions" }),
  "companion.noKeyAnswersHereYet": msg({ message: "No key answers here yet, so there is nothing to agree to.", context: "server message: companions" }),
  "companion.noKeyVillageYetCompanions": msg({ message: "{engine} has no key in this village yet, so companions cannot talk in their own words.", context: "server message: companions" }),
  "companion.noMemberHereHandleNothing": msg({ message: "No member here has that handle, so nothing was drafted.", context: "server message: companion maia" }),
  "companion.nobodySpeaksCircleYetThere": msg({ message: "Nobody speaks for this circle yet, so there is nobody to pay you back. Ask an admin.", context: "server message: companions" }),
  "companion.onlyDraftTakesYesQuestion": msg({ message: "Only a draft takes a yes. A question takes an answer.", context: "server message: companions" }),
  "companion.outsideEmailHoldsOneAddress": msg({ message: "to_outside on an email holds one address, the vendor's.", context: "server message: companion sera" }),
  "companion.outsideEmailPurchaseRecordNeither": msg({ message: "to_outside is for an email or a purchase, and this record is neither.", context: "server message: companion sera" }),
  "companion.personWhoSpeaksCircleNo": msg({ message: "The person who speaks for this circle has no companion to hand this to.", context: "server message: companions" }),
  "companion.personalCompanionSpeaksThroughGuide": msg({ message: "Your personal companion speaks through the guide you chose. Change who you talk to, and it follows.", context: "server message: companions" }),
  "companion.questionCarriesNoDraftKind": msg({ message: "A question carries no draft kind.", context: "server message: companions" }),
  "companion.recordCarryingEmailAddressPhone": msg({ message: "A record carrying an email address or a phone number is refused whole.", context: "server message: companion sera" }),
  "companion.recordNamesRoleVillageDoes": msg({ message: "The record names a role this village does not know.", context: "server message: companion sera" }),
  "companion.recordNeedsStableId": msg({ message: "A record needs a stable id.", context: "server message: companion sera" }),
  "companion.recordNoSourceRefusedWhole": msg({ message: "A record with no source is refused whole.", context: "server message: companion sera" }),
  "companion.roleNotVillageAnyMore": msg({ message: "That role is not in this village any more.", context: "server message: companions" }),
  "companion.roleNotVillageNothingDrafted": msg({ message: "That role is not in this village, so nothing was drafted.", context: "server message: companion maia" }),
  "companion.saySomethingFirst": msg({ message: "Say something first.", context: "server message: companions" }),
  "companion.sortorderWholeNumber": msg({ message: "sortOrder is a whole number from 0 to 1000.", context: "server message: companions" }),
  "companion.speakCircleYourselfSpendNever": msg({ message: "You speak for this circle yourself, and a spend never pays the person asking. Ask another steward to record it.", context: "server message: companions" }),
  "companion.tickBoxSayYesFirst": msg({ message: "Tick the box to say yes first.", context: "server message: companions" }),
  "companion.titleHoldsUpCharacters": msg({ message: "A title holds up to {MAX_TITLE} characters.", context: "server message: companions" }),
  "companion.unknownKindRefusedWhole": msg({ message: "An unknown kind is refused whole.", context: "server message: companion sera" }),
  "companion.villageDoesNotKnowDraft": msg({ message: "This village does not know the draft kind \"{slice}\".", context: "server message: companions" }),
  "companion.whoAnswersChangedSinceRead": msg({ message: "Who answers changed since you read that line. Read it again.", context: "server message: companions" }),
  "companion.writeAnswerFirst": msg({ message: "Write your answer first.", context: "server message: companions" }),
};
