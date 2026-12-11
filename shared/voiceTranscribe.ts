/**
 * WRITING A TAKE DOWN ON THE SERVER (the lead, 17 Nov 2026: "It's okay for them
 * to reach an AI assistant, let's make it all work!" and "make sure they work
 * on all browsers"). The contract between the voice step on the public
 * application and server/routes/openProposalVoiceTranscribe.ts.
 *
 *   GET  /api/open-proposals/voice-transcribe          { on }
 *   POST /api/open-proposals/voice-transcribe          multipart: `voice` (one take or clip), `seconds`, `lang`, `link`, `kind` (take | clip)
 *                                                      -> { text }
 *
 * WHEN IT RUNS (the lead, 17 Nov 2026: "actually make it automatic and the
 * button is to turn it off!"). By itself, as soon as a take or a clip is
 * recorded, while "Write down my words automatically" stays on. That switch is
 * shown before recording, beside the line that says an AI service writes it
 * down, is on unless the applicant turns it off, and is remembered for their
 * visit. Turning it off stops every send and cancels one already running; each
 * take then offers "Write down my words" to press. The words come back to the
 * page, into "What we heard, in your words", where the applicant reads and
 * fixes them before Send; nothing they typed is overwritten. Nothing is stored
 * or logged on our side.
 *
 * WORKS WITH NO KEY. With no key typed, the server's own Whisper writes it down
 * where the image ships one (server/lib/voiceTranscription.ts, provider
 * `local`); a key for Groq (free tier) or OpenAI makes it faster. An admin
 * picks under Admin, Integrations, or chooses `off`, and then the GET says
 * `on: false`, nothing is drawn, and the step works exactly as before.
 *
 * CAPPED. One take is at most VOICE_NOTE_MAX_SECONDS long and VOICE_NOTE_MAX_BYTES
 * big, the same caps as Send. Each connection (or signed-in person) has an
 * hourly and a daily count, and the village a daily ceiling, every one failing
 * closed: each stands in front of a paid call.
 *
 * Pure, so the page and the server import it alike.
 */
import { VOICE_NOTE_MAX_SECONDS } from "./voiceNotes";
import { APPLY_TEXT } from "./applyLimits";

export const VOICE_TRANSCRIBE_PATH = "/api/open-proposals/voice-transcribe";

/** Takes one connection, or one signed-in person, may have written down in an hour: three takes, each tried twice. */
export const VOICE_TRANSCRIBE_PER_HOUR = 6;
/** The same, in a day. */
export const VOICE_TRANSCRIBE_PER_CONNECTION_DAY = 12;
/**
 * CLIPS HAVE THEIR OWN COUNT (the lead, 17 Nov 2026: it should "just work for
 * applicants mid-process"). A clip beside an answer is short, and with
 * writing down automatic an applicant records many, so clips are counted apart
 * from takes: a connection's clips never use up its takes' hour or day.
 */
export const VOICE_TRANSCRIBE_CLIPS_PER_HOUR = 20;
export const VOICE_TRANSCRIBE_CLIPS_PER_CONNECTION_DAY = 40;
/** Every clip written down for the whole village in a day, apart from the takes' 60: well inside Groq's free 2,000 requests a day, and nothing at all on the server's own Whisper. */
export const VOICE_TRANSCRIBE_CLIPS_PER_DAY = 200;

/**
 * DICTATION IN ANY BOX, FOR A SIGNED-IN PERSON (server/routes/openProposalVoiceTranscribe.ts). The voice button in
 * every text box records and this door writes the words down, wherever the village transcribes; the browser's own
 * speech service is used only where it cannot. A person, never an agent's account. Counts of its own, the same size
 * as an applicant's clips, so a member's dictation never uses up an application's.
 *
 *   GET  /api/voice/dictate    { on }    on: the village transcribes and the asker is a signed-in person
 *   POST /api/voice/dictate    multipart `voice`, `seconds`, `lang`    -> { text } | { text: "", note }
 */
export const VOICE_DICTATE_PATH = "/api/voice/dictate";
export const VOICE_DICTATE_PER_HOUR = VOICE_TRANSCRIBE_CLIPS_PER_HOUR;
export const VOICE_DICTATE_PER_PERSON_DAY = VOICE_TRANSCRIBE_CLIPS_PER_CONNECTION_DAY;
export const VOICE_DICTATE_PER_DAY = VOICE_TRANSCRIBE_CLIPS_PER_DAY;

/** Every take written down for the whole village in a day: at most 300 minutes of audio. */
export const VOICE_TRANSCRIBE_PER_DAY = 60;
/** Takes being written down at once, across the village. */
export const VOICE_TRANSCRIBE_AT_ONCE = 3;
/** The longest take that may be sent, with the page's own rounding allowed for. */
export const VOICE_TRANSCRIBE_MAX_SECONDS = VOICE_NOTE_MAX_SECONDS + 5;
/** The most words that come back for one take. */
export const VOICE_TRANSCRIBE_TEXT_MAX = APPLY_TEXT.transcribed;

export const TRANSCRIBE_WORDS = {
  consentLine: "Your recording is transcribed by an AI service so the team can read it. You can turn this off.",
  closed: "Applications are closed just now, so recordings can't be written down.",
  off: "Writing recordings down isn't switched on here. Type what you said instead.",
  tooMany: "That's a lot of recordings written down for one connection. Type what you said, or try again in an hour.",
  /** The same, for a signed-in person on the dictation door: their own count, never "a connection". */
  tooManyPerson: "You've had a lot of recordings written down for now. Type what you said, or try again later.",
  unavailable: "We couldn't write this recording down just now. Your recording is still kept. Try again in a moment, or type what you said.",
  busy: "A few recordings are being written down already. Try again in a moment.",
  tooLong: `Only takes up to ${VOICE_NOTE_MAX_SECONDS / 60} minutes can be written down.`,
  heardNothing: "The service heard no words in this recording. Type what you said, or record again.",
  /** The dictation door is for a signed-in person (VOICE_DICTATE_PATH). */
  signIn: "Sign in to have your words written down.",
  /** The recording held no sound at all (server/lib/voiceTranscription.ts SILENT_MAX_DB): nothing was sent to a service. */
  noSound: "We heard no sound in this recording. Check that your microphone is on and is the one your browser uses, then record again.",
} as const;

/*
 * WHICH SERVICE WRITES IT DOWN (the lead, 17 Nov 2026: "Look for other options
 * that are free ... find a better route (preferably free)"). An admin picks
 * under Admin, Integrations; keys stay in the secrets plane, sealed and
 * write-only (server/lib/voiceTranscription.ts names each provider's address).
 *
 *   auto    the first that is ready: the village's own speech server when its
 *           address is set (free, the lead's choice of 30 Nov 2026), then Groq
 *           (a free tier, key needed), then OpenAI (paid, key needed), then
 *           this server's own Whisper (no key, no cost per use, slower). If one
 *           fails, the next is tried.
 *   selfhosted   the village's own speech server, then this server's Whisper
 *           when the address is empty or the server cannot be reached.
 *   groq | openai | local   only that one.
 *   off     none: nothing is sent anywhere, and the page draws no AI line.
 */
export const TRANSCRIPTION_PROVIDER_IDS = ["selfhosted", "groq", "openai", "local"] as const;
export type TranscriptionProviderId = (typeof TRANSCRIPTION_PROVIDER_IDS)[number];
export const TRANSCRIPTION_CHOICES = ["auto", ...TRANSCRIPTION_PROVIDER_IDS, "off"] as const;
export type TranscriptionChoice = (typeof TRANSCRIPTION_CHOICES)[number];
export const DEFAULT_TRANSCRIPTION_CHOICE: TranscriptionChoice = "auto";

/** A choice as read from a setting or a request, falling back to the default. Never throws. */
export function transcriptionChoiceOf(raw: unknown): TranscriptionChoice {
  return (TRANSCRIPTION_CHOICES as readonly string[]).includes(String(raw)) ? (raw as TranscriptionChoice) : DEFAULT_TRANSCRIPTION_CHOICE;
}

/** Admin, Integrations: the picker's door. GET -> TranscriptionSettings; PUT { choice }. */
export const VOICE_TRANSCRIPTION_SETTINGS_PATH = "/api/admin/voice-transcription";

export interface TranscriptionProviderStatus {
  id: TranscriptionProviderId;
  /** Ready to take a recording now: a key is typed, or the model is installed here. */
  ready: boolean;
}

/*
 * THE VILLAGE'S OWN SPEECH SERVER (the lead, 30 Nov 2026: "a. sounds great! Let's do this!": self-hosted, free and
 * faster). Any OpenAI-compatible transcription server (faster-whisper behind speaches, for one; docs/SELF_HOSTED_SPEECH.md)
 * run as its own service. An admin types its address and model under Integrations; its key, when it has one, is a
 * sealed slot like every other. The address is dialled through the same guard as every outbound call
 * (server/lib/toolcheck.ts): https, and a public address only.
 */
export const SELF_HOSTED_DEFAULT_MODEL = "Systran/faster-whisper-small";
export const SELF_HOSTED_URL_MAX = 300;
export const SELF_HOSTED_MODEL_MAX = 120;

/** What the probe found at the address: answering, refusing the key, or not reached. */
export type SelfHostedReach = "ok" | "refused" | "unreachable";

export interface SelfHostedSettings {
  /** The base address as typed and cleaned, "" when none is set. */
  url: string;
  model: string;
  /** Whether a key is set in its slot (the key itself is never sent to a page). */
  keySet: boolean;
  /** What the probe found just now; null when no address is set. */
  reach: SelfHostedReach | null;
}

/** The refusals an address can meet, in the admin's words. */
export const SELF_HOSTED_WORDS = {
  notHttps: "The address must start with https://.",
  notAddress: "That is not a web address. Type the server's address, such as https://speech.example.org.",
  tooLong: "That address is too long.",
  withSecret: "Leave the key out of the address: it goes in its own card below, sealed.",
  badModel: "The model is a name such as Systran/faster-whisper-small, with letters, numbers, dots, dashes and slashes only.",
} as const;

/**
 * The base address an admin typed, cleaned: https only, no user, password, query or fragment, no trailing slash and
 * no trailing /v1 (the endpoint is added after). "" clears it. Never throws.
 */
export function selfHostedUrlOf(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const typed = typeof raw === "string" ? raw.trim() : "";
  if (!typed) return { ok: true, url: "" };
  if (typed.length > SELF_HOSTED_URL_MAX) return { ok: false, error: SELF_HOSTED_WORDS.tooLong };
  let u: URL;
  try {
    u = new URL(typed);
  } catch {
    return { ok: false, error: SELF_HOSTED_WORDS.notAddress };
  }
  if (u.protocol !== "https:") return { ok: false, error: SELF_HOSTED_WORDS.notHttps };
  if (u.username || u.password || u.search || u.hash) return { ok: false, error: SELF_HOSTED_WORDS.withSecret };
  if (!u.hostname) return { ok: false, error: SELF_HOSTED_WORDS.notAddress };
  const pathPart = u.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
  return { ok: true, url: `${u.protocol}//${u.host}${pathPart}` };
}

/** The model name, or the default for an empty one. */
export function selfHostedModelOf(raw: unknown): { ok: true; model: string } | { ok: false; error: string } {
  const typed = typeof raw === "string" ? raw.trim() : "";
  if (!typed) return { ok: true, model: SELF_HOSTED_DEFAULT_MODEL };
  if (typed.length > SELF_HOSTED_MODEL_MAX || !/^[A-Za-z0-9._/-]+$/.test(typed)) return { ok: false, error: SELF_HOSTED_WORDS.badModel };
  return { ok: true, model: typed };
}

export interface TranscriptionSettings {
  choice: TranscriptionChoice;
  /** The providers that would be asked, in order, for the choice as it stands. Empty means writing down is off. */
  order: TranscriptionProviderId[];
  providers: TranscriptionProviderStatus[];
  /** The village's own speech server: its address, model, whether a key is set, and whether it answers now. */
  selfHosted: SelfHostedSettings;
}

/*
 * WRITING DOWN A STORED RECORDING (the lead, 17 Nov 2026: "Transcribe them!
 * They've personally consented with me."). On Admin's applications panel and
 * the deciders' page, "Write down the words" beside each kept recording and
 * clip, and "Transcribe all waiting" on the panel. The words are saved with the
 * application, marked as an AI transcript, and go with the recording when it
 * goes (shared/voiceNotes.ts `written`).
 *
 *   POST /api/admin/open-proposals/:id/voice/:noteId/transcribe             -> { written }
 *   POST /api/governance/open-proposals/:id/voice/:noteId/transcribe        -> { written }
 *   POST /api/admin/open-proposals/voice/transcribe-waiting                 -> { started, waiting }
 */
export const voiceTranscribeAdminHref = (proposalId: string, noteId: string): string =>
  `/api/admin/open-proposals/${encodeURIComponent(proposalId)}/voice/${encodeURIComponent(noteId)}/transcribe`;
export const voiceTranscribeDeciderHref = (proposalId: string, noteId: string): string =>
  `/api/governance/open-proposals/${encodeURIComponent(proposalId)}/voice/${encodeURIComponent(noteId)}/transcribe`;
export const VOICE_TRANSCRIBE_WAITING_PATH = "/api/admin/open-proposals/voice/transcribe-waiting";

/** Stored recordings one person may have written down in an hour. */
export const VOICE_TRANSCRIBE_STORED_PER_HOUR = 40;
/** Stored recordings written down for the whole village in a day, apart from the applicants' own 60. */
export const VOICE_TRANSCRIBE_STORED_PER_DAY = 150;
/** The most recordings one "Transcribe all waiting" run takes on. */
export const VOICE_TRANSCRIBE_WAITING_MAX = 40;

export const STORED_TRANSCRIBE_WORDS = {
  tooMany: "That's a lot of recordings written down in an hour. Try again later.",
  dayFull: "The village has written down as many recordings as it may today. Try again tomorrow.",
  running: "Recordings are already being written down. They appear here as each one finishes.",
  unavailable: "We couldn't write this recording down just now. The recording is still kept. Try again in a moment.",
  off: "Writing recordings down isn't switched on. An admin can switch it on under Integrations.",
  heardNothing: "The service heard no words in this recording.",
} as const;

/*
 * AN ENGLISH VERSION OF A KEPT RECORDING (the lead, 11 Dec 2026: "need to be able to translate the spanish voice
 * notes for me to be able to read them"). Beside a written-down recording whose language is not English (or not
 * known), an admin may press "In English". The same service that writes recordings down makes it FROM THE
 * RECORDING, in its translate mode: on this server's own Whisper (whisper.cpp `--translate`) the recording never
 * leaves the server; a provider with a key is asked at its translations endpoint only when the admin's choice
 * already sends it the recordings. It is kept beside the written words (shared/voiceNotes.ts `english`), shown
 * marked as a machine translation, and nothing runs by itself: one press, one recording. It counts against the
 * same hour and day as writing down. Only who may write a recording down may ask for its English.
 *
 *   POST /api/admin/open-proposals/:id/voice/:noteId/english    -> { english } | { english: null, note } | { error, why }
 */
export const voiceEnglishAdminHref = (proposalId: string, noteId: string): string =>
  `/api/admin/open-proposals/${encodeURIComponent(proposalId)}/voice/${encodeURIComponent(noteId)}/english`;

/** Why an English version was not made, for the page to say in the reader's language. */
export type EnglishRefusal = "notWritten" | "tooLong" | "busy" | "unavailable";

export const STORED_ENGLISH_WORDS = {
  notWritten: "Write the recording down first, then ask for it in English.",
  tooLong: "This recording took too long to put into English. The recording and its words are still kept.",
  busy: "The village's transcriber is busy with other recordings. Try again in a few minutes.",
  unavailable: "We couldn't put this recording into English just now. The recording and its words are still kept. Try again in a moment.",
} as const satisfies Record<EnglishRefusal, string>;
