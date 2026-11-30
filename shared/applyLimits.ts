/**
 * EVERY LIMIT ON THE APPLICATION, IN ONE PLACE (the ops request of 19 Nov 2026: "room for 8 minutes of talking,
 * shown and never cut"). The form, the server's parsers, the upload routes, the transcription door and the
 * database columns all read these numbers; the older names (OPEN_WHY_MAX, GOAL_LIMITS, VOICE_NOTE_MAX_SECONDS and
 * the rest) are kept as aliases of them so nothing that imports the old name drifts from this file.
 *
 * HOW THEY WERE SIZED (ops, 19 Nov 2026):
 *   - "Why you, and why now" holds 8,000 characters.
 *   - Every other limit an applicant or a member meets is three times what it was.
 *   - A box that takes voice (it has the mic, or a clip beside it) holds at least VOICE_BOX_FLOOR, about seven
 *     minutes of talking, where tripling would give less.
 *   - One take records for 5 minutes (the lead, 28 Nov 2026: "we will personally listen to voice notes under 5
 *     min"; it was 7 from 19 Nov): one value, TAKE_MAX_SECONDS, read by the recorder, the server, the transcription
 *     door and every line of copy. The boxes above are a different limit and keep their seven minutes of words.
 *
 * WHAT DID NOT MOVE, AND WHY:
 *   - Rate and abuse caps (tries an hour per connection, per address, the village's hourly ceiling, transcriptions
 *     a day). They count people and paid calls, not the size of an answer.
 *   - How MANY files, takes and clips one post carries moved on its own, later the same day (the lead, 19 Nov 2026:
 *     "double the limits"): six files, six takes, 24 clips by default and 48 at the ceiling. That became safe once
 *     uploads stream to disk (server/lib/uploadDisk.ts): what a post costs the server is disk, and a post's memory
 *     no longer grows with how many parts it carries.
 *   - A name and an email address: identity, not an answer (an address is held to 254 by the mail standard, and the
 *     name column is varchar(120)).
 *   - Ids, keys, dates and time zones.
 *
 * Pure: no clock, no pool, no browser. It imports nothing, so every shared module may import it.
 */

/** About how many characters a minute of talking writes (seven minutes is about 1,000 to 1,150 words). */
export const SPEECH_CHARS_PER_MINUTE = 1050;
/** The least a box that takes voice holds: about seven minutes of talking. */
export const VOICE_BOX_FLOOR = 7500;
/** Three times the old limit, and never less than the floor for a box that takes voice. */
const voiceBox = (old: number): number => Math.max(old * 3, VOICE_BOX_FLOOR);

/* ── Recording ─────────────────────────────────────────────────────────── */

/**
 * One take: 5 minutes, because a person from the team listens to every one (the lead, 28 Nov 2026; it was 7 from
 * 19 Nov). The one value the recorder, the server, transcription and the copy read.
 */
export const TAKE_MAX_SECONDS = 5 * 60;
/** Takes one application carries (was 3, doubled by the lead, 19 Nov 2026). */
export const TAKES_MAX = 6;
/**
 * A clip's length by default: 3 minutes (the lead, 28 Nov 2026: "Let's set the default to 3 min"). The village's
 * `org.voice_clip_seconds` ships at this value, and applyLimits.test.ts holds the two equal.
 */
export const CLIP_SECONDS_DEFAULT = 180;
/**
 * The longest a clip may run, whatever the village set: the take's 5 minutes. `clipLimitsOf` (shared/voiceNotes.ts)
 * holds the village's `org.voice_clip_seconds` to it where the setting is read, so a village stored above it records
 * 5 minutes, with no migration.
 */
export const CLIP_SECONDS_CEILING = TAKE_MAX_SECONDS;
/**
 * A clip on the role application runs 5 minutes, as one take does, whatever the village's clip length says (the
 * lead, 28 Nov 2026: "have it 5 min in the application like it is for each answer set"). A person from the team
 * listens to every one, which is why the take has this cap too.
 */
export const APPLICATION_CLIP_SECONDS = TAKE_MAX_SECONDS;
/** Clips one application may carry: the village's default and the platform's ceiling (were 12 and 24, doubled by the lead, 19 Nov 2026). */
export const CLIPS_DEFAULT = 24;
export const CLIPS_CEILING = 48;
/**
 * Clips beside ONE answer (the lead, 28 Nov 2026: "when people want to do more they can add multiple clips to any
 * text or question"): as many as the main voice note has takes. Each still counts toward the application's own clip
 * count above, so the bytes and the count an application carries are unchanged.
 */
export const CLIPS_PER_ANSWER = TAKES_MAX;

/*
 * HOW BIG A RECORDING CAN BE. The page asks for 64 kbit/s (useVoiceRecorder.ts VOICE_BITS_PER_SECOND), but a
 * browser that refuses the option records at its own rate, and the largest a phone produces is 128 kbit/s: AAC in
 * an MP4 on an iPhone, Opus in WebM on Android Chrome. VBR peaks and the container add up to a quarter more, so a
 * recording is sized at 160 kbit/s, 20,000 bytes a second:
 *
 *   a 5-minute take:    300 s x 20,000 B/s = 6,000,000 bytes (5.7 MiB)
 *   a 5-minute clip:    the same, which is every clip on the application (APPLICATION_CLIP_SECONDS)
 *
 * A take is held to 12,000,000 bytes: room for 5 minutes at up to 320 kbit/s, twice the sized rate, and well under
 * the 25 MB (25,000,000 bytes) that Groq and OpenAI each take in one request. A clip keeps 12 MiB, three times its
 * old 4 MiB, which also covers a 5-minute clip. Neither moved with the 5-minute take (28 Nov 2026): the recorder's
 * stop and the server's count of seconds hold the length, and a byte cap sized for 7 minutes refuses no 5-minute take.
 */
export const RECORDING_BYTES_PER_SECOND = 20_000;
/** The most one request to a transcription provider carries (Groq's and OpenAI's documented 25 MB). */
export const PROVIDER_UPLOAD_MAX_BYTES = 25_000_000;
export const TAKE_MAX_BYTES = 12_000_000;
export const CLIP_MAX_BYTES = 12 * 1024 * 1024;

/* ── Files ─────────────────────────────────────────────────────────────── */

/** Files one application carries (was 3, doubled by the lead, 19 Nov 2026), and how big each may be (was 10 MiB). */
export const FILES_MAX = 6;
export const FILE_MAX_BYTES = 30 * 1024 * 1024;

/* ── The whole post ────────────────────────────────────────────────────── */

/*
 * THE PROPOSAL'S OWN WORDS, AS JSON. With every list full and every answer at its cap, one application is about
 * 2.91 million characters: three roles x 24 value items x (7,500 + 7,500 + 900 + 900) = 1,209,600; 90 suggestions
 * x 7,500 = 675,000; term notes, ten for each of three roles, 225,000; the heard words 45,000; 48 clips' words at
 * the ceiling 576,000; references, links, the about lines and the card about 175,000. As UTF-8 inside JSON a
 * character costs at most three bytes (a letter outside the BMP is two UTF-16 units of two bytes each), so about
 * 8.7 MB.
 */
export const PROPOSAL_JSON_MAX_BYTES = 9 * 1024 * 1024;
/**
 * The server's ordinary JSON body limit (express.json, 1 MB in server/index.ts). A proposal longer than this goes
 * as one field of a multipart post, which takes up to PROPOSAL_JSON_MAX_BYTES (VoiceInvite.tsx applicationRequest).
 */
export const JSON_BODY_MAX_BYTES = 1_000_000;
/** The multipart wrapping around the parts: the proposal's JSON field and a megabyte for every part's headers. */
export const UPLOAD_ENVELOPE_BYTES = PROPOSAL_JSON_MAX_BYTES + 1024 * 1024;

/**
 * The most one application may carry, for a village that takes `clipsMax` clips: every file, take and clip at its
 * own cap, and the envelope. The server refuses a longer Content-Length on the one-post route before reading a
 * byte; the form adds the same sum up before it sends. With the default 24 clips that is 180 MiB + 68.7 MiB +
 * 288 MiB + 10 MiB, about 547 MiB; at the ceiling of 48 clips, about 835 MiB.
 */
export function uploadTotalMax(clipsMax: number): number {
  const clips = Math.max(0, Math.min(CLIPS_CEILING, Math.floor(Number.isFinite(clipsMax) ? clipsMax : 0)));
  return FILES_MAX * FILE_MAX_BYTES + TAKES_MAX * TAKE_MAX_BYTES + clips * CLIP_MAX_BYTES + UPLOAD_ENVELOPE_BYTES;
}

/*
 * HOW MUCH AT ONCE. An upload streams to a private folder on the data volume as it arrives (server/lib/uploadDisk.ts),
 * so the server holds a small buffer per part in memory, never the post. What a post costs is disk: before one is
 * read, the volume must have room for its Content-Length, the Content-Length of every upload already being read, and
 * OPEN_UPLOAD_DISK_RESERVE_BYTES left over for everything else the village keeps there. Short of that, the post is
 * refused as busy before a byte is read.
 */
export const OPEN_UPLOAD_DISK_RESERVE_BYTES = 512 * 1024 * 1024;
/** Upload posts read at once, whatever their size: application posts and single parts together (unchanged at 4). */
export const OPEN_UPLOADS_AT_ONCE = 4;

/*
 * THE HOST'S EDGE (Railway's published limits, read 19 Nov 2026 at
 * https://docs.railway.com/networking/public-networking/specs-and-limits): "Request bodies must finish uploading
 * within 5 minutes", a request runs at most 15 minutes while data moves, and no body size limit is stated. A whole
 * application at 547 MiB needs about 76 minutes on a 1 Mbit/s line, so it can never arrive in one request there.
 * The form therefore sends each file, take and clip in a request of its own first (POST /api/open-proposals/parts),
 * and the application itself after, naming the parts it sent. The largest part, a 30 MiB file, takes about 4.2
 * minutes at 1 Mbit/s, inside the five.
 */
export const HOST_BODY_UPLOAD_MS = 5 * 60_000;
/** How long a part sent ahead waits for its application before it is swept. */
export const PART_KEPT_MS = 6 * 60 * 60_000;
/** Parts one connection may send in an hour: three whole applications at the ceiling (6 + 6 + 48 = 60 parts each). */
export const PART_UPLOADS_HOURLY = 180;

/* ── How long a send may take ──────────────────────────────────────────── */

/** Node's own `server.requestTimeout`, which the rest of the server keeps. */
export const NODE_REQUEST_TIMEOUT_MS = 300_000;
/** A slow mobile uplink: 1 Mbit/s, a weak 3G or a crowded 4G cell. */
export const SLOW_UPLINK_BITS_PER_SECOND = 1_000_000;
/** No byte for this long and the upload is given up, however long its window is. */
export const UPLOAD_IDLE_MS = 120_000;

/**
 * How long an upload of `bytes` is given to arrive: its time on a slow uplink, half as long again, and never less
 * than Node's own five minutes. One take, clip or file sent ahead as a part gets the five minutes, or a little more
 * for a 30 MiB file. The host's edge still closes any body that is arriving after HOST_BODY_UPLOAD_MS (above), which
 * is why the form sends parts one at a time. Only the upload routes use it (server/lib/uploadWindow.ts).
 */
export function uploadWindowMs(bytes: number): number {
  const b = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  const onSlowLine = Math.ceil(((b * 8) / SLOW_UPLINK_BITS_PER_SECOND) * 1000 * 1.5);
  return Math.max(NODE_REQUEST_TIMEOUT_MS, onSlowLine);
}

/** A send with no files or recordings: three times the old 90 seconds. */
export const JSON_SEND_TIMEOUT_MS = 270_000;

/* ── Transcription ─────────────────────────────────────────────────────── */

/**
 * Waiting on a provider (Groq or OpenAI) for one take, and on this server's own Whisper (were 90 s and 240 s, for
 * five minutes). The server's Whisper wrote a five-minute take in about a minute of two cores (17 Nov 2026). These
 * were sized for the 7-minute takes recorded from 19 to 28 Nov 2026, which the deciders can still have written down
 * (server/routes/openProposalVoiceWritten.ts), so they stay: a 5-minute take has more room on a busy box.
 */
export const TRANSCRIBE_PROVIDER_TIMEOUT_MS = 180_000;
export const TRANSCRIBE_LOCAL_TIMEOUT_MS = 420_000;

/* ── Words ─────────────────────────────────────────────────────────────── */

/**
 * Every written answer's limit, in characters. Old values in the comments; `voiceBox` marks a box that takes
 * voice (the mic, or a clip beside it), held to at least VOICE_BOX_FLOOR.
 */
export const APPLY_TEXT = {
  /** "Why you, and why now" (was 4000 in 1.3.30, 1200 before). */
  why: 8000,
  /** "Start a conversation": a few lines on why (the lead, 20 Nov 2026), the two-minute way in. */
  conversationWhy: 1500,
  /** What they bring to one role (was 600). */
  roleNote: 1800,
  /** Their aim in this role (was 300; voice). */
  aim: voiceBox(300),
  /** Human Design or Gene Keys (was 300; voice). */
  selfKnowledge: voiceBox(300),
  /** Where they are based (was 120; voice). */
  based: voiceBox(120),
  /** Languages they work in (was 160; voice). */
  languages: voiceBox(160),
  /** Their story with us (was 400; voice). */
  story: voiceBox(400),
  /** A reference's name (was 80), how they know them (was 160; voice), a way to reach them (was 120). */
  referenceName: 240,
  referenceHow: voiceBox(160),
  referenceContact: 360,
  /** A link's label (was 80) and address (was 500), a file's name (was 120). */
  linkLabel: 240,
  linkUrl: 1500,
  fileName: 360,
  /** A value item: what it brings (was 160; voice), how we will know it is done (was 200; voice), its other lines (was 300). */
  goalTitle: voiceBox(160),
  goalDoneWhen: voiceBox(200),
  goalText: 900,
  /** The role card's lines: an outcome (was 200), a target (was 120), how it serves (was 200), the terms note (was 600). */
  cardMoveText: 600,
  cardTarget: 360,
  cardHow: 600,
  cardTermsNote: 1800,
  /** A note on one of the terms (was 300; voice, a clip beside each). */
  termNote: voiceBox(300),
  /** A decider's wording for a term in a counter-offer (was 600). */
  offerWord: 1800,
  /** Why this price (was 600). */
  priceWhy: 1800,
  /** A suggestion for the role card (was 600; voice). */
  suggestion: voiceBox(600),
  /** A member's own words on a seat application (was 4000 in 1.3.30): never shorter than `why`, which it carries. */
  memberWords: 12000,
  /** A member application's aim and goal lines (were 300), and its terms note (was 600). */
  memberAim: 900,
  memberGoal: 900,
  memberTermsNote: 1800,
  /** References given on the status page: name (was 80), contact (was 120), how (was 300), why an ally (was 400). */
  statusRefName: 240,
  statusRefContact: 360,
  statusRefHow: 900,
  statusRefAlly: 1200,
  /**
   * "What we heard, in your words", across every take: sized for six 7-minute takes of talking (6 x 7 x 1,050 =
   * 44,100), rounded up (was 24,000 for three takes, and 12,000 before that). Six 5-minute takes (28 Nov 2026) are
   * 31,500, and the box keeps its room: the applicant can type in it too, and a shorter cap would refuse words.
   */
  heard: 45000,
  /** The words a transcription service sends back for one take: a 5-minute take is about 5,250, and never under the why's 8,000 (was 6000). */
  transcribed: 9000,
  /** An AI transcript kept with a sent recording (was 6000). */
  written: 18000,
  /** The words kept with one clip: at least the longest answer it writes into, and a 5-minute clip's 5,250 (was 4000). */
  clipWords: 12000,
  /** What of the heard words goes to the AI guide for "Draft my answers" (was 8000). */
  draftInput: 24000,
  /**
   * Each answer on the quest proposal (/propose-quest), all of them boxes you can speak into: none had a limit on the
   * page before, and the server's summary of a proposal reads 8,000 of the first (server/lib/publicForms.ts).
   */
  questProse: 8000,
  /** One "get to know us" way, as the village writes it and the applicant's tick keeps it (was 160). */
  knowUsText: 480,
} as const;


/** How many of each list one application holds. Three times the old count. */
export const APPLY_COUNTS = {
  /** The "get to know us" ways a village lists and an applicant ticks (was 8). */
  knowUs: 24,
  /** Value items for one role (was 8). */
  goalsPerRole: 24,
  /**
   * References on the form: 6, doubled from 3 by the lead (19 Nov 2026). The background-check rule asks for none of
   * a count: a check runs when every reference is left blank (shared/proposalAbout.ts `checkNeeded`), so one to six
   * references stands in for it, and the copy says "up to six" and "leave them all blank". When any are given, at
   * least `referencesMin`.
   */
  references: 6,
  /**
   * The fewest references a person gives when they give any (the lead, 19 Nov 2026: "at least 2, we prefer 3"), on
   * the form, the status page and a member's own application alike. None at all stays the background-check path.
   */
  referencesMin: 2,
  /** How many the village prefers, said beside the minimum. */
  referencesPreferred: 3,
  /** Links to their work (was 5). */
  links: 15,
  /** Suggestions for the role card, across the roles (was 30). */
  suggestions: 90,
  /** Outcomes a role card names (was 3) and season goals it serves (was 3). */
  cardMoves: 9,
  cardServes: 9,
  /** Revisions of one counter-offer (was 50). */
  offerRevisions: 150,
  /** References given on the status page, or on a member's own application page: 10, doubled from 5 by the lead (19 Nov 2026). */
  statusReferences: 10,
  /** A member application's goals (was 9) and usual times (was 6). */
  memberGoals: 27,
  memberWindows: 18,
} as const;

/* ── The signs on a box ────────────────────────────────────────────────── */

/** The calm notice, and the stronger one, as a share of the box. */
export const LIMIT_NOTICE_AT = 0.8;
export const LIMIT_STRONG_AT = 0.95;
/** The gentle warning before a take stops by itself. */
export const TAKE_WARN_SECONDS_LEFT = 30;

export type LimitState = "room" | "near" | "nearer" | "over";

/** Where a box stands against its limit. "over" is past it: kept whole, shown, and the send is held. */
export function limitState(used: number, max: number): LimitState {
  if (!(max > 0)) return "room";
  if (used > max) return "over";
  if (used >= max * LIMIT_STRONG_AT) return "nearer";
  if (used >= max * LIMIT_NOTICE_AT) return "near";
  return "room";
}

/** About how many minutes of talking `chars` characters hold, to the nearest half minute. */
export function minutesOfTalk(chars: number): number {
  return Math.round((Math.max(0, chars) / SPEECH_CHARS_PER_MINUTE) * 2) / 2;
}

/** A number of minutes as people say it, with a half where there is one: "1½", "½", "7". */
export function halfMinutes(minutes: number): string {
  const whole = Math.floor(minutes);
  const half = minutes - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}

/** How many characters to take out of a box before it can be sent; 0 when it fits. */
export function overBy(text: string, max: number): number {
  return max > 0 ? Math.max(0, text.length - max) : 0;
}

/**
 * A SUMMARY MADE FROM THE APPLICANT'S ANSWERS, held to the member application's own words limit. The application
 * keeps every answer whole; a summary written from them for a seat application (the deliverables an adoption
 * writes) is the one place a long application is shortened, and it says so in its last line, so nobody reads a
 * shortened summary as the whole.
 */
export const SUMMARY_MORE = "The rest is in the application, word for word.";
export function summaryWithin(text: string, max: number = APPLY_TEXT.memberWords): string {
  if (text.length <= max) return text;
  const tail = `\n\n${SUMMARY_MORE}`;
  return `${text.slice(0, Math.max(0, max - tail.length - 3)).trimEnd()}...${tail}`;
}

/*
 * THE VILLAGE'S OWN WORDS ON THE APPLICATION (ops check of live 1.3.30, 19 Nov 2026: the form cut them silently at
 * 1200 and 300 characters). The notes an applicant reads on the form are written in Admin, so their limit is held
 * at Admin's save door (shared/gameVariables.ts `validateVariable`, through `villageWordsProblem`), which refuses
 * a longer note with the reason; the form then reads every note whole (shared/foundingApplication.ts).
 *
 *   the note while a way is not ticked, the first cycle:   1,200 to 3,600 characters (longtext settings)
 *   the ways to get to know us:                           8 lines of 160 to 24 lines of 480
 *   the first conversations:                              12 lines of 300 to 36 lines of 900
 *   the at-risk line, the pay note, the "updated" note:   the form cut at 600, 300 and 300; each is a one-line
 *                                                         setting Admin already holds to 255, so the form now
 *                                                         reads them whole and Admin's 255 is the limit (an
 *                                                         admin-only door, left as it is)
 */
export const VILLAGE_WORDS = {
  note: 3600,
  knowUsLines: APPLY_COUNTS.knowUs,
  knowUsText: APPLY_TEXT.knowUsText,
  lines: 36,
  lineEach: 900,
} as const;

/** The settings whose words an applicant reads on the form, by key (shared/foundingApplication.ts names them too). */
const VILLAGE_NOTE_KEYS = ["org.founding_know_us_note", "org.founding_first_cycle"];
const VILLAGE_LINE_KEYS: Record<string, { lines: number; each: number }> = {
  "org.founding_know_us": { lines: VILLAGE_WORDS.knowUsLines, each: VILLAGE_WORDS.knowUsText },
  "org.founding_first_conversations": { lines: VILLAGE_WORDS.lines, each: VILLAGE_WORDS.lineEach },
};

/** Admin's save door for those settings: the reason a value is too long, or null. Never cuts. */
export function villageWordsProblem(key: string, stored: string): string | null {
  if (VILLAGE_NOTE_KEYS.includes(key) && stored.length > VILLAGE_WORDS.note) {
    return `Too long for the application (${VILLAGE_WORDS.note} characters maximum, this is ${stored.length}).`;
  }
  const rule = VILLAGE_LINE_KEYS[key];
  if (rule) {
    const lines = stored.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > rule.lines) return `Up to ${rule.lines} lines, one per line (this has ${lines.length}).`;
    const long = lines.findIndex((l) => l.length > rule.each);
    if (long >= 0) return `Line ${long + 1} is too long (${rule.each} characters maximum, it has ${lines[long].length}).`;
  }
  return null;
}
