/**
 * The words of the "role" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "role.alreadyHoldsPlace": msg({ message: "{firstName} already holds {name}, until {endsOn}. Nothing has changed.", context: "server message: role" }),
  "role.alreadyHoldsPlacePickEnd": msg({ message: "{firstName} already holds {name}, until {endsOn}. Nothing has changed. To change that, pick another end date.", context: "server message: role" }),
  "role.alreadyHoldsPlaceWithNoEnd": msg({ message: "{firstName} already holds {name}, with no end date. Nothing has changed.", context: "server message: role" }),
  "role.alreadyHoldsThroughRole": msg({ message: "{firstName} already holds {name} through their role on the org chart. Nothing has changed.", context: "server message: role" }),
  "role.answeredAlready": msg({ message: "You have answered this already.", context: "server message: role proposals" }),
  "role.askAboutWordsStepSeason": msg({ message: "Ask about the words step or the season step.", context: "server message: role guide" }),
  "role.bringFilePasteWordsShare": msg({ message: "Bring in a file, paste the words, or share a Google Doc link.", context: "server message: role card import" }),
  "role.changeDidNotTouchRole": msg({ message: "That change did not touch this role.", context: "server message: role edit" }),
  "role.chooseComeOffWaitlistStay": msg({ message: "Choose to come off the waitlist or to stay on it.", context: "server message: role waitlist letters" }),
  "role.chooseFileBring": msg({ message: "Choose the file to bring in.", context: "server message: role card import" }),
  "role.circlesBusinessDaysPassedAnswers": msg({ message: "The circle's 2 business days have passed, so answers are closed.", context: "server message: role proposals" }),
  "role.couldNotCheckWhatGroup": msg({ message: "Could not check what this group holds for the village. Nothing has changed. Try again in a moment.", context: "server message: role" }),
  "role.couldNotReadMeasures": msg({ message: "Could not read the measures.", context: "server message: role measures" }),
  "role.couldNotReadSeraS": msg({ message: "Could not read Sera's version.", context: "server message: role edit" }),
  "role.guideTAnswerRightNow": msg({ message: "The guide can't answer right now. Everything here works without it.", context: "server message: role discover" }),
  "role.guideTAnswerRightNowWordsSafe": msg({ message: "The guide can't answer right now. Your words are safe, and you can carry on by hand.", context: "server message: role guide" }),
  "role.lotAnswersHourWaitLittle": msg({ message: "That is a lot of answers in an hour. Wait a little and try again.", context: "server message: role tensions" }),
  "role.lotOneHourTryAgain": msg({ message: "That is a lot for one hour. Try again a little later.", context: "server message: role task handoffs" }),
  "role.lotTensionsHourWaitLittle": msg({ message: "That is a lot of tensions in an hour. Wait a little and try again.", context: "server message: role tensions" }),
  "role.movingEndAdminAct": msg({ message: "{firstName} already holds {name}, until {endsOn}. Moving that day is an admin act. Nothing has changed.", context: "server message: role" }),
  "role.noDraftYoursLink": msg({ message: "No draft of yours by that link.", context: "server message: role guide" }),
  "role.noSuchTask": msg({ message: "No such task", context: "server message: role renewal" }),
  "role.notCapabilitiesPlatformKnowsAbout": msg({ message: "Not capabilities this platform knows about: {unknown}", context: "server message: role grants" }),
  "role.notOneRoleVillage": msg({ message: "{heading}: \"{title}\" is not one role in this village.", context: "server message: role edit" }),
  "role.notReachedStageRoleAsks": msg({ message: "{firstName} has not reached the {stageName} stage this role asks for.", context: "server message: role" }),
  "role.nothingFiledTakeBack": msg({ message: "Nothing filed to take back", context: "server message: role renewal" }),
  "role.onlyAdministratorsCircleLeadsSee": msg({ message: "Only administrators and circle leads can see this.", context: "server message: role measures" }),
  "role.onlyGrantingRoleHolderPower": msg({ message: "Only the granting role or the holder of the power to fill roles", context: "server message: role renewal" }),
  "role.onlyMembersRaiseTensionRole": msg({ message: "Only members can raise a tension with a role.", context: "server message: role tensions" }),
  "role.ownPlaceSomebodyElseSetsEnd": msg({ message: "This is your own place, so somebody else sets when it ends. Nothing has changed.", context: "server message: role" }),
  "role.pasteWordsFirst": msg({ message: "Paste the words first.", context: "server message: role card import" }),
  "role.pickMembersAnyone": msg({ message: "Pick members or anyone.", context: "server message: role proposals" }),
  "role.pickRoleList": msg({ message: "Pick a role from the list.", context: "server message: role task handoffs" }),
  "role.proposalBeenDecidedAnswersClosed": msg({ message: "This proposal has been decided, so answers are closed.", context: "server message: role proposals" }),
  "role.proposalBeenSubmittedItsWords": msg({ message: "This proposal has been submitted, so its words are settled.", context: "server message: role guide" }),
  "role.proposalDidNotAskCircles": msg({ message: "This proposal did not ask you. The circle's holders answer it.", context: "server message: role proposals" }),
  "role.proposalWithdrawnAnswersClosed": msg({ message: "This proposal was withdrawn, so answers are closed.", context: "server message: role proposals" }),
  "role.recordingDecisionNotAppointingYourself": msg({ message: "Recording a decision is not appointing yourself. Ask an admin, or another decider", context: "server message: role" }),
  "role.removingRoleHolderAdminAct": msg({ message: "Removing a role holder is an admin act", context: "server message: role" }),
  "role.roleCarriesAuthorityDoNot": msg({ message: "That role carries authority you do not hold yourself ({beyond}). An admin has to make this appointment.", context: "server message: role" }),
  "role.sLotAskingHourGuide": msg({ message: "That's a lot of asking in an hour. The guide rests for a little while, and the board works without it.", context: "server message: role discover" }),
  "role.sLotAskingHourGuideRestsLittle": msg({ message: "That's a lot of asking in an hour. The guide rests for a little while, and your draft works without it.", context: "server message: role guide" }),
  "role.sayHowManyMinutesLike": msg({ message: "{heading}: say how many minutes \"{title}\" is, like {title2} | 20 minutes.", context: "server message: role edit" }),
  "role.sign": msg({ message: "Sign in", context: "server message: role renewal" }),
  "role.signRaiseTensionRole": msg({ message: "Sign in to raise a tension with a role.", context: "server message: role tensions" }),
  "role.slowDownLittle": msg({ message: "Slow down a little.", context: "server message: role measures" }),
  "role.stateMustOpenDoneNot": msg({ message: "State must be open, done or not_needed", context: "server message: role renewal" }),
  "role.taskListOffStewardTurn": msg({ message: "Your task list is off. A steward can turn it on.", context: "server message: role task handoffs" }),
  "role.taskNotWaitingAnyMore": msg({ message: "That task is not waiting any more.", context: "server message: role task handoffs" }),
  "role.thereNoRoleName": msg({ message: "There is no role by that name.", context: "server message: the app" }),
  "role.thereNoTensionId": msg({ message: "There is no tension by that id.", context: "server message: role tensions" }),
  "role.theseWordsCouldNotWritten": msg({ message: "These words could not be written, so nothing was adopted: {missing}.", context: "server message: role proposals" }),
  "role.unknownCircle": msg({ message: "Unknown circle \"{circleId}\"", context: "server message: role" }),
  "role.useridActionAddRemoveRequired": msg({ message: "userId and action (add|remove) are required", context: "server message: role" }),
  "role.veAskedGuideLotToday": msg({ message: "You've asked the guide a lot today. It rests until tomorrow.", context: "server message: role discover" }),
  "role.veAskedGuideLotTodayRestsUntil": msg({ message: "You've asked the guide a lot today. It rests until tomorrow, and your draft works without it.", context: "server message: role guide" }),
  "role.writeLeastOneAnswerFirst": msg({ message: "Write at least one answer first, and have an open role on the board.", context: "server message: role discover" }),
};
