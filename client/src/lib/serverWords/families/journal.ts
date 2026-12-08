/**
 * The words of the "journal" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "journal.answerThanksNotUsefulNone": msg({ message: "An answer is thanks, not useful, or none.", context: "server message: journal" }),
  "journal.askedGuideLotTodayRests": msg({ message: "You have asked the guide a lot today. It rests until tomorrow, and your journal works without it.", context: "server message: journal" }),
  "journal.askedLotDraftsTodayGuide": msg({ message: "You have asked for a lot of drafts today. The guide rests until tomorrow, and you can write the message yourself.", context: "server message: journal" }),
  "journal.feedbackGoesSomebodyElseYourself": msg({ message: "Feedback goes to somebody else. For yourself, write it in your journal.", context: "server message: journal" }),
  "journal.guideCouldNotShapeJust": msg({ message: "The guide could not shape that just now. You can write the message yourself.", context: "server message: journal" }),
  "journal.guideNeedsPauseKeepWriting": msg({ message: "The guide needs a pause. Keep writing, and ask again in a little while.", context: "server message: journal" }),
  "journal.hourRuns": msg({ message: "An hour runs from 0 to 23.", context: "server message: journal" }),
  "journal.lotDraftsOneHourTry": msg({ message: "That is a lot of drafts for one hour. Try again in a little while.", context: "server message: journal" }),
  "journal.noEntryId": msg({ message: "You have no entry with that id.", context: "server message: journal" }),
  "journal.practiceMorningEveningPulseDebrief": msg({ message: "A practice is morning, evening, pulse, debrief or free.", context: "server message: journal" }),
  "journal.receivedNoMessageId": msg({ message: "You have received no message with that id.", context: "server message: journal" }),
  "journal.theyNotSaidYesReceiving": msg({ message: "They have not said yes to receiving feedback.", context: "server message: journal" }),
  "journal.writeSomethingGuideFirst": msg({ message: "Write something to the guide first.", context: "server message: journal" }),
};
