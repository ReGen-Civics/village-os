/**
 * THE MICROPHONE'S MARKS AND ITS FIRST-USE LINE.
 *
 * THE ENGINE is the one the app already has: MicButton (components/MicButton.tsx), the browser's Web Speech API
 * (`window.SpeechRecognition ?? window.webkitSpeechRecognition`). The village's server never receives the sound, only
 * the words the person keeps. The browser's speech service hears it, and in most browsers that service runs on the
 * browser maker's servers (Google in Chrome, Apple in Safari for most languages, Microsoft in Edge). The first-use line
 * says exactly that, once, the first time a person presses the microphone in this browser.
 *
 * The marks are drawn inline (no icon library), so the kit adds nothing to the shared icon file.
 */
import { useCallback, useState } from "react";
import { useLingui } from "@lingui/react/macro";

/** Where this browser remembers that the line was shown. */
export const VOICE_TOLD_KEY = "kit.voice.told";

function readTold(): boolean {
  try {
    return window.localStorage.getItem(VOICE_TOLD_KEY) === "1";
  } catch {
    return false;
  }
}

function writeTold(): void {
  try {
    window.localStorage.setItem(VOICE_TOLD_KEY, "1");
  } catch {
    // A private window keeps nothing: the line shows again next time, which is honest.
  }
}

/** A microphone, drawn inline. */
export function MicMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-kit-mark="mic">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10v1a7 7 0 0 0 14 0v-1" />
      <path d="M12 18v4" />
    </svg>
  );
}

/** Stop: a filled square, drawn inline. */
export function StopMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" data-kit-mark="stop">
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  );
}

export const MIC_MARKS = { idle: <MicMark />, listening: <StopMark /> };

/** The first-use line in both settings of the speaking dial. */
export function useVoiceFirstUseLine(brief: boolean): string {
  const { t } = useLingui();
  return brief
    ? t({ message: "Your browser's speech service hears this, often on its maker's servers. The village gets only your words.", context: "shared kit, the microphone's first use, brief" })
    : t({
        message:
          "Your browser's speech service turns what you say into words. In most browsers it runs on the browser maker's servers (Google in Chrome, Apple in Safari, Microsoft in Edge), so the sound goes there. This village receives only the words you keep, and speaking never sends or saves anything.",
        context: "shared kit, the microphone's first use",
      });
}

/**
 * The microphone's first-use state: `onListen` goes to the microphone, and `line` is the words to show (null once told
 * in an earlier visit). Shown from the first press for the rest of that visit.
 */
export function useVoiceFirstUse(brief: boolean): { onListen: () => void; line: string | null } {
  const [showing, setShowing] = useState(false);
  const text = useVoiceFirstUseLine(brief);
  const onListen = useCallback(() => {
    if (readTold()) return;
    writeTold();
    setShowing(true);
  }, []);
  return { onListen, line: showing ? text : null };
}

/** The line itself, under the field. */
export function VoiceFirstUse({ line, id }: { line: string | null; id?: string }) {
  if (!line) return null;
  return (
    <p id={id} role="status" data-kit-voice-told="" className="m-0 mt-1 text-sm leading-snug text-muted-foreground">
      {line}
    </p>
  );
}
