/**
 * The words of the "session" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "session.cardNotSession": msg({ message: "That card is not in this session.", context: "server message: session card" }),
  "session.circleNotOneVillagesCircles": msg({ message: "That circle is not one of this village's circles.", context: "server message: session rhythm" }),
  "session.entryNotHereAnyMore": msg({ message: "That entry is not here any more.", context: "server message: session templates" }),
  "session.itemIsntHere": msg({ message: "That item isn't here.", context: "server message: session library" }),
  "session.keepingBoardPeopleWhoMay": msg({ message: "Keeping the board is for people who may run sessions.", context: "server message: session templates" }),
  "session.keepingMeetingTemplatesPeopleWho": msg({ message: "Keeping the meeting templates is for people who may run sessions.", context: "server message: session templates" }),
  "session.lotCardsOneHourSit": msg({ message: "That is a lot of cards for one hour. Sit with the last one a while.", context: "server message: session card" }),
  "session.lotChangesOnceTryAgain": msg({ message: "That is a lot of changes at once. Try again in a little while.", context: "server message: session templates" }),
  "session.lotOnceTryAgainLittle": msg({ message: "That was a lot at once. Try again in a little while.", context: "server message: session advice" }),
  "session.lotOnceTryAgainTomorrow": msg({ message: "That was a lot at once. Try again tomorrow.", context: "server message: session rhythm" }),
  "session.lotSharingOneHourTry": msg({ message: "That is a lot of sharing for one hour. Try again a little later.", context: "server message: session card" }),
  "session.meetingTemplatesVillagesMembers": msg({ message: "Meeting templates are for the village's members.", context: "server message: session templates" }),
  "session.onlyPersonFacilitatingDo": msg({ message: "Only the person facilitating can do that.", context: "server message: session tasks" }),
  "session.priorityNotBoard": msg({ message: "That priority is not on the board.", context: "server message: session templates" }),
  "session.priorityNotHereAnyMore": msg({ message: "That priority is not here any more.", context: "server message: session templates" }),
  "session.sessionNotHere": msg({ message: "That session is not here.", context: "server message: session card" }),
  "session.sessionStillOpenTaskEmails": msg({ message: "The session is still open. Task emails go out when it closes.", context: "server message: session tasks" }),
  "session.shareNotHereAnyMore": msg({ message: "That share is not here any more.", context: "server message: session templates" }),
  "session.taskEmailsWentOutFew": msg({ message: "The task emails went out a few times this hour already. Try again later.", context: "server message: session tasks" }),
  "session.taskIsntHere": msg({ message: "That task isn't here.", context: "server message: session tasks" }),
  "session.templateNotHereAnyMore": msg({ message: "That template is not here any more.", context: "server message: session templates" }),
  "session.tensionNotHereAnyMore": msg({ message: "That tension is not here any more.", context: "server message: session templates" }),
  "session.thatsLotAnswersHourTry": msg({ message: "That's a lot of answers in an hour. Try again soon.", context: "server message: session tasks" }),
  "session.thereNoTopPriorityMark": msg({ message: "There is no top priority to mark yet.", context: "server message: session templates" }),
};
