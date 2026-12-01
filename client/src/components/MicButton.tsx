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
 * THE SERVER FIRST (Rye, 30 Nov 2026: "get this working in every place"; components/form/dictation.ts). Wherever the
 * village writes recordings down, the button records and the server writes the words down: the application's own door
 * inside the application (its link, the applicant's switch), and the dictation door for a signed-in person anywhere
 * (voice/ServerDictation.tsx, fetched on the first press). No browser engine runs during such a take. Only where the
 * server cannot does the button ask the browser's engine, as below; an engine with no service behind it (Opera, a
 * Chromium without Google's) ends at once with no error, which the button notices, remembers for the page, and says.
 *
 * WHERE THE SOUND GOES. On the server-first path the recording goes to this
 * village's server, which has the transcription service an admin chose write it
 * down (Groq, OpenAI, or the server's own Whisper) and keeps nothing; the first
 * such recording on a page says so. On the engine path below, this village's
 * server never receives the audio, only the text the person keeps. There the
 * BROWSER'S speech service does the transcription, and in most browsers that is
 * a cloud service: Chrome and
 * Android send the audio to Google, Safari to Apple (on-device for some
 * languages), Edge to Microsoft. Never describe this button as private or
 * say the speech is "sent nowhere"; say the browser's speech service turns it
 * into text.
 */
import { lazy, Suspense, useContext, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Mic, Square } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { speechLang } from "@/lib/speechLang";
import { APPLICATION_WORDS_PATH, DictationDoorContext, LIVE_START_MS, PERSON_WORDS_PATH, canRecord, engineSilent, markEngineSilent, onEngineSilent, serverWritesDown, serviceMissing, signInToken } from "@/components/form/dictation";
import type { ServerDictationState } from "@/components/voice/ServerDictation";

/** The server take, fetched on the first press where the server writes words down. */
const ServerDictation = lazy(() => import("@/components/voice/ServerDictation"));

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

  // THE SERVER'S DOOR (components/form/dictation.ts): the application's inside the application, else a signed-in
  // person's. Asked once a page whether it writes words down, and only when it matters: as a finger or a pointer comes
  // to the button, or it takes focus, or it is pressed. A box that is only drawn asks nothing (a page's own requests
  // stay its own). Firefox is the one exception: with no engine at all, the answer decides whether a mic is drawn.
  const door = useContext(DictationDoorContext);
  const token = door ? null : signInToken();
  const path = door ? APPLICATION_WORDS_PATH : token ? PERSON_WORDS_PATH : null;
  const [serverOn, setServerOn] = useState<boolean | null>(path ? null : false);
  const [recordable] = useState(canRecord);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const askServer = async (): Promise<boolean> => {
    if (!path || !recordable) return false;
    const on = await serverWritesDown(path, token);
    if (alive.current) setServerOn(on);
    return on;
  };
  useEffect(() => {
    if (!SR && path && recordable) void askServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, token]);
  const serverFirst = Boolean(path) && serverOn === true && recordable;
  const silent = useSyncExternalStore(onEngineSilent, engineSilent, () => false);
  const [go, setGo] = useState(0);
  const [halt, setHalt] = useState(0);
  const [server, setServer] = useState<ServerDictationState>({ recording: false, said: null, why: null });
  const [serverTold, setServerTold] = useState(false);
  const recording = server.recording;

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
    if (!serverTold) return;
    const hide = window.setTimeout(() => setServerTold(false), FIRST_USE_MS);
    return () => window.clearTimeout(hide);
  }, [serverTold]);

  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const began = Date.now();
    const tick = window.setInterval(() => setSeconds((Date.now() - began) / 1000), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);

  // No way to listen at all (no engine and no server door here), or the page's policy denies the microphone: no button.
  if (!policyAllowsMic() || (!SR && !serverFirst)) return null;

  const stop = () => {
    recRef.current?.stop?.();
    setListening(false);
  };

  // A take for the server: the first one on the page says where the sound goes.
  const recordForServer = () => {
    setProblem(null);
    setGo((n) => n + 1);
  };

  // The engine did not answer: every box on the page stops asking it, and says so.
  const engineFailed = () => {
    markEngineSilent();
    setProblem("silent");
  };

  const press = async () => {
    if (recording) return setHalt((n) => n + 1);
    if (listening) return stop();
    // The server first, wherever it writes words down and (inside the application) the applicant left the switch on.
    const on = serverOn ?? (await askServer());
    if (path && on && recordable && (door?.allowed?.() ?? true)) return recordForServer();
    if (!SR || silent) return setProblem("silent");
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
    // An engine that never starts listening has no service behind it either (form/dictation.ts LIVE_START_MS): without
    // this the button stood "listening" with no words and no reason (the browser check, 30 Nov 2026).
    const hang = window.setTimeout(() => {
      if (!began && !ended && recRef.current === rec) {
        ended = true;
        try {
          rec.abort?.();
        } catch {
          /* already stopped */
        }
        setListening(false);
        engineFailed();
      }
    }, LIVE_START_MS);
    rec.onstart = rec.onaudiostart = () => {
      began = true;
      window.clearTimeout(hang);
    };
    rec.onresult = (e: any) => {
      began = true;
      window.clearTimeout(hang);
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
      window.clearTimeout(hang);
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
      if (recording) setHalt((n) => n + 1);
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
  // The server take's own words (voice/ServerDictation.tsx) come after the engine's.
  const shown = said ?? server.said;
  const label = busy ? t({ message: "Stop voice input", context: "mic button" }) : shown ?? t({ message: "Speak instead of typing", context: "mic button" });

  // What the browser does with the sound, said truthfully on the first recording (docs/TEXT_BOXES.md, "Privacy").
  const firstLine = recording ? t({
    message: "This box records you. When you press stop, the village's server has an AI service write your words down, and the sound is not kept. Your words wait in the box until you send them.",
    context: "mic button, the first recording the village's server writes down",
  }) : t({
    message: "Your browser's speech service turns what you say into words, and it may send the sound to the company that runs it. This village's server never receives the sound, only the words you keep. Speaking never sends or saves anything.",
    context: "mic button, the first recording",
  });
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
        onClick={() => void press()}
        onKeyDown={onKeyDown}
        // Ask the server ahead of the press, so the press itself never waits.
        onPointerEnter={() => void (serverOn === null && askServer())}
        onFocus={() => void (serverOn === null && askServer())}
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
          {/* Live words while a server take records, replaced by the server's text at the stop (the lead, 30 Nov 2026). */}
          {recording && (server.live || server.liveNote) ? (
            <span
              className="w-64 rounded-lg bg-foreground px-3 py-2 text-xs leading-snug text-background shadow-sm"
              data-mic-live={server.silence ? "silence" : server.live ? "words" : "note"}
              data-mic-silence={server.silence ?? undefined}
              aria-live="polite"
            >
              {/* What the microphone's silence means comes first: it is the one the person can act on now. */}
              {server.silence ? server.liveNote : server.live ? (server.live.length > 160 ? `…${server.live.slice(-160)}` : server.live) : server.liveNote}
            </span>
          ) : null}
          {(recording ? serverTold : firstUse) ? <span className="w-64 rounded-lg bg-foreground px-3 py-2 text-xs leading-snug text-background shadow-sm">{firstLine}</span> : null}
        </span>
      )}
      {path && go > 0 ? (
        <Suspense fallback={null}>
          <ServerDictation
            path={path}
            link={door?.link}
            token={token}
            go={go}
            halt={halt}
            onText={(words) => onTextRef.current(words)}
            onState={setServer}
            onRecording={() => {
              onListen?.();
              setServerTold(!serverToldThisPage);
              serverToldThisPage = true;
            }}
          />
        </Suspense>
      ) : null}
      {shown && !busy && (
        <span
          role="status"
          data-mic-said={problem ?? server.why ?? ""}
          className={`absolute right-0 w-56 rounded-lg bg-stone-800 px-3 py-2 text-xs leading-snug text-white shadow-lg z-10 ${below ? "top-full mt-2" : "bottom-full mb-2"}`}
        >
          {shown}
        </span>
      )}
    </span>
  );
}
