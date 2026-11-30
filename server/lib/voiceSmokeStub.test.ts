/**
 * THE SMOKE'S STAND-IN IS UNREACHABLE ON A NORMAL BOOT (server/lib/voiceSmokeStub.ts; the coordinator, 30 Nov 2026:
 * "On a normal boot it must refuse to load, with a test proving it is unreachable there and a control").
 *
 * Each lock alone refuses: no token; a token with no seal (a village running the release smoke against its own
 * deploy); a seal made for another token; every lock but the request's header. All three together answer, and the
 * route then writes the smoke's take down with the fixed words. Over real HTTP: a normal boot's take goes to the
 * village's own service even with the smoke's header on it.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { SMOKE_HEADER } from "./smokeTest";
import { VOICE_SMOKE_SEAL_ENV, VOICE_SMOKE_WORDS, voiceSmokeSeal, voiceSmokeStubArmed, voiceSmokeStubFor } from "./voiceSmokeStub";
import { registerVoiceTranscribe } from "../routes/openProposalVoiceTranscribe";
import { VOICE_TRANSCRIBE_PATH } from "../../shared/voiceTranscribe";
import { TINY_WEBM_OPUS } from "./voiceRecordingFixtures";

// Made at run time, so no token-shaped value sits in the code (module intake reads one as a credential).
const TOKEN = crypto.randomBytes(16).toString("hex");
const OTHER = crypto.randomBytes(16).toString("hex");
const GUESS = crypto.randomBytes(16).toString("hex");

describe("the locks", () => {
  it("a normal boot (no token, no seal) is never armed", () => {
    expect(voiceSmokeStubArmed({})).toBe(false);
    expect(voiceSmokeStubFor({ headers: { [SMOKE_HEADER]: TOKEN } }, {})).toBe(false);
  });

  it("a token alone (the release smoke against a village's own deploy) never arms it", () => {
    expect(voiceSmokeStubArmed({ SMOKE_TEST_TOKEN: TOKEN })).toBe(false);
    expect(voiceSmokeStubFor({ headers: { [SMOKE_HEADER]: TOKEN } }, { SMOKE_TEST_TOKEN: TOKEN })).toBe(false);
  });

  it("a seal made for another token, or a token too short, never arms it", () => {
    expect(voiceSmokeStubArmed({ SMOKE_TEST_TOKEN: TOKEN, [VOICE_SMOKE_SEAL_ENV]: voiceSmokeSeal(OTHER) })).toBe(false);
    expect(voiceSmokeStubArmed({ SMOKE_TEST_TOKEN: "short", [VOICE_SMOKE_SEAL_ENV]: voiceSmokeSeal("short") })).toBe(false);
  });

  it("armed by the smoke's own boot, it still answers only a request with the token in the header", () => {
    const env = { SMOKE_TEST_TOKEN: TOKEN, [VOICE_SMOKE_SEAL_ENV]: voiceSmokeSeal(TOKEN) };
    expect(voiceSmokeStubArmed(env)).toBe(true);
    expect(voiceSmokeStubFor({ headers: {} }, env)).toBe(false);
    expect(voiceSmokeStubFor({ headers: { [SMOKE_HEADER]: GUESS } }, env)).toBe(false);
    // CONTROL: all three locks, and it answers.
    expect(voiceSmokeStubFor({ headers: { [SMOKE_HEADER]: TOKEN } }, env)).toBe(true);
  });
});

describe("over real HTTP", () => {
  let server: http.Server;
  let base = "";
  let incoming = "";
  const asked: string[] = [];
  const saved = { token: process.env.SMOKE_TEST_TOKEN, seal: process.env[VOICE_SMOKE_SEAL_ENV] };

  beforeAll(async () => {
    incoming = fs.mkdtempSync(path.join(os.tmpdir(), "voice-smoke-stub-"));
    const app = express();
    registerVoiceTranscribe(app, {
      incoming,
      door: async () => ({ open: true }),
      limitState: async () => "under",
      clientIp: () => "203.0.113.9",
      ipBucket: (ip) => ip,
      enabled: () => true,
      transcribe: async () => {
        asked.push("village");
        return { ok: true, text: "The village's own service.", by: "local" };
      },
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    base = `http://127.0.0.1:${addr.port}`;
  });
  afterEach(() => {
    asked.length = 0;
    process.env.SMOKE_TEST_TOKEN = saved.token;
    if (saved.token === undefined) delete process.env.SMOKE_TEST_TOKEN;
    if (saved.seal === undefined) delete process.env[VOICE_SMOKE_SEAL_ENV];
    else process.env[VOICE_SMOKE_SEAL_ENV] = saved.seal;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    fs.rmSync(incoming, { recursive: true, force: true });
  });

  const send = async () => {
    const fd = new FormData();
    fd.append("seconds", "4");
    fd.append("kind", "clip");
    fd.append("voice", new Blob([new Uint8Array(TINY_WEBM_OPUS)], { type: "audio/webm" }), "take.webm");
    const res = await fetch(`${base}${VOICE_TRANSCRIBE_PATH}`, { method: "POST", body: fd, headers: { [SMOKE_HEADER]: TOKEN } }); // module-review-ok: a test calling its own local server
    return (await res.json()) as any;
  };

  it("on a normal boot, the smoke's header changes nothing: the village's own service writes it down", async () => {
    delete process.env.SMOKE_TEST_TOKEN;
    delete process.env[VOICE_SMOKE_SEAL_ENV];
    expect(await send()).toEqual({ text: "The village's own service." });
    expect(asked).toEqual(["village"]);
    // A token without the smoke's seal: still the village's own.
    process.env.SMOKE_TEST_TOKEN = TOKEN;
    expect(await send()).toEqual({ text: "The village's own service." });
    expect(asked).toEqual(["village", "village"]);
  });

  it("on the smoke's own boot, the smoke's request gets the stand-in's words and the village's service is never asked", async () => {
    process.env.SMOKE_TEST_TOKEN = TOKEN;
    process.env[VOICE_SMOKE_SEAL_ENV] = voiceSmokeSeal(TOKEN);
    expect((await send()).text).toBe(VOICE_SMOKE_WORDS);
    expect(asked).toEqual([]);
  });
});
