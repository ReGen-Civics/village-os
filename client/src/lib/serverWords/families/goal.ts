/**
 * The words of the "goal" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "goal.goalIdSuchGB": msg({ message: "from is a goal id, such as g1a2b3c4d5e6.", context: "server message: goal link remap" }),
  "goal.goalIdSuchGBCD": msg({ message: "to is a goal id, such as g1a2b3c4d5e6.", context: "server message: goal link remap" }),
  "goal.moveMostGoalsOnce": msg({ message: "Move at most {MAX_PAIRS} goals at once.", context: "server message: goal link remap" }),
  "goal.namedTwice": msg({ message: "{from} is named twice.", context: "server message: goal link remap" }),
  "goal.notGoalHoldsLinksCannot": msg({ message: "{to} is not a goal {name} holds, so links cannot move to it.", context: "server message: goal link remap" }),
  "goal.sameGoalThereNothingMove": msg({ message: "from and to are the same goal, so there is nothing to move.", context: "server message: goal link remap" }),
  "goal.stillGoalHoldsItsLinks": msg({ message: "{from} is still a goal {name} holds. Its links already point at a live goal.", context: "server message: goal link remap" }),
  "goal.thereNoSeasonId": msg({ message: "There is no season by that id.", context: "server message: goal link remap" }),
};
