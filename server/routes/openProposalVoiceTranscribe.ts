/**
 * "WRITE DOWN MY WORDS" ON THE PUBLIC APPLICATION, one door (the lead, 17 Nov
 * 2026; the contract is shared/voiceTranscribe.ts, the provider
 * server/lib/voiceTranscription.ts).
 *
 *   GET  /api/open-proposals/voice-transcribe    { on }
 *   POST /api/open-proposals/voice-transcribe    multipart `voice`, `seconds`, `lang`, `link`  -> { text }
 *
 * Registered from routes/openProposals.ts, which hands over its own door and
 * limiter, so server/index.ts gains no line for it.
 *
 * BY ITSELF (the lead, 17 Nov 2026: "actually make it automatic and the button
 * is to turn it off!"). The page sends each take and clip as soon as it is
 * recorded, while the applicant's switch is on; closing the request (the
 * switch turned off, or the page left) aborts the provider call.
 *
 * WHO CAN ASK. Anybody the application is open to, as with "Draft my answers"
 * (openProposalVoiceDraft.ts): an applicant has no account. So the same kind
 * of caps stand in front of it, each failing closed, because each stands in
 * front of a paid call: per connection an hour and a day, per signed-in person
 * an hour and a day instead, and a ceiling a day for the whole village.
 *
 * ONE TAKE, AT MOST FIFTEEN MINUTES (shared/applyLimits.ts). The bytes are read by their own first bytes
 * (WebM, Ogg or MP4 audio, as Send reads them), held to VOICE_NOTE_MAX_BYTES,
 * and the page's own length for the take to VOICE_TRANSCRIBE_MAX_SECONDS.
 * Only a few are read at once.
 *
 * NOTHING IS KEPT OR LOGGED. The take streams to a private temp file as it
 * arrives (server/lib/uploadDisk.ts, 19 Nov 2026), is read from there for the
 * one call, and the file is removed when the answer goes or the asker leaves;
 * its words go back to the asker's page alone.
 *
 * EACH REFUSAL NAMES ITSELF IN THE LOG (28 Nov 2026). On the live village 37
 * takes and clips met "We couldn't write this recording down" in two days, and
 * the failure line (server/lib/applyFailureLog.ts) could only say `unavailable`,
 * which five different paths answer. Each of them now writes one line of its
 * own, `[voice-transcribe] not written: why=...`: the limiter that could not be
 * read and which cap it was asked for, the cap that was over with its count and
 * its ceiling, each service's failure kind with its status or code
 * (`triedField` in server/lib/voiceTranscription.ts), a busy door, or an error's
 * code. Never the key a cap is counted under (it holds the address or the
 * account), never a provider key, its message, the audio or any words.
 */
import type { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { incomingDir, removeTempsWhenDone, streamToDisk, type DiskFile } from "../lib/uploadDisk";
import { headOf } from "../lib/proposalFiles";
import { VOICE_NOTE_MAX_BYTES, VOICE_WORDS, voiceNoteKind } from "../../shared/voiceNotes";
import {
  TRANSCRIBE_WORDS,
  VOICE_TRANSCRIBE_AT_ONCE,
  VOICE_TRANSCRIBE_CLIPS_PER_CONNECTION_DAY,
  VOICE_TRANSCRIBE_CLIPS_PER_DAY,
  VOICE_TRANSCRIBE_CLIPS_PER_HOUR,
  VOICE_TRANSCRIBE_MAX_SECONDS,
  VOICE_TRANSCRIBE_PATH,
  VOICE_TRANSCRIBE_PER_CONNECTION_DAY,
  VOICE_TRANSCRIBE_PER_DAY,
  VOICE_TRANSCRIBE_PER_HOUR,
  VOICE_DICTATE_PATH,
  VOICE_DICTATE_PER_DAY,
  VOICE_DICTATE_PER_HOUR,
  VOICE_DICTATE_PER_PERSON_DAY,
} from "../../shared/voiceTranscribe";
import { uploadWindowMs } from "../../shared/applyLimits";
import { liftRequestTimeout } from "../lib/uploadWindow";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { voiceSmokeStubFor, voiceSmokeTranscribe } from "../lib/voiceSmokeStub";
import { errorCodeOf, transcribeTake, triedField, type ReadyProvider, type TranscribeInput, type TranscribeResult } from "../lib/voiceTranscription";
import { refuse } from "../lib/refuse";

const HOUR_MS = 60 * 60 * 1000;
/** The multipart wrapping around one take: its headers and the three small fields. */
const ENVELOPE_BYTES = 64 * 1024;

export interface VoiceTranscribeDeps {
  door: (rawLink: unknown) => Promise<{ open: boolean }>;
  /** The limiter's whole answer; `unavailable` refuses (fail closed). */
  limitState: (key: string, max: number, windowMs: number) => Promise<"under" | "over" | "unavailable">;
  authedUser?: (req: Request) => Promise<{ id: string | number } | null>;
  clientIp: (req: Request) => string;
  ipBucket: (ip: string) => string;
  /** The providers the admin's choice asks now, in order (server/lib/voiceTranscription.ts `providersNow`). */
  providers?: () => Promise<readonly ReadyProvider[]>;
  /** Whether any provider would be asked; tests hand in their own. */
  enabled?: () => boolean | Promise<boolean>;
  /** The provider call; tests hand in their own. */
  transcribe?: (input: TranscribeInput) => Promise<TranscribeResult>;
  /** Where takes stream to while they are written down; absent, the system's temp folder. */
  incoming?: string;
  /** A cap's count in its window, read only when it is over, for the log line; absent or null, `count=unknown`. */
  countHits?: (key: string, windowMs: number) => Promise<number | null>;
  /** Where each refusal's one line goes; absent, the server log's warnings. */
  log?: (line: string) => void;
  /**
   * The member door's counts now: an hour and a day per person, and the village's day (gameVariables
   * org.voice_dictation_*). Absent, the shared defaults. 0 means zero: the door says it is off.
   */
  dictateCaps?: () => { perHour: number; perPersonDay: number; perDay: number };
  /**
   * The browser smoke's stand-in (server/lib/voiceSmokeStub.ts): asked only for a request that holds all three of its
   * locks, which no village's boot or visitor does. Absent, the module's own; a suite hands in its own.
   */
  smokeStub?: { forRequest: (req: Request) => boolean; transcribe: (input: TranscribeInput) => Promise<TranscribeResult> };
  /** Whether an account is an agent's (users.is_agent). Absent, the dictation door refuses everybody: it fails closed. */
  isAgent?: (userId: string) => Promise<boolean>;
  /** The clock for held takes; tests hand in their own. */
  now?: () => number;
}

/**
 * ONE TAKE IN PIECES (the lead, 30 Nov 2026: "send long recordings to the server in about 30-second pieces while
 * recording"). The page sends piece 0 of a take like any take, and it is counted like one: every cap above is asked.
 * Its answer carries a take id; each later piece of the same take names it and is written down without being counted
 * again, so the limits count one take, never each piece. A piece is held to the same file checks, the silence check
 * and the same removal as a whole take. The id is only good for the same asker on the same door and kind, for at most
 * TAKE_MAX_PIECES pieces and VOICE_TRANSCRIBE_MAX_SECONDS seconds between them, and for TAKE_IDLE_MS after its last
 * piece; past any of those, or after a restart forgets it, the piece is counted as a new take. Only the count is
 * held here, never the audio or any words.
 */
export const TAKE_PIECE_SECONDS = 30;
export const TAKE_MAX_PIECES = Math.ceil(VOICE_TRANSCRIBE_MAX_SECONDS / TAKE_PIECE_SECONDS) + 10;
export const TAKE_IDLE_MS = 3 * 60 * 1000;
/** The most takes held at once; past it a new take gets no id, and each of its pieces is counted. */
export const TAKES_HELD = 2000;
interface HeldTake {
  who: string;
  door: string;
  pieces: number;
  seconds: number;
  until: number;
}

/** A cap as the log names it: who it counts and over what window. Never its key, which holds the address or the account. */
type CapName = "connection-hour" | "connection-day" | "person-hour" | "person-day" | "village-day";

export function registerVoiceTranscribe(app: Express, deps: VoiceTranscribeDeps): void {
  const providers = deps.providers ?? (async () => []);
  const enabled = deps.enabled ?? (async () => (await providers()).length > 0);
  const transcribe = deps.transcribe ?? (async (input: TranscribeInput) => transcribeTake(input, { providers: await providers() }));
  const isOn = async () => {
    try {
      return await enabled();
    } catch {
      return false;
    }
  };
  const upload = multer({
    storage: streamToDisk(deps.incoming ? path.join(deps.incoming, "takes") : path.join(incomingDir(), "takes")),
    limits: { fileSize: VOICE_NOTE_MAX_BYTES, files: 1, fields: 6, fieldSize: 4096, parts: 8 },
  }).single("voice");
  const smoke = deps.smokeStub ?? { forRequest: (req: Request) => voiceSmokeStubFor(req), transcribe: voiceSmokeTranscribe };
  /** On for this request: the village's service, or the smoke's stand-in for the smoke's own request. */
  const onFor = async (req: Request) => smoke.forRequest(req) || (await isOn());
  let reading = 0;
  const takes = new Map<string, HeldTake>();
  const now = deps.now ?? (() => Date.now());
  /** The take this piece belongs to, when it names one still held for the same asker and door; it is then counted. */
  const pieceOf = (id: unknown, who: string, door: string, seconds: number): boolean => {
    if (typeof id !== "string" || !id) return false;
    const held = takes.get(id);
    if (!held) return false;
    if (held.until < now()) {
      takes.delete(id);
      return false;
    }
    if (held.who !== who || held.door !== door) return false;
    if (held.pieces >= TAKE_MAX_PIECES || held.seconds + seconds > VOICE_TRANSCRIBE_MAX_SECONDS) return false;
    held.pieces += 1;
    held.seconds += seconds;
    held.until = now() + TAKE_IDLE_MS;
    return true;
  };
  /** A new take's id, after its caps were asked; null when too many are held. */
  const holdTake = (who: string, door: string, seconds: number): string | null => {
    if (takes.size >= TAKES_HELD) {
      const t = now();
      takes.forEach((held, id) => {
        if (held.until < t) takes.delete(id);
      });
      if (takes.size >= TAKES_HELD) return null;
    }
    const id = randomBytes(16).toString("hex");
    takes.set(id, { who, door, pieces: 1, seconds, until: now() + TAKE_IDLE_MS });
    return id;
  };
  const log = deps.log ?? ((line: string) => console.warn(line));
  const notWritten = (fields: string) => {
    try {
      log(`[voice-transcribe] not written: ${fields}`);
    } catch {
      /* a log that cannot be written never changes the answer */
    }
  };

  app.get(VOICE_TRANSCRIBE_PATH, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ on: await onFor(_req) });
  });

  /** The take, streamed to disk behind the busy and size checks. */
  const receive = async (req: Request, res: Response, next: NextFunction) => {
      res.setHeader("Cache-Control", "no-store");
      if (!(await onFor(req))) return void refuse(res, 404, "open.writingRecordingsDownIsntSwitched", TRANSCRIBE_WORDS.off, undefined, { on: false });
      const length = Number(req.headers["content-length"]);
      if (!Number.isFinite(length) || length > VOICE_NOTE_MAX_BYTES + ENVELOPE_BYTES) {
        return void res.status(Number.isFinite(length) ? 413 : 411).json({ error: VOICE_WORDS.tooBig });
      }
      if (reading >= VOICE_TRANSCRIBE_AT_ONCE) {
        notWritten(`why=busy reading=${reading} max=${VOICE_TRANSCRIBE_AT_ONCE}`);
        return void refuse(res, 503, "open.fewRecordingsBeingWrittenDown", TRANSCRIBE_WORDS.busy);
      }
      reading += 1;
      let released = false;
      const release = () => {
        if (!released) reading -= 1;
        released = true;
      };
      res.on("close", release);
      res.on("finish", release);
      // The take's file goes when the answer does, or when the asker leaves.
      removeTempsWhenDone(req, res);
      // One take may take longer than Node's five minutes to arrive on a slow line: this request alone gets its own window.
      liftRequestTimeout(req, uploadWindowMs(length));
      upload(req, res, (err: any) => {
        if (err) return void (err?.code === "LIMIT_FILE_SIZE" ? refuse(res, err?.code === "LIMIT_FILE_SIZE" ? 413 : 400, "common.oneRecordingTooLargeRecord", VOICE_WORDS.tooBig) : refuse(res, err?.code === "LIMIT_FILE_SIZE" ? 413 : 400, "common.couldntReadOneRecordingsRecord", VOICE_WORDS.wrongType));
        next();
      });
  };

  /**
   * A signed-in person, never an agent's account and never the connector or an agent token (shared/voiceTranscribe.ts
   * VOICE_DICTATE_PATH). Asked before the take
   * is read, so nobody else can stream a file here. Fails closed: no way to tell a person from an agent, no door.
   */
  const dictateCaps = () => {
    const raw = deps.dictateCaps ? deps.dictateCaps() : { perHour: VOICE_DICTATE_PER_HOUR, perPersonDay: VOICE_DICTATE_PER_PERSON_DAY, perDay: VOICE_DICTATE_PER_DAY };
    // A count that cannot be read is zero, never unlimited.
    const whole = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0);
    return { perHour: whole(raw.perHour), perPersonDay: whole(raw.perPersonDay), perDay: whole(raw.perDay) };
  };
  const dictateOpen = () => {
    const c = dictateCaps();
    return c.perHour > 0 && c.perPersonDay > 0 && c.perDay > 0;
  };
  const personOf = async (req: Request): Promise<string | null> => {
    // The connector (x-village-connector) or an agent token is an agent's hand, whatever account it acts for.
    if (cameThroughAnAgent(req)) return null;
    const me = deps.authedUser ? await deps.authedUser(req).catch(() => null) : null;
    if (me?.id === undefined || me?.id === null) return null;
    const uid = String(me.id);
    if (!deps.isAgent) return null;
    const agent = await deps.isAgent(uid).catch(() => true);
    return agent ? null : uid;
  };
  const personOnly = async (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await personOf(req))) return void refuse(res, 401, "open.signWordsWrittenDown", TRANSCRIBE_WORDS.signIn);
    // Turned off for members (a count of 0): said before the take is read.
    if (!dictateOpen()) return void refuse(res, 404, "open.writingRecordingsDownIsntSwitched", TRANSCRIBE_WORDS.off, undefined, { on: false });
    next();
  };

  const writeDown = (mode: "application" | "person") => async (req: Request, res: Response) => {
      // What the log line says this was: a take or a clip, and the length the page gave, once they are read.
      let said = "kind=unknown";
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const person = mode === "person" ? await personOf(req) : null;
        if (mode === "person" && !person) return refuse(res, 401, "open.signWordsWrittenDown", TRANSCRIBE_WORDS.signIn);
        if (mode === "application" && !(await deps.door(body.link)).open) return refuse(res, 403, "open.applicationsClosedJustNowRecordings", TRANSCRIBE_WORDS.closed);
        const file = (req as Request & { file?: DiskFile }).file;
        const kind = file?.size ? voiceNoteKind(new Uint8Array(await headOf({ originalname: file.originalname, path: file.path, size: file.size }, 16))) : null;
        if (!file || !kind) return refuse(res, 400, "common.couldntReadOneRecordingsRecord", VOICE_WORDS.wrongType);
        const seconds = Number(body.seconds);
        if (!Number.isFinite(seconds) || seconds <= 0 || seconds > VOICE_TRANSCRIBE_MAX_SECONDS) return refuse(res, 400, "open.onlyTakesUpMinutesWritten", TRANSCRIBE_WORDS.tooLong);

        const bucket = deps.ipBucket(deps.clientIp(req));
        const me = person ? { id: person } : deps.authedUser ? await deps.authedUser(req).catch(() => null) : null;
        const uid = me?.id !== undefined && me?.id !== null ? String(me.id) : null;
        const who = uid ? `user:${uid}` : `ip:${bucket}`;
        // A clip beside an answer has its own count, apart from the takes (shared/voiceTranscribe.ts).
        const clip = body.kind === "clip";
        said = mode === "person" ? `kind=dictation seconds=${Math.round(seconds)}` : `kind=${clip ? "clip" : "take"} seconds=${Math.round(seconds)}`;
        const mine = uid ? "person" : "connection";
        // A member's dictation in any box has its own counts, so it never uses up an applicant's clips or takes.
        const caps: Array<[string, number, number, 429 | 503, CapName]> = mode === "person"
          ? [
              [`voice-dictate:${who}`, dictateCaps().perHour, HOUR_MS, 429, "person-hour"],
              [`voice-dictate:daily-${who}`, dictateCaps().perPersonDay, 24 * HOUR_MS, 429, "person-day"],
              ["voice-dictate:day", dictateCaps().perDay, 24 * HOUR_MS, 503, "village-day"],
            ]
          : clip
          ? [
              [`open-proposal:voice-transcribe:clips-${who}`, VOICE_TRANSCRIBE_CLIPS_PER_HOUR, HOUR_MS, 429, `${mine}-hour`],
              [`open-proposal:voice-transcribe:clips-daily-${who}`, VOICE_TRANSCRIBE_CLIPS_PER_CONNECTION_DAY, 24 * HOUR_MS, 429, `${mine}-day`],
            ]
          : [
              [`open-proposal:voice-transcribe:${who}`, VOICE_TRANSCRIBE_PER_HOUR, HOUR_MS, 429, `${mine}-hour`],
              [`open-proposal:voice-transcribe:daily-${who}`, VOICE_TRANSCRIBE_PER_CONNECTION_DAY, 24 * HOUR_MS, 429, `${mine}-day`],
            ];
        // The village's day, also counted apart: 60 takes, 200 clips.
        const door = `${mode}:${clip ? "clip" : "take"}`;
        // A later piece of a take already counted is not counted again; anything else is a take of its own.
        const inPieces = body.piece !== undefined;
        const later = inPieces && pieceOf(body.take, who, door, seconds);
        if (later) caps.length = 0;
        else if (mode === "application") caps.push(clip ? ["open-proposal:voice-transcribe:clips-day", VOICE_TRANSCRIBE_CLIPS_PER_DAY, 24 * HOUR_MS, 503, "village-day"] : ["open-proposal:voice-transcribe:day", VOICE_TRANSCRIBE_PER_DAY, 24 * HOUR_MS, 503, "village-day"]);
        for (const [key, max, windowMs, status, cap] of caps) {
          const got = await deps.limitState(key, max, windowMs);
          if (got === "unavailable") {
            notWritten(`${said} why=limiter-unavailable cap=${cap}`);
            return refuse(res, 503, "open.couldntWriteRecordingDownJust", TRANSCRIBE_WORDS.unavailable);
          }
          if (got === "over") {
            const count = deps.countHits ? await deps.countHits(key, windowMs).catch(() => null) : null;
            notWritten(`${said} why=cap-over cap=${cap} count=${count ?? "unknown"} max=${max} status=${status}`);
            return status === 429 ? (mode === "person" ? refuse(res, status, "open.youveHadLotRecordingsWritten", TRANSCRIBE_WORDS.tooManyPerson) : refuse(res, status, "open.thatsLotRecordingsWrittenDown", TRANSCRIBE_WORDS.tooMany)) : refuse(res, status, "open.couldntWriteRecordingDownJust", TRANSCRIBE_WORDS.unavailable);
          }
        }

        const take = inPieces ? (later ? String(body.take) : holdTake(who, door, seconds)) : null;
        // The take id goes back with every answer after the count, so a piece the service failed can be sent again uncounted.
        const withTake = take ? { take } : {};
        if (inPieces) said += ` piece=${later ? "later" : "first"}`;
        const lang = typeof body.lang === "string" ? body.lang : undefined;
        // The applicant turned writing down off, or left: the call stops (the lead, 17 Nov 2026: the switch cancels one already running).
        const stop = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) stop.abort();
        });
        const input = { path: file.path, kind, lang, signal: stop.signal };
        const got = smoke.forRequest(req) ? await smoke.transcribe(input) : await transcribe(input);
        if (!got.ok && got.reason === "cancelled") return res.status(499).end();
        if (!got.ok && got.reason === "off") return refuse(res, 404, "open.writingRecordingsDownIsntSwitched", TRANSCRIBE_WORDS.off);
        if (!got.ok) {
          notWritten(`${said} why=provider reason=${got.reason} tried=${triedField(got.tried)}`);
          return refuse(res, 503, "open.couldntWriteRecordingDownJust", TRANSCRIBE_WORDS.unavailable, undefined, { ...withTake });
        }
        // No sound at all: said as such, never as a word nobody said (server/lib/voiceTranscription.ts SILENT_MAX_DB).
        if (got.silent) {
          // A quiet piece is a pause in a take, not a refusal: only a whole take's silence is worth a line.
          if (!inPieces) notWritten(`${said} why=no-sound`);
          return res.status(200).json({ text: "", note: TRANSCRIBE_WORDS.noSound, ...withTake });
        }
        if (!got.text) return res.status(200).json({ text: "", note: TRANSCRIBE_WORDS.heardNothing, ...withTake });
        return res.json({ text: got.text, ...withTake });
      } catch (e) {
        notWritten(`${said} why=error error=${errorCodeOf(e)}`);
        return refuse(res, 503, "open.couldntWriteRecordingDownJust", TRANSCRIBE_WORDS.unavailable);
      }
  };

  app.post(VOICE_TRANSCRIBE_PATH, receive, writeDown("application"));

  // DICTATION IN ANY BOX, FOR A SIGNED-IN PERSON (Rye, 29 Nov 2026: "all comment boxes should have the ability to voice
  // dictate"; 30 Nov: the browser's own speech service is silent in Opera). The same upload, service and log as the
  // application's door; a person, never an agent's account; counts of its own.
  app.get(VOICE_DICTATE_PATH, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ on: dictateOpen() && (await onFor(req)) && !!(await personOf(req)) });
  });
  app.post(VOICE_DICTATE_PATH, personOnly, receive, writeDown("person"));
}
