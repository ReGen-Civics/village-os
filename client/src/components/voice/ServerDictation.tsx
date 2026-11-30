/**
 * THE VOICE BUTTON'S SERVER TAKE (components/form/dictation.ts; Rye, 30 Nov 2026). Wherever the village writes
 * recordings down, every voice button records and the server writes the words down: the application's own door with
 * its link, or a signed-in person's dictation door with their token. Fetched only when a button first needs it, so no
 * page's first view carries it.
 *
 * Each `go` records one take, each `halt` ends it, and the words come back through `onText` into the box whose button
 * it is. No speech engine of the browser's runs during the take, so nothing competes for the microphone. What happens
 * is told to the button through `onState`: whether it records, and anything to say in plain words (the microphone
 * blocked or missing, the server's refusal, no sound heard). Nothing is drawn here; the button draws.
 *
 * Self-contained on purpose: it imports only what MicButton itself imports (the dictation core, the speech language),
 * so loading it from any box never pulls the application's voice modules apart into a new file.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { speechLang } from "@/lib/speechLang";
import { PIECE_MAX_SECONDS, startPieces, type Pieces } from "@/components/form/dictationPieces";
import { DICTATION_MAX_SECONDS, PERSON_WORDS_PATH, writingEstimateSeconds, VOICE_BITS_PER_SECOND, fileEndingOf, pickType, serverSaidOf, startLiveWords, watchForStarvation, type LiveFail, type ServerSaid } from "@/components/form/dictation";

export interface ServerDictationState {
  /** A take is being recorded. */
  recording: boolean;
  /** What the button says, in the reader's language; null for nothing. */
  said: string | null;
  /** Why it says it, for the page and its tests. */
  why: "writing" | "server" | "blocked" | "noMic" | "empty" | "keptLive" | null;
  /** While it records: the browser engine's words so far (the lead, 30 Nov 2026), replaced by the server's when it stops. */
  live?: string;
  /** While it records, when no live words come: why, in plain words. The take goes on either way. */
  liveNote?: string | null;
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
  const { t } = useLingui();
  const [recording, setRecording] = useState(false);
  const [writing, setWriting] = useState(false);
  // How long the take being written down ran, for the estimate said while it is written.
  const [writingSeconds, setWritingSeconds] = useState(0);
  const [said, setSaid] = useState<{ words: string; why: ServerDictationState["why"] } | null>(null);
  const live = useRef({ onText, onState, onRecording, path, link, token });
  live.current = { onText, onState, onRecording, path, link, token };
  const rec = useRef<{ recorder: any; stream: MediaStream; began: number; cut: number } | null>(null);
  // LIVE WORDS BESIDE THE TAKE (the lead, 30 Nov 2026): the browser engine's words while it records, never in the
  // recording's way. `liveWords` holds them for the stop, where the server's text replaces them.
  const [liveText, setLiveText] = useState("");
  const [liveFail, setLiveFail] = useState<LiveFail | "starved" | "deadMic" | null>(null);
  const liveWords = useRef("");
  const liveCtl = useRef<{ stop: () => void } | null>(null);
  const unwatch = useRef<(() => void) | null>(null);
  const sending = useRef<AbortController | null>(null);
  // The take in pieces, written down while it records (components/form/dictationPieces.ts).
  const pieces = useRef<Pieces | null>(null);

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

  const stopLive = () => {
    liveCtl.current?.stop();
    liveCtl.current = null;
    unwatch.current?.();
    unwatch.current = null;
  };

  const release = () => {
    stopLive();
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    window.clearTimeout(r.cut);
    r.stream.getTracks().forEach((tr) => tr.stop());
  };

  const send = (blob: Blob, seconds: number, heard: string, inPieces?: Promise<{ text: string } | { error: string; refused?: boolean } | null>) => {
    // In pieces, only the last one is left to write down when the take stops.
    setWritingSeconds(inPieces ? Math.min(seconds, PIECE_MAX_SECONDS) : seconds);
    sending.current?.abort();
    const stop = new AbortController();
    sending.current = stop;
    setWriting(true);
    const door = live.current;
    const whole = () => writeDownSpoken({ blob, seconds }, { path: door.path, link: door.link, token: door.token }, stop.signal);
    // Pieces the service could not write down: the whole take once, as before pieces. A refusal stands.
    const asked = inPieces
      ? inPieces.then((got) => (stop.signal.aborted ? null : got && "refused" in got && got.refused === false ? (setWritingSeconds(seconds), whole()) : got))
      : whole();
    void asked.then((got) => {
      if (sending.current === stop) sending.current = null;
      setWriting(false);
      if (!got) return;
      if (!("error" in got)) return live.current.onText(got.text);
      // The server could not write it down, or heard no sound: the live words, where there are any, are kept and said.
      if (heard.trim()) {
        live.current.onText(heard.trim());
        return setSaid({ words: t({ message: "We couldn't write this recording down, so we kept the words your browser heard. Check them.", context: "mic button, live words kept" }), why: "keptLive" });
      }
      setSaid({ words: words(serverSaidOf(got.error)), why: "server" });
    });
  };

  const start = async () => {
    if (rec.current) return;
    setSaid(null);
    setLiveText("");
    setLiveFail(null);
    liveWords.current = "";
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e: any) {
      const noMic = e?.name === "NotFoundError" || e?.name === "OverconstrainedError";
      return setSaid(
        noMic
          ? { words: t({ message: "No microphone was found on this device.", context: "mic button refusal" }), why: "noMic" }
          : { words: t({ message: "The microphone is blocked for this site. Allow it in your browser settings to speak.", context: "mic button refusal" }), why: "blocked" },
      );
    }
    const MR = (window as any).MediaRecorder;
    const type = pickType();
    let recorder: any;
    try {
      recorder = type ? new MR(stream, { mimeType: type, audioBitsPerSecond: VOICE_BITS_PER_SECOND }) : new MR(stream);
    } catch {
      try {
        recorder = new MR(stream);
      } catch {
        stream.getTracks().forEach((tr) => tr.stop());
        return setSaid({ words: t({ message: "No microphone was found on this device.", context: "mic button refusal" }), why: "noMic" });
      }
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e: any) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const began = Date.now();
    recorder.onstop = () => {
      // The last piece ends before the microphone is let go, so it keeps its last words.
      const written = pieces.current?.finish();
      pieces.current = null;
      release();
      setRecording(false);
      const blob = new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" });
      const seconds = Math.max(1, Math.min(DICTATION_MAX_SECONDS, Math.round((Date.now() - began) / 1000)));
      const heard = liveWords.current;
      setLiveText("");
      if (blob.size === 0) return setSaid({ words: t({ message: "Nothing was recorded. Try again, or type what you said.", context: "mic button, an empty recording" }), why: "empty" });
      send(blob, seconds, heard, written);
    };
    recorder.onerror = () => {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        /* already stopped */
      }
    };
    // The microphone gone (unplugged, taken by a call): stop, keeping what was said.
    for (const tr of stream.getAudioTracks?.() ?? []) tr.addEventListener?.("ended", () => recorder.state !== "inactive" && recorder.stop());
    // One take is at most the village's take length; it ends itself there and is written down.
    const cut = window.setTimeout(() => recorder.state !== "inactive" && recorder.stop(), DICTATION_MAX_SECONDS * 1000);
    rec.current = { recorder, stream, began, cut };
    recorder.start(1000);
    pieces.current = startPieces(stream, { path: live.current.path, link: live.current.link, token: live.current.token, person: live.current.path === PERSON_WORDS_PATH, kind: "clip", lang: speechLang() });
    setRecording(true);
    live.current.onRecording?.();
    // Live words where the browser manages them; a failure ends them alone, never the take.
    liveCtl.current = startLiveWords({
      lang: speechLang(),
      onWords: (settled, hearing) => {
        liveWords.current = `${settled}${hearing ? ` ${hearing}` : ""}`.trim();
        setLiveText(liveWords.current);
      },
      onFail: (why) => setLiveFail(why),
    });
    // THE TAKE COMES FIRST: a recording that reads as digital silence while live words run stops the live words; if it
    // stays silent, the microphone itself gives nothing, and that is said while they can still fix it.
    unwatch.current = watchForStarvation(
      stream,
      2000,
      () => {
        if (!liveCtl.current) return;
        liveCtl.current.stop();
        liveCtl.current = null;
        setLiveFail("starved");
      },
      () => setLiveFail("deadMic"),
    );
  };

  // Each `go` once, even where effects run twice.
  const done = useRef(0);
  useEffect(() => {
    if (!go || done.current === go) return;
    done.current = go;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  useEffect(() => {
    const r = rec.current;
    if (!halt || !r) return;
    try {
      if (r.recorder.state !== "inactive") r.recorder.stop();
    } catch {
      release();
      setRecording(false);
    }
  }, [halt]);

  // Leaving the page releases the microphone and drops a take still being written down.
  useEffect(
    () => () => {
      sending.current?.abort();
      pieces.current?.cancel();
      pieces.current = null;
      const r = rec.current;
      if (r) {
        r.recorder.onstop = null;
        try {
          if (r.recorder.state !== "inactive") r.recorder.stop();
        } catch {
          /* already stopped */
        }
      }
      release();
    },
    [],
  );

  useEffect(() => {
    live.current.onState(
      writing
        ? { recording, said: writingWords(writingSeconds), why: "writing" }
        : { recording, said: said?.words ?? null, why: said?.why ?? null, live: recording ? liveText : "", liveNote: recording ? liveNoteOf(liveFail) : null },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, writing, said, liveText, liveFail]);

  /** What is said while the take is written down: an upper bound on the wait for a long one. */
  function writingWords(seconds: number): string {
    const upTo = writingEstimateSeconds(seconds);
    return upTo
      ? t({ message: `Writing your words down. This can take up to about ${upTo} seconds.`, context: "mic button, while the village's server writes a recording down" })
      : t({ message: "Writing your words down.", context: "mic button, while the village's server writes a recording down" });
  }

  /** Why no live words come, said plainly; the take goes on and the server writes it down at the stop. */
  function liveNoteOf(why: LiveFail | "starved" | "deadMic" | null): string | null {
    if (!why) return null;
    if (why === "deadMic") return t({ message: "We hear no sound from your microphone. Check that it is on and is the one your browser uses.", context: "mic button, live words" });
    if (why === "starved") return t({ message: "Live words stopped so your recording comes through clearly. Your words appear when you stop.", context: "mic button, live words" });
    return t({ message: "Live words aren't available here. Keep talking: your words appear when you stop.", context: "mic button, live words" });
  }

  return null;
}
