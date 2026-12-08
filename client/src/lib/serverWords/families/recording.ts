/**
 * The words of the "recording" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "recording.alreadySynthesizedOneSynthesisPer": msg({ message: "Already synthesized. One synthesis per recording, ever", context: "server message: recording" }),
  "recording.assistantDidNotAnswerRecording": msg({ message: "The assistant did not answer. The recording stays transcribed; try again", context: "server message: recording" }),
  "recording.assistantNotConfiguredAnthropicApi": msg({ message: "The assistant is not configured (ANTHROPIC_API_KEY). Everything else keeps working", context: "server message: recording" }),
  "recording.assistantSAnswerNotUsable": msg({ message: "The assistant's answer was not usable JSON. Nothing was saved", context: "server message: recording" }),
  "recording.noSuchRecording": msg({ message: "No such recording", context: "server message: recording" }),
  "recording.pasteTranscript": msg({ message: "Paste the transcript", context: "server message: recording" }),
  "recording.readyQueueHoldsUnpublishedSyntheses": msg({ message: "The ready queue holds {n} unpublished syntheses. Publish or clear before drafting more (backpressure at {maxQueue})", context: "server message: recording" }),
  "recording.recordingAlreadySynthesizedTapeDoes": msg({ message: "This recording is already synthesized. The tape does not change after the synthesis reads it", context: "server message: recording" }),
  "recording.recordingNeedsTranscriptFirstReal": msg({ message: "This recording needs a transcript first (a real one; a sentence is not a meeting)", context: "server message: recording" }),
  "recording.titleRequired": msg({ message: "A title is required", context: "server message: recording" }),
};
