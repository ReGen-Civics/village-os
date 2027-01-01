/**
 * ONE RECORDING AT A TIME, WITH ITS WORDS (Rye, 14 Nov 2026; shared/voiceNotes.ts).
 *
 * MediaRecorder keeps the sound; while it runs, the browser's own speech
 * engine (the same one MicButton uses) writes down what it hears, shown live.
 * The recording stays on the device here and goes to the village only with
 * the applicant's tick. The live sound is heard by the browser's speech
 * service to write the words down (Google's in Chrome, Apple's in Safari;
 * MicButton says more).
 *
 * PHONES. iPhone Safari records MP4 and Android Chrome WebM; both have a speech
 * engine. Some phones cannot record and transcribe from one microphone at
 * once: then the engine fails with `audio-capture`, the recording carries on,
 * and `noWords` says so, so the card can tell the truth. Where the engine stops
 * itself on a pause (Chrome does), it is started again while recording lasts.
 *
 * NOTHING SAID IS LOST QUIETLY (an applicant, 17 Nov 2026: "I just recorded like
 * 5 minutes ... it doesn't seem to play back"). Whatever ends a recording, the
 * person's Stop, the time limit (VOICE_NOTE_MAX_SECONDS, 5 minutes a take since the lead's ruling of 28 Nov 2026,
 * or the village's clip length beside an answer), or the browser itself (the microphone
 * taken by another app, a phone call, the tab put away), the sound captured so
 * far becomes a take, the button comes back, and `problem` says what happened.
 * A take with no sound in it is said, never dropped in silence. Where the speech
 * engine takes the microphone from the recording (some phones mute the
 * recording's track), the engine is stopped and the recording keeps the
 * microphone: the recording is what must not be lost. A browser with no speech
 * engine at all (Firefox) is told so at the start, in `noWords`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { VOICE_NOTE_MAX_SECONDS } from "@shared/voiceNotes";
import { TAKE_WARN_SECONDS_LEFT } from "@shared/applyLimits";
import { speechLang } from "@/lib/speechLang";
import { LIVE_START_MS, VOICE_BITS_PER_SECOND, engineSilent, markEngineSilent, pickType, serviceMissing, watchForStarvation, type MicSilence } from "@/components/form/dictation";

/** The browser's speech engine, read when it is needed (so a test can stand one in). */
const speechEngine = (): any =>
  typeof window !== "undefined" ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) : undefined;

// The recording format is shared with the voice button's server take (components/form/dictation.ts).
export { VOICE_BITS_PER_SECOND, appleEngine, pickType } from "@/components/form/dictation";
import { startPieces, type PieceDoor, type Pieces } from "@/components/form/dictationPieces";
import { piecesRecording, piecesWritten } from "./voiceWriteDownStore";

/** The microphone may be used here: the page's Permissions-Policy, when the browser can say. */
function policyAllowsMic(): boolean {
  const fp = typeof document !== "undefined" ? (document as any).featurePolicy : undefined;
  if (!fp || typeof fp.allowsFeature !== "function") return true;
  try {
    return Boolean(fp.allowsFeature("microphone"));
  } catch {
    return true;
  }
}

/** What this browser can do: record a voice note, and write down speech. */
export function voiceSupport(): { record: boolean; words: boolean } {
  if (typeof window === "undefined" || !policyAllowsMic()) return { record: false, words: false };
  const record = typeof (window as any).MediaRecorder === "function" && typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
  return { record, words: !!speechEngine() };
}


/** While `when` holds, closing or reloading the page asks first (the browser's own question). A function is asked at that moment. */
export function useAskBeforeLeaving(when: boolean | (() => boolean)) {
  const now = useRef(when);
  now.current = when;
  const on = when !== false;
  useEffect(() => {
    if (!on) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (typeof now.current === "function" && !now.current()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [on]);
}

export interface FinishedTake {
  blob: Blob;
  seconds: number;
  /** What the engine wrote down during this take; empty when it could not listen. */
  words: string;
}

/**
 * What went wrong, said to the person: the microphone blocked or missing, the
 * browser ending the recording before they did (`cut`, the take is kept), the
 * time limit reached (`limit`, the take is kept), or a take with no sound in it
 * at all (`empty`, nothing to keep).
 */
export type RecorderProblem = "blocked" | "noMic" | "cut" | "empty" | "limit" | null;

/**
 * THE GENTLE WARNING (the ops request of 19 Nov 2026): once, when TAKE_WARN_SECONDS_LEFT remain, a short buzz where
 * the phone can (`navigator.vibrate`), and `warned` turns on so the page can say it. Only for a take long enough
 * that the warning is news, never at the start of a short clip. Never throws.
 */
export function shouldWarn(elapsed: number, limit: number, already: boolean): boolean {
  return !already && limit > TAKE_WARN_SECONDS_LEFT * 2 && limit - elapsed <= TAKE_WARN_SECONDS_LEFT;
}
export function buzz(): void {
  try {
    (navigator as Navigator & { vibrate?: (p: number | number[]) => boolean }).vibrate?.([120, 80, 120]);
  } catch {
    /* no vibration here */
  }
}

/**
 * `words: false` records without asking the speech engine at all: the voice button's fallback, used once the engine
 * is known to be silent on this page, where the server writes the words down instead (components/form/dictation.ts).
 */
export function useVoiceRecorder(onTake: (take: FinishedTake) => void, maxSeconds: number = VOICE_NOTE_MAX_SECONDS, { words: askEngine = true, pieces: piecesDoor = null }: { words?: boolean; pieces?: PieceDoor | null } = {}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState("");
  const [noWords, setNoWords] = useState(false);
  /** The live engine was stopped because the recording read as digital silence while it ran: the take came first. */
  const [starved, setStarved] = useState(false);
  /**
   * What the microphone's silence means, once a take (components/form/dictation.ts MicSilence): muted, nothing heard
   * yet from the named device, or sound lost after it was heard. Null while it sounds as it should. Never stops the take.
   */
  const [micSilence, setMicSilence] = useState<{ why: MicSilence; device: string | null } | null>(null);
  const unwatch = useRef<(() => void) | null>(null);
  const [problem, setProblem] = useState<RecorderProblem>(null);
  const [warned, setWarned] = useState(false);
  const warnedRef = useRef(false);
  const on = useRef(false);
  /** Who ended the recording: the person, the time limit, or (null) the browser itself. */
  const asked = useRef<"person" | "limit" | null>(null);
  const rec = useRef<any>(null);
  const engine = useRef<any>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  /** The hard stop, set for the limit itself, so a take ends at 5:00 and not on the next tick after it. */
  const cutoff = useRef<number | null>(null);
  const began = useRef(0);
  const finals = useRef("");
  const interim = useRef("");
  const hearing = useRef(true);
  /** Engine sessions in a row that ended without ever starting to listen or hearing a word. */
  const silentEnds = useRef(0);
  const onTakeRef = useRef(onTake);
  onTakeRef.current = onTake;
  const limit = useRef(maxSeconds);
  limit.current = maxSeconds;
  // Read when each take starts: the page may learn after its first draw that the server writes the words down.
  const askEngineRef = useRef(askEngine);
  askEngineRef.current = askEngine;
  // THE TAKE IN PIECES (components/form/dictationPieces.ts): only while the server writes takes down by itself, read
  // when each take starts. The switch turned off mid-take drops them (voiceWriteDownStore.ts piecesRecording).
  const piecesDoorRef = useRef(piecesDoor);
  piecesDoorRef.current = piecesDoor;
  const pieceRun = useRef<{ run: Pieces; cancel: () => void } | null>(null);
  const dropPieces = () => {
    const p = pieceRun.current;
    pieceRun.current = null;
    if (!p) return;
    piecesRecording.delete(p.cancel);
    p.run.cancel();
  };

  const release = () => {
    unwatch.current?.();
    unwatch.current = null;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    if (cutoff.current !== null) window.clearTimeout(cutoff.current);
    cutoff.current = null;
    try {
      engine.current?.abort?.();
    } catch {
      /* already stopped */
    }
    engine.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  // Leaving the page releases the microphone.
  useEffect(
    () => () => {
      asked.current = "person";
      on.current = false;
      dropPieces();
      try {
        if (rec.current?.state === "recording") rec.current.stop();
      } catch {
        /* already stopped */
      }
      release();
    },
    [],
  );

  // While a recording runs, leaving or reloading the page asks first: the sound is only on this page until Send.
  useAskBeforeLeaving(recording);

  const listen = () => {
    const SR = speechEngine();
    if (!SR || !hearing.current || !on.current) return;
    // Already found silent on this page (another box asked it): the recording carries on, and the card says no words will appear.
    if (engineSilent()) {
      hearing.current = false;
      setNoWords(true);
      return;
    }
    let began = false;
    const r = new SR();
    // An engine that never starts listening has no service behind it (components/form/dictation.ts LIVE_START_MS).
    const hang = window.setTimeout(() => {
      if (!began && on.current && hearing.current && engine.current === r) {
        markEngineSilent();
        hearing.current = false;
        try {
          r.abort?.();
        } catch {
          /* already stopped */
        }
        setNoWords(true);
      }
    }, LIVE_START_MS);
    r.lang = speechLang();
    r.continuous = true;
    r.interimResults = true;
    r.onstart = r.onaudiostart = () => {
      began = true;
      window.clearTimeout(hang);
    };
    r.onresult = (e: any) => {
      began = true;
      window.clearTimeout(hang);
      if (!on.current) return;
      let now = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const said = String(e.results[i]?.[0]?.transcript ?? "").trim();
        if (!said) continue;
        if (e.results[i].isFinal) finals.current = finals.current ? `${finals.current} ${said}` : said;
        else now = now ? `${now} ${said}` : said;
      }
      interim.current = now;
      setLive(`${finals.current}${now ? ` ${now}` : ""}`.trim());
    };
    r.onerror = (e: any) => {
      const code = String(e?.error ?? "");
      // No speech yet, or our own stop: nothing to say. Anything else means it cannot write down this take.
      if (code === "no-speech" || code === "aborted") return;
      if (serviceMissing(code)) markEngineSilent();
      hearing.current = false;
      if (on.current) setNoWords(true);
    };
    // The engine ends itself on a pause in some browsers: start it again while the recording lasts.
    r.onend = () => {
      window.clearTimeout(hang);
      // An engine with no service behind it (Opera, a Chromium without Google's) ends at once without a word or an
      // error. Restarted every 150ms it would spin for the whole take: twice in a row and it is let go, and every box on
      // the page knows (components/form/dictation.ts).
      if (!began && on.current && hearing.current) {
        silentEnds.current += 1;
        if (silentEnds.current >= 2) {
          markEngineSilent();
          hearing.current = false;
          setNoWords(true);
          return;
        }
      } else if (began) silentEnds.current = 0;
      // Words still unsettled when a session ends are kept, never dropped when the next one starts.
      if (interim.current) {
        finals.current = finals.current ? `${finals.current} ${interim.current}` : interim.current;
        interim.current = "";
      }
      if (on.current && hearing.current) window.setTimeout(listen, 150);
    };
    engine.current = r;
    try {
      r.start();
    } catch {
      hearing.current = false;
      setNoWords(true);
    }
  };

  const stopFor = (who: "person" | "limit") => {
    if (!on.current) return;
    asked.current = who;
    on.current = false;
    setRecording(false);
    try {
      engine.current?.stop?.();
    } catch {
      /* already stopped */
    }
    try {
      rec.current?.stop();
    } catch {
      release();
    }
  };
  const stop = useCallback(() => stopFor("person"), []);

  const start = useCallback(async () => {
    if (on.current) return;
    setProblem(null);
    setNoWords(false);
    setStarved(false);
    setMicSilence(null);
    setLive("");
    finals.current = "";
    interim.current = "";
    hearing.current = askEngineRef.current;
    silentEnds.current = 0;
    asked.current = null;
    warnedRef.current = false;
    setWarned(false);
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e: any) {
      setProblem(e?.name === "NotFoundError" || e?.name === "OverconstrainedError" ? "noMic" : "blocked");
      return;
    }
    stream.current = media;
    const type = pickType();
    const MR = (window as any).MediaRecorder;
    let r: any;
    try {
      r = type ? new MR(media, { mimeType: type, audioBitsPerSecond: VOICE_BITS_PER_SECOND }) : new MR(media, { audioBitsPerSecond: VOICE_BITS_PER_SECOND });
    } catch {
      try {
        // An engine that refuses the options records with its own.
        r = new MR(media);
      } catch {
        release();
        setProblem("noMic");
        return;
      }
    }
    const chunks: Blob[] = [];
    r.ondataavailable = (e: any) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    r.onstop = () => {
      // Ended by the browser, not by Stop or the limit: the button comes back, and the person is told.
      const ended = asked.current;
      on.current = false;
      setRecording(false);
      const seconds = Math.max(1, Math.min(limit.current, Math.round((Date.now() - began.current) / 1000)));
      const words = `${finals.current}${interim.current ? ` ${interim.current}` : ""}`.trim();
      // The last piece ends before the microphone is let go, so it keeps its last words.
      const p = pieceRun.current;
      pieceRun.current = null;
      if (p) piecesRecording.delete(p.cancel);
      const done = p?.run.finish();
      release();
      const blob = new Blob(chunks, { type: r.mimeType || type || "audio/webm" });
      if (p && done && blob.size > 0) piecesWritten.set(blob, { done, cancel: p.cancel });
      else p?.cancel();
      if (blob.size > 0) onTakeRef.current({ blob, seconds, words });
      if (blob.size === 0) setProblem("empty");
      else if (ended === "limit") setProblem("limit");
      else if (ended === null) setProblem("cut");
      setLive("");
      setElapsed(0);
    };
    // A recorder error ends the recording; what it captured is still kept by onstop.
    r.onerror = () => {
      try {
        if (r.state !== "inactive") r.stop();
      } catch {
        /* already stopped */
      }
    };
    for (const track of media.getAudioTracks?.() ?? []) {
      // The microphone gone (unplugged, taken by a call): stop, keeping what was said.
      track.addEventListener?.("ended", () => {
        try {
          if (r.state !== "inactive") r.stop();
        } catch {
          /* already stopped */
        }
      });
      // Some phones hand the microphone to the speech engine and mute the recording: the recording keeps it.
      track.addEventListener?.("mute", () => {
        if (!on.current || !hearing.current || !speechEngine()) return;
        hearing.current = false;
        try {
          engine.current.abort?.();
        } catch {
          /* already stopped */
        }
        engine.current = null;
        setNoWords(true);
      });
    }
    rec.current = r;
    began.current = Date.now();
    on.current = true;
    setElapsed(0);
    setRecording(true);
    r.start(1000);
    const door = piecesDoorRef.current;
    const run = door ? startPieces(media, door) : null;
    if (run) {
      const cancel = () => {
        run.cancel();
        if (pieceRun.current?.run === run) pieceRun.current = null;
      };
      pieceRun.current = { run, cancel };
      piecesRecording.add(cancel);
    }
    timer.current = window.setInterval(() => {
      const s = (Date.now() - began.current) / 1000;
      setElapsed(s);
      if (shouldWarn(s, limit.current, warnedRef.current)) {
        warnedRef.current = true;
        setWarned(true);
        buzz();
      }
      if (s >= limit.current) stopFor("limit");
    }, 250);
    // The limit, exactly (the lead, 17 Nov 2026: "cut them off at 5 min"): the interval above only notices on its next tick.
    cutoff.current = window.setTimeout(() => {
      setElapsed(limit.current);
      stopFor("limit");
    }, limit.current * 1000);
    // No speech engine at all (Firefox): the recording runs, and the person is told the words will not appear.
    if (!speechEngine() && askEngineRef.current) setNoWords(true);
    if (askEngineRef.current) listen();
    // THE TAKE COMES FIRST (components/form/dictation.ts): if the recording reads as digital silence while the live engine
    // runs, the engine is stopped and the recording keeps the microphone.
    unwatch.current = watchForStarvation(
      media,
      2000,
      () => {
        if (!on.current || !hearing.current || !engine.current) return;
        hearing.current = false;
        try {
          engine.current?.abort?.();
        } catch {
          /* already stopped */
        }
        engine.current = null;
        setStarved(true);
        setNoWords(true);
      },
      (why, device) => {
        if (on.current) setMicSilence({ why, device });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Whether this browser has a speech engine at all, so the card can say the right thing when no words come. */
  const [hasEngine] = useState(() => !!speechEngine());
  /** The seconds left in this take, whole, for the timer the page shows while it records. */
  const left = Math.max(0, Math.ceil(maxSeconds - elapsed));
  return { recording, elapsed, left, warned: recording && warned, live, noWords, starved, micSilence, problem, engine: hasEngine, start, stop };
}
