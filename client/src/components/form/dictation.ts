/**
 * DICTATION IN EVERY BOX (Rye, 29 Nov 2026: "all comment boxes should have the ability to voice dictate"; 30 Nov: "It
 * only worked in the first box of this page", then "this is the box that worked before, but now it's not really
 * working either", and "I want you to do what you need to do to get this working in every place").
 *
 * WHAT WAS WRONG, MEASURED.
 * - The voice button in every box (MicButton) asked only the browser's own speech engine. Opera, and Chromium builds
 *   without Google's speech service, ship that engine with nothing behind it: it ends the moment it starts, with no
 *   error, and the button reset with no words and no reason.
 * - The application's voice card records and has the village's server write the take down. Its takes reached the
 *   server SILENT, and the server's Whisper writes exactly "you" for silence (server/lib/voiceTranscription.ts
 *   SILENT_MAX_DB), which the card put in the box as the person's words. While it recorded, the browser's engine ran on
 *   the same microphone.
 *
 * WHAT EVERY BOX DOES NOW: THE SERVER FIRST.
 * - Wherever the village writes recordings down, the button records and the server writes the words down: inside the
 *   application through the application's own door (DictationDoorContext, with its link and the applicant's switch),
 *   and for a signed-in person anywhere through the dictation door (PERSON_WORDS_PATH). No speech engine runs during
 *   such a recording, so nothing competes for the microphone.
 * - Only where the server cannot (it does not transcribe, or the person is a visitor outside the application) does the
 *   button ask the browser's engine. A silent engine is noticed, remembered for the page, and said in plain words.
 *
 * Kept small and free of JSX and of the shared voice modules: MicButton and the server take (voice/ServerDictation.tsx)
 * import only this, so no page's first view carries the voice step's code, and the bundler never splits the
 * application's voice modules out of the text box's chunk. The copies below are held equal to the shared ones by
 * client/src/components/form/dictation.test.ts.
 */
import { createContext } from "react";
import { authToken } from "@/lib/gameApi";

/** The application's door for spoken words (VoiceClipsProvider): its link, and whether the applicant's switch is on. */
export interface DictationDoor {
  link?: string;
  /** The applicant's "Write down my words automatically" switch, read when a button is pressed. Absent: on. */
  allowed?: () => boolean;
}

/** Present only inside the application (VoiceClipsProvider). */
export const DictationDoorContext = createContext<DictationDoor | null>(null);

/** The application's door (shared/voiceTranscribe.ts VOICE_TRANSCRIBE_PATH). */
export const APPLICATION_WORDS_PATH = "/api/open-proposals/voice-transcribe";
/** A signed-in person's door (shared/voiceTranscribe.ts VOICE_DICTATE_PATH). */
export const PERSON_WORDS_PATH = "/api/voice/dictate";
/** The longest dictation, one take's length (shared/voiceNotes.ts VOICE_NOTE_MAX_SECONDS). */
export const DICTATION_MAX_SECONDS = 300;

/**
 * The server's sentences, by what they mean (shared/voiceTranscribe.ts TRANSCRIBE_WORDS), so the button says each in
 * the reader's language.
 */
export const SERVER_SAYS = {
  closed: "Applications are closed just now, so recordings can't be written down.",
  off: "Writing recordings down isn't switched on here. Type what you said instead.",
  tooMany: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.",
  unavailable: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said.",
  busy: "A few recordings are being written down already. Try again in a moment.",
  heardNothing: "The service heard no words in this recording. Type what you said, or record again.",
  noSound: "We heard no sound in this recording. Check that your microphone is on and is the one your browser uses, then record again.",
  signIn: "Sign in to have your words written down.",
} as const;
export type ServerSaid = keyof typeof SERVER_SAYS | "other";
export function serverSaidOf(sentence: string): ServerSaid {
  const hit = (Object.keys(SERVER_SAYS) as Array<keyof typeof SERVER_SAYS>).find((k) => SERVER_SAYS[k] === sentence);
  return hit ?? "other";
}

/* ── Recording: the format each engine records best (voice/useVoiceRecorder.ts uses the same) ── */

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
/**
 * Safari (and every browser on an iPhone, which all run Safari's engine) first tries MP4, its own format: newer
 * Safari also says yes to WebM, and a WebM it records is the one its own player and an older iPhone are least sure to
 * play.
 */
const APPLE_TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
/** Speech needs far less than music: 64 kbit/s keeps a voice clear and five minutes about 2.4 MB. */
export const VOICE_BITS_PER_SECOND = 64_000;

/** Safari's engine, on a Mac or any iPhone browser: Apple names itself the vendor. */
export function appleEngine(): boolean {
  return typeof navigator !== "undefined" && /apple/i.test(navigator.vendor ?? "") && typeof (window as any).chrome === "undefined";
}

/** The first recording type this browser takes, in the order that suits its engine. */
export function pickType(): string | undefined {
  const MR = typeof window !== "undefined" ? (window as any).MediaRecorder : undefined;
  if (typeof MR?.isTypeSupported !== "function") return undefined;
  return (appleEngine() ? APPLE_TYPES : TYPES).find((t) => {
    try {
      return MR.isTypeSupported(t);
    } catch {
      return false;
    }
  });
}

/** The file ending the server reads a recording's type by (shared/voiceNotes.ts voiceKindOfType). */
export function fileEndingOf(type: string): string {
  const t = type.toLowerCase();
  if (t.includes("mp4") || t.includes("aac") || t.includes("m4a")) return "m4a";
  if (t.includes("ogg")) return "ogg";
  return "webm";
}

/**
 * The signed-in person's token, or null, from the one module that owns the session (lib/gameApi.ts). Never throws:
 * a session that cannot be read (blocked storage, or a page's test that stands in its own api module) is no session,
 * and the button then uses the browser's engine.
 */
export function signInToken(): string | null {
  try {
    return authToken() || null;
  } catch {
    return null;
  }
}

/** Whether this browser can record at all. */
export function canRecord(): boolean {
  return typeof window !== "undefined" && typeof (window as any).MediaRecorder === "function" && typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/* ── Whether the server writes words down here, asked once per door and person on a page ── */

const asked = new Map<string, Promise<boolean>>();
/** GET the door's `{ on }`, with the person's token for the person's door. Never throws: anything else is no. */
export function serverWritesDown(path: string, token?: string | null): Promise<boolean> {
  const key = `${path}|${token ?? ""}`;
  let got = asked.get(key);
  if (!got) {
    got = fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : { on: false }))
      .then((d: any) => d?.on === true)
      .catch(() => false);
    asked.set(key, got);
  }
  return got;
}

/* ── The browser's engine, where it is still asked ── */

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

/** For a test: the engine answers again, and the doors are asked again. */
export function forgetEngineSilent(): void {
  silent = false;
  asked.clear();
}
