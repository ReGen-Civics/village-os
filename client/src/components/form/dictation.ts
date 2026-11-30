/**
 * WHEN THE BROWSER'S SPEECH SERVICE DOES NOT ANSWER (Rye, 30 Nov 2026: "Transcription is failing in most places. It
 * only worked in the first box of this page", on /propose-a-role, Opera and Chrome on a desktop).
 *
 * The voice button in every box (MicButton) asks the browser's own speech engine to write words down. Some browsers
 * ship that engine with no service behind it: Opera, and Chromium builds without Google's speech service. There the
 * engine ends the moment it starts, with no error at all, and before this file the button reset with no words and no
 * reason. The first box on that page worked because it is the voice note, which records and has the village's server
 * write it down.
 *
 * So the button notices a silent engine (it ended without ever starting to listen, or it refused for want of its
 * service) and remembers it here for the page. From then on, every box on the page behaves the same way:
 *
 * - where the page offers the village's own writing-down door (the application, through `DictationDoorContext`), the
 *   box records and the server writes the words down, the same door and the same caps as a clip beside an answer;
 * - anywhere else, pressing the button says in plain words that this browser's speech service did not answer.
 *
 * Kept tiny and free of JSX: the application's clip provider imports the context, and nothing here may weigh on a
 * first view.
 */
import { createContext, type ComponentType } from "react";
import type { ServerDictationProps } from "@/components/voice/ServerDictation";

/** The village's writing-down door for this part of the page: the application's own link, when it came through one. */
export interface DictationDoor {
  link?: string;
  /**
   * The server take (voice/ServerDictation.tsx), lazily imported BY THE DOOR'S OWN PAGE and handed down here. Imported
   * from the voice button instead, it would be a lazy entry outside the page's group, and the bundler split the
   * recorder and the shared voice modules out of the text box's chunk into one more file every first page lists.
   */
  Recorder: ComponentType<ServerDictationProps>;
}

/** Present only where the page has a server door for spoken words (VoiceClipsProvider on the application). */
export const DictationDoorContext = createContext<DictationDoor | null>(null);

let silent = false;
const listeners = new Set<() => void>();

/** Whether the browser's speech engine has already been found silent on this page. */
export function engineSilent(): boolean {
  return silent;
}

/** The engine ended without listening, or refused for want of its service: every box on the page stops asking it. */
export function markEngineSilent(): void {
  if (silent) return;
  silent = true;
  listeners.forEach((l) => l());
}

/** Told when the engine is found silent, so a box drawn before that moment redraws. */
export function onEngineSilent(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/**
 * An engine error that means its speech service is missing, never the microphone: no service reached while the
 * device is online, the service refused (Safari with Dictation turned off), or the language not offered.
 */
export function serviceMissing(code: string): boolean {
  if (code === "network") return typeof navigator === "undefined" || navigator.onLine !== false;
  return code === "service-not-allowed" || code === "language-not-supported";
}

/** For a test: the engine answers again. */
export function forgetEngineSilent(): void {
  silent = false;
}
