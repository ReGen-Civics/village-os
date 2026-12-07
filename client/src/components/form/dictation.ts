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
import { closeAudioContext } from "@/lib/closeAudio";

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
  closed: "Applications are closed just now, so recordings can't be written down.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  off: "Writing recordings down isn't switched on here. Type what you said instead.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  tooMany: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  tooManyPerson: "You've had a lot of recordings written down for now. Type what you said, or try again later.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  unavailable: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  busy: "A few recordings are being written down already. Try again in a moment.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  heardNothing: "The service heard no words in this recording. Type what you said, or record again.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  noSound: "We heard no sound in this recording. Check that your microphone is on and is the one your browser uses, then record again.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
  signIn: "Sign in to have your words written down.", // i18n-ok: key matched against the server's sentence, translated at draw time in ServerDictation.tsx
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

/**
 * HOW LONG WRITING A TAKE DOWN MAY TAKE, said while it is written (upgrade 4, 30 Nov 2026). Measured on the server's
 * own Whisper (4 cores, the image's model): 11 s took 3.4 s, 30 s 5.0 s, 60 s 10.2 s, 120 s 21.6 s, 290 s 58.4 s, about a
 * fifth of the take. A hosted service is faster, so this is an upper bound, said as one ("up to about"). Null for a take
 * short enough that the wait needs no words.
 */
export const WRITING_SAY_FROM_SECONDS = 8;
export function writingEstimateSeconds(takeSeconds: number): number | null {
  if (!Number.isFinite(takeSeconds) || takeSeconds <= 0) return null;
  const est = Math.ceil(takeSeconds * 0.2 + 2);
  return est >= WRITING_SAY_FROM_SECONDS ? est : null;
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

/* ── Live words while a server take records (the lead, 30 Nov 2026: "show live words as you talk where the browser
 * manages it, then replace them with the server's text when you stop") ── */

/** The browser's speech engine, read when it is needed (so a test can stand one in). */
export function speechEngineOf(): any {
  return typeof window !== "undefined" ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) : undefined;
}

/** How long an engine may take to start listening before it counts as silent. */
export const LIVE_START_MS = 4000;

/** Why live words stopped or never started: no engine or a silent one, the microphone refused it, or anything else. */
export type LiveFail = "none" | "silent" | "blocked" | "other";

/**
 * The browser engine's words, live, beside a recording the server will write down. It never touches the recording: a
 * failure ends the live words alone. `onWords` gets the settled words and the words still being heard. An engine that
 * ends without listening twice, or refuses for want of its service, is remembered as silent for the page.
 */
export function startLiveWords(opts: { lang: string; onWords: (settled: string, hearing: string) => void; onFail: (why: LiveFail) => void }): { stop: () => void } | null {
  const SR = speechEngineOf();
  if (!SR) {
    opts.onFail("none");
    return null;
  }
  if (engineSilent()) {
    opts.onFail("silent");
    return null;
  }
  let on = true;
  let settled = "";
  let silentEnds = 0;
  let current: any = null;
  const fail = (why: LiveFail) => {
    if (!on) return;
    on = false;
    try {
      current?.abort?.();
    } catch {
      /* already stopped */
    }
    opts.onFail(why);
  };
  const listen = () => {
    if (!on) return;
    let began = false;
    let r: any;
    // An engine that never starts listening (no start, no word, no end) has no service behind it either: measured in a
    // Chromium with no speech service, 11 s of a take with not one event (30 Nov 2026).
    const hang = window.setTimeout(() => {
      if (!began && on && current === r) {
        markEngineSilent();
        fail("silent");
      }
    }, LIVE_START_MS);
    try {
      r = new SR();
    } catch {
      return fail("other");
    }
    r.lang = opts.lang;
    r.continuous = true;
    r.interimResults = true;
    r.onstart = r.onaudiostart = () => {
      began = true;
      window.clearTimeout(hang);
    };
    r.onresult = (e: any) => {
      began = true;
      window.clearTimeout(hang);
      let hearing = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const said = String(e.results[i]?.[0]?.transcript ?? "").trim();
        if (!said) continue;
        if (e.results[i].isFinal) settled = settled ? `${settled} ${said}` : said;
        else hearing = hearing ? `${hearing} ${said}` : said;
      }
      if (on) opts.onWords(settled, hearing);
    };
    r.onerror = (e: any) => {
      const code = String(e?.error ?? "");
      if (code === "no-speech" || code === "aborted") return;
      if (serviceMissing(code)) {
        markEngineSilent();
        return fail("silent");
      }
      fail(code === "not-allowed" || code === "audio-capture" ? "blocked" : "other");
    };
    // The engine ends itself on a pause in some browsers: started again while the take lasts.
    r.onend = () => {
      window.clearTimeout(hang);
      if (!on) return;
      if (!began) {
        silentEnds += 1;
        if (silentEnds >= 2) {
          markEngineSilent();
          return fail("silent");
        }
      } else silentEnds = 0;
      window.setTimeout(listen, 150);
    };
    current = r;
    try {
      r.start();
    } catch {
      fail("other");
    }
  };
  listen();
  return {
    stop: () => {
      on = false;
      try {
        current?.stop?.();
      } catch {
        /* already stopped */
      }
    },
  };
}

/**
 * THE TAKE COMES FIRST. A browser engine and a recording on one microphone can starve the recording: takes reached
 * the server as digital silence and came back as "you" (30 Nov 2026). While live words run, this watches the
 * recording's own sound; when it reads as digital silence (every sample under DIGITAL_SILENCE) for `ms`, `onStarved`
 * runs once, and the caller stops the live words so the recording gets the microphone.
 *
 * WHAT THE SILENCE MEANS, SAID ONCE (the lead, 1 Dec 2026: "We hear no sound from your microphone" at 0:07 of a take on
 * his main browser, while Opera on the same machine worked). Digital silence alone does not prove a dead microphone: a
 * working one gives exact zeros during a pause where the browser's noise suppression is on, or while another capture
 * (the browser's own speech engine restarting, a call) holds the device. So `onSilence` names what it saw, once a take:
 *
 *   - `muted`: the track itself says muted (a mute key or switch, the system's settings, another app holding it) for
 *     `ms`. Read from the track, so it holds even where the level cannot be read.
 *   - `nothingYet`: not one sample above digital silence since the level could first be read, for NOTHING_YET_MS. A
 *     device that is slow to start is past it by then; what is left is the wrong input or a device giving nothing.
 *     The device's own name goes with it (`track.label`), so the person can see which one the browser chose.
 *   - `lost`: there was sound, then digital silence for LOST_MS. Never "no sound from your microphone": it was heard
 *     working. Said as a question of whether something else took it.
 *
 * A pause after speech is never called a dead microphone. Where the level cannot be read (no audio context), only the
 * track's muted flag is watched; a context the browser holds suspended is asked to resume once, and its silence counts
 * for nothing until it runs. The analyser is pulled through a silent gain to the output, because an engine may leave
 * a node that reaches no output unprocessed (WebKit is known to), and an unprocessed node reads as zeros. It may only
 * ever stop live words and say a sentence, never the take.
 */
export const DIGITAL_SILENCE = 1e-5;
export const NOTHING_YET_MS = 6000;
export const LOST_MS = 10000;
export type MicSilence = "muted" | "nothingYet" | "lost";
export function watchForStarvation(stream: MediaStream, ms: number, onStarved: () => void, onSilence?: (why: MicSilence, device: string | null) => void): () => void {
  const track: any = (stream as any)?.getAudioTracks?.()?.[0] ?? null;
  const device = (): string | null => (typeof track?.label === "string" && track.label.trim() ? track.label.trim() : null);
  let said = false;
  const say = (why: MicSilence) => {
    if (said) return;
    said = true;
    onSilence?.(why, device());
  };
  let mutedSince: number | null = null;
  const watchMute = () => {
    if (track?.muted === true) {
      mutedSince ??= Date.now();
      if (Date.now() - mutedSince >= ms) say("muted");
    } else mutedSince = null;
  };
  const AC = typeof window !== "undefined" ? ((window as any).AudioContext ?? (window as any).webkitAudioContext) : undefined;
  let ctx: any = null;
  let src: any = null;
  let analyser: any = null;
  let sink: any = null;
  if (AC) {
    try {
      ctx = new AC();
      src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      // Pulled to the output through a silent gain, so every engine processes it (see above).
      try {
        sink = ctx.createGain();
        sink.gain.value = 0;
        analyser.connect(sink);
        sink.connect(ctx.destination);
      } catch {
        sink = null;
      }
    } catch {
      closeAudioContext(ctx);
      ctx = null;
      analyser = null;
    }
  }
  const buf = analyser ? new Float32Array(analyser.fftSize) : null;
  let quietSince = Date.now();
  let readableSince: number | null = null;
  let heard = false;
  let fired = false;
  let resumed = false;
  const tick = window.setInterval(() => {
    watchMute();
    if (!ctx || !analyser || !buf) return;
    if (ctx.state !== "running") {
      // Started suspended (no gesture reached it): asked once to run. Until it does, its silence means nothing.
      if (!resumed) {
        resumed = true;
        try {
          void Promise.resolve(ctx.resume?.()).catch(() => undefined);
        } catch {
          /* cannot resume */
        }
      }
      quietSince = Date.now();
      return;
    }
    readableSince ??= Date.now();
    analyser.getFloatTimeDomainData(buf);
    let peak = 0;
    for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
    if (peak > DIGITAL_SILENCE) {
      heard = true;
      quietSince = Date.now();
      return;
    }
    const quiet = Date.now() - quietSince;
    if (!fired && quiet >= ms) {
      fired = true;
      onStarved();
    }
    if (!heard && Date.now() - readableSince >= NOTHING_YET_MS) say("nothingYet");
    else if (heard && quiet >= LOST_MS) say("lost");
  }, 250);
  return () => {
    window.clearInterval(tick);
    try {
      src?.disconnect();
      sink?.disconnect();
    } catch {
      /* already disconnected */
    }
    closeAudioContext(ctx);
  };
}

/** For a test: the engine answers again, and the doors are asked again. */
export function forgetEngineSilent(): void {
  silent = false;
  asked.clear();
}
