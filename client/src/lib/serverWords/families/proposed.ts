/**
 * The words of the "proposed" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "proposed.circleKeepsNoMeetingRhythm": msg({ message: "That circle keeps no meeting rhythm with that key. Read its rhythms with GET /api/sessions.", context: "server message: proposed changes" }),
  "proposed.circleNotOneVillageS": msg({ message: "That circle is not one of the village's live circles.", context: "server message: proposed changes" }),
  "proposed.faqNotThereAnyMore": msg({ message: "That FAQ is not there any more.", context: "server message: proposed changes" }),
  "proposed.notRouteProposalMayCall": msg({ message: "not a route a proposal may call", context: "server message: proposed changes" }),
  "proposed.oneNotWaitingAnyMore": msg({ message: "That one is not waiting any more.", context: "server message: proposed changes" }),
  "proposed.roleNotHereAnyMore": msg({ message: "That role is not here any more.", context: "server message: proposed changes" }),
  "proposed.seasonSGoalsLiveSeason": msg({ message: "This season's goals live on the season list. Save the season's dates in Admin, Season first.", context: "server message: proposed changes" }),
};
