/**
 * A VOICE NOTE WITH AN APPLICATION (Rye, 14 Nov 2026: "store the voice note
 * and ... have the option in admin of hearing their voice note ... we LOVE
 * listening to your voice").
 *
 * On the public application an applicant may talk to us: one to three short
 * recordings, made in the browser. While they record, the browser's own speech
 * engine writes down what it hears, and they can correct that text.
 *
 * KEPT ONLY WITH THEIR TICK. Without `consent: true` nothing of the voice
 * leaves the phone: no recording and no transcript. With it, the recordings and
 * the transcript go with the application, for the people who decide it and
 * nobody else, and follow the proposal's own retention as its files do
 * (server/lib/proposalFiles.ts):
 *
 *   - never confirmed in 48 hours: deleted with the proposal;
 *   - anonymised (declined, withdrawn or undecided, 90 days on): removed;
 *   - and in every case 90 days after the decision, including for somebody who
 *     joined: their written application stays, their voice goes.
 *
 * AN AI SERVICE MAY WRITE A RECORDING DOWN (the lead, 17 Nov 2026: "It's
 * okay for them to reach an AI assistant, let's make it all work!"). Two ways
 * turn what they say into words, and the card says both:
 *
 *   - the browser's own speech service hears the LIVE sound while they talk
 *     (Google's in Chrome, Apple's in Safari; see MicButton);
 *   - where the browser has none (Firefox, some phones), or it caught too
 *     little, the applicant may press "Write down my words" and that one take
 *     goes to the village's transcription service, an AI service the village's
 *     admins switch on under Integrations (server/lib/voiceTranscription.ts,
 *     shared/voiceTranscribe.ts). The words come back to their page to read and
 *     fix before Send; the service's copy is not kept by us, and nothing is
 *     sent there while the service is off.
 *
 *   The words, as the applicant corrected them, may also be summarised by the
 *   village's AI guide into draft answers ("Draft my answers", shared/voiceDrafts.ts).
 *
 * THE KEPT RECORDING IS HEARD BY PEOPLE. Once sent with the application it is
 * served by two doors, to the deciders and to the village's admins (admin or
 * founder), and never to an agent caller or an assistant's tools
 * (server/lib/voiceForViewer.ts).
 *
 * A RECORDING IS WHAT ITS BYTES SAY: WebM, Ogg or MP4 audio, read from the
 * first bytes, never from the name or the browser's word for it.
 *
 * Pure, so the page and the server import it alike.
 */

import { APPLICATION_CLIP_SECONDS, APPLY_TEXT, CLIP_MAX_BYTES, CLIP_SECONDS_CEILING, CLIP_SECONDS_DEFAULT, CLIPS_CEILING, CLIPS_DEFAULT, CLIPS_PER_ANSWER, TAKE_MAX_BYTES, TAKE_MAX_SECONDS, TAKES_MAX } from "./applyLimits";

export const VOICE_NOTES_MAX = TAKES_MAX;
export const VOICE_NOTE_MAX_SECONDS = TAKE_MAX_SECONDS;
/**
 * A KEPT TAKE READS ITS OWN LENGTH. Takes sent from 19 to 28 Nov 2026 ran up to 7 minutes, before the 5-minute cap
 * (the lead, 28 Nov 2026), and their bytes are kept whole. Reading one back holds its seconds to this, the longest a
 * take has ever been, so the deciders see the length it has. A take sent now is held to VOICE_NOTE_MAX_SECONDS.
 */
export const VOICE_NOTE_KEPT_MAX_SECONDS = 420;
/** Five minutes of the largest phone recording, with headroom, under the transcription providers' 25 MB (shared/applyLimits.ts has the arithmetic). */
export const VOICE_NOTE_MAX_BYTES = TAKE_MAX_BYTES;
export const VOICE_TRANSCRIPT_MAX = APPLY_TEXT.heard;

export const VOICE_NOTE_KINDS = ["webm", "ogg", "m4a"] as const;
export type VoiceNoteKind = (typeof VOICE_NOTE_KINDS)[number];

export const VOICE_NOTE_TYPES: Record<VoiceNoteKind, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
};

/** A kept recording. The bytes are `<id>.<kind>` in the proposal's private folder. */
export interface VoiceNote {
  id: string;
  kind: VoiceNoteKind;
  /** How long the applicant's page timed it: at most VOICE_NOTE_MAX_SECONDS when sent, VOICE_NOTE_KEPT_MAX_SECONDS for a take kept from before 28 Nov 2026. */
  seconds: number;
  size: number;
  sha256: string;
}

/*
 * CLIPS BESIDE ANSWERS (Rye, 14 Nov 2026: "they can do micro recordings for each
 * answer"). Each written answer may carry short recordings of the applicant
 * saying it; its words go into that answer as they speak. Same tick, same
 * folder, same deletion and the same deciders as the main voice note.
 *
 * SEVERAL ON ONE ANSWER (the lead, 28 Nov 2026: "when people want to do more
 * they can add multiple clips to any text or question"): record again and the
 * new clip joins the ones already there, up to VOICE_CLIPS_PER_ANSWER beside one
 * answer, each counted toward the application's clip count
 * (org.voice_clips_max). Each runs up to VOICE_APPLICATION_CLIP_SECONDS, the
 * take's 5 minutes, whatever the village's clip length (org.voice_clip_seconds)
 * says; the numbers below are the platform's ceilings and defaults.
 */
export const VOICE_CLIPS_CEILING = CLIPS_CEILING;
export const VOICE_CLIP_SECONDS_CEILING = CLIP_SECONDS_CEILING;
export const VOICE_CLIPS_DEFAULT = CLIPS_DEFAULT;
export const VOICE_CLIP_SECONDS_DEFAULT = CLIP_SECONDS_DEFAULT;
export const VOICE_CLIP_MAX_BYTES = CLIP_MAX_BYTES;
export const VOICE_CLIPS_PER_ANSWER = CLIPS_PER_ANSWER;
export const VOICE_APPLICATION_CLIP_SECONDS = APPLICATION_CLIP_SECONDS;
/**
 * The words kept with one clip. A clip writes into the answer it sits beside, and the longest answer is "Why you,
 * and why now" (shared/openProposals.ts OPEN_WHY_MAX), so a clip keeps at least that many; voiceNotes.test.ts
 * holds the two together.
 */
export const VOICE_CLIP_WORDS_MAX = APPLY_TEXT.clipWords;

/** The village's limits on clips, as the form is told them. */
export interface VoiceClipLimits {
  max: number;
  seconds: number;
}
/** The application's limits before the server has said the village's count: the default count, and 5 minutes a clip. */
export const DEFAULT_CLIP_LIMITS: VoiceClipLimits = { max: VOICE_CLIPS_DEFAULT, seconds: VOICE_APPLICATION_CLIP_SECONDS };

/**
 * Limits as read from a setting or a response, held to the ceilings. Never throws. This is where a village's
 * `org.voice_clip_seconds` meets the 5-minute cap (the lead, 28 Nov 2026): the server reads the setting through it
 * (server/routes/openProposals.ts `clipLimits`) and the form reads the server's answer through it again
 * (client/src/pages/ProposeARole.tsx), so a value stored above VOICE_CLIP_SECONDS_CEILING records 5 minutes.
 */
export function clipLimitsOf(raw: unknown): VoiceClipLimits {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const max = o.max === undefined || o.max === null || o.max === "" ? NaN : Number(o.max);
  const seconds = Number(o.seconds);
  return {
    max: Number.isFinite(max) ? Math.max(0, Math.min(VOICE_CLIPS_CEILING, Math.floor(max))) : VOICE_CLIPS_DEFAULT,
    seconds: Number.isFinite(seconds) && seconds > 0 ? Math.max(10, Math.min(VOICE_CLIP_SECONDS_CEILING, Math.floor(seconds))) : VOICE_CLIP_SECONDS_DEFAULT,
  };
}

/**
 * The role application's clip limits: the village's count, held as `clipLimitsOf` holds it, and 5 minutes a clip
 * whatever the village's clip length says (the lead, 28 Nov 2026). The server tells the form these
 * (server/routes/openProposals.ts `clipLimits`) and judges a sent clip by them; the form reads the answer through
 * here again, so a stored clip length never shortens a clip on the application.
 */
export function applicationClipLimits(raw: unknown): VoiceClipLimits {
  return { max: clipLimitsOf(raw).max, seconds: VOICE_APPLICATION_CLIP_SECONDS };
}

/**
 * Which answer a clip belongs to. A closed set, so a clip's key never becomes a
 * path or free words on anybody's page: the answers a decider reads. It holds
 * every reference row the form offers (shared/applyLimits.ts APPLY_COUNTS.references,
 * six since 19 Nov 2026; the set stopped at three until 28 Nov 2026), so the
 * fourth to sixth "how you know them" take clips as the first three do.
 */
const CLIP_FIELD = /^(why|aim|story|based|languages|suggestion|value-(?:[1-9]|1[0-9]|2[0-4])-(?:title|done)|term-[a-z]{2,20}|reference-[1-6])$/;
export const isClipField = (v: unknown): v is string => typeof v === "string" && CLIP_FIELD.test(v);

/** The answer a clip belongs to, as the deciders read it. */
export function clipFieldLabel(field: string): string {
  const value = /^value-(\d+)-(title|done)$/.exec(field);
  if (value) return value[2] === "title" ? `Value ${value[1]}: what they will bring` : `Value ${value[1]}: how we will know it is done`;
  const ref = /^reference-(\d)$/.exec(field);
  if (ref) return `Reference ${ref[1]}: how they know them`;
  if (field.startsWith("term-")) return `A term to talk through (${field.slice(5)})`;
  const named: Record<string, string> = {
    why: "Why you, and why now",
    aim: "Their aim in this role",
    story: "Their story with us",
    based: "Where they are based",
    languages: "Languages they work in",
    suggestion: "A suggestion for the role card",
  };
  return named[field] ?? "An answer";
}

/**
 * Each clip's label as the deciders read it, in the order the clips were sent, numbered where one answer carries
 * several: "Why you, and why now (clip 2 of 3)".
 */
export function clipLabels(clips: ReadonlyArray<{ field: string }>): string[] {
  const total = new Map<string, number>();
  for (const c of clips) total.set(c.field, (total.get(c.field) ?? 0) + 1);
  const seen = new Map<string, number>();
  return clips.map((c) => {
    const n = (seen.get(c.field) ?? 0) + 1;
    seen.set(c.field, n);
    const of = total.get(c.field) ?? 1;
    return of > 1 ? `${clipFieldLabel(c.field)} (clip ${n} of ${of})` : clipFieldLabel(c.field);
  });
}

/** The clips as the deciders' pages and Admin serve them: every one, each with its numbered label and its door. */
export function servedClips(clips: ReadonlyArray<VoiceClip>, href: (id: string) => string): Array<{ id: string; field: string; label: string; seconds: number; words: string; href: string }> {
  const labels = clipLabels(clips);
  return clips.map((c, i) => ({ id: c.id, field: c.field, label: labels[i], seconds: c.seconds, words: c.words, href: href(c.id) }));
}

/** A kept clip: a recording, the answer it belongs to, and the words heard while it ran. */
export interface VoiceClip extends VoiceNote {
  field: string;
  words: string;
}

/**
 * A kept recording written down by an AI service after it was sent, at an
 * admin's or a decider's press (the lead, 17 Nov 2026: "Transcribe them!
 * They've personally consented with me."; shared/voiceTranscribe.ts). Always
 * shown as an AI transcript, never as the applicant's own words, and it goes
 * with the recording: `clearVoiceOf` takes the whole voice part.
 */
export interface WrittenWords {
  text: string;
  /** When it was written down, ISO. */
  at: string;
  /** Which service wrote it down (shared/voiceTranscribe.ts TranscriptionProviderId). */
  by: string;
  /** The language the service heard, two or three letters ("es"), when it said; absent when it did not. */
  lang?: string;
  /**
   * An English version, made from the recording at an admin's press (the lead, 11 Dec 2026: "need to be able to
   * translate the spanish voice notes for me to be able to read them"; shared/voiceTranscribe.ts STORED_ENGLISH_WORDS).
   * Always shown as a machine translation. Writing the recording down again drops it, since it was made beside
   * the words it replaces.
   */
  english?: EnglishWords;
}

/** A machine translation into English of one kept recording. */
export interface EnglishWords {
  text: string;
  /** When it was made, ISO. */
  at: string;
  /** Which service made it (TranscriptionProviderId). */
  by: string;
}

/** What the proposal keeps: the tick, the recordings and the words the browser heard, as the applicant corrected them. */
export interface StoredVoice {
  consent: true;
  notes: VoiceNote[];
  transcript: string;
  /** Clips beside answers, when they recorded any. */
  clips?: VoiceClip[];
  /** AI transcripts of kept recordings and clips, by recording id. */
  written?: Record<string, WrittenWords>;
}

/** The most words one AI transcript of a kept recording holds. */
export const VOICE_WRITTEN_MAX = APPLY_TEXT.written;
const WRITTEN_BY = /^[a-z]{2,12}$/;

/** The AI transcripts kept with a voice part, only for recordings it still holds. Never throws. */
export function writtenWordsOf(raw: unknown, ids: ReadonlySet<string>): Record<string, WrittenWords> {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, WrittenWords> = {};
  for (const [id, w] of Object.entries(o)) {
    if (!VOICE_NOTE_ID.test(id) || !ids.has(id) || !w || typeof w !== "object") continue;
    const one = w as Record<string, unknown>;
    const text = typeof one.text === "string" ? one.text.slice(0, VOICE_WRITTEN_MAX) : "";
    const at = typeof one.at === "string" && !Number.isNaN(Date.parse(one.at)) ? one.at : "";
    const by = typeof one.by === "string" && WRITTEN_BY.test(one.by) ? one.by : "";
    if (!(text.trim() && at && by)) continue;
    const lang = typeof one.lang === "string" && WRITTEN_LANG.test(one.lang) ? one.lang : "";
    const english = englishWordsOf(one.english);
    out[id] = { text, at, by, ...(lang ? { lang } : {}), ...(english ? { english } : {}) };
  }
  return out;
}
const WRITTEN_LANG = /^[a-z]{2,3}$/;

/** A kept English version, or null when it is not a whole one. Never throws. */
export function englishWordsOf(raw: unknown): EnglishWords | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const one = raw as Record<string, unknown>;
  const text = typeof one.text === "string" ? one.text.slice(0, VOICE_WRITTEN_MAX) : "";
  const at = typeof one.at === "string" && !Number.isNaN(Date.parse(one.at)) ? one.at : "";
  const by = typeof one.by === "string" && WRITTEN_BY.test(one.by) ? one.by : "";
  return text.trim() && at && by ? { text, at, by } : null;
}

/** One clip as the form describes it beside its bytes. */
export interface SentClip {
  field: string;
  seconds: number;
  words: string;
}

/** What the form sends beside the recordings: the tick, each recording's length, the transcript, and each clip's answer, length and words. */
export interface SentVoice {
  consent: boolean;
  seconds: number[];
  transcript: string;
  clips?: SentClip[];
}

export const VOICE_NOTE_ID = /^pv-[0-9a-f]{16}$/;

/** The deciders' door for one recording. */
export const voiceNoteHref = (proposalId: string, noteId: string): string =>
  `/api/governance/open-proposals/${encodeURIComponent(proposalId)}/voice/${encodeURIComponent(noteId)}`;

/** The kind a recording's own first bytes say it is, or null. */
export function voiceNoteKind(bytes: Uint8Array): VoiceNoteKind | null {
  if (bytes.length < 12) return null;
  // EBML header: WebM (Chrome, Android, Firefox).
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  // "OggS": Ogg (older Firefox).
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return "ogg";
  // "ftyp" at offset 4: an MP4 container (Safari on iPhone and Mac).
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return "m4a";
  return null;
}

/** The kind a browser's recording type maps to, for naming the upload. The server reads the bytes again. */
export function voiceKindOfType(type: string): VoiceNoteKind {
  const t = type.toLowerCase();
  if (t.includes("mp4") || t.includes("aac") || t.includes("m4a")) return "m4a";
  if (t.includes("ogg")) return "ogg";
  return "webm";
}

export const VOICE_WORDS = {
  inviteTitle: "We love hearing your voice.",
  inviteBody:
    "If you like, talk to us for a few minutes: who you are, why this role, and what you would bring. We turn what you say into answers you can edit.",
  record: "Record",
  recordAnother: "Record another",
  stop: "Stop recording",
  skip: "Skip, I'll type",
  reopen: "Talk to us instead",
  heardLabel: "What we heard, in your words",
  heardHint: "Your browser's speech service turns what you say into text as you talk: Google's in Chrome, Apple's in Safari. Fix anything it got wrong.",
  consent: "Keep my voice recordings with my proposal. The people who decide it and the village's admins will listen to them.",
  kept: "Only the people who decide your proposal and the village's admins hear them. We delete them with your proposal, and at the latest 90 days after we decide.",
  notKept: "Without the tick, your recordings are not sent. They stay on this page until you close it.",
  /** Where the village's server writes the take down (#2044): no browser speech service is used while recording. */
  heardHintServer: "When you stop, the village's server has an AI service write down what you said. Fix anything it got wrong.",
  /**
   * Before the tick comes off (Rye, 30 Nov 2026: "This should be checked automatically and give a warning if they try
   * to uncheck it. With it off we don't get anything especially if dictation isn't working.").
   */
  keepWarn: "Without your recordings, the people deciding hear nothing you said, and nothing you said here is sent, not even the words written down. If the words didn't come through, your answers may arrive empty.",
  keepThem: "Keep them",
  uncheckAnyway: "Uncheck anyway",
  // Clips beside answers.
  clipRecord: "Record this answer",
  clipStop: "Stop",
  clipAnother: "Record another clip",
  clipRemove: "Remove clip",
  clipLabel: "Your voice for this answer",
  clipsFull: (max: number) => `You've recorded ${max} clips, the most one proposal holds. Remove one to record another.`,
  clipsFullHere: `This answer has ${VOICE_CLIPS_PER_ANSWER} clips, the most one answer holds. Remove one to record another.`,
  tooManyClips: (max: number) => `Send up to ${max} clips beside your answers.`,
  tooManyClipsHere: `Send up to ${VOICE_CLIPS_PER_ANSWER} clips beside one answer.`,
  clipTooLong: (seconds: number) => (seconds % 60 === 0 ? `Keep each clip under ${seconds / 60} minutes.` : `Keep each clip under ${seconds} seconds.`),
  noTranscribe: "This phone can't write down your words while it records. Your recording is fine; use the mic on each answer for the text.",
  micBlocked: "The microphone is blocked for this site. Allow it in your browser settings, or type your answers.",
  noMic: "No microphone was found on this device. Typing works just as well.",
  nearEnd: "About 30 seconds left in this recording.",
  // When a recording ends or plays other than as planned (an applicant, 17 Nov 2026): what happened, and what to do.
  noEngine: "This browser doesn't write down your words as you speak. Your recording is kept, and you can type what you said in the box under it.",
  /** Where the village's server writes the take down and the browser shows no live words (none, or a silent one). */
  liveNone: "Live words aren't available in this browser. Keep talking: the village's server writes your words down when you stop.",
  /** The live words were stopped because the recording read as silent while they ran: the take came first. */
  liveStopped: "Live words stopped so your recording comes through clearly. Keep talking: your words appear when you stop.",
  /** The take reads as digital silence: the microphone itself gives nothing. Said while they record, so they can fix it. */
  deadMic: "We hear no sound from your microphone. Check that it is on and is the one your browser uses.",
  reachedLimit: `That's ${VOICE_NOTE_MAX_SECONDS / 60} minutes, the most for one recording. Your words are kept. Record again to add more.`,
  cutShort: "The recording stopped before you pressed Stop, perhaps because another app needed the microphone. What you said until then is kept below: play it back, and record another if anything is missing.",
  emptyTake: "No sound reached the recording, so there is nothing to keep. Check that your microphone is on, then record again.",
  cantPlay: "This browser can't play the recording back here. It is still kept, and it goes with your proposal when you tick below. You can save a copy to this device.",
  saveCopy: "Save a copy",
  heardNothing: "Your browser didn't write any words down this time. Type a few lines about what you said, or leave this empty: your recording is enough.",
  // Refusals, each with what to do.
  tooMany: `Send up to ${VOICE_NOTES_MAX} recordings.`,
  tooBig: "One recording is too large. Record a shorter one.",
  tooLong: `Keep each recording under ${VOICE_NOTE_MAX_SECONDS / 60} minutes.`,
  wrongType: "We couldn't read one of your recordings. Record it again.",
  needConsent: "Tick that we may keep your voice note, or remove the recordings.",
  transcriptTooLong: `Keep what we heard under ${VOICE_TRANSCRIPT_MAX} characters.`,
  clipWordsTooLong: `Keep the words with each clip under ${VOICE_CLIP_WORDS_MAX} characters.`,
  // The deciders' page.
  heardHeading: "Their voice",
  heardNote: "Only the people who decide this proposal and the village's admins hear it. It is deleted with the proposal, and at the latest 90 days after the decision.",
  listen: "Listen",
  transcriptFold: "What the browser heard (their words, not checked)",
  unplayable: "This recording didn't play. Try again in a moment.",
} as const;

/** A length in seconds as people say it: "3:07". */
export function voiceLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The voice part a form sent, judged against how many recordings came with it.
 * Nothing sent and no recordings: no voice. Recordings or words without the tick: refused.
 */
export function parseSentVoice(
  raw: unknown,
  recordings: number,
  clipCount = 0,
  limits: VoiceClipLimits = DEFAULT_CLIP_LIMITS,
): { ok: true; value: SentVoice | null } | { ok: false; error: string } {
  const anyBytes = recordings > 0 || clipCount > 0;
  if (raw === undefined || raw === null) return anyBytes ? { ok: false, error: VOICE_WORDS.needConsent } : { ok: true, value: null };
  const o = typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const transcript = String(typeof o.transcript === "string" ? o.transcript : "").trim();
  const seconds = Array.isArray(o.seconds) ? o.seconds.map((n) => Number(n)) : [];
  const rawClips = Array.isArray(o.clips) ? o.clips : [];
  if (o.consent !== true) return anyBytes || transcript || rawClips.length ? { ok: false, error: VOICE_WORDS.needConsent } : { ok: true, value: null };
  if (recordings > VOICE_NOTES_MAX) return { ok: false, error: VOICE_WORDS.tooMany };
  if (transcript.length > VOICE_TRANSCRIPT_MAX) return { ok: false, error: VOICE_WORDS.transcriptTooLong };
  if (seconds.length !== recordings || seconds.some((n) => !Number.isFinite(n) || n <= 0 || n > VOICE_NOTE_MAX_SECONDS + 5)) {
    return { ok: false, error: VOICE_WORDS.tooLong };
  }
  // Clips: each naming an answer the form has, up to VOICE_CLIPS_PER_ANSWER beside one answer (the lead, 28 Nov
  // 2026), within the village's count and the application's length.
  if (clipCount > limits.max || rawClips.length !== clipCount) return { ok: false, error: VOICE_WORDS.tooManyClips(limits.max) };
  const clips: SentClip[] = [];
  for (const c of rawClips) {
    const one = c && typeof c === "object" ? (c as Record<string, unknown>) : {};
    const s = Number(one.seconds);
    if (!isClipField(one.field)) return { ok: false, error: VOICE_WORDS.wrongType };
    if (clips.filter((x) => x.field === one.field).length >= VOICE_CLIPS_PER_ANSWER) return { ok: false, error: VOICE_WORDS.tooManyClipsHere };
    if (!Number.isFinite(s) || s <= 0 || s > limits.seconds + 5) return { ok: false, error: VOICE_WORDS.clipTooLong(limits.seconds) };
    // Refused whole when too long, never kept cut (the ops request of 19 Nov 2026: never cut silently).
    const words = String(typeof one.words === "string" ? one.words : "").trim();
    if (words.length > VOICE_CLIP_WORDS_MAX) return { ok: false, error: VOICE_WORDS.clipWordsTooLong };
    clips.push({ field: one.field, seconds: Math.min(limits.seconds, Math.max(1, Math.round(s))), words });
  }
  if (recordings === 0 && clipCount === 0 && !transcript) return { ok: true, value: null };
  return {
    ok: true,
    value: { consent: true, seconds: seconds.map((n) => Math.min(VOICE_NOTE_MAX_SECONDS, Math.round(n))), transcript, ...(clips.length ? { clips } : {}) },
  };
}

/** A stored voice part as it reads, whatever was stored. Null when there is none. Never throws. */
export function storedVoiceOf(raw: unknown): StoredVoice | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || o.consent !== true) return null;
  const notes = (Array.isArray(o.notes) ? o.notes : [])
    .map((n: any): VoiceNote | null =>
      n && typeof n === "object" && VOICE_NOTE_ID.test(String(n.id)) && VOICE_NOTE_KINDS.includes(n.kind) && /^[0-9a-f]{64}$/.test(String(n.sha256))
        ? { id: String(n.id), kind: n.kind, seconds: Math.max(0, Math.min(VOICE_NOTE_KEPT_MAX_SECONDS, Number(n.seconds) || 0)), size: Math.max(0, Number(n.size) || 0), sha256: String(n.sha256) }
        : null,
    )
    .filter((n): n is VoiceNote => !!n)
    .slice(0, VOICE_NOTES_MAX);
  const transcript = String(typeof o.transcript === "string" ? o.transcript : "").slice(0, VOICE_TRANSCRIPT_MAX);
  const clips = (Array.isArray(o.clips) ? o.clips : [])
    .map((c: any): VoiceClip | null =>
      c && typeof c === "object" && VOICE_NOTE_ID.test(String(c.id)) && VOICE_NOTE_KINDS.includes(c.kind) && /^[0-9a-f]{64}$/.test(String(c.sha256)) && isClipField(c.field)
        ? {
            id: String(c.id),
            kind: c.kind,
            field: c.field,
            seconds: Math.max(0, Math.min(VOICE_CLIP_SECONDS_CEILING, Number(c.seconds) || 0)),
            size: Math.max(0, Number(c.size) || 0),
            sha256: String(c.sha256),
            words: String(typeof c.words === "string" ? c.words : "").slice(0, VOICE_CLIP_WORDS_MAX),
          }
        : null,
    )
    .filter((c): c is VoiceClip => !!c)
    .slice(0, VOICE_CLIPS_CEILING);
  if (!notes.length && !transcript.trim() && !clips.length) return null;
  const written = writtenWordsOf(o.written, new Set([...notes.map((n) => n.id), ...clips.map((c) => c.id)]));
  return { consent: true, notes, transcript, ...(clips.length ? { clips } : {}), ...(Object.keys(written).length ? { written } : {}) };
}
