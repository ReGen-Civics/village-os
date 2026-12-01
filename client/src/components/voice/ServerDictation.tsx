/**
 * THE VOICE BUTTON'S SERVER TAKE (components/form/dictation.ts; Rye, 30 Nov 2026). Wherever the village writes
 * recordings down, every voice button records and the server writes the words down: the application's own door with
 * its link, or a signed-in person's dictation door with their token. Fetched only when a button first needs it, so no
 * page's first view carries it.
 *
 * Each `go` records one take, each `halt` ends it, and the words come back through `onText` into the box whose button
 * it is. What happens is told to the button through `onState`: whether it records, the live words and why there are
 * none, what the microphone's silence means, and anything to say in plain words (the microphone blocked or missing,
 * the server's refusal, no sound heard, and "Your words are in the box" when they land). Nothing is drawn here; the
 * button draws.
 *
 * THE ONE RECORDER (the lead, 1 Dec 2026: "Make sure all sections (every voice box on the whole site) are using the
 * same code here that worked"): the take is recorded by the voice card's own recorder (useVoiceRecorder.ts), which the
 * lead watched work in Opera: record, the server writes the words down on Stop, the words land in the box to fix. Until
 * then this file carried a recorder of its own, kept apart to save a few hundred bytes of the first page.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { speechLang } from "@/lib/speechLang";
import { PIECE_MAX_SECONDS } from "@/components/form/dictationPieces";
import { DICTATION_MAX_SECONDS, PERSON_WORDS_PATH, writingEstimateSeconds, fileEndingOf, serverSaidOf, type MicSilence, type ServerSaid } from "@/components/form/dictation";
import { micSilenceLine } from "@/components/form/micSilenceWords";
import { useVoiceRecorder } from "./useVoiceRecorder";
import { piecesWritten } from "./voiceWriteDownStore";

/** How long "Your words are in the box" stays over the box before it steps aside. */
const DONE_SAID_MS = 8000;

export interface ServerDictationState {
  /** A take is being recorded. */
  recording: boolean;
  /** What the button says, in the reader's language; null for nothing. */
  said: string | null;
  /** Why it says it, for the page and its tests. */
  why: "writing" | "done" | "server" | "blocked" | "noMic" | "empty" | "keptLive" | null;
  /** While it records: the browser engine's words so far (the lead, 30 Nov 2026), replaced by the server's when it stops. */
  live?: string;
  /** While it records, when no live words come or the microphone gives no sound: why, in plain words. The take goes on either way. */
  liveNote?: string | null;
  /** While it records: what the microphone's silence means, when it gives none (components/form/dictation.ts). */
  silence?: MicSilence | null;
}

export interface ServerDictationProps {
  /** The door: the application's, or the signed-in person's (components/form/dictation.ts). */
  path: string;
  /** The application's own link, when it came through one. */
  link?: string;
  /** The person's sign-in token, for the person's door. */
  token?: string | null;
  /** Raised by one for each take the person asks for (0: none yet). */
  go: number;
  /** Raised by one for each Stop. */
  halt: number;
  onText: (words: string) => void;
  onState: (state: ServerDictationState) => void;
  /** Called when a take really starts recording, so the button can say where the sound goes. */
  onRecording?: () => void;
}

/** One take to the door. Resolves its words, the server's sentence for an empty or refused take, or null when cancelled. */
export async function writeDownSpoken(take: { blob: Blob; seconds: number }, door: { path: string; link?: string; token?: string | null }, signal?: AbortSignal): Promise<{ text: string } | { error: string } | null> {
  try {
    const fd = new FormData();
    fd.append("seconds", String(take.seconds));
    fd.append("kind", "clip");
    fd.append("lang", speechLang());
    if (door.link) fd.append("link", door.link);
    fd.append("voice", take.blob, `take.${fileEndingOf(take.blob.type)}`);
    const headers: Record<string, string> = door.path === PERSON_WORDS_PATH && door.token ? { Authorization: `Bearer ${door.token}` } : {};
    const res = await fetch(door.path, { method: "POST", body: fd, headers, signal });
    const data = await res.json().catch(() => ({}));
    if (signal?.aborted) return null;
    if (!res.ok) return { error: typeof data?.error === "string" ? data.error : "" };
    const text = typeof data?.text === "string" ? data.text.trim() : "";
    // An empty answer carries its reason: no words heard, or no sound in the recording at all.
    return text ? { text } : { error: typeof data?.note === "string" ? data.note : "" };
  } catch {
    return signal?.aborted ? null : { error: "" };
  }
}

export default function ServerDictation({ path, link, token, go, halt, onText, onState, onRecording }: ServerDictationProps) {
  const { t, i18n } = useLingui();
  const [writing, setWriting] = useState(false);
  // How long the take being written down ran, for the estimate said while it is written.
  const [writingSeconds, setWritingSeconds] = useState(0);
  const [said, setSaid] = useState<{ words: string; why: ServerDictationState["why"] } | null>(null);
  const live = useRef({ onText, onState, onRecording, path, link, token });
  live.current = { onText, onState, onRecording, path, link, token };
  const sending = useRef<AbortController | null>(null);

  /** The server's sentences, in the reader's language. */
  const words = (what: ServerSaid): string => {
    switch (what) {
      case "closed":
        return t({ message: "Applications are closed just now, so recordings can't be written down.", context: "voice transcription refusal" });
      case "off":
        return t({ message: "Writing recordings down isn't switched on here. Type what you said instead.", context: "voice transcription refusal" });
      case "tooManyPerson":
        return t({ message: "You've had a lot of recordings written down for now. Type what you said, or try again later.", context: "mic button, the server's refusal" });
      case "tooMany":
        return t({ message: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.", context: "mic button, the server's refusal" });
      case "busy":
        return t({ message: "A few recordings are being written down already. Try again in a moment.", context: "voice transcription refusal" });
      case "heardNothing":
        return t({ message: "The service heard no words in this recording. Type what you said, or record again.", context: "voice transcription refusal" });
      case "noSound":
        return t({ message: "We heard no sound in this recording. Check that your microphone is on and is the one your browser uses, then record again.", context: "voice transcription refusal" });
      case "signIn":
        return t({ message: "Sign in to have your words written down.", context: "mic button, the server's refusal" });
      default:
        return t({ message: "We couldn't write this recording down just now. Try again in a moment, or type what you said.", context: "mic button, the server's refusal" });
    }
  };

  const send = (blob: Blob, seconds: number, heard: string) => {
    // Written down in pieces while it recorded (components/form/dictationPieces.ts): only the last piece is left.
    const pieces = piecesWritten.get(blob);
    if (pieces) piecesWritten.delete(blob);
    setWritingSeconds(pieces ? Math.min(seconds, PIECE_MAX_SECONDS) : seconds);
    sending.current?.abort();
    const stop = new AbortController();
    sending.current = stop;
    stop.signal.addEventListener("abort", () => pieces?.cancel());
    setWriting(true);
    const door = live.current;
    const whole = () => writeDownSpoken({ blob, seconds }, { path: door.path, link: door.link, token: door.token }, stop.signal);
    // Pieces the service could not write down: the whole take once, as before pieces. A refusal stands.
    const asked = pieces
      ? pieces.done.then((got) => (stop.signal.aborted || !got ? null : "refused" in got && got.refused === false ? (setWritingSeconds(seconds), whole()) : got))
      : whole();
    void asked.then((got) => {
      if (sending.current === stop) sending.current = null;
      setWriting(false);
      if (!got) return;
      if (!("error" in got)) {
        live.current.onText(got.text);
        // The same words the voice card says when the server's words land (VoiceStepMore.tsx).
        return setSaid({ words: t({ message: "Your words are in the box. Read them and fix anything we got wrong.", context: "voice transcription" }), why: "done" });
      }
      // The server could not write it down, or heard no sound: the live words, where there are any, are kept and said.
      if (heard.trim()) {
        live.current.onText(heard.trim());
        return setSaid({ words: t({ message: "We couldn't write this recording down, so we kept the words your browser heard. Check them.", context: "mic button, live words kept" }), why: "keptLive" });
      }
      setSaid({ words: words(serverSaidOf(got.error)), why: "server" });
    });
  };

  // THE ONE RECORDER (the lead, 1 Dec 2026: "Make sure all sections (every voice box on the whole site) are using the
  // same code here that worked"): the voice card's own (useVoiceRecorder.ts), with its live words, its pieces sent
  // while it records, its watch on the microphone, and its limit. The take goes to the server at the stop.
  const recorder = useVoiceRecorder(
    (take) => send(take.blob, take.seconds, take.words),
    DICTATION_MAX_SECONDS,
    { pieces: { path, link, token, person: path === PERSON_WORDS_PATH, kind: "clip", lang: speechLang() } },
  );

  // Each `go` once, even where effects run twice.
  const done = useRef(0);
  useEffect(() => {
    if (!go || done.current === go) return;
    done.current = go;
    setSaid(null);
    void recorder.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  useEffect(() => {
    if (halt) recorder.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [halt]);

  // A take that really started tells the button, so it can say where the sound goes.
  const wasRecording = useRef(false);
  useEffect(() => {
    if (recorder.recording && !wasRecording.current) live.current.onRecording?.();
    wasRecording.current = recorder.recording;
  }, [recorder.recording]);

  // What the recorder could not do, said in the button's words.
  useEffect(() => {
    const p = recorder.problem;
    if (p === "blocked") setSaid({ words: t({ message: "The microphone is blocked for this site. Allow it in your browser settings to speak.", context: "mic button refusal" }), why: "blocked" });
    else if (p === "noMic") setSaid({ words: t({ message: "No microphone was found on this device.", context: "mic button refusal" }), why: "noMic" });
    else if (p === "empty") setSaid({ words: t({ message: "Nothing was recorded. Try again, or type what you said.", context: "mic button, an empty recording" }), why: "empty" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.problem]);

  // "Your words are in the box" steps aside after a while, so the box can be read.
  useEffect(() => {
    if (said?.why !== "done") return;
    const hide = window.setTimeout(() => setSaid((s) => (s?.why === "done" ? null : s)), DONE_SAID_MS);
    return () => window.clearTimeout(hide);
  }, [said]);

  // Leaving the page drops a take still being written down; the recorder releases the microphone itself.
  useEffect(() => () => sending.current?.abort(), []);

  const liveNote = recorder.micSilence
    ? micSilenceLine(recorder.micSilence, i18n)
    : recorder.starved
      ? t({ message: "Live words stopped so your recording comes through clearly. Your words appear when you stop.", context: "mic button, live words" })
      : recorder.noWords
        ? t({ message: "Live words aren't available here. Keep talking: your words appear when you stop.", context: "mic button, live words" })
        : null;

  useEffect(() => {
    const recording = recorder.recording;
    live.current.onState(
      writing
        ? { recording, said: writingWords(writingSeconds), why: "writing" }
        : {
            recording,
            said: said?.words ?? null,
            why: said?.why ?? null,
            live: recording ? recorder.live : "",
            liveNote: recording ? liveNote : null,
            silence: recording ? (recorder.micSilence?.why ?? null) : null,
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording, writing, said, recorder.live, liveNote, recorder.micSilence]);

  /** What is said while the take is written down: an upper bound on the wait for a long one. */
  function writingWords(seconds: number): string {
    const upTo = writingEstimateSeconds(seconds);
    return upTo
      ? t({ message: `Writing your words down. This can take up to about ${upTo} seconds.`, context: "mic button, while the village's server writes a recording down" })
      : t({ message: "Writing your words down.", context: "mic button, while the village's server writes a recording down" });
  }

  return null;
}
