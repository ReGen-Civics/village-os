/**
 * THE VOICE STEP'S TRANSCRIPTION SERVICE (the lead, 17 Nov 2026: "It's okay for
 * them to reach an AI assistant, let's make it all work!", then "Look for other
 * options that are free and that we can add now!"). One recording in, its words
 * out. The contract the pages read is shared/voiceTranscribe.ts; the doors are
 * server/routes/openProposalVoiceTranscribe.ts (the applicant's take) and
 * server/routes/openProposalVoiceWritten.ts (a kept recording, at an admin's or
 * a decider's press).
 *
 * THREE PROVIDERS, ONE CHOICE. An admin picks under Admin, Integrations
 * (`TranscriptionChoice`, kept in the app_config document below):
 *
 *   - `groq`: Groq's speech-to-text, Whisper large-v3-turbo, OpenAI-compatible.
 *     A free tier (measured 17 Nov 2026 in Groq's rate-limit table: 20 requests
 *     a minute, 2,000 a day, 7,200 audio seconds an hour, 28,800 a day), and
 *     $0.04 an hour of audio past it. Reads WebM, Ogg and MP4 as browsers record
 *     them, up to 25 MB, so a take goes as recorded. Spanish and English.
 *   - `openai`: OpenAI's audio transcription, `gpt-transcribe` ($0.0045 a
 *     minute on 17 Nov 2026). `whisper-1`, which #1433 used, is deprecated and
 *     leaves the API on 26 Feb 2027 (OpenAI's deprecations page), so the
 *     replacement it names is used. It detects the language itself.
 *   - `local`: Whisper running in this server's own container (whisper.cpp,
 *     the multilingual `base` model, quantised; Dockerfile, the `whisper`
 *     stage). No key, no account, no cost per use, and the recording never
 *     leaves the server. Slower: about a minute of two cores for a five-minute
 *     take, the longest a page now records (5 minutes since 28 Nov 2026), measured 17 Nov 2026, so one runs at a time.
 *
 * `auto` (the default) asks them in that order, skipping any that is not
 * ready, and when one fails the next is tried. So with no key at all the image
 * still writes recordings down, and a Groq key makes it fast and still free.
 *
 * THE KEYS ARE ADMIN-TYPED, SEALED, AND READ HERE ONLY. Each is typed under
 * Admin, Integrations, sealed at rest like every other slot, has no host
 * variable, and leaves the server only in the Authorization header of the call
 * to its provider's fixed address, dialled through the pinned-IP guard like
 * every other outbound call (toolcheck.ts `guardedFetch`). Never logged, never
 * returned.
 *
 * WHAT IS SENT. The bytes of the one recording, its format, and (to Groq) the
 * language the page is in. No name, address, application or other answer.
 */
import { TRANSCRIBE_LOCAL_TIMEOUT_MS, TRANSCRIBE_PROVIDER_TIMEOUT_MS } from "../../shared/applyLimits";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { secretValue } from "./secrets";
import { guardedFetch } from "./toolcheck";
import { ffmpegAvailable, ffmpegBinary } from "./voicePlayback";
import { dbDocument } from "../repos/store-db";
import type { VoiceNoteKind } from "../../shared/voiceNotes";
import { VOICE_NOTE_TYPES } from "../../shared/voiceNotes";
import { uploadedFilePath } from "./uploadDisk";
import {
  TRANSCRIPTION_PROVIDER_IDS,
  SELF_HOSTED_DEFAULT_MODEL,
  selfHostedModelOf,
  selfHostedUrlOf,
  type SelfHostedReach,
  VOICE_TRANSCRIBE_TEXT_MAX,
  transcriptionChoiceOf,
  type TranscriptionChoice,
  type TranscriptionProviderId,
  type TranscriptionSettings,
} from "../../shared/voiceTranscribe";

/* ── The providers ──────────────────────────────────────────────────────── */

type HttpProviderId = Exclude<TranscriptionProviderId, "local">;

export interface HttpProviderDef {
  id: HttpProviderId;
  /** Who it is, as an admin knows them. */
  name: string;
  /** The secrets-store slot holding the village's own key. */
  slot: "voice_transcription_groq_key" | "voice_transcription_key" | "voice_transcription_selfhosted_key";
  /**
   * The one address the bytes go to. Fixed in code for Groq and OpenAI. The village's own speech server's is the one
   * an admin types (SELF_HOSTED below), cleaned by `selfHostedUrlOf` and dialled through the same guard.
   */
  url: string;
  model: string;
  /**
   * Whether the provider is told a language. None is, since 30 Nov 2026: Whisper's `language` forces the language it
   * writes in, and English spoken on a Spanish page came back as made-up Spanish ("Y así mi fellowamericanas, ¿por qué
   * no?"). Left to detect it, the same model wrote English speech in English and Spanish speech in Spanish
   * (whisperArgs, below). Kept as a field so a provider with a hint that does not force can take one.
   */
  sendsLanguage: boolean;
  /**
   * Where an English version is asked for (shared/voiceTranscribe.ts STORED_ENGLISH_WORDS), and with which model: the
   * OpenAI-shaped translations endpoint, which hears the recording and writes English whatever was spoken. Groq serves
   * it only on Whisper large-v3 (not turbo); OpenAI only on whisper-1, the one model its translations take.
   */
  translateUrl: string;
  translateModel: string;
}

export const HTTP_PROVIDERS: Readonly<Record<Exclude<HttpProviderId, "selfhosted">, HttpProviderDef>> = {
  groq: { id: "groq", name: "Groq", slot: "voice_transcription_groq_key", url: "https://api.groq.com/openai/v1/audio/transcriptions", model: "whisper-large-v3-turbo", sendsLanguage: false, translateUrl: "https://api.groq.com/openai/v1/audio/translations", translateModel: "whisper-large-v3" },
  openai: { id: "openai", name: "OpenAI", slot: "voice_transcription_key", url: "https://api.openai.com/v1/audio/transcriptions", model: "gpt-transcribe", sendsLanguage: false, translateUrl: "https://api.openai.com/v1/audio/translations", translateModel: "whisper-1" },
};

/**
 * THE VILLAGE'S OWN SPEECH SERVER (the lead, 30 Nov 2026; shared/voiceTranscribe.ts SELF_HOSTED_DEFAULT_MODEL).
 * OpenAI-compatible, so it is asked exactly as OpenAI is, at the address an admin typed. A key is sent only when one is
 * set. It runs on the village's own CPU, so it gets this server's Whisper's longer time, not a cloud service's.
 */
export interface SelfHosted {
  url: string;
  model: string;
}
export function selfHostedDef(sh: SelfHosted): HttpProviderDef {
  return { id: "selfhosted", name: "the village's speech server", slot: "voice_transcription_selfhosted_key", url: `${sh.url}/v1/audio/transcriptions`, model: sh.model, sendsLanguage: false, translateUrl: `${sh.url}/v1/audio/translations`, translateModel: sh.model };
}

/** Where this server's own Whisper lives. The image ships both (Dockerfile, `whisper` stage); a host may point elsewhere. */
export interface LocalWhisper {
  bin: string;
  model: string;
  threads: number;
}

export function localWhisperOf(env: NodeJS.ProcessEnv = process.env): LocalWhisper {
  const threads = Math.floor(Number(env.WHISPER_THREADS));
  return {
    bin: (env.WHISPER_CPP_PATH ?? "").trim() || "/usr/local/bin/whisper-cli",
    model: (env.WHISPER_MODEL_PATH ?? "").trim() || "/opt/whisper/ggml-base-q5_1.bin",
    threads: Number.isFinite(threads) && threads > 0 ? Math.min(threads, 8) : Math.max(1, Math.min(2, os.availableParallelism?.() ?? 1)),
  };
}

let localChecked: Promise<boolean> | null = null;
/**
 * Whether this server can write a recording down itself: the program runs, the model can be READ by this process (a
 * stat is not enough: an image once shipped the model as root's alone, mode 600, and Integrations called a Whisper ready
 * that exited 3 on every recording; Dockerfile, the runtime stage), and ffmpeg is here. Asked once per process.
 */
export function localWhisperReady(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (!localChecked) {
    const w = localWhisperOf(env);
    localChecked = (async () => {
      try {
        await fs.promises.access(w.bin, fs.constants.X_OK);
        await fs.promises.access(w.model, fs.constants.R_OK);
        const st = await fs.promises.stat(w.model);
        if (st.size < 1024 * 1024) return false;
      } catch {
        return false;
      }
      return ffmpegAvailable();
    })();
  }
  return localChecked;
}
/** For a suite: ask again. */
export function resetLocalWhisperCheck(): void {
  localChecked = null;
}

/** One provider ready to take a recording. */
export type ReadyProvider = { id: HttpProviderId; def: HttpProviderDef; key: string } | { id: "local"; local: LocalWhisper };

function keyOf(def: HttpProviderDef, env: NodeJS.ProcessEnv): string {
  try {
    return secretValue(def.slot, env).trim();
  } catch {
    return "";
  }
}

/**
 * The providers a choice asks, in order, among those ready now. `auto` is every
 * ready one, Groq first; a named provider is that one alone, when it is ready;
 * `off` is none. Pure apart from reading the keys.
 */
export function providerOrder(choice: TranscriptionChoice, opts: { env?: NodeJS.ProcessEnv; localReady: boolean; local?: LocalWhisper; selfHosted?: SelfHosted | null }): ReadyProvider[] {
  const env = opts.env ?? process.env;
  // The village's own server falls back to this server's Whisper when it has no address or does not answer.
  const wanted: TranscriptionProviderId[] = choice === "off" ? [] : choice === "auto" ? [...TRANSCRIPTION_PROVIDER_IDS] : choice === "selfhosted" ? ["selfhosted", "local"] : [choice];
  const out: ReadyProvider[] = [];
  for (const id of wanted) {
    if (id === "local") {
      if (opts.localReady) out.push({ id: "local", local: opts.local ?? localWhisperOf(env) });
      continue;
    }
    if (id === "selfhosted") {
      // Ready with an address; its key is optional, sent only when set.
      if (opts.selfHosted?.url) {
        const def = selfHostedDef(opts.selfHosted);
        out.push({ id: "selfhosted", def, key: keyOf(def, env) });
      }
      continue;
    }
    const def = HTTP_PROVIDERS[id];
    const key = keyOf(def, env);
    if (key) out.push({ id, def, key });
  }
  return out;
}

/* ── The admin's choice ─────────────────────────────────────────────────── */

export const TRANSCRIPTION_SETTINGS_KEY = "voice-transcription";

/** The whole document: the choice and the village's own server, read fresh. A store that cannot be read is `auto` and no server. */
export async function readTranscriptionDoc(pool: Pool): Promise<{ choice: TranscriptionChoice; selfHosted: SelfHosted | null }> {
  try {
    const doc = dbDocument(pool, TRANSCRIPTION_SETTINGS_KEY, {} as Record<string, unknown>);
    await doc.load();
    const d = doc.get();
    const url = selfHostedUrlOf(d.selfHostedUrl);
    const model = selfHostedModelOf(d.selfHostedModel);
    return { choice: transcriptionChoiceOf(d.choice), selfHosted: url.ok && url.url ? { url: url.url, model: model.ok ? model.model : SELF_HOSTED_DEFAULT_MODEL } : null };
  } catch {
    return { choice: "auto", selfHosted: null };
  }
}

/** The choice an admin made under Integrations, read fresh; `auto` when none was made or the store cannot be read. */
export async function readTranscriptionChoice(pool: Pool): Promise<TranscriptionChoice> {
  return (await readTranscriptionDoc(pool)).choice;
}

/** One field of the document changed; the others kept as they are. */
async function mergeTranscriptionDoc(pool: Pool, change: Record<string, unknown>): Promise<void> {
  const doc = dbDocument(pool, TRANSCRIPTION_SETTINGS_KEY, {} as Record<string, unknown>);
  await doc.load();
  await doc.put({ ...doc.get(), ...change });
}

export async function writeTranscriptionChoice(pool: Pool, choice: TranscriptionChoice): Promise<void> {
  await mergeTranscriptionDoc(pool, { choice });
}

/** The village's own server's address and model, cleaned as `selfHostedUrlOf` and `selfHostedModelOf` say; "" clears it. */
export async function writeSelfHosted(pool: Pool, raw: { url: unknown; model: unknown }): Promise<{ ok: true } | { ok: false; error: string }> {
  const url = selfHostedUrlOf(raw.url);
  if (!url.ok) return url;
  const model = selfHostedModelOf(raw.model);
  if (!model.ok) return model;
  await mergeTranscriptionDoc(pool, { selfHostedUrl: url.url, selfHostedModel: model.model });
  return { ok: true };
}

/** The providers to ask now: the admin's choice, among those ready. */
export async function providersNow(pool: Pool, env: NodeJS.ProcessEnv = process.env): Promise<ReadyProvider[]> {
  const { choice, selfHosted } = await readTranscriptionDoc(pool);
  return providerOrder(choice, { env, selfHosted, localReady: choice === "auto" || choice === "local" || choice === "selfhosted" ? await localWhisperReady(env) : false });
}

/** How long the card's look at the village's own server may take. */
export const SELF_HOSTED_PROBE_MS = 5000;

/**
 * Whether the village's own server answers now, for the card: its model list (`GET /v1/models`, which every
 * OpenAI-compatible server serves), with the key when one is set, through the same guard. Never throws.
 */
export async function probeSelfHosted(sh: SelfHosted, key: string, fetchImpl?: TranscribeFetch): Promise<SelfHostedReach> {
  try {
    const headers: Record<string, string> = { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) };
    const signal = AbortSignal.timeout(SELF_HOSTED_PROBE_MS);
    const res = fetchImpl
      ? await fetchImpl(`${sh.url}/v1/models`, { method: "GET", headers, body: new Uint8Array(), signal })
      : await guardedFetch(`${sh.url}/v1/models`, { method: "GET", headers, signal });
    await res.body?.cancel().catch(() => undefined);
    if (res.ok) return "ok";
    return res.status === 401 || res.status === 403 ? "refused" : "unreachable";
  } catch {
    return "unreachable";
  }
}

/** What the Integrations picker shows: the choice, what it resolves to, which providers are ready, and the village's own server. */
export async function transcriptionSettings(pool: Pool, env: NodeJS.ProcessEnv = process.env, deps: { fetchImpl?: TranscribeFetch } = {}): Promise<TranscriptionSettings> {
  const { choice, selfHosted } = await readTranscriptionDoc(pool);
  const localReady = await localWhisperReady(env);
  const ready = providerOrder("auto", { env, localReady, selfHosted }).map((p) => p.id);
  const key = selfHosted ? keyOf(selfHostedDef(selfHosted), env) : "";
  return {
    choice,
    order: providerOrder(choice, { env, localReady, selfHosted }).map((p) => p.id),
    providers: TRANSCRIPTION_PROVIDER_IDS.map((id) => ({ id, ready: ready.includes(id) })),
    selfHosted: {
      url: selfHosted?.url ?? "",
      model: selfHosted?.model ?? SELF_HOSTED_DEFAULT_MODEL,
      keySet: !!key,
      reach: selfHosted ? await probeSelfHosted(selfHosted, key, deps.fetchImpl) : null,
    },
  };
}

/* ── One recording, written down ────────────────────────────────────────── */

/**
 * One recording: its bytes in memory (a stored note read back), or the file an upload streamed it into
 * (server/lib/uploadDisk.ts, 19 Nov 2026). This server's own Whisper reads the file where it lies; a provider's
 * request reads it at the moment of the call (the pinned dialer sends a byte body), for that call only.
 */
export type TranscribeInput = ({ bytes: Buffer; path?: undefined } | { path: string; bytes?: undefined }) & {
  kind: VoiceNoteKind;
  /** The page's language, "es-CR" or "en": only its first part is used. */
  lang?: string;
  /** Aborted when the asker goes away or turns writing down off: the call stops. */
  signal?: AbortSignal;
  /** An English version, not the words as spoken: the provider's translate mode (shared/voiceTranscribe.ts STORED_ENGLISH_WORDS). */
  english?: boolean;
}

/**
 * WHY ONE SERVICE DID NOT WRITE A RECORDING DOWN, for the server log (28 Nov 2026:
 * applicants on the live village met "We couldn't write this recording down" 37
 * times in two days, and the log said nothing about why). One per service asked:
 * what kind of failure, the provider's HTTP status and the error code its reply
 * named, or the program's exit. Never the key, the provider's message, the audio
 * or any words.
 *
 *   status    the provider answered outside 2xx (`status`, and `code` when its reply named one)
 *   timeout   no answer inside the time one call may take
 *   network   no answer at all: DNS, the address guard, a reset (`code` names it)
 *   reply     a 2xx that was not JSON carrying `text`, or too large to read
 *   files     the recording could not be read, copied, or given a scratch folder
 *   busy      this server's own Whisper already had LOCAL_WAITING_MAX waiting
 *   decode    ffmpeg could not make the WAV (`code`: exit-N, a signal, timeout, spawn-ENOENT)
 *   whisper   whisper.cpp ended without words (`code` as for decode)
 *   output    whisper.cpp ended well and left no text behind
 */
export type TranscribeFailureKind = "status" | "timeout" | "network" | "reply" | "files" | "busy" | "decode" | "whisper" | "output";

export interface TranscribeAttempt {
  by: TranscriptionProviderId;
  kind: TranscribeFailureKind;
  /** The provider's HTTP status, for `status`. */
  status?: number;
  /** A short machine code: the provider's error code, a Node error code, an exit code or a signal. */
  code?: string;
  /** How long this one service took, waiting included. */
  ms: number;
}

export type TranscribeResult =
  /**
   * `silent`: the recording held no sound at all (silenceGate, below), so no service was asked and `text` is empty;
   * `by` is then the service that would have been asked first.
   */
  | { ok: true; text: string; by: TranscriptionProviderId; silent?: true; /** The language heard, when the service said ("es"). */ lang?: string }
  | { ok: false; reason: "off" | "refused" | "failed" | "cancelled"; tried?: TranscribeAttempt[] };

/** A code as it may be logged: a short run of letters, digits and `_.:-`, nothing else. */
function safeCode(raw: unknown): string | undefined {
  return typeof raw === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(raw) ? raw : undefined;
}

/**
 * A thrown error as a short code: its Node code (ENOTFOUND, ECONNRESET), the
 * pinned dialer's own refusals by their fixed words (server/lib/toolcheck.ts,
 * never the address they name), else its name. Never its message.
 */
export function errorCodeOf(e: unknown): string {
  const err = e as { code?: unknown; name?: unknown; message?: unknown; cause?: { code?: unknown } } | null;
  const code = safeCode(err?.code) ?? safeCode(err?.cause?.code);
  if (code) return code;
  const message = typeof err?.message === "string" ? err.message : "";
  if (message.startsWith("resolves to a private address")) return "private-address";
  if (message === "DNS resolution failed") return "dns-failed";
  if (message === "too many redirects") return "redirects";
  return safeCode(err?.name) ?? "error";
}

/** The attempts as one log field: `groq:status=401:invalid_api_key:42ms,local:whisper:SIGKILL:310ms`, or `none`. */
export function triedField(tried: readonly TranscribeAttempt[] | undefined): string {
  if (!tried?.length) return "none";
  return tried.map((a) => [a.by, a.status !== undefined ? `${a.kind}=${a.status}` : a.kind, ...(a.code ? [a.code] : []), `${a.ms}ms`].join(":")).join(",");
}

/** The error code an OpenAI-shaped refusal names (`{ error: { code, type } }`), read from at most 16 KB; never its message. */
async function providerErrorCode(res: Response): Promise<string | undefined> {
  const text = await readCapped(res, 16 * 1024).catch(() => null);
  try {
    const parsed = JSON.parse(text ?? "") as { error?: { code?: unknown; type?: unknown } };
    return safeCode(parsed?.error?.code) ?? safeCode(parsed?.error?.type);
  } catch {
    return undefined;
  }
}

/** The language hint a provider takes: two or three letters, or nothing. */
export function languageHint(lang: unknown): string | null {
  const m = /^([a-z]{2,3})(?:$|[-_@.])/.exec(String(lang ?? "").trim().toLowerCase());
  return m ? m[1] : null;
}

/** How long one call to a provider may take before the recording is reported unwritten (shared/applyLimits.ts). */
export const TRANSCRIBE_TIMEOUT_MS = TRANSCRIBE_PROVIDER_TIMEOUT_MS;
/** How long this server's own Whisper may take on one recording: a 7-minute take kept from before 28 Nov 2026, on one slow core. */
export const LOCAL_TIMEOUT_MS = TRANSCRIBE_LOCAL_TIMEOUT_MS;

/** One multipart body, as bytes: the provider reads a form, and the pinned dialer sends bytes as they are. */
export function multipartBody(fields: Record<string, string>, file: { name: string; type: string; bytes: Buffer }): { body: Buffer; contentType: string } {
  const boundary = `----voice${crypto.randomBytes(12).toString("hex")}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, "utf8"));
  }
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`, "utf8"));
  parts.push(file.bytes);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** How a call is made: the pinned dialer, unless a suite hands in its own. */
export type TranscribeFetch = (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array; signal?: AbortSignal }) => Promise<Response>;
/** How this server's own Whisper is run; a suite may hand in its own. */
export type LocalRun = (input: TranscribeInput, local: LocalWhisper) => Promise<TranscribeResult>;

const cancelled = (signal?: AbortSignal) => !!signal?.aborted;

/** Whisper's own markers for no speech, "[BLANK_AUDIO]" or "(music)", which are not words anybody said. */
export function cleanWords(text: string): string {
  return text
    .replace(/\[[A-Z _]{3,40}\]/g, " ")
    // A whole line that is only a sound label in brackets or parentheses, as Whisper writes them ("(crickets chirping)",
    // "[Music]", "(upbeat music)"): never the applicant's words (live pass 2, 29 Nov 2026). Words inside a sentence stay.
    .replace(/^\s*[([][A-Za-zÀ-ÿ][A-Za-zÀ-ÿ '-]{0,58}[)\]]\s*$/gim, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim()
    .slice(0, VOICE_TRANSCRIBE_TEXT_MAX);
}

/** One recording to one HTTP provider. Never throws. */
export async function transcribeWithHttp(input: TranscribeInput, provider: { def: HttpProviderDef; key: string }, fetchImpl?: TranscribeFetch): Promise<TranscribeResult> {
  const doFetch: TranscribeFetch = fetchImpl ?? ((url, init) => guardedFetch(url, init as RequestInit));
  const hint = provider.def.sendsLanguage ? languageHint(input.lang) : null;
  const fields: Record<string, string> = { model: input.english ? provider.def.translateModel : provider.def.model, ...(provider.def.id === "groq" || provider.def.id === "selfhosted" ? { response_format: "json" } : {}), ...(hint ? { language: hint } : {}) };
  // The village's own server runs on the village's CPU, as this server's Whisper does, so it gets that one's time.
  const timeout = AbortSignal.timeout(provider.def.id === "selfhosted" ? LOCAL_TIMEOUT_MS : TRANSCRIBE_TIMEOUT_MS);
  const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout;
  const started = Date.now();
  const failed = (reason: "refused" | "failed", kind: TranscribeFailureKind, more: { status?: number; code?: string } = {}): TranscribeResult => ({
    ok: false,
    reason,
    tried: [{ by: provider.def.id, kind, ...(more.status !== undefined ? { status: more.status } : {}), ...(more.code ? { code: more.code } : {}), ms: Date.now() - started }],
  });
  let bytes: Buffer;
  try {
    bytes = input.bytes ?? (await fs.promises.readFile(uploadedFilePath(input.path)));
  } catch (e) {
    return failed("failed", "files", { code: errorCodeOf(e) });
  }
  try {
    const { body, contentType } = multipartBody(fields, { name: `take.${input.kind}`, type: VOICE_NOTE_TYPES[input.kind], bytes });
    const res = await doFetch(input.english ? provider.def.translateUrl : provider.def.url, {
      method: "POST",
      // A key only when one is set: the village's own server may run without one.
      headers: { ...(provider.key ? { Authorization: `Bearer ${provider.key}` } : {}), "Content-Type": contentType, Accept: "application/json" },
      body,
      signal,
    });
    if (!res.ok) {
      // The refusal's own code (invalid_api_key, rate_limit_exceeded, model_not_found) says whose act fixes it.
      const code = await providerErrorCode(res);
      return failed(res.status >= 400 && res.status < 500 && res.status !== 429 ? "refused" : "failed", "status", { status: res.status, code });
    }
    const text = await readCapped(res, 256 * 1024);
    const parsed = (() => {
      try {
        return JSON.parse(text ?? "") as { text?: unknown };
      } catch {
        return null;
      }
    })();
    if (!parsed || typeof parsed.text !== "string") return failed("failed", "reply");
    return { ok: true, text: cleanWords(parsed.text), by: provider.def.id };
  } catch (e) {
    if (cancelled(input.signal)) return { ok: false, reason: "cancelled" };
    return timeout.aborted ? failed("failed", "timeout") : failed("failed", "network", { code: errorCodeOf(e) });
  }
}

/** A reply read to at most `max` bytes; null past it. */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/* ── This server's own Whisper ──────────────────────────────────────────── */

/** Recordings waiting for the server's own Whisper beyond the one it is on; more than this is refused as busy. */
export const LOCAL_WAITING_MAX = 6;
let localRunning = false;
const localQueue: Array<() => void> = [];

/** One run at a time: the model takes the cores it is given for the whole run. False when too many already wait. */
async function localTurn(signal?: AbortSignal): Promise<boolean> {
  if (!localRunning) {
    localRunning = true;
    return true;
  }
  if (localQueue.length >= LOCAL_WAITING_MAX) return false;
  return new Promise<boolean>((resolve) => {
    const go = () => {
      signal?.removeEventListener("abort", leave);
      resolve(true);
    };
    const leave = () => {
      const i = localQueue.indexOf(go);
      if (i >= 0) localQueue.splice(i, 1);
      resolve(false);
    };
    localQueue.push(go);
    signal?.addEventListener("abort", leave, { once: true });
  });
}
function localDone(): void {
  const next = localQueue.shift();
  if (next) next();
  else localRunning = false;
}

/** How one program ended: its exit code, or the code for the log when it did not exit by itself (`timeout`, a signal such as SIGKILL, `spawn-ENOENT`). */
type RunEnd = { exit: number | null; code: string };

/** Run one program to its end, or kill it at the time limit or the abort. */
function run(bin: string, args: string[], timeoutMs: number, signal?: AbortSignal): Promise<RunEnd> {
  return new Promise((resolve) => {
    let done = false;
    let p: ReturnType<typeof spawn>;
    const finish = (end: RunEnd) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      resolve(end);
    };
    const kill = (code: string) => {
      p?.kill("SIGKILL");
      finish({ exit: null, code });
    };
    const stop = () => kill("aborted");
    try {
      p = spawn(bin, args, { stdio: "ignore" });
    } catch (e) {
      return resolve({ exit: null, code: `spawn-${errorCodeOf(e)}` });
    }
    const timer = setTimeout(() => kill("timeout"), timeoutMs);
    signal?.addEventListener("abort", stop, { once: true });
    p.on("error", (e) => finish({ exit: null, code: `spawn-${errorCodeOf(e)}` }));
    // A signal is how the kernel's out-of-memory killer (SIGKILL) or a CPU without the build's instructions (SIGILL) shows.
    p.on("exit", (exit, sig) => finish({ exit, code: exit !== null ? `exit-${exit}` : (safeCode(sig) ?? "signal") }));
  });
}

/**
 * whisper.cpp's arguments for one recording. The language is always `auto`, never the page's: forced, it rewrites
 * speech in the wrong language as made-up words in the page's (measured with the image's model, 30 Nov 2026: English
 * forced to Spanish came back "Y así, mis amiguitos de americanos…"; auto wrote it word for word, and wrote Spanish
 * speech in Spanish). A starting prompt in the page's language changed nothing, so none is given.
 */
export function whisperArgs(local: LocalWhisper, wav: string, out: string, english = false): string[] {
  // -oj leaves a JSON beside the text whose `result.language` names the language heard (whisperLanguageOf, below).
  // -tr is whisper.cpp's translate mode: it hears the recording and writes English, whatever was spoken.
  return ["-m", local.model, "-f", wav, "-l", "auto", ...(english ? ["-tr"] : []), "-t", String(local.threads), "-nt", "-np", "-otxt", "-oj", "-of", out];
}

/** The language whisper.cpp's JSON says it heard ("es"), or undefined when it says none or cannot be read. Never throws. */
export function whisperLanguageOf(json: string | null): string | undefined {
  try {
    const lang = (JSON.parse(json ?? "") as { result?: { language?: unknown } })?.result?.language;
    return typeof lang === "string" && /^[a-z]{2,3}$/.test(lang) ? lang : undefined;
  } catch {
    return undefined;
  }
}

/**
 * One recording through this server's own Whisper: ffmpeg makes the 16 kHz
 * mono WAV the model reads, whisper.cpp writes the words to a text file, both
 * in a private scratch folder removed whatever happens. Never throws.
 */
export async function transcribeLocally(input: TranscribeInput, local: LocalWhisper): Promise<TranscribeResult> {
  if (cancelled(input.signal)) return { ok: false, reason: "cancelled" };
  const asked = Date.now();
  const failed = (kind: TranscribeFailureKind, code?: string): TranscribeResult =>
    cancelled(input.signal) ? { ok: false, reason: "cancelled" } : { ok: false, reason: "failed", tried: [{ by: "local", kind, ...(code ? { code } : {}), ms: Date.now() - asked }] };
  if (!(await localTurn(input.signal))) return failed("busy");
  const scratch = await fs.promises.mkdtemp(path.join(os.tmpdir(), "voice-words-")).catch(() => null);
  try {
    if (!scratch) return failed("files", "scratch");
    const source = path.join(scratch, `in.${input.kind}`);
    // Never in.wav: a WAV upload is named that, and ffmpeg would overwrite its own input (exit-234).
    const wav = path.join(scratch, "for-whisper.wav");
    const out = path.join(scratch, "out");
    try {
      if (input.bytes) await fs.promises.writeFile(source, input.bytes);
      else await fs.promises.copyFile(uploadedFilePath(input.path), source);
    } catch (e) {
      return failed("files", errorCodeOf(e));
    }
    const started = Date.now();
    const decoded = await run(
      ffmpegBinary(),
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", source, "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "wav", wav],
      60_000,
      input.signal,
    );
    if (decoded.exit !== 0) return failed("decode", decoded.code);
    const left = Math.max(10_000, LOCAL_TIMEOUT_MS - (Date.now() - started));
    const wrote = await run(local.bin, whisperArgs(local, wav, out, !!input.english), left, input.signal);
    if (wrote.exit !== 0) return failed("whisper", wrote.code);
    const text = await fs.promises.readFile(`${out}.txt`, "utf8").catch(() => null);
    if (text === null) return failed("output");
    // The language heard, for the words as spoken; an English version's JSON names the source, which it does not need.
    const lang = input.english ? undefined : whisperLanguageOf(await fs.promises.readFile(`${out}.json`, "utf8").catch(() => null));
    return { ok: true, text: cleanWords(text), by: "local", ...(lang ? { lang } : {}) };
  } catch (e) {
    return failed("files", errorCodeOf(e));
  } finally {
    if (scratch) await fs.promises.rm(scratch, { recursive: true, force: true }).catch(() => undefined);
    localDone();
  }
}

/**
 * A RECORDING WITH NO SOUND IN IT IS SAID, NEVER "WRITTEN DOWN" (Rye, 30 Nov 2026: two takes on the voice card each
 * said "Your words are in the box" and the box held only "you"). Measured locally with the image's own whisper.cpp
 * and model: a browser take of real speech comes back word for word, and five seconds of digital silence comes back
 * as exactly "you". Whisper writes a word it never heard when it is handed no sound (hosted Whisper does the same,
 * often "Thank you."), and the page put that word in the person's box as theirs.
 *
 * So before any service is asked, ffmpeg reads the recording's loudest moment (volumedetect). At or below
 * SILENT_MAX_DB nothing was heard (digital silence reads about -91 dB; a quiet voice peaks far above -60), no service
 * is asked, and the answer is empty and marked `silent`. Where ffmpeg cannot read the level (absent, slow, an odd
 * file), the gate stands aside and the recording goes on as before: it may never stop a recording that has sound.
 */
export const SILENT_MAX_DB = -60;

/** The loudest moment of a recording in dB, or null when it cannot be read. Never throws. */
export async function loudestDb(input: TranscribeInput, timeoutMs = 15_000): Promise<number | null> {
  if (!(await ffmpegAvailable().catch(() => false))) return null;
  let source: string;
  try {
    source = input.bytes ? "pipe:0" : uploadedFilePath(input.path);
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    let done = false;
    let err = "";
    const finish = (v: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    let p: ReturnType<typeof spawn>;
    try {
      p = spawn(ffmpegBinary(), ["-nostdin", "-hide_banner", "-nostats", "-i", source, "-vn", "-af", "volumedetect", "-f", "null", "-"], { stdio: [input.bytes ? "pipe" : "ignore", "ignore", "pipe"] });
    } catch {
      return finish(null);
    }
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      finish(null);
    }, timeoutMs);
    p.on("error", () => finish(null));
    p.stderr?.on("data", (d: Buffer) => {
      if (err.length < 64_000) err += d.toString("utf8");
    });
    p.on("exit", (code) => {
      if (code !== 0) return finish(null);
      const m = /max_volume:\s*(-?inf|-?[\d.]+)\s*dB/.exec(err);
      if (!m) return finish(null);
      finish(m[1].endsWith("inf") ? -Infinity : Number(m[1]));
    });
    if (input.bytes && p.stdin) {
      p.stdin.on("error", () => undefined);
      p.stdin.end(input.bytes);
    }
  });
}

/**
 * Write one recording down: ask each provider in order until one answers.
 * Never throws. A refusal (a 4xx: a bad key) and a failure both move on to
 * the next, so a lapsed key falls back to the server's own Whisper under
 * `auto`; a cancel stops at once. When every one fails, `tried` says why each
 * did, in the order asked.
 */
export async function transcribeTake(
  input: TranscribeInput,
  deps: { providers?: readonly ReadyProvider[]; pool?: Pool; fetchImpl?: TranscribeFetch; runLocal?: LocalRun; level?: (input: TranscribeInput) => Promise<number | null> } = {},
): Promise<TranscribeResult> {
  const providers = deps.providers ?? (deps.pool ? await providersNow(deps.pool) : []);
  if (!providers.length) return { ok: false, reason: "off" };
  // No sound at all: nothing is asked, and the page says so in place of a word nobody said (SILENT_MAX_DB above).
  const peak = await (deps.level ?? loudestDb)(input).catch(() => null);
  if (cancelled(input.signal)) return { ok: false, reason: "cancelled" };
  if (peak !== null && peak <= SILENT_MAX_DB) return { ok: true, text: "", by: providers[0].id, silent: true };
  let reason: "refused" | "failed" = "failed";
  const tried: TranscribeAttempt[] = [];
  for (const p of providers) {
    if (cancelled(input.signal)) return { ok: false, reason: "cancelled" };
    const got = p.id === "local" ? await (deps.runLocal ?? transcribeLocally)(input, p.local) : await transcribeWithHttp(input, p, deps.fetchImpl);
    if (got.ok || got.reason === "cancelled") return got;
    reason = got.reason === "refused" ? "refused" : "failed";
    tried.push(...(got.tried ?? []));
  }
  return { ok: false, reason, tried };
}

/* ── The Integrations cards ─────────────────────────────────────────────── */

type Card = { key: "voice_transcription_groq_key" | "voice_transcription_key" | "voice_transcription_selfhosted_key"; title: string; unlocks: string; getAt: string; placeholder: string };

/**
 * The key cards (Admin, Integrations), which `integrationCards()` in
 * server/index.ts lists with the platform's own. Here beside the providers
 * they belong to, so the copy that names a provider sits next to its address.
 * The choice between them is the picker above the cards
 * (client/src/components/admin/VoiceTranscriptionPicker.tsx).
 */
export const VOICE_TRANSCRIPTION_CARDS: readonly Card[] = [
  {
    key: "voice_transcription_selfhosted_key",
    title: "Voice transcription, the village's speech server",
    unlocks:
      "The key the village's own speech server asks for, when it asks for one (its API_KEY; docs/SELF_HOSTED_SPEECH.md). Its address and model are typed in the voice transcription choice above. Blank: the server is asked with no key.",
    getAt: "The key set as API_KEY on the speech server's own service, where it runs beside this one.",
    placeholder: "the speech server's API_KEY",
  },
  {
    key: "voice_transcription_groq_key",
    title: "Voice transcription, Groq (free tier)",
    unlocks:
      "Writes applicants' voice recordings down fast with Whisper large-v3-turbo, in Spanish and English. Groq's free tier covers far more than the village's cap of 60 takes a day; past it, about $0.04 an hour of audio. Blank: the server's own Whisper writes them down instead, more slowly, or OpenAI if its key is set.",
    getAt: "console.groq.com → API Keys (free account). In Data Controls you can turn off Groq's retention of requests.",
    placeholder: "gsk_…",
  },
  {
    key: "voice_transcription_key",
    title: "Voice transcription, OpenAI",
    unlocks:
      "Writes applicants' voice recordings down with OpenAI's gpt-transcribe, about $0.0045 a minute of audio. Used when it is the choice above, or under Automatic when no Groq key is set. Blank: not used.",
    getAt: "platform.openai.com → API keys. A project key with a monthly spend limit is safest.",
    placeholder: "sk-…",
  },
];
