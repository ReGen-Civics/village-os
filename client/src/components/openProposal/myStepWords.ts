// A value import of the runtime, used below: the build compiles the English of a file that imports it and fails on a file
// that only uses `msg` (client/src/i18n/precompileEnglish.ts).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { MyAct } from "@shared/myNextStep";

/**
 * THE ACTS WAITING ON YOU, IN WORDS (shared/myNextStep.ts): one line each, said the same on the application's page, at
 * the top of a board card and on "My next steps". Keyed by the act, so a new act cannot reach a page with no words.
 */
const WORDS: Record<MyAct, MessageDescriptor> = {
  review: msg({ message: "Read the application, then invite them to the conversations or send the not-invited letter", context: "your next step on an application: our review" }),
  first_reply: msg({ message: "Send the first reply", context: "your next step on an application" }),
  score: msg({ message: "Write up your conversation: notes and scorecard", context: "your next step on an application: the reader held a conversation and writes it up" }),
  shortlist: msg({ message: "Shortlist them, or say they are not shortlisted", context: "your next step on an application" }),
  ask_references: msg({ message: "Ask for references. This sends their next email, with the booking link for the next conversation", context: "your next step on an application" }),
  follow_up: msg({ message: "Follow up the reference you took on, and write your notes", context: "your next step on an application" }),
  add_final: msg({ message: "Move them to the final conversation", context: "your next step on an application" }),
  send_to_circle: msg({ message: "Send the proposal on to the anchor circle", context: "your next step on an application" }),
  decide: msg({ message: "Decide: accept or decline the proposal", context: "your next step on an application" }),
};

/** One act in words; the scorecard names the conversation's role when it is known, and our review says when a yes goes to the circle. */
export function myStepWords(act: MyAct, scoreRole: string | null = null, toCircle = false): string {
  if (act === "review" && toCircle) return i18n._(msg({ message: "Read the application, then send it to the circle or send the not-invited letter", context: "your next step on an application: our review, for a role that names no conversations" }));
  if (act === "score" && scoreRole) return i18n._(msg({ message: `Write up your conversation (${scoreRole}): notes and scorecard`, context: "your next step on an application: the reader held a conversation with this role and writes it up" }));
  return i18n._(WORDS[act]);
}

/** "Your next step" or "Your next steps", over the list. */
export const myStepsHeading = (n: number): string =>
  n === 1 ? i18n._(msg({ message: "Your next step", context: "above the one act waiting on you on an application" })) : i18n._(msg({ message: "Your next steps", context: "above the acts waiting on you on an application" }));
