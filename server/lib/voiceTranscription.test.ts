/**
 * WHICH SERVICE WRITES A RECORDING DOWN, AND WHAT HAPPENS WHEN ONE FAILS (the
 * lead, 17 Nov 2026: "Look for other options that are free"; server/lib/voiceTranscription.ts).
 *
 *   - Selection: `auto` asks Groq, then OpenAI, then the server's own Whisper,
 *     skipping any not ready; a named one is that one alone; `off` is nobody,
 *     whatever keys are typed.
 *   - Fallback: a failure or a refusal moves to the next; a cancel stops.
 *   - Each provider gets the form it reads, and nothing else.
 *   - The server's own Whisper, run for real where the program and model are
 *     here (the image ships them; a machine without them SKIPS, said aloud).
 *
 * External services are stand-ins throughout; no key is real.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const keys = new Map<string, string>();
vi.mock("./secrets", () => ({ secretValue: (slot: string) => keys.get(slot) ?? "" }));

import {
  HTTP_PROVIDERS,
  cleanWords,
  localWhisperOf,
  localWhisperReady,
  probeSelfHosted,
  providerOrder,
  resetLocalWhisperCheck,
  selfHostedDef,
  transcribeLocally,
  whisperArgs,
  whisperLanguageOf,
  transcribeTake,
  transcribeWithHttp,
  triedField,
  type ReadyProvider,
  type TranscribeResult,
} from "./voiceTranscription";
import { ffmpegAvailable, resetFfmpegCheck } from "./voicePlayback";
import { TINY_WEBM_OPUS } from "./voiceRecordingFixtures";
import { SELF_HOSTED_DEFAULT_MODEL, SELF_HOSTED_WORDS, selfHostedModelOf, selfHostedUrlOf } from "../../shared/voiceTranscribe";

const LOCAL = { bin: "/nowhere/whisper-cli", model: "/nowhere/model.bin", threads: 1 };
const ids = (ps: ReadyProvider[]) => ps.map((p) => p.id);

beforeEach(() => keys.clear());

describe("which provider a choice asks", () => {
  it("auto with nothing set up asks nobody; with the server's own Whisper alone, that", () => {
    expect(ids(providerOrder("auto", { localReady: false, local: LOCAL }))).toEqual([]);
    expect(ids(providerOrder("auto", { localReady: true, local: LOCAL }))).toEqual(["local"]);
  });

  it("auto puts the free Groq first, then OpenAI, then the server's own", () => {
    keys.set("voice_transcription_key", "sk-test-not-real");
    expect(ids(providerOrder("auto", { localReady: true, local: LOCAL }))).toEqual(["openai", "local"]);
    keys.set("voice_transcription_groq_key", "gsk-test-not-real");
    expect(ids(providerOrder("auto", { localReady: true, local: LOCAL }))).toEqual(["groq", "openai", "local"]);
    const groq = providerOrder("auto", { localReady: false, local: LOCAL })[0];
    expect(groq).toMatchObject({ id: "groq", key: "gsk-test-not-real", def: HTTP_PROVIDERS.groq });
  });

  it("a named provider is that one alone, and only when it is ready; off is nobody whatever is typed", () => {
    keys.set("voice_transcription_groq_key", "gsk-test-not-real");
    keys.set("voice_transcription_key", "sk-test-not-real");
    expect(ids(providerOrder("openai", { localReady: true, local: LOCAL }))).toEqual(["openai"]);
    expect(ids(providerOrder("local", { localReady: true, local: LOCAL }))).toEqual(["local"]);
    expect(ids(providerOrder("local", { localReady: false, local: LOCAL }))).toEqual([]);
    expect(ids(providerOrder("off", { localReady: true, local: LOCAL }))).toEqual([]);
    keys.clear();
    // CONTROL: Groq chosen with no Groq key asks nobody, never another service in its place.
    expect(ids(providerOrder("groq", { localReady: true, local: LOCAL }))).toEqual([]);
  });

  it("the server's own Whisper is not ready where its program or model is missing", async () => {
    resetLocalWhisperCheck();
    expect(await localWhisperReady({ WHISPER_CPP_PATH: "/nowhere/whisper-cli", WHISPER_MODEL_PATH: "/nowhere/m.bin" } as NodeJS.ProcessEnv)).toBe(false);
    resetLocalWhisperCheck();
    expect(localWhisperOf({} as NodeJS.ProcessEnv)).toMatchObject({ bin: "/usr/local/bin/whisper-cli", model: "/opt/whisper/ggml-base-q5_1.bin" });
    expect(localWhisperOf({ WHISPER_THREADS: "4" } as NodeJS.ProcessEnv).threads).toBe(4);
  });

  // The live village, 17 to 29 Nov 2026: the image shipped the model as root's alone (mode 600), the server runs as
  // `node`, and a stat() called it ready while whisper.cpp exited 3 on every recording. A file mode cannot refuse a
  // read on Windows or to root, so there it says nothing and skips.
  const MODES_BITE = process.platform !== "win32" && process.getuid?.() !== 0;
  it.skipIf(!MODES_BITE)("the server's own Whisper is not ready where this process cannot read the model", async (ctx) => {
    resetFfmpegCheck();
    if (!(await ffmpegAvailable())) return ctx.skip();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whisper-ready-"));
    try {
      const bin = path.join(dir, "whisper-cli");
      const model = path.join(dir, "model.bin");
      fs.writeFileSync(bin, "#!/bin/sh\n");
      fs.chmodSync(bin, 0o755);
      fs.writeFileSync(model, Buffer.alloc(2 * 1024 * 1024));
      const env = { WHISPER_CPP_PATH: bin, WHISPER_MODEL_PATH: model } as NodeJS.ProcessEnv;
      // CONTROL: the same files, readable, are ready, so the refusal below is the mode's and nothing else's.
      fs.chmodSync(model, 0o644);
      resetLocalWhisperCheck();
      expect(await localWhisperReady(env)).toBe(true);
      fs.chmodSync(model, 0o000);
      resetLocalWhisperCheck();
      expect(await localWhisperReady(env)).toBe(false);
    } finally {
      fs.chmodSync(path.join(dir, "model.bin"), 0o644);
      fs.rmSync(dir, { recursive: true, force: true });
      resetLocalWhisperCheck();
    }
  });
});

describe("falling back", () => {
  const groq: ReadyProvider = { id: "groq", def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real" };
  const openai: ReadyProvider = { id: "openai", def: HTTP_PROVIDERS.openai, key: "sk-test-not-real" };
  const local: ReadyProvider = { id: "local", local: LOCAL };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  it("nobody to ask is off, and nothing is sent", async () => {
    let called = false;
    const got = await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [], fetchImpl: (async () => ((called = true), reply(200, {}))) as any });
    expect(got).toEqual({ ok: false, reason: "off" });
    expect(called).toBe(false);
  });

  it("Groq failing hands the take to OpenAI; a refused key hands it to the server's own Whisper", async () => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      asked.push(url);
      return url === HTTP_PROVIDERS.groq.url ? reply(503, {}) : reply(200, { text: "Hola, cuido la puerta." });
    }) as any;
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [groq, openai, local], fetchImpl })).toEqual({ ok: true, text: "Hola, cuido la puerta.", by: "openai" });
    expect(asked).toEqual([HTTP_PROVIDERS.groq.url, HTTP_PROVIDERS.openai.url]);

    const runLocal = vi.fn(async (): Promise<TranscribeResult> => ({ ok: true, text: "Desde el servidor.", by: "local" }));
    const refused = (async () => reply(401, { error: "bad key" })) as any;
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [groq, local], fetchImpl: refused, runLocal })).toEqual({ ok: true, text: "Desde el servidor.", by: "local" });
    expect(runLocal).toHaveBeenCalledTimes(1);
  });

  it("every one failing says failed, with why each one failed in the order asked; a cancel stops at once and asks nobody else", async () => {
    const down = (async () => reply(500, { error: { message: "Internal error", type: "server_error" } })) as any;
    const runLocal = vi.fn(async (): Promise<TranscribeResult> => ({ ok: false, reason: "failed", tried: [{ by: "local", kind: "whisper", code: "SIGKILL", ms: 310 }] }));
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { providers: [groq, local], fetchImpl: down, runLocal })).toEqual({
      ok: false,
      reason: "failed",
      tried: [
        { by: "groq", kind: "status", status: 500, code: "server_error", ms: expect.any(Number) },
        { by: "local", kind: "whisper", code: "SIGKILL", ms: 310 },
      ],
    });
    const stop = new AbortController();
    const hangs = ((_url: string, init: { signal?: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        setTimeout(() => stop.abort(), 5);
      })) as any;
    const after = vi.fn(async (): Promise<TranscribeResult> => ({ ok: true, text: "never", by: "local" }));
    expect(await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm", signal: stop.signal }, { providers: [groq, local], fetchImpl: hangs, runLocal: after })).toEqual({ ok: false, reason: "cancelled" });
    expect(after).not.toHaveBeenCalled();
  });
});

describe("the server's own Whisper is never told the page's language", () => {
  it("runs with -l auto whatever the page's language, so English on a Spanish page is written in English", () => {
    const args = whisperArgs({ bin: "/w", model: "/m.bin", threads: 3 }, "/in.wav", "/out");
    expect(args.slice(args.indexOf("-l"), args.indexOf("-l") + 2)).toEqual(["-l", "auto"]);
    expect(args).not.toContain("es");
    expect(args).not.toContain("en");
  });
});

/*
 * "IN ENGLISH" (the lead, 11 Dec 2026: "need to be able to translate the spanish voice notes for me to be able to read
 * them"). Each service's own translate mode, from the recording: whisper.cpp's -tr on this server, the translations
 * endpoint of a provider the admin's choice already sends recordings to.
 */
describe("an English version, in each service's translate mode", () => {
  const formOf = async (init: { headers: Record<string, string>; body: Uint8Array }) => new Response(init.body, { headers: { "content-type": init.headers["Content-Type"] } }).formData();
  const answer = (seen: any[]) => (async (url: string, init: any) => {
    seen.push({ url, init });
    return new Response(JSON.stringify({ text: " I open the gate. " }), { status: 200 });
  }) as any;

  it("this server's Whisper: -tr only when English is asked for, and -oj always, so the language heard can be read", () => {
    const words = whisperArgs({ bin: "/w", model: "/m.bin", threads: 2 }, "/in.wav", "/out");
    const english = whisperArgs({ bin: "/w", model: "/m.bin", threads: 2 }, "/in.wav", "/out", true);
    expect(words).not.toContain("-tr");
    expect(english).toContain("-tr");
    expect(words).toContain("-oj");
    // Still never told a language: it detects Spanish and writes English.
    expect(english.slice(english.indexOf("-l"), english.indexOf("-l") + 2)).toEqual(["-l", "auto"]);
  });

  it("reads the language whisper.cpp heard from its JSON, and nothing from anything else", () => {
    expect(whisperLanguageOf(JSON.stringify({ result: { language: "es" }, transcription: [] }))).toBe("es");
    expect(whisperLanguageOf(JSON.stringify({ result: { language: "Spanish; DROP" } }))).toBeUndefined();
    expect(whisperLanguageOf("not json")).toBeUndefined();
    expect(whisperLanguageOf(null)).toBeUndefined();
  });

  it("Groq: its translations endpoint, on Whisper large-v3 (the one model it translates with)", async () => {
    const seen: any[] = [];
    const got = await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", english: true }, { def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real" }, answer(seen));
    expect(got).toEqual({ ok: true, text: "I open the gate.", by: "groq" });
    expect(seen[0].url).toBe("https://api.groq.com/openai/v1/audio/translations");
    const form = await formOf(seen[0].init);
    expect(form.get("model")).toBe("whisper-large-v3");
    expect(form.get("language")).toBeNull();
    expect(Buffer.from(await (form.get("file") as File).arrayBuffer()).equals(TINY_WEBM_OPUS)).toBe(true);
  });

  it("OpenAI and the village's speech server: their translations endpoints; writing down is unchanged", async () => {
    const seen: any[] = [];
    await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", english: true }, { def: HTTP_PROVIDERS.openai, key: "sk-test-not-real" }, answer(seen));
    expect(seen[0].url).toBe("https://api.openai.com/v1/audio/translations");
    expect((await formOf(seen[0].init)).get("model")).toBe("whisper-1");
    const sh = selfHostedDef({ url: "https://speech.example.test", model: "Systran/faster-whisper-small" });
    await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", english: true }, { def: sh, key: "" }, answer(seen));
    expect(seen[1].url).toBe("https://speech.example.test/v1/audio/translations");
    // CONTROL: without `english` the same providers are asked to write the words as spoken.
    await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm" }, { def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real" }, answer(seen));
    expect(seen[2].url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect((await formOf(seen[2].init)).get("model")).toBe("whisper-large-v3-turbo");
  });

  it("asks the providers the admin's choice asks, in the same order, falling back the same way", async () => {
    const groq: ReadyProvider = { id: "groq", def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real" };
    const local: ReadyProvider = { id: "local", local: LOCAL };
    const runLocal = vi.fn(async (input: any): Promise<TranscribeResult> => ({ ok: true, text: input.english ? "In English." : "En español.", by: "local" }));
    const refuses = (async () => new Response("{}", { status: 500 })) as any;
    const got = await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm", english: true }, { providers: [groq, local], fetchImpl: refuses, runLocal, level: async () => -10 });
    expect(got).toEqual({ ok: true, text: "In English.", by: "local" });
    expect(runLocal.mock.calls[0][0].english).toBe(true);
  });
});

describe("the form each provider reads", () => {
  const formOf = async (init: { headers: Record<string, string>; body: Uint8Array }) => new Response(init.body, { headers: { "content-type": init.headers["Content-Type"] } }).formData();

  it("Groq: Whisper large-v3-turbo, JSON back, and the one recording; nothing else, and never a forced language", async () => {
    const seen: any[] = [];
    const got = await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", lang: "es-CR" }, { def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real" }, (async (url: string, init: any) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ text: " Cuido la puerta. " }), { status: 200 });
    }) as any);
    expect(got).toEqual({ ok: true, text: "Cuido la puerta.", by: "groq" });
    expect(seen[0].url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect(seen[0].init.headers.Authorization).toBe("Bearer gsk-test-not-real");
    const form = await formOf(seen[0].init);
    // The page is Spanish; the speaker may not be. Whisper detects it (30 Nov 2026: English forced to Spanish was garbled).
    expect(Array.from(form.keys()).sort()).toEqual(["file", "model", "response_format"]);
    expect(form.get("model")).toBe("whisper-large-v3-turbo");
    expect(form.get("language")).toBeNull();
    expect(Buffer.from(await (form.get("file") as File).arrayBuffer()).equals(TINY_WEBM_OPUS)).toBe(true);
  });

  it("OpenAI: gpt-transcribe (whisper-1 leaves the API on 26 Feb 2027), which detects the language itself", async () => {
    const seen: any[] = [];
    await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", lang: "es-CR" }, { def: HTTP_PROVIDERS.openai, key: "sk-test-not-real" }, (async (url: string, init: any) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ text: "x" }), { status: 200 });
    }) as any);
    expect(seen[0].url).toBe("https://api.openai.com/v1/audio/transcriptions");
    const form = await formOf(seen[0].init);
    expect(Array.from(form.keys()).sort()).toEqual(["file", "model"]);
    expect(form.get("model")).toBe("gpt-transcribe");
  });

  it("Whisper's markers for silence are not words anybody said", () => {
    expect(cleanWords("[BLANK_AUDIO]")).toBe("");
    expect(cleanWords(" [MUSIC]  Hola.\n\n(música)\n Adiós. ")).toBe("Hola.\nAdiós.");
    expect(cleanWords("I said [this] myself.")).toBe("I said [this] myself.");
    // Whisper's sound labels on a line of their own are never the applicant's words (live pass 2, 29 Nov 2026).
    expect(cleanWords("(crickets chirping)")).toBe("");
    expect(cleanWords("(upbeat music)\nI keep gates.\n[Music]")).toBe("I keep gates.");
    expect(cleanWords("I keep gates (mostly) at dawn.")).toBe("I keep gates (mostly) at dawn.");
  });
});

/*
 * WHY A SERVICE FAILED, FOR THE LOG (28 Nov 2026: 37 recordings on the live
 * village answered "unavailable" with nothing in the log to say why). The kind,
 * the status and the code the provider's reply named; never the key, the
 * provider's message, or the audio.
 */
describe("why a service failed, for the log", () => {
  const groq = { def: HTTP_PROVIDERS.groq, key: "gsk-test-not-real-0123456789" };

  it("a refused key: the status and the reply's own error code, and nothing of its message or the key", async () => {
    // The shape Groq and OpenAI answer a bad key with; OpenAI's message even echoes part of the key.
    const body = { error: { message: "Invalid API Key: gsk-test-not***6789", type: "invalid_request_error", code: "invalid_api_key" } };
    const got = await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm" }, groq, (async () => new Response(JSON.stringify(body), { status: 401 })) as any);
    expect(got).toEqual({ ok: false, reason: "refused", tried: [{ by: "groq", kind: "status", status: 401, code: "invalid_api_key", ms: expect.any(Number) }] });
    const field = triedField(got.ok ? undefined : got.tried);
    expect(field).toMatch(/^groq:status=401:invalid_api_key:\d+ms$/);
    // CONTROL on the line itself: the message and the key are in the reply, and in neither the result nor the field.
    expect(JSON.stringify(got)).not.toContain("Invalid API Key");
    expect(field).not.toContain("gsk");
  });

  it("a quota or rate refusal keeps its code; a reply with no code keeps its type; prose is never a code", async () => {
    const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as any;
    const tried = async (status: number, body: unknown) => {
      const got = await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm" }, groq, answer(status, body));
      return got.ok ? null : got.tried?.[0];
    };
    expect(await tried(429, { error: { code: "rate_limit_exceeded", message: "Rate limit reached" } })).toMatchObject({ kind: "status", status: 429, code: "rate_limit_exceeded" });
    expect(await tried(403, { error: { type: "permission_denied" } })).toMatchObject({ kind: "status", status: 403, code: "permission_denied" });
    const prose = await tried(400, { error: { code: "the file you sent is not audio" } });
    expect(prose).toMatchObject({ kind: "status", status: 400 });
    expect(prose?.code).toBeUndefined();
  });

  it("no answer at all: the network's own code, from the error or its cause", async () => {
    const throwing = (e: unknown) => (async () => {
      throw e;
    }) as any;
    const network = async (e: unknown) => {
      const got = await transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm" }, groq, throwing(e));
      return got.ok ? null : got.tried?.[0];
    };
    expect(await network(Object.assign(new Error("getaddrinfo ENOTFOUND api.groq.com"), { code: "ENOTFOUND" }))).toMatchObject({ kind: "network", code: "ENOTFOUND" });
    expect(await network(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }))).toMatchObject({ kind: "network", code: "ECONNRESET" });
    expect(await network(new Error("resolves to a private address (10.0.0.5)"))).toMatchObject({ kind: "network", code: "private-address" });
  });

  it("the server's own Whisper says which step failed: ffmpeg that cannot be started is a decode failure that names it", async () => {
    const before = process.env.FFMPEG_PATH;
    process.env.FFMPEG_PATH = "/nowhere/ffmpeg-not-installed";
    try {
      const got = await transcribeLocally({ bytes: TINY_WEBM_OPUS, kind: "webm" }, LOCAL);
      expect(got).toEqual({ ok: false, reason: "failed", tried: [{ by: "local", kind: "decode", code: "spawn-ENOENT", ms: expect.any(Number) }] });
    } finally {
      if (before === undefined) delete process.env.FFMPEG_PATH;
      else process.env.FFMPEG_PATH = before;
    }
  });

  it("the field reads in the order asked, and says none when nothing was tried", () => {
    expect(triedField(undefined)).toBe("none");
    expect(triedField([])).toBe("none");
    expect(
      triedField([
        { by: "groq", kind: "timeout", ms: 180002 },
        { by: "openai", kind: "status", status: 404, code: "model_not_found", ms: 120 },
        { by: "local", kind: "busy", ms: 0 },
      ]),
    ).toBe("groq:timeout:180002ms,openai:status=404:model_not_found:120ms,local:busy:0ms");
  });
});

/*
 * THE SERVER'S OWN WHISPER, FOR REAL. The image ships whisper.cpp and the
 * base q5_1 model (Dockerfile, `whisper` stage); a machine without them, or
 * without ffmpeg, skips these and says so. A skip is not a pass.
 */
const local = localWhisperOf();
const HAS_LOCAL = fs.existsSync(local.bin) && fs.existsSync(local.model);
if (!HAS_LOCAL) console.warn(`[voiceTranscription] no whisper.cpp at ${local.bin} or no model at ${local.model}: the real local runs are SKIPPED. A skip is not a pass.`);

describe.skipIf(!HAS_LOCAL)("the server's own Whisper, run for real", () => {
  it("is ready here, and writes a browser's WebM recording down end to end (a tone: no words, and no silence markers)", async () => {
    resetLocalWhisperCheck();
    resetFfmpegCheck();
    expect(await localWhisperReady()).toBe(true);
    const got = await transcribeLocally({ bytes: TINY_WEBM_OPUS, kind: "webm", lang: "en" }, local);
    expect(got.ok, JSON.stringify(got)).toBe(true);
    if (got.ok) {
      expect(got.by).toBe("local");
      expect(got.text).not.toMatch(/BLANK_AUDIO/);
    }
  }, 120_000);

  it("a cancel stops the run and leaves nothing behind", async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    expect(await transcribeLocally({ bytes: TINY_WEBM_OPUS, kind: "webm", signal: stop.signal }, local)).toEqual({ ok: false, reason: "cancelled" });
    // CONTROL: the next run still has its turn (the one-at-a-time queue was released).
    expect((await transcribeLocally({ bytes: TINY_WEBM_OPUS, kind: "webm" }, local)).ok).toBe(true);
  }, 120_000);

  // A real Spanish voice, when a sample is handed in (VOICE_SAMPLE_ES_WEBM, VOICE_SAMPLE_EN_WORD): "In English" end to end.
  const spanishSample = process.env.VOICE_SAMPLE_ES_WEBM ?? "";
  it.skipIf(!spanishSample)("hears a Spanish recording as Spanish, and puts it into English", async () => {
    const bytes = fs.readFileSync(spanishSample);
    const words = await transcribeLocally({ bytes, kind: "webm" }, local);
    expect(words.ok && words.lang).toBe("es");
    const english = await transcribeLocally({ bytes, kind: "webm", english: true }, local);
    expect(english.ok).toBe(true);
    if (english.ok) expect(english.text.toLowerCase()).toContain((process.env.VOICE_SAMPLE_EN_WORD ?? "").toLowerCase());
  }, 300_000);

  // A real voice, when a sample is handed in (VOICE_SAMPLE_WEBM, VOICE_SAMPLE_WORD): how the lane measured a five-minute take.
  const sample = process.env.VOICE_SAMPLE_WEBM ?? "";
  it.skipIf(!sample)("writes a real recording down and finds a word it holds", async () => {
    const started = Date.now();
    const got = await transcribeLocally({ bytes: fs.readFileSync(sample), kind: "webm", lang: process.env.VOICE_SAMPLE_LANG ?? "es" }, local);
    console.info(`[voiceTranscription] real sample: ${((Date.now() - started) / 1000).toFixed(1)}s, ${got.ok ? got.text.length : 0} characters`);
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.text.toLowerCase()).toContain((process.env.VOICE_SAMPLE_WORD ?? "").toLowerCase());
  }, 300_000);
});

describe("the village's own speech server (the lead, 30 Nov 2026: self-hosted, free and faster)", () => {
  const SH = { url: "https://speech.example.org", model: "Systran/faster-whisper-small" };
  const formOf = async (init: { headers: Record<string, string>; body: Uint8Array }) => new Response(init.body, { headers: { "content-type": init.headers["Content-Type"] } }).formData();

  it("auto asks it first when its address is set; chosen alone, this server's Whisper stands behind it", () => {
    keys.set("voice_transcription_groq_key", "gsk-test-not-real");
    expect(ids(providerOrder("auto", { localReady: true, local: LOCAL, selfHosted: SH }))).toEqual(["selfhosted", "groq", "local"]);
    expect(ids(providerOrder("selfhosted", { localReady: true, local: LOCAL, selfHosted: SH }))).toEqual(["selfhosted", "local"]);
    // No address: not ready, and this server's Whisper writes them down; never Groq in its place.
    expect(ids(providerOrder("selfhosted", { localReady: true, local: LOCAL, selfHosted: null }))).toEqual(["local"]);
    expect(ids(providerOrder("auto", { localReady: true, local: LOCAL }))).toEqual(["groq", "local"]);
  });

  it("is ready with an address alone; its key, when set, is the one in its own slot", () => {
    const [noKey] = providerOrder("selfhosted", { localReady: false, local: LOCAL, selfHosted: SH });
    expect(noKey).toMatchObject({ id: "selfhosted", key: "", def: { url: "https://speech.example.org/v1/audio/transcriptions", model: SH.model } });
    keys.set("voice_transcription_selfhosted_key", "speech-test-not-real");
    expect(providerOrder("selfhosted", { localReady: false, local: LOCAL, selfHosted: SH })[0]).toMatchObject({ key: "speech-test-not-real" });
  });

  it("is asked as OpenAI is, at its own address, with JSON back; no key means no Authorization at all", async () => {
    const seen: any[] = [];
    const ask = (key: string) =>
      transcribeWithHttp({ bytes: TINY_WEBM_OPUS, kind: "webm", lang: "es-CR" }, { def: selfHostedDef(SH), key }, (async (url: string, init: any) => {
        seen.push({ url, init });
        return new Response(JSON.stringify({ text: " Sembramos frijoles. " }), { status: 200 });
      }) as any);
    expect(await ask("")).toEqual({ ok: true, text: "Sembramos frijoles.", by: "selfhosted" });
    expect(seen[0].url).toBe("https://speech.example.org/v1/audio/transcriptions");
    expect(seen[0].init.headers.Authorization).toBeUndefined();
    const form = await formOf(seen[0].init);
    expect(Array.from(form.keys()).sort()).toEqual(["file", "model", "response_format"]);
    expect(form.get("model")).toBe("Systran/faster-whisper-small");
    await ask("speech-test-not-real");
    expect(seen[1].init.headers.Authorization).toBe("Bearer speech-test-not-real");
  });

  it("a server that does not answer falls to this server's Whisper", async () => {
    const providers: ReadyProvider[] = [{ id: "selfhosted", def: selfHostedDef(SH), key: "" }, { id: "local", local: LOCAL }];
    const got = await transcribeTake({ bytes: TINY_WEBM_OPUS, kind: "webm" }, {
      providers,
      level: async () => null,
      fetchImpl: (async () => {
        throw Object.assign(new Error("connect"), { code: "ECONNREFUSED" });
      }) as any,
      runLocal: async () => ({ ok: true, text: "Hola.", by: "local" }),
    });
    expect(got).toEqual({ ok: true, text: "Hola.", by: "local" });
  });

  it("the card's look at it: answering, refusing the key, or not reached; the key only when set", async () => {
    const seen: any[] = [];
    const answer = (status: number) => (async (url: string, init: any) => (seen.push({ url, init }), new Response("{}", { status }))) as any;
    expect(await probeSelfHosted(SH, "speech-test-not-real", answer(200))).toBe("ok");
    expect(seen[0].url).toBe("https://speech.example.org/v1/models");
    expect(seen[0].init.headers.Authorization).toBe("Bearer speech-test-not-real");
    expect(await probeSelfHosted(SH, "", answer(401))).toBe("refused");
    expect(seen[1].init.headers.Authorization).toBeUndefined();
    expect(await probeSelfHosted(SH, "", answer(502))).toBe("unreachable");
    expect(await probeSelfHosted(SH, "", (async () => { throw new Error("resolves to a private address"); }) as any)).toBe("unreachable");
  });

  it("an address is cleaned: https only, no key or query in it, no trailing /v1; empty clears it", () => {
    expect(selfHostedUrlOf(" https://speech.example.org/v1/ ")).toEqual({ ok: true, url: "https://speech.example.org" });
    expect(selfHostedUrlOf("https://speech.example.org:8443/whisper/")).toEqual({ ok: true, url: "https://speech.example.org:8443/whisper" });
    expect(selfHostedUrlOf("")).toEqual({ ok: true, url: "" });
    expect(selfHostedUrlOf("http://speech.example.org")).toEqual({ ok: false, error: SELF_HOSTED_WORDS.notHttps });
    expect(selfHostedUrlOf("https://user:pw@speech.example.org")).toEqual({ ok: false, error: SELF_HOSTED_WORDS.withSecret });
    expect(selfHostedUrlOf("https://speech.example.org/?key=abc")).toEqual({ ok: false, error: SELF_HOSTED_WORDS.withSecret });
    expect(selfHostedUrlOf("speech")).toEqual({ ok: false, error: SELF_HOSTED_WORDS.notAddress });
    expect(selfHostedUrlOf(`https://${"a".repeat(400)}.org`)).toEqual({ ok: false, error: SELF_HOSTED_WORDS.tooLong });
    expect(selfHostedModelOf("")).toEqual({ ok: true, model: SELF_HOSTED_DEFAULT_MODEL });
    expect(selfHostedModelOf("Systran/faster-whisper-base")).toEqual({ ok: true, model: "Systran/faster-whisper-base" });
    expect(selfHostedModelOf("base; rm -rf")).toEqual({ ok: false, error: SELF_HOSTED_WORDS.badModel });
  });
});
