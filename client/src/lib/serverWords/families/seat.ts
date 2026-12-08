/**
 * The words of the "seat" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "seat.amendmentNamesSameRolesTerms": msg({ message: "An amendment names the same roles as the terms it replaces. Apply for other roles in an application of their own.", context: "server message: role applications" }),
  "seat.anotherApplicationTheseRolesWritten": msg({ message: "Another application for these roles was written at the same moment. Read your applications, then try again.", context: "server message: role applications" }),
  "seat.applicationMovedMomentAgoRead": msg({ message: "This application moved a moment ago. Read it again.", context: "server message: role applications" }),
  "seat.applicationNotWaitingRoleHolder": msg({ message: "This application is {STATUS_WORDS}, so it is not waiting for a role holder.", context: "server message: seat applications" }),
  "seat.applicationThereNothingWithdraw": msg({ message: "This application is {STATUS_WORDS}, so there is nothing to withdraw.", context: "server message: seat applications" }),
  "seat.firstDayNotDateCalendar": msg({ message: "That first day is not a date the calendar has.", context: "server message: role applications" }),
  "seat.notMemberId": msg({ message: "That is not a member id.", context: "server message: role applications" }),
  "seat.notRoleVillageFillsRight": msg({ message: "{name} is not a role the village fills right now.", context: "server message: role applications" }),
  "seat.onePlatformSExampleRoles": msg({ message: "{name} is one of the platform's example roles. Apply for one of this village's own.", context: "server message: role applications" }),
  "seat.onlyMemberWhoAppliedWithdraw": msg({ message: "Only the member who applied can withdraw an application.", context: "server message: role applications" }),
  "seat.onlyMemberWhoHoldsThese": msg({ message: "Only the member who holds these terms can propose to amend them.", context: "server message: role applications" }),
  "seat.onlyTermsForceAmendedThese": msg({ message: "Only terms in force can be amended. These are not in force now.", context: "server message: role applications" }),
  "seat.roleIdAlreadyExistsSave": msg({ message: "A role by that id already exists. Save the draft again to give the new role an id of its own.", context: "server message: role applications" }),
  "seat.seasonAlreadyEnded": msg({ message: "That season has already ended.", context: "server message: role applications" }),
  "seat.sendRoleidsListPowerGroup": msg({ message: "Send roleIds: the list of Power group ids this role carries", context: "server message: role power groups" }),
  "seat.somebodyElseDecidedApplicationMoment": msg({ message: "Somebody else decided this application a moment ago.", context: "server message: role applications" }),
  "seat.thereNoApplicationIdAmend": msg({ message: "There is no application by that id to amend.", context: "server message: role applications" }),
  "seat.thereNoPowerGroupCalled": msg({ message: "There is no Power group called {id}", context: "server message: role power groups" }),
  "seat.untilVillageStartsItsGame": msg({ message: "Until the village starts its Game, only a founder decides which roles can open the admin panel", context: "server message: role power groups" }),
  "seat.villageCarriedApplicationNoLonger": msg({ message: "The village carried this application, so it can no longer be withdrawn. It lands when its window ends.", context: "server message: role applications" }),
};
