/**
 * The words of the "live" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "live.checksNotOpenVillage": msg({ message: "Checks are not open in this village.", context: "server message: live sessions" }),
  "live.entryNotSession": msg({ message: "That entry is not in this session.", context: "server message: live sessions" }),
  "live.itemNotAgenda": msg({ message: "That item is not on this agenda.", context: "server message: live sessions" }),
  "live.liveSessionsVillagesMembersSign": msg({ message: "Live sessions are for the village's members. Sign the commitment to join one.", context: "server message: live sessions" }),
  "live.notSomethingFilledDuringSession": msg({ message: "That is not something filled in during this session.", context: "server message: live sessions" }),
  "live.recordKeptPeopleWhoSession": msg({ message: "This record is kept for the people who were in the session and the village's admins.", context: "server message: live sessions" }),
  "live.roomDoesNotKnowMove": msg({ message: "The room does not know that move.", context: "server message: live sessions" }),
  "live.sessionClosedItsRecordStays": msg({ message: "This session is closed, and its record stays as it was.", context: "server message: live sessions" }),
};
