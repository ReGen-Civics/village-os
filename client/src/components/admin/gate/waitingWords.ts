// A value import of the runtime, used below: the build compiles the English of a file that imports it and fails on a file
// that only uses `msg` (client/src/i18n/precompileEnglish.ts).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { MyAct, WaitingAct } from "@shared/myNextStep";
import { myStepWords } from "@/components/openProposal/myStepWords";

/**
 * WHAT WAITS ON YOU NOW, IN WORDS, on the Gate's cards and "My next steps" (shared/myNextStep.ts `waitingOf`). An act the
 * application's page has a line for says that line here too (openProposal/myStepWords.ts), so the card and the page read
 * the same; these are the four it has none for. Keyed by the act, so a new one cannot reach a card with no words.
 */
type GateOnly = Exclude<WaitingAct, MyAct>;

const WORDS: Record<GateOnly, MessageDescriptor> = {
  write_times: msg({ message: "Send them times to talk. There is no link for them to book", context: "admin gate, what waits on you: nobody can book the conversation you hold, so you write with times" }),
  fill_role: msg({ message: "Nobody holds the role they talk with next. Seat somebody in it, or move them on, done offline", context: "admin gate, what waits on you: the open conversation's role is empty" }),
  claim: msg({ message: "Take on a reference and follow it up", context: "admin gate, what waits on you: a reference nobody has taken on" }),
  consent: msg({ message: "Say whether you consent, or object", context: "admin gate, what waits on you: your circle asks you about this proposal" }),
};

/** One act in words; writing up a conversation names its role when it is known. */
export function waitingWords(act: WaitingAct, scoreRole: string | null = null): string {
  return act in WORDS ? i18n._(WORDS[act as GateOnly]) : myStepWords(act as MyAct, scoreRole);
}
