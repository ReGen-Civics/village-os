/**
 * WHAT THE MICROPHONE'S SILENCE MEANS, IN THE READER'S WORDS (components/form/dictation.ts MicSilence; the lead, 1 Dec
 * 2026: "We hear no sound from your microphone" at 0:07 of a take while the same machine's Opera worked). One sentence
 * for each case, the same in every voice box: the voice card, the answer clips and the mic on every text box. Each
 * says what to do, and that the recording goes on: none of them stops it.
 */
// A value import of the runtime, not only its type: the build compiles a file's messages only where its code imports
// the runtime (client/src/i18n/precompileEnglish.ts), and a message left uncompiled shows "{device}" raw in production
// (found by the browser walk, 1 Dec 2026).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { MicSilence } from "./dictation";

const MUTED = msg({
  message: "Your microphone is muted: by its own key or switch, by your computer's settings, or by another app that has it. Unmute it and keep talking. The recording goes on.",
  context: "voice recording, the microphone gives no sound",
});
const NOTHING_YET = msg({
  message: "We hear nothing from this microphone yet. If you speak into a different one, choose it in your browser's site settings and record again. The recording goes on.",
  context: "voice recording, the microphone gives no sound",
});
const LOST = msg({
  message: "We heard you earlier, and hear nothing now. If you're still talking, another app or tab may have taken the microphone. The recording goes on.",
  context: "voice recording, the microphone gives no sound",
});

/** The three fixed sentences, for the test that holds them compiled (micSilenceWords.test.ts). */
export const MIC_SILENCE_FIXED = { MUTED, NOTHING_YET, LOST };

/** The sentence for a silence, naming the device the browser chose where it gives its name. */
export function micSilenceLine(silence: { why: MicSilence; device: string | null }, i18n: I18n = appI18n): string {
  if (silence.why === "muted") return i18n._(MUTED);
  if (silence.why === "lost") return i18n._(LOST);
  const device = silence.device;
  return device
    ? i18n._(
        msg({
          message: `We hear nothing from “${device}” yet. If you speak into a different microphone, choose it in your browser's site settings and record again. The recording goes on.`,
          context: "voice recording, the microphone gives no sound",
        }),
      )
    : i18n._(NOTHING_YET);
}
