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
 * WHERE THE SOUND GOES. This village's server never receives the audio, only
 * the text the person keeps. But the BROWSER'S speech service does the
 * transcription, and in most browsers that is a cloud service: Chrome and
 * Android send the audio to Google, Safari to Apple (on-device for some
 * languages), Edge to Microsoft. Never describe this button as private or
 * say the speech is "sent nowhere"; say the browser's speech service turns it
 * into text.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Mic, Square } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { speechLang } from "@/lib/speechLang";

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

/** The engine's error codes this button explains; any other is not said. */
type Refusal = "blocked" | "network" | "noMic";
function refusalOf(code: string): Refusal | null {
  if (code === "not-allowed" || code === "service-not-allowed") return "blocked";
  if (code === "network") return "network";
  if (code === "audio-capture") return "noMic";
  return null;
}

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

  // Leaving the page must release the microphone.
  useEffect(() => () => { recRef.current?.abort?.(); }, []);

  useEffect(() => {
    if (!listening) return;
    const place = () => setBelow(noRoomAbove(host.current, firstUse ? 150 : 40));
    place();
    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [listening, firstUse]);

  // The first-use line stands over the box's corner, so it steps aside after a few seconds and the words can be seen landing.
  useEffect(() => {
    if (!firstUse) return;
    const hide = window.setTimeout(() => setFirstUse(false), FIRST_USE_MS);
    return () => window.clearTimeout(hide);
  }, [firstUse]);

  useEffect(() => {
    if (!listening) return;
    setSeconds(0);
    const began = Date.now();
    const tick = window.setInterval(() => setSeconds((Date.now() - began) / 1000), 1000);
    return () => window.clearInterval(tick);
  }, [listening]);

  if (!SR || !policyAllowsMic()) return null;

  const stop = () => {
    recRef.current?.stop?.();
    setListening(false);
  };

  const start = () => {
    const rec = new SR();
    rec.lang = speechLang();
    rec.continuous = true;
    // Final results only: interim text fighting the member's own typing in
    // one input is worse than a beat of delay after each phrase.
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r.isFinal ? String(r[0]?.transcript ?? "").trim() : "";
        if (text) onTextRef.current(text);
      }
    };
    // The engine ends itself on silence or permission refusal; either way
    // the button must tell the truth about whether anyone is listening.
    rec.onend = () => setListening(false);
    rec.onerror = (e: any) => {
      setListening(false);
      setProblem(refusalOf(String(e?.error ?? "")));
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
    if (e.key === "Escape" && listening) {
      e.preventDefault();
      e.stopPropagation();
      stop();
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
          : null;
  const label = listening ? t({ message: "Stop voice input", context: "mic button" }) : said ?? t({ message: "Speak instead of typing", context: "mic button" });

  // What the browser does with the sound, said truthfully on the first recording (docs/TEXT_BOXES.md, "Privacy").
  const firstLine = t({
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
        onClick={() => (listening ? stop() : start())}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-label={fieldName ? `${label}: ${fieldName}` : label}
        aria-pressed={listening}
        title={label}
        // The bar's own colours, so the button re-themes with the village and reads in both modes (QA round 1 on #1885).
        // Listening is the gold-edged button, never a second gold fill beside Send, and its ring alone moves, only
        // where motion is welcome; the button itself holds still at full contrast (QA round 2: the pulse dipped to 2.61:1).
        className={`${/\babsolute\b/.test(className) ? "" : "relative"} shrink-0 size-11 rounded-xl flex items-center justify-center border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
          listening
            ? "border-2 border-notice bg-background text-notice"
            : rest
        } ${className}`}
      >
        {listening ? (
          <span aria-hidden="true" data-mic-listening="" className="pointer-events-none absolute -inset-1 rounded-[0.9rem] border-2 border-notice/60 motion-safe:animate-ping" />
        ) : null}
        {listening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>
      {listening && (
        <span role="status" data-mic-recording="" className={`pointer-events-none absolute right-0 z-10 flex w-max max-w-64 flex-col items-end gap-1 ${below ? "top-full mt-2" : "bottom-full mb-2"}`}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-2.5 py-1 text-xs font-medium tabular-nums text-background shadow-sm">
            <span aria-hidden="true" className="size-2 rounded-full bg-destructive motion-safe:animate-pulse" />
            <span className="sr-only">{t({ message: "Listening. Press stop or Escape when you are done.", context: "mic button, while recording" })}</span>
            <span aria-hidden="true">{clockOf(seconds)}</span>
          </span>
          {firstUse ? <span className="w-64 rounded-lg bg-foreground px-3 py-2 text-xs leading-snug text-background shadow-sm">{firstLine}</span> : null}
        </span>
      )}
      {problem && !listening && (
        <span
          role="status"
          className={`absolute right-0 w-56 rounded-lg bg-stone-800 px-3 py-2 text-xs leading-snug text-white shadow-lg z-10 ${below ? "top-full mt-2" : "bottom-full mb-2"}`}
        >
          {said}
        </span>
      )}
    </span>
  );
}
