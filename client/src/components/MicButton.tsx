/**
 * Voice-to-text for every "talk to the guide" input. The whole UX promise of
 * a conversational surface is that people can just TALK — so wherever there
 * is a chat with the assistant, this button sits beside the send button.
 *
 * Web Speech API underneath: tap to talk, each finished phrase is appended
 * to the draft through onText, tap again to stop. Where the API is absent
 * (Firefox, some webviews) the button renders nothing and typing works as it
 * always did — a mic that cannot listen must not be shown.
 *
 * WHEN THE ENGINE IS SILENT (Rye, 30 Nov 2026, components/form/dictation.ts). Opera, and Chromium builds without
 * Google's speech service, ship the API with nothing behind it: the engine ends at once with no error. The button
 * notices (it ended without ever starting to listen, or refused for want of its service), remembers it for the page,
 * and then, inside the application, records and has the village's server write the words down through the same door
 * as a clip; anywhere else it says in plain words that the browser's speech service did not answer.
 *
 * WHERE THE SOUND GOES. This village's server never receives the audio, only
 * the text the person keeps. But the BROWSER'S speech service does the
 * transcription, and in most browsers that is a cloud service: Chrome and
 * Android send the audio to Google, Safari to Apple (on-device for some
 * languages), Edge to Microsoft. Never describe this button as private or
 * say the speech is "sent nowhere"; say the browser's speech service turns it
 * into text.
 */
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Mic, Square } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { speechLang } from "@/lib/speechLang";
import { TRANSCRIBE_WORDS, VOICE_TRANSCRIBE_PATH } from "@shared/voiceTranscribe";
import { VOICE_NOTE_MAX_SECONDS, VOICE_WORDS, voiceKindOfType } from "@shared/voiceNotes";
import { DictationDoorContext, engineSilent, markEngineSilent, onEngineSilent } from "@/components/form/dictation";
import { serviceMissing, useVoiceRecorder, voiceSupport, type FinishedTake } from "@/components/voice/useVoiceRecorder";
import { autoWriteDown, subscribeAutoWriteDown, transcriptionOn } from "@/components/voice/voiceWriteDownStore";

const SR: any =
  typeof window !== "undefined"
    ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
    : undefined;

/**
 * Whether the page's Permissions-Policy lets this document use the
 * microphone at all. Where the browser cannot say (no featurePolicy), assume
 * yes and let a refusal speak for itself through `onerror`. Until 2026-10-02
 * the server sent `microphone=()`, every tap failed with `not-allowed`, and
 * the button reset without a word, which is the failure this guards.
 */
function policyAllowsMic(): boolean {
  const fp = typeof document !== "undefined" ? (document as any).featurePolicy : undefined;
  if (!fp || typeof fp.allowsFeature !== "function") return true;
  try {
    return Boolean(fp.allowsFeature("microphone"));
  } catch {
    return true;
  }
}

/** Where this browser keeps that the first-use line has been read (one line, on the first recording only). */
const FIRST_USE_KEY = "voice-first-use-told";
function toldBefore(): boolean {
  try {
    return window.localStorage.getItem(FIRST_USE_KEY) === "1";
  } catch {
    return false;
  }
}
function markTold(): void {
  try {
    window.localStorage.setItem(FIRST_USE_KEY, "1");
  } catch {
    // Nowhere to keep it: the line shows again next time, which is the safe way round.
  }
}

/** How long the first-use line stays up on the first recording. */
const FIRST_USE_MS = 9000;

/** A recording's length as a clock reads it: 0:07, 1:42. */
export function clockOf(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Whether `need` pixels above an element are out of sight: above the visible screen, or under something pinned there
 * (the page's header), which the element itself does not sit inside.
 */
export function noRoomAbove(el: HTMLElement | null, need: number): boolean {
  if (!el || typeof document === "undefined") return false;
  const r = el.getBoundingClientRect();
  const top = window.visualViewport?.offsetTop ?? 0;
  const y = r.top - need;
  if (y < top) return true;
  const over = typeof document.elementFromPoint === "function" ? document.elementFromPoint(r.left + r.width / 2, y) : null;
  for (let p = over; p && p !== document.body; p = p.parentElement) {
    if (p.contains(el)) return false;
    const pos = getComputedStyle(p).position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  return false;
}

/**
 * The refusals this button explains: the microphone blocked, no connection, no microphone, or (`silent`) the
 * browser's speech service not answering. The engine's own codes reach here only once a missing service has been
 * set apart (serviceMissing), so `network` here means the device is offline.
 */
type Refusal = "blocked" | "network" | "noMic" | "silent";
function refusalOf(code: string): Refusal | null {
  if (code === "not-allowed") return "blocked";
  if (code === "network") return "network";
  if (code === "audio-capture") return "noMic";
  return null;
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

/** Whether this page's server writes spoken words down, asked once per page (voiceWriteDownStore.ts); null until known. */
function useDoorOn(door: unknown): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!door) return;
    let live = true;
    transcriptionOn().then(
      (v) => {
        if (live) setOn(v);
      },
      () => {
        if (live) setOn(false);
      },
    );
    return () => {
      live = false;
    };
  }, [door]);
  return door ? on : false;
}

/** Said once a page, on the first box that records for the server, because the sound then goes somewhere new. */
let serverToldThisPage = false;

export default function MicButton({
  onText,
  disabled,
  className = "",
  fieldName = "",
  variant = "solid",
  onListen,
}: {
  /** Called with each finished phrase — append it to the draft. */
  onText: (chunk: string) => void;
  disabled?: boolean;
  /** Extra classes for spacing tweaks at the call site. */
  className?: string;
  /** The field it types into, so each button has its own name (components/form/fieldName.ts). */
  fieldName?: string;
  /** "ghost" inside a one-line field: no fill or edge at rest, the same 44px to press (components/form/MicInput.tsx). */
  variant?: "solid" | "ghost";
  /** Called each time listening starts (the frame's kit, wt/frame-textbox-contribution). */
  onListen?: () => void;
}) {
  const [listening, setListening] = useState(false);
  // The last refusal, said out loud on the button until the next try.
  const [problem, setProblem] = useState<Refusal | null>(null);
  const { t } = useLingui();
  const recRef = useRef<any>(null);
  // How long this recording has run, for the dot and its clock.
  const [seconds, setSeconds] = useState(0);
  // The first recording in this browser says where the sound goes, once (the lead's extras, 28 Nov 2026).
  const [firstUse, setFirstUse] = useState(false);
  // The dot, the clock and the first-use line sit above the button, or below it where above is off-screen or under
  // the page's pinned header (a box at the very top of a scrolled page).
  const host = useRef<HTMLSpanElement>(null);
  const [below, setBelow] = useState(false);
  // The latest onText without re-creating the recognizer mid-phrase.
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  // THE SERVER'S DOOR, where the page has one (components/form/dictation.ts): used once the engine is silent, or where
  // the browser has no engine at all.
  const door = useContext(DictationDoorContext);
  const doorOn = useDoorOn(door);
  const auto = useSyncExternalStore(subscribeAutoWriteDown, autoWriteDown, () => true);
  const silent = useSyncExternalStore(onEngineSilent, engineSilent, () => false);
  const [canRecord] = useState(() => voiceSupport().record);
  // What the server answered for the last take (a refusal in its own words), and whether one is being written down.
  const [serverSaid, setServerSaid] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const sending = useRef<AbortController | null>(null);
  const recorder = useVoiceRecorder(
    (take) => {
      sending.current?.abort();
      const stop = new AbortController();
      sending.current = stop;
      setWriting(true);
      void writeDownSpoken(take, door?.link, stop.signal).then((got) => {
        if (sending.current === stop) sending.current = null;
        setWriting(false);
        if (!got) return;
        if ("error" in got) setServerSaid(got.error);
        else onTextRef.current(got.text);
      });
    },
    VOICE_NOTE_MAX_SECONDS,
    { words: false },
  );
  useEffect(() => () => sending.current?.abort(), []);
  // The applicant's own switch for writing recordings down (the application's voice card) is honoured here too.
  const serverReady = Boolean(door) && doorOn === true && auto && canRecord;
  const recording = recorder.recording;

  // Leaving the page must release the microphone.
  useEffect(() => () => { recRef.current?.abort?.(); }, []);

  const busy = listening || recording;
  useEffect(() => {
    if (!busy) return;
    const place = () => setBelow(noRoomAbove(host.current, firstUse ? 150 : 40));
    place();
    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [busy, firstUse]);

  // The first-use line stands over the box's corner, so it steps aside after a few seconds and the words can be seen landing.
  useEffect(() => {
    if (!firstUse) return;
    const hide = window.setTimeout(() => setFirstUse(false), FIRST_USE_MS);
    return () => window.clearTimeout(hide);
  }, [firstUse]);

  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const began = Date.now();
    const tick = window.setInterval(() => setSeconds((Date.now() - began) / 1000), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);

  // No engine and no server door (Firefox outside the application), or the page's policy denies the microphone: no button.
  if (!policyAllowsMic() || (!SR && !serverReady)) return null;

  const stop = () => {
    recRef.current?.stop?.();
    setListening(false);
  };

  const startServer = () => {
    setProblem(null);
    setServerSaid(null);
    void recorder.start();
    onListen?.();
    setFirstUse(!serverToldThisPage);
    serverToldThisPage = true;
  };

  // The engine did not answer: every box on the page stops asking it, and this one records for the server where it can.
  const engineFailed = () => {
    markEngineSilent();
    if (serverReady) startServer();
    else setProblem("silent");
  };

  const press = () => {
    if (recording) return recorder.stop();
    if (listening) return stop();
    if (serverReady && (silent || !SR)) return startServer();
    if (silent) return setProblem("silent");
    start();
  };

  const start = () => {
    // Whether this session ever started listening, and whether the person (or an error) ended it.
    let began = false;
    let ended = false;
    const rec = new SR();
    rec.lang = speechLang();
    rec.continuous = true;
    // Final results only: interim text fighting the member's own typing in
    // one input is worse than a beat of delay after each phrase.
    rec.interimResults = false;
    rec.onstart = rec.onaudiostart = () => {
      began = true;
    };
    rec.onresult = (e: any) => {
      began = true;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r.isFinal ? String(r[0]?.transcript ?? "").trim() : "";
        if (text) onTextRef.current(text);
      }
    };
    // The engine ends itself on silence or permission refusal; either way
    // the button must tell the truth about whether anyone is listening.
    // An end with no start, no word and no error, that nobody asked for, is an engine with no service behind it.
    rec.onend = () => {
      setListening(false);
      if (!began && !ended && recRef.current === rec) engineFailed();
    };
    rec.onerror = (e: any) => {
      ended = true;
      setListening(false);
      const code = String(e?.error ?? "");
      if (serviceMissing(code)) engineFailed();
      else setProblem(refusalOf(code));
    };
    // The person's stop, and leaving the page, are asked-for ends.
    const askedStop = rec.stop?.bind(rec);
    const askedAbort = rec.abort?.bind(rec);
    rec.stop = () => {
      ended = true;
      askedStop?.();
    };
    rec.abort = () => {
      ended = true;
      askedAbort?.();
    };
    recRef.current = rec;
    setProblem(null);
    try {
      rec.start();
      setListening(true);
      onListen?.();
      if (!toldBefore()) {
        setFirstUse(true);
        markTold();
      } else setFirstUse(false);
    } catch {
      setListening(false);
    }
  };

  // Escape stops listening, from the keyboard, where the button has focus.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Escape" && busy) {
      e.preventDefault();
      e.stopPropagation();
      if (recording) recorder.stop();
      else stop();
    }
  };

  // What a refusal means to the person holding the phone, in the language they read (Spanish phone QA, 15 Nov 2026).
  const said =
    problem === "blocked"
      ? t({ message: "The microphone is blocked for this site. Allow it in your browser settings to speak.", context: "mic button refusal" })
      : problem === "network"
        ? t({ message: "Speaking needs a connection. Typing works offline.", context: "mic button refusal" })
        : problem === "noMic"
          ? t({ message: "No microphone was found on this device.", context: "mic button refusal" })
          : problem === "silent"
            ? t({ message: "Your browser's speech service didn't answer, so spoken words can't be written down in this box. Type here, or try another browser.", context: "mic button refusal" })
            : null;
  // The recorder's own refusals, and the server's answer for the last take, in the reader's language.
  const shown: string | null =
    recorder.problem === "blocked"
      ? t({ message: "The microphone is blocked for this site. Allow it in your browser settings to speak.", context: "mic button refusal" })
      : recorder.problem === "noMic"
        ? t({ message: "No microphone was found on this device.", context: "mic button refusal" })
        : writing
          ? t({ message: "Writing your words down.", context: "mic button, while the village's server writes a recording down" })
          : serverSaid
            ? serverWords(serverSaid)
            : said;
  const label = busy ? t({ message: "Stop voice input", context: "mic button" }) : shown ?? t({ message: "Speak instead of typing", context: "mic button" });

  // What the browser does with the sound, said truthfully on the first recording (docs/TEXT_BOXES.md, "Privacy").
  const firstLine = recording ? t({
    message: "This box records you, and when you press stop the village's server has an AI service write your words down. The sound is never kept, and nothing is sent until you send it.",
    context: "mic button, the first recording the village's server writes down",
  }) : t({
    message: "Your browser's speech service turns what you say into words, and it may send the sound to the company that runs it. This village's server never receives the sound, only the words you keep. Speaking never sends or saves anything.",
    context: "mic button, the first recording",
  });
  /** The server's refusals, in the reader's language: the same sentences the application's voice card says. */
  function serverWords(said: string): string {
    if (said === TRANSCRIBE_WORDS.closed) return t({ message: "Applications are closed just now, so recordings can't be written down.", context: "voice transcription refusal" });
    if (said === TRANSCRIBE_WORDS.off) return t({ message: "Writing recordings down isn't switched on here. Type what you said instead.", context: "voice transcription refusal" });
    if (said === TRANSCRIBE_WORDS.tooMany) return t({ message: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.", context: "mic button, the server's refusal" });
    if (said === TRANSCRIBE_WORDS.busy) return t({ message: "A few recordings are being written down already. Try again in a moment.", context: "voice transcription refusal" });
    if (said === TRANSCRIBE_WORDS.heardNothing) return t({ message: "The service heard no words in this recording. Type what you said, or record again.", context: "voice transcription refusal" });
    if (said === VOICE_WORDS.tooBig) return t({ message: "One recording is too large. Record a shorter one.", context: "voice transcription refusal" });
    if (said === VOICE_WORDS.wrongType) return t({ message: "We couldn't read one of your recordings. Record it again.", context: "voice transcription refusal" });
    return t({ message: "We couldn't write this recording down just now. Try again in a moment, or type what you said.", context: "mic button, the server's refusal" });
  }
  const ghost = variant === "ghost";
  const rest = ghost ? "border-transparent bg-transparent text-muted-foreground hover:text-foreground" : "border-border bg-muted text-foreground hover:bg-background";

  // A title is invisible on a phone, so a refusal is also printed above the
  // button. Absolutely placed, so no call site's row changes shape. While it
  // listens, a dot and a clock sit there instead, and the first time, the line
  // that says where the sound goes.
  return (
    <span ref={host} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={press}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-label={fieldName ? `${label}: ${fieldName}` : label}
        aria-pressed={busy}
        title={label}
        // The bar's own colours, so the button re-themes with the village and reads in both modes (QA round 1 on #1885).
        // Listening is the gold-edged button, never a second gold fill beside Send, and its ring alone moves, only
        // where motion is welcome; the button itself holds still at full contrast (QA round 2: the pulse dipped to 2.61:1).
        className={`${/\babsolute\b/.test(className) ? "" : "relative"} shrink-0 size-11 rounded-xl flex items-center justify-center border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
          busy
            ? "border-2 border-notice bg-background text-notice"
            : rest
        } ${className}`}
      >
        {busy ? (
          <span aria-hidden="true" data-mic-listening="" className="pointer-events-none absolute -inset-1 rounded-[0.9rem] border-2 border-notice/60 motion-safe:animate-ping" />
        ) : null}
        {busy ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>
      {busy && (
        <span role="status" data-mic-recording={recording ? "server" : ""} className={`pointer-events-none absolute right-0 z-10 flex w-max max-w-64 flex-col items-end gap-1 ${below ? "top-full mt-2" : "bottom-full mb-2"}`}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-2.5 py-1 text-xs font-medium tabular-nums text-background shadow-sm">
            <span aria-hidden="true" className="size-2 rounded-full bg-destructive motion-safe:animate-pulse" />
            <span className="sr-only">{t({ message: "Listening. Press stop or Escape when you are done.", context: "mic button, while recording" })}</span>
            <span aria-hidden="true">{clockOf(seconds)}</span>
          </span>
          {firstUse ? <span className="w-64 rounded-lg bg-foreground px-3 py-2 text-xs leading-snug text-background shadow-sm">{firstLine}</span> : null}
        </span>
      )}
      {shown && !busy && (
        <span
          role="status"
          data-mic-said={problem ?? (writing ? "writing" : serverSaid ? "server" : "recorder")}
          className={`absolute right-0 w-56 rounded-lg bg-stone-800 px-3 py-2 text-xs leading-snug text-white shadow-lg z-10 ${below ? "top-full mt-2" : "bottom-full mb-2"}`}
        >
          {shown}
        </span>
      )}
    </span>
  );
}
