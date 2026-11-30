/**
 * THE VOICE BUTTON'S SERVER TAKE (components/form/dictation.ts; Rye, 30 Nov 2026). Drawn by MicButton only once the
 * browser's speech engine has been found silent on a page that offers the village's own writing-down door (the
 * application), and fetched only then, so no first view carries it. The door's page imports it lazily and hands it
 * down through the door, so its dependencies are ones that page has already loaded.
 *
 * Each `go` records one take (MediaRecorder, no speech engine), each `halt` ends it, and the take goes to the
 * voice-transcribe door as a clip: the same door, the same caps and the same switch as a clip beside an answer. The
 * words come back through `onText`, into the box whose button it is. What happens is told to the button through
 * `onState`: whether it records, and anything to say in plain words (the microphone blocked, the server's refusal,
 * writing down switched off). Nothing is drawn here; the button draws.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { TRANSCRIBE_WORDS, VOICE_TRANSCRIBE_PATH } from "@shared/voiceTranscribe";
import { VOICE_NOTE_MAX_SECONDS, VOICE_WORDS, voiceKindOfType } from "@shared/voiceNotes";
import { speechLang } from "@/lib/speechLang";
import { useVoiceRecorder, voiceSupport, type FinishedTake } from "./useVoiceRecorder";
import { autoWriteDown, transcriptionOn } from "./voiceWriteDownStore";

export interface ServerDictationState {
  /** A take is being recorded. */
  recording: boolean;
  /** What the button says, in the reader's language; null for nothing. */
  said: string | null;
  /** Why it says it, for the page and its tests. */
  why: "writing" | "server" | "blocked" | "noMic" | "silent" | null;
}

/** One spoken take to the village's writing-down door, as a clip (its own count on the server, shared/voiceTranscribe.ts). */
export async function writeDownSpoken(take: FinishedTake, link: string | undefined, signal?: AbortSignal): Promise<{ text: string } | { error: string } | null> {
  try {
    const fd = new FormData();
    fd.append("seconds", String(take.seconds));
    fd.append("kind", "clip");
    fd.append("lang", speechLang());
    if (link) fd.append("link", link);
    fd.append("voice", take.blob, `take.${voiceKindOfType(take.blob.type)}`);
    const res = await fetch(VOICE_TRANSCRIBE_PATH, { method: "POST", body: fd, signal });
    const data = await res.json().catch(() => ({}));
    if (signal?.aborted) return null;
    if (!res.ok) return { error: typeof data?.error === "string" ? data.error : TRANSCRIBE_WORDS.unavailable };
    const text = typeof data?.text === "string" ? data.text.trim() : "";
    return text ? { text } : { error: TRANSCRIBE_WORDS.heardNothing };
  } catch {
    return signal?.aborted ? null : { error: TRANSCRIBE_WORDS.unavailable };
  }
}

export interface ServerDictationProps {
  /** The application's own link, when it came through one. */
  link?: string;
  /** Raised by one for each take the person asks for (0: none yet). */
  go: number;
  /** Raised by one for each Stop. */
  halt: number;
  onText: (words: string) => void;
  onState: (state: ServerDictationState) => void;
  /** Called when a take really starts recording, so the button can say where the sound goes. */
  onRecording?: () => void;
}

export default function ServerDictation({ link, go, halt, onText, onState, onRecording }: ServerDictationProps) {
  const { t } = useLingui();
  const [said, setSaid] = useState<{ words: string; why: ServerDictationState["why"] } | null>(null);
  const [writing, setWriting] = useState(false);
  const sending = useRef<AbortController | null>(null);
  const live = useRef({ onText, onState, onRecording });
  live.current = { onText, onState, onRecording };

  /** The server's refusals, in the reader's language: the same sentences the application's voice card says. */
  const serverWords = (error: string): string => {
    if (error === TRANSCRIBE_WORDS.closed) return t({ message: "Applications are closed just now, so recordings can't be written down.", context: "voice transcription refusal" });
    if (error === TRANSCRIBE_WORDS.off) return t({ message: "Writing recordings down isn't switched on here. Type what you said instead.", context: "voice transcription refusal" });
    if (error === TRANSCRIBE_WORDS.tooMany) return t({ message: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.", context: "mic button, the server's refusal" });
    if (error === TRANSCRIBE_WORDS.busy) return t({ message: "A few recordings are being written down already. Try again in a moment.", context: "voice transcription refusal" });
    if (error === TRANSCRIBE_WORDS.heardNothing) return t({ message: "The service heard no words in this recording. Type what you said, or record again.", context: "voice transcription refusal" });
    if (error === VOICE_WORDS.tooBig) return t({ message: "One recording is too large. Record a shorter one.", context: "voice transcription refusal" });
    if (error === VOICE_WORDS.wrongType) return t({ message: "We couldn't read one of your recordings. Record it again.", context: "voice transcription refusal" });
    return t({ message: "We couldn't write this recording down just now. Try again in a moment, or type what you said.", context: "mic button, the server's refusal" });
  };
  const silentWords = () =>
    t({ message: "Your browser's speech service didn't answer, so spoken words can't be written down in this box. Type here, or try another browser.", context: "mic button refusal" });

  const recorder = useVoiceRecorder(
    (take) => {
      sending.current?.abort();
      const stop = new AbortController();
      sending.current = stop;
      setWriting(true);
      void writeDownSpoken(take, link, stop.signal).then((got) => {
        if (sending.current === stop) sending.current = null;
        setWriting(false);
        if (!got) return;
        if ("error" in got) setSaid({ words: serverWords(got.error), why: "server" });
        else live.current.onText(got.text);
      });
    },
    VOICE_NOTE_MAX_SECONDS,
    { words: false },
  );

  // Each `go` once, even where effects run twice.
  const done = useRef(0);
  useEffect(() => {
    if (!go || done.current === go) return;
    done.current = go;
    setSaid(null);
    void (async () => {
      // The village's server must write words down here, and the applicant's own switch must be on.
      const on = await transcriptionOn();
      if (!on || !autoWriteDown() || !voiceSupport().record) return setSaid({ words: silentWords(), why: "silent" });
      await recorder.start();
      live.current.onRecording?.();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  useEffect(() => {
    if (halt) recorder.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [halt]);

  useEffect(() => () => sending.current?.abort(), []);

  const problem = recorder.problem;
  useEffect(() => {
    const blocked = problem === "blocked";
    const noMic = problem === "noMic";
    const state: ServerDictationState = blocked
      ? { recording: false, said: t({ message: "The microphone is blocked for this site. Allow it in your browser settings to speak.", context: "mic button refusal" }), why: "blocked" }
      : noMic
        ? { recording: false, said: t({ message: "No microphone was found on this device.", context: "mic button refusal" }), why: "noMic" }
        : writing
          ? { recording: recorder.recording, said: t({ message: "Writing your words down.", context: "mic button, while the village's server writes a recording down" }), why: "writing" }
          : { recording: recorder.recording, said: said?.words ?? null, why: said?.why ?? null };
    live.current.onState(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording, problem, writing, said]);

  return null;
}
