/**
 * DICTATION IN ANY BOX, AND NO WORD NOBODY SAID (Rye, 29 and 30 Nov 2026; shared/voiceTranscribe.ts VOICE_DICTATE_PATH,
 * server/lib/voiceTranscription.ts SILENT_MAX_DB), over real HTTP with a stand-in provider.
 *
 *   - The dictation door is for a signed-in person: a stranger and an agent's account are refused before the take is
 *     read, and a missing agent check refuses everybody (fails closed).
 *   - Its counts are its own: a member's dictation never uses up an applicant's clips.
 *   - A silent take answers "we heard no sound", on both doors; Whisper's "you" for silence never reaches a box.
 *   - The gate itself: a silent level asks no service; an unreadable level stands aside; real ffmpeg reads digital
 *     silence as silent and a tone as sound.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TRANSCRIBE_WORDS, VOICE_DICTATE_PATH, VOICE_DICTATE_PER_DAY, VOICE_DICTATE_PER_HOUR, VOICE_DICTATE_PER_PERSON_DAY, VOICE_TRANSCRIBE_PATH } from "../../shared/voiceTranscribe";
import { VARIABLES } from "../../shared/gameVariables";
import { SILENT_MAX_DB, loudestDb, transcribeTake, type TranscribeInput, type TranscribeResult } from "../lib/voiceTranscription";
import { registerVoiceTranscribe } from "./openProposalVoiceTranscribe";
import { TINY_WEBM_OPUS } from "../lib/voiceRecordingFixtures";

describe("the dictation door, over real HTTP", () => {
  let server: http.Server;
  let base = "";
  let incoming = "";
  const state = {
    on: true,
    agents: new Set<string>(),
    hits: new Map<string, number>(),
    calls: [] as TranscribeInput[],
    answer: { ok: true, text: "We plant the beans at the new moon.", by: "local" } as TranscribeResult,
    logs: [] as string[],
    checkAgents: true,
    caps: null as null | { perHour: number; perPersonDay: number; perDay: number },
  };

  beforeAll(async () => {
    incoming = fs.mkdtempSync(path.join(os.tmpdir(), "dictate-incoming-"));
    const app = express();
    const deps: Parameters<typeof registerVoiceTranscribe>[1] = {
      incoming,
      door: async () => ({ open: false }),
      limitState: async (key, max) => {
        const n = state.hits.get(key) ?? 0;
        if (n >= max) return "over";
        state.hits.set(key, n + 1);
        return "under";
      },
      // A token "Bearer member-<id>" signs that member in; anything else is nobody.
      authedUser: async (req) => {
        const m = /^Bearer member-(\w+)$/.exec(String(req.headers.authorization ?? ""));
        return m ? { id: m[1] } : null;
      },
      isAgent: async (id) => state.agents.has(id),
      dictateCaps: () => state.caps ?? { perHour: VOICE_DICTATE_PER_HOUR, perPersonDay: VOICE_DICTATE_PER_PERSON_DAY, perDay: VOICE_DICTATE_PER_DAY },
      clientIp: () => "203.0.113.9",
      ipBucket: (ip) => ip,
      enabled: () => state.on,
      log: (line) => state.logs.push(line),
      transcribe: async (input) => {
        state.calls.push(input);
        return state.answer;
      },
    };
    registerVoiceTranscribe(app, deps);
    // The same door with no agent check: it must refuse everybody.
    const blind = express();
    registerVoiceTranscribe(blind, { ...deps, isAgent: undefined, incoming: path.join(incoming, "blind") });
    app.use("/blind", blind);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    base = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    fs.rmSync(incoming, { recursive: true, force: true });
  });
  beforeEach(() => {
    state.on = true;
    state.agents.clear();
    state.hits.clear();
    state.calls.length = 0;
    state.answer = { ok: true, text: "We plant the beans at the new moon.", by: "local" };
    state.logs.length = 0;
    state.caps = null;
  });

  const send = async (who: string | null, at = VOICE_DICTATE_PATH, prefix = "", extra: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.append("seconds", "6");
    fd.append("lang", "en");
    fd.append("voice", new Blob([new Uint8Array(TINY_WEBM_OPUS)], { type: "audio/webm" }), "take.webm");
    const res = await fetch(`${base}${prefix}${at}`, { method: "POST", body: fd, headers: { ...(who ? { Authorization: `Bearer member-${who}` } : {}), ...extra } }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };
  const on = async (who: string | null) =>
    (await fetch(`${base}${VOICE_DICTATE_PATH}`, { headers: who ? { Authorization: `Bearer member-${who}` } : {} }).then((r) => r.json() as Promise<any>)).on; // module-review-ok: a test calling its own local server

  it("a signed-in person's take is written down and the words come back, though applications are closed", async () => {
    expect(await on("41")).toBe(true);
    expect(await send("41")).toEqual({ status: 200, body: { text: "We plant the beans at the new moon." } });
    expect(state.calls).toHaveLength(1);
    // CONTROL: the application's own door is still closed to the same take.
    expect((await send("41", VOICE_TRANSCRIBE_PATH)).status).toBe(403);
    expect(state.calls).toHaveLength(1);
  });

  it("refuses a stranger and an agent's account before anything is read or sent", async () => {
    expect(await on(null)).toBe(false);
    expect(await send(null)).toEqual({ status: 401, body: { error: TRANSCRIBE_WORDS.signIn } });
    state.agents.add("7");
    expect(await on("7")).toBe(false);
    expect(await send("7")).toEqual({ status: 401, body: { error: TRANSCRIBE_WORDS.signIn } });
    expect(state.calls).toEqual([]);
  });

  it("refuses the connector: a request marked as an agent's hand is refused though it carries a person's token", async () => {
    expect(await send("41", VOICE_DICTATE_PATH, "", { "x-village-connector": "1" })).toEqual({ status: 401, body: { error: TRANSCRIBE_WORDS.signIn } });
    const on = await fetch(`${base}${VOICE_DICTATE_PATH}`, { headers: { Authorization: "Bearer member-41", "x-village-connector": "1" } }).then((r) => r.json() as Promise<any>); // module-review-ok: a test calling its own local server
    expect(on.on).toBe(false);
    expect(state.calls).toEqual([]);
  });

  it("counts by the village's dials, and a dial at 0 turns the door off (caps fail closed)", async () => {
    state.caps = { perHour: 2, perPersonDay: 40, perDay: 200 };
    expect((await send("41")).status).toBe(200);
    expect((await send("41")).status).toBe(200);
    expect(await send("41")).toEqual({ status: 429, body: { error: TRANSCRIBE_WORDS.tooManyPerson } });
    state.caps = { perHour: 20, perPersonDay: 40, perDay: 0 };
    expect(await on("42")).toBe(false);
    expect(await send("42")).toEqual({ status: 404, body: { error: TRANSCRIBE_WORDS.off, on: false } });
    expect(state.calls).toHaveLength(2);
  });

  it("the dials' defaults are the shared defaults", () => {
    const dial = (key: string) => Number(VARIABLES.find((v) => v.key === key)?.default);
    expect(dial("org.voice_dictation_per_hour")).toBe(VOICE_DICTATE_PER_HOUR);
    expect(dial("org.voice_dictation_per_person_day")).toBe(VOICE_DICTATE_PER_PERSON_DAY);
    expect(dial("org.voice_dictation_per_day")).toBe(VOICE_DICTATE_PER_DAY);
  });

  it("fails closed: with no way to tell a person from an agent, nobody is let in", async () => {
    expect(await send("41", VOICE_DICTATE_PATH, "/blind")).toEqual({ status: 401, body: { error: TRANSCRIBE_WORDS.signIn } });
    expect(state.calls).toEqual([]);
  });

  it("caps each person at their own hour, counted apart from an applicant's clips", async () => {
    for (let i = 0; i < VOICE_DICTATE_PER_HOUR; i += 1) expect((await send("41")).status).toBe(200);
    expect(await send("41")).toEqual({ status: 429, body: { error: TRANSCRIBE_WORDS.tooManyPerson } });
    // Another person still has theirs.
    expect((await send("42")).status).toBe(200);
    expect([...state.hits.keys()].every((k) => k.startsWith("voice-dictate:"))).toBe(true);
  });

  it("off: the GET says so and the POST refuses with nothing sent", async () => {
    state.on = false;
    expect(await on("41")).toBe(false);
    expect((await send("41")).status).toBe(404);
    expect(state.calls).toEqual([]);
  });

  it("a silent take says no sound was heard, never a word nobody said", async () => {
    state.answer = { ok: true, text: "", by: "local", silent: true };
    expect(await send("41")).toEqual({ status: 200, body: { text: "", note: TRANSCRIBE_WORDS.noSound } });
    expect(state.logs.some((l) => l.includes("why=no-sound"))).toBe(true);
  });
});

describe("the silence gate in front of every service", () => {
  const local = { id: "local" as const, local: { bin: "/nonexistent/whisper-cli", model: "/nonexistent/model.bin", threads: 1 } };

  it("asks no service when the recording has no sound, and says it was silent", async () => {
    let asked = false;
    const got = await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [local], level: async () => -91, runLocal: async () => ((asked = true), { ok: true, text: "you", by: "local" }) });
    expect(got).toEqual({ ok: true, text: "", by: "local", silent: true });
    expect(asked).toBe(false);
  });

  it("stands aside when the level cannot be read, and when there is sound", async () => {
    const runLocal = async (): Promise<TranscribeResult> => ({ ok: true, text: "Hola.", by: "local" });
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [local], level: async () => null, runLocal })).toEqual({ ok: true, text: "Hola.", by: "local" });
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [local], level: async () => SILENT_MAX_DB + 25, runLocal })).toEqual({ ok: true, text: "Hola.", by: "local" });
  });

  const hasFfmpeg = spawnSync("ffmpeg", ["-hide_banner", "-version"]).status === 0;
  it.skipIf(!hasFfmpeg)("real ffmpeg reads digital silence as silent and a tone as sound", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "silence-gate-"));
    try {
      const make = (name: string, src: string) => {
        const out = path.join(dir, name);
        expect(spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", src, "-t", "3", "-c:a", "libopus", "-b:a", "64k", out]).status).toBe(0);
        return fs.readFileSync(out);
      };
      const silent = await loudestDb({ bytes: make("silent.webm", "anullsrc=r=48000:cl=mono"), kind: "webm" });
      const tone = await loudestDb({ bytes: make("tone.webm", "sine=frequency=440:sample_rate=48000"), kind: "webm" });
      expect(silent).not.toBeNull();
      expect(silent!).toBeLessThanOrEqual(SILENT_MAX_DB);
      expect(tone!).toBeGreaterThan(SILENT_MAX_DB);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
