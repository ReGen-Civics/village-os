/**
 * The words of the "need" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "need.depthOneDeprivedUnmetAlive": msg({ message: "A depth is one of Deprived, Unmet, Alive, Satisfied or Thriving.", context: "server message: needs" }),
  "need.linkOntoQuestRoleSink": msg({ message: "A link is onto a quest, a role, a sink, a stay, an event or a place.", context: "server message: needs" }),
  "need.moreThanNeedsOneSave": msg({ message: "That is more than {MAX_SCOPE_ENTRIES} needs in one save.", context: "server message: needs" }),
  "need.nameNeedRetire": msg({ message: "Name the need to retire.", context: "server message: needs" }),
  "need.nameNeedTakingBack": msg({ message: "Name the need you are taking back.", context: "server message: needs" }),
  "need.noAnswerNeedMoon": msg({ message: "You have no answer on that need this moon.", context: "server message: needs" }),
  "need.noLinkId": msg({ message: "No link with that id.", context: "server message: needs" }),
  "need.sendNeedsArray": msg({ message: "Send a `needs` array.", context: "server message: needs" }),
  "need.villageNotTakenNeed": msg({ message: "This village has not taken on that need.", context: "server message: needs" }),
  "need.weightPrimaryPartial": msg({ message: "A weight is primary or partial.", context: "server message: needs" }),
};
