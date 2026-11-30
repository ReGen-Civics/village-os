/**
 * THE BROWSER SMOKE'S STAND-IN FOR A TRANSCRIPTION SERVICE (the coordinator's decision, 30 Nov 2026: the dictation
 * checks in CI, inside browser-smoke, with no model and no key).
 *
 * scripts/browser-smoke.mjs drives a voice box in a real browser with a fake microphone, and must see words land in
 * the box. CI has no Whisper model and no provider key, so the server it boots answers a smoke's take with fixed words,
 * VOICE_SMOKE_WORDS, and still says "no sound" for a silent take where ffmpeg can read its level.
 *
 * It answers ONLY when all three locks hold, and a village never holds them:
 *  1. the server has SMOKE_TEST_TOKEN set, at least SMOKE_TOKEN_MIN characters (server/lib/smokeTest.ts);
 *  2. the server was booted by the smoke: VOICE_SMOKE_SEAL_ENV holds voiceSmokeSeal(token), which only
 *     scripts/browser-smoke-local.mjs computes and sets on the server it starts. A village that sets the token for
 *     the release smoke against its own deploy has no seal, so its transcription is its real one;
 *  3. the request carries the same token in SMOKE_HEADER (compared in constant time).
 * On a normal boot the stand-in is never asked: `voiceSmokeStubArmed` is false and the route never calls it.
 * server/lib/voiceSmokeStub.test.ts proves each lock alone refuses, with a control.
 */
import crypto from "node:crypto";
import { SMOKE_HEADER, SMOKE_TOKEN_MIN } from "./smokeTest";
import { SILENT_MAX_DB, loudestDb, type TranscribeInput, type TranscribeResult } from "./voiceTranscription";

export const VOICE_SMOKE_SEAL_ENV = "VOICE_TRANSCRIBE_SMOKE_SEAL";
export const VOICE_SMOKE_WORDS = "The smoke test heard you speak.";

/** The seal the smoke sets beside its token: proof the server was started by the smoke itself. */
export function voiceSmokeSeal(token: string): string {
  return crypto.createHash("sha256").update(`village-voice-smoke-stub:${token}`).digest("hex");
}

const same = (a: string, b: string) => {
  const x = crypto.createHash("sha256").update(a).digest();
  const y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

/** Locks 1 and 2: the token, and the seal only the smoke's own boot sets. */
export function voiceSmokeStubArmed(env: NodeJS.ProcessEnv = process.env): boolean {
  const token = String(env.SMOKE_TEST_TOKEN ?? "");
  if (token.length < SMOKE_TOKEN_MIN) return false;
  const seal = String(env[VOICE_SMOKE_SEAL_ENV] ?? "");
  return seal.length > 0 && same(seal, voiceSmokeSeal(token));
}

/** All three locks, for one request. */
export function voiceSmokeStubFor(req: { headers?: Record<string, unknown> }, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!voiceSmokeStubArmed(env)) return false;
  const header = req.headers?.[SMOKE_HEADER];
  return typeof header === "string" && same(header, String(env.SMOKE_TEST_TOKEN));
}

/** The stand-in's answer: fixed words, or no sound where the take's level reads as silent. */
export async function voiceSmokeTranscribe(input: TranscribeInput): Promise<TranscribeResult> {
  const peak = await loudestDb(input).catch(() => null);
  if (peak !== null && peak <= SILENT_MAX_DB) return { ok: true, text: "", by: "local", silent: true };
  return { ok: true, text: VOICE_SMOKE_WORDS, by: "local" };
}
