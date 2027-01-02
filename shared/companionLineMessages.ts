/**
 * THE CANVAS COMPANION'S LINES ABOUT SERA, as messages, for the server to say in the reader's language.
 *
 * The server says them by the hashed id the client macro gives each message, from the one catalog every page reads
 * (server/lib/catalogSpeech.ts), so they cost the client bundle nothing. Plain objects, because the server build runs
 * no macro; the extraction source is client/src/components/companion/companionLineMessages.ts, and its test holds the
 * two copies to the same ids.
 */
export const COMPANION_LINES = {
  /** What a member reads, and says yes to, before their question first goes to Sera from the canvas. */
  sera: {
    message: "{guide}, run by Saberra, answers here. Your messages here, and what the guide reads from the village's record for you, go to Saberra.",
    context: "canvas guide, the consent line when the member chose the outside agent as their guide",
  },
  /** Said with an answer when the member chose Sera and she cannot be reached. */
  fellBack: {
    message: "{guide} can't answer right now, so the village's own guide is answering.",
    context: "canvas guide, said when the guide the member chose cannot be reached",
  },
} as const;

export type CompanionLineKey = keyof typeof COMPANION_LINES;
