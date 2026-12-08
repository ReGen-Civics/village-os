/**
 * The words of the "feedback" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "feedback.answerEmptyWriteSayFew": msg({ message: "Your answer is empty. Write or say a few words, then send it.", context: "server message: feedback" }),
  "feedback.answeredLotHourWaitLittle": msg({ message: "You have answered a lot this hour. Wait a little, then answer again.", context: "server message: feedback" }),
  "feedback.builderSentNoBeforeAfter": msg({ message: "The builder has sent no before and after pictures for this report yet, so there is nothing to look at. Wait for them, then press again.", context: "server message: feedback" }),
  "feedback.fixDeskOffNothingWould": msg({ message: "The fix desk is off, so nothing would be built. Turn it on in the Greenhouse first.", context: "server message: feedback" }),
  "feedback.fixNotLiveYetHear": msg({ message: "The fix is not live yet. You will hear in your notifications when it is, and you can say then whether it worked.", context: "server message: feedback" }),
  "feedback.laneNotOneDeskKnows": msg({ message: "That lane is not one the desk knows. Choose green, yellow or red.", context: "server message: feedback" }),
  "feedback.lotPressesOneHourWait": msg({ message: "That is a lot of presses for one hour. Wait a little, then press it again.", context: "server message: feedback" }),
  "feedback.nobodySignedReportQuestionCannot": msg({ message: "Nobody signed this report, so a question cannot reach anyone. Accept or decline it as it stands.", context: "server message: feedback" }),
  "feedback.notPlaceReportMoveReload": msg({ message: "That is not a place a report can move to. Reload the board and try again.", context: "server message: feedback" }),
  "feedback.oneNeverBeenSortedOnly": msg({ message: "This one has never been sorted, so only a founder can send it to be built again. Ask a founder to press it.", context: "server message: feedback" }),
  "feedback.oneNotBeenSortedYet": msg({ message: "This one has not been sorted yet. It will be within a few minutes, and then you can change its lane, or a founder can set it now.", context: "server message: feedback" }),
  "feedback.onlyFounderMayMoveReport": msg({ message: "Only a founder may move a report out of the red lane. Ask a founder, or keep it red.", context: "server message: feedback" }),
  "feedback.onlyFoundersOwnReportAccepted": msg({ message: "Only a founder's own report is accepted this way.", context: "server message: feedback" }),
  "feedback.onlyPersonWhoSentReport": msg({ message: "Only the person who sent a report can read or answer it, from their own browser. Open the village yourself to see it.", context: "server message: feedback" }),
  "feedback.onlyPersonWhoSentReportReadAnswer": msg({ message: "Only the person who sent a report can read or answer it. Sign in as yourself to see it.", context: "server message: feedback" }),
  "feedback.onlyReportJudgeCalledGreen": msg({ message: "Only a report the judge called green is accepted this way.", context: "server message: feedback" }),
  "feedback.openedReportsManyTimesHour": msg({ message: "You have opened your reports many times this hour. Wait a little, then try again.", context: "server message: feedback" }),
  "feedback.personPressesDeskAgentS": msg({ message: "A person presses this at the desk. An agent's account cannot, so sign in as yourself.", context: "server message: feedback" }),
  "feedback.pictureNotHereAnyMore": msg({ message: "That picture is not here any more. Reload the board.", context: "server message: feedback" }),
  "feedback.pressLooksRightNotYet": msg({ message: "Press Looks right or Not yet to say what you saw.", context: "server message: feedback" }),
  "feedback.pressYesNotYetSay": msg({ message: "Press Yes or Not yet to say whether it is fixed.", context: "server message: feedback" }),
  "feedback.pressedPersonDeskOpenFire": msg({ message: "This is pressed by a person at the desk. Open the Fire in your own browser and press it there.", context: "server message: feedback" }),
  "feedback.redReportAcceptedOnlyFounder": msg({ message: "A red report is accepted only by a founder. Ask a founder to accept it.", context: "server message: feedback" }),
  "feedback.redReportAcceptedOnlyFounderSpbp": msg({ message: "A red report is accepted only by a founder.", context: "server message: feedback" }),
  "feedback.redReportSentBuiltOnly": msg({ message: "A red report is sent to be built only by a founder. Ask a founder to press it.", context: "server message: feedback" }),
  "feedback.reportAlreadyRepeatsOneCannot": msg({ message: "That report already repeats this one, so it cannot be linked the other way. Leave it as it is.", context: "server message: feedback" }),
  "feedback.reportCannotRepeatItselfChoose": msg({ message: "A report cannot repeat itself. Choose a different report to link it to.", context: "server message: feedback" }),
  "feedback.reportCountedFirstReportSame": msg({ message: "This report is counted with the first report of the same thing. Look at the pictures on that first report.", context: "server message: feedback" }),
  "feedback.reportLinkedWayCannotFollow": msg({ message: "That report is linked in a way this cannot follow. Link it to the first report instead.", context: "server message: feedback" }),
  "feedback.reportNoLongerWaitingSomebody": msg({ message: "This report is no longer waiting. Somebody has already moved it.", context: "server message: feedback" }),
  "feedback.reportNotAmongYoursOpen": msg({ message: "That report is not among yours. Open Your reports to see the ones you sent.", context: "server message: feedback" }),
  "feedback.reportNotBeingBuiltRight": msg({ message: "This report is not being built right now, so there is nothing to look at. Reload the board.", context: "server message: feedback" }),
  "feedback.reportNotComeBackDesk": msg({ message: "This report has not come back to the desk, so there is nothing to build again. Reload the board.", context: "server message: feedback" }),
  "feedback.reportNotHereAnyMore": msg({ message: "That report is not here any more. Reload the board.", context: "server message: feedback" }),
  "feedback.reportRepeatsAnotherOneAccept": msg({ message: "This report repeats another one. Accept the first report instead.", context: "server message: feedback" }),
  "feedback.reportRepeatsAnotherOneBuild": msg({ message: "This report repeats another one. Build the first report again instead.", context: "server message: feedback" }),
  "feedback.sayOneSentenceWhatNot": msg({ message: "Say in one sentence what is not right yet, so the builder knows what to change.", context: "server message: feedback" }),
  "feedback.sayWhatKindAddFew": msg({ message: "Say what kind it is, and add a few more words about what happened, then send it again.", context: "server message: feedback" }),
  "feedback.screenshotCarriedHiddenDetailsCould": msg({ message: "That screenshot carried hidden details we could not remove, such as where it was taken, so it was not kept. Try another picture.", context: "server message: feedback" }),
  "feedback.screenshotCouldNotReadTry": msg({ message: "That screenshot could not be read. Try a PNG, JPEG or WebP.", context: "server message: feedback" }),
  "feedback.screenshotNotPictureTryPng": msg({ message: "That screenshot is not a picture. Try a PNG, JPEG or WebP.", context: "server message: feedback" }),
  "feedback.sentLotAnswersHourWait": msg({ message: "You have sent a lot of answers this hour. Wait a little, then send it again.", context: "server message: feedback" }),
  "feedback.sentenceDidNotArriveWords": msg({ message: "Your sentence did not arrive as words. Write or say it again, then press Not yet.", context: "server message: feedback" }),
  "feedback.sentenceNamesMemberVillageBuilder": msg({ message: "Your sentence names a member of the village. The builder reads it, and so does anyone reading the public issue on GitHub. Say what is wrong on the page without anyone's name, then press Not yet again.", context: "server message: feedback" }),
  "feedback.sentenceReporterDidNotArrive": msg({ message: "The sentence to the reporter did not arrive as words. Write it again, then decline.", context: "server message: feedback" }),
  "feedback.sentenceReporterGoesDeclineChoose": msg({ message: "A sentence to the reporter goes with a decline. Choose Decline, or send it without the sentence.", context: "server message: feedback" }),
  "feedback.signYourselfAskQuestion": msg({ message: "Sign in as yourself to ask a question.", context: "server message: feedback" }),
  "feedback.signYourselfSayWhatSaw": msg({ message: "Sign in as yourself to say what you saw, so the builder knows a person looked.", context: "server message: feedback" }),
  "feedback.thankAllTheseManyOne": msg({ message: "Thank you for all of these. That is as many as one place can send in an hour, so try this one again in an hour.", context: "server message: feedback" }),
  "feedback.thereNoReportIdReload": msg({ message: "There is no report with that id. Reload the board and choose the report again.", context: "server message: feedback" }),
  "feedback.thereNoWarningReportAny": msg({ message: "There is no warning on this report any more. Reload the board.", context: "server message: feedback" }),
  "feedback.todaysWorkOrdersUsedUp": msg({ message: "Today's work orders are used up. Try again later, or raise Work orders a day in the Greenhouse.", context: "server message: feedback" }),
  "feedback.workOrderDidNotArrive": msg({ message: "The work order did not arrive as words. Write it again, then save.", context: "server message: feedback" }),
  "feedback.writeQuestionFirst": msg({ message: "Write the question first.", context: "server message: feedback" }),
};
