// @vitest-environment jsdom
/**
 * ONE TAKE IN PIECES (components/form/dictationPieces.ts; the lead, 30 Nov 2026).
 *
 *   - A long take goes in pieces while it records: piece 0 alone, then each later piece with the take id piece 0's
 *     answer carried, in the order they were said, and the words come back joined.
 *   - A piece is cut at a pause after PIECE_SECONDS, and on time at PIECE_MAX_SECONDS when no pause comes; the next
 *     recorder starts before the last one stops.
 *   - A piece the service failed is sent once more under the same take id; a refusal ends the pieces and is the answer.
 *   - Quiet pieces are pauses; a take with no words at all says the server's own sentence.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PIECE_MAX_SECONDS, PIECE_SECONDS, QUIET_LEVEL, QUIET_MS, startPieces, type PieceDoor } from "./dictationPieces";

let level = 0.3;
class FakeContext {
  state = "running";
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createAnalyser() {
    return {
      fftSize: 1024,
      getFloatTimeDomainData(buf: Float32Array) {
        buf.fill(0);
        buf[3] = level;
      },
    };
  }
  // As Chrome and Edge do: a close answers a promise, and a close on a closed context rejects.
  close() {
    closes++;
    if (this.state === "closed") return Promise.reject(new Error("Cannot close a closed AudioContext."));
    this.state = "closed";
    return Promise.resolve();
  }
}
let closes = 0;

const recorders: FakeRecorder[] = [];
let log: string[] = [];
class FakeRecorder {
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  n: number;
  constructor() {
    this.n = recorders.length;
    recorders.push(this);
  }
  start() {
    this.state = "recording";
    log.push(`start ${this.n}`);
  }
  stop() {
    this.state = "inactive";
    log.push(`stop ${this.n}`);
    this.ondataavailable?.({ data: new Blob([`piece-${this.n}`], { type: "audio/webm" }) });
    // A browser says it stopped a moment later.
    setTimeout(() => this.onstop?.(), 5);
  }
  static isTypeSupported() {
    return true;
  }
}

type Sent = { piece: string; take: string | null; seconds: string; kind: string; link: string | null; auth: string | null };
let sent: Sent[] = [];
let answer: (s: Sent, nth: number) => { status: number; body: any };

const door: PieceDoor = { path: "/api/open-proposals/voice-transcribe", link: "the-link", kind: "take", lang: "en" };

beforeEach(() => {
  vi.useFakeTimers();
  level = 0.3;
  closes = 0;
  recorders.length = 0;
  log = [];
  sent = [];
  answer = (s) => ({ status: 200, body: { text: `words ${s.piece}.`, take: "t1" } });
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("fetch", async (_url: string, init: { body: FormData; headers: Record<string, string> }) => {
    const fd = init.body;
    const s: Sent = { piece: String(fd.get("piece")), take: fd.get("take") as string | null, seconds: String(fd.get("seconds")), kind: String(fd.get("kind")), link: fd.get("link") as string | null, auth: init.headers.Authorization ?? null };
    sent.push(s);
    const { status, body } = answer(s, sent.length);
    return { ok: status < 400, status, json: async () => body };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets the queued sends and answers run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(10);
};

describe("startPieces", () => {
  it("sends a long take in pieces while it records, piece 0 alone and every later piece under its take id, and joins the words", async () => {
    const p = startPieces({} as MediaStream, door)!;
    // Talking the whole time: no pause, so each piece is cut on time.
    await vi.advanceTimersByTimeAsync(PIECE_MAX_SECONDS * 1000 + 50);
    await flush();
    expect(sent.map((s) => [s.piece, s.take])).toEqual([["0", null]]);
    await vi.advanceTimersByTimeAsync(PIECE_MAX_SECONDS * 1000);
    await flush();
    expect(sent.map((s) => [s.piece, s.take])).toEqual([["0", null], ["1", "t1"]]);
    // The next recorder starts before the last one stops.
    expect(log.slice(0, 3)).toEqual(["start 0", "start 1", "stop 0"]);
    const got = await (async () => {
      const r = p.finish();
      await flush();
      return r;
    })();
    expect(got).toEqual({ text: "words 0. words 1. words 2." });
    expect(sent.map((s) => [s.piece, s.take, s.kind, s.link])).toEqual([["0", null, "take", "the-link"], ["1", "t1", "take", "the-link"], ["2", "t1", "take", "the-link"]]);
    expect(sent.every((s) => s.auth === null)).toBe(true);
  });

  it("cuts at a pause after PIECE_SECONDS rather than waiting for the longest piece", async () => {
    const p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync((PIECE_SECONDS + 2) * 1000);
    expect(recorders).toHaveLength(1);
    level = QUIET_LEVEL / 4;
    await vi.advanceTimersByTimeAsync(QUIET_MS + 200);
    expect(recorders).toHaveLength(2);
    p.cancel();
  });

  it("CONTROL: a short take is one piece, sent at the stop", async () => {
    const p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([]);
    const r = p.finish();
    await flush();
    expect(await r).toEqual({ text: "words 0." });
    expect(sent).toHaveLength(1);
    expect(sent[0].seconds).toBe("10");
  });

  it("sends a piece the service failed once more under the take id it kept", async () => {
    answer = (s, nth) => (nth === 2 ? { status: 503, body: { error: "unavailable", take: "t1" } } : { status: 200, body: { text: `words ${s.piece}.`, take: "t1" } });
    const p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(PIECE_MAX_SECONDS * 1000 + 50);
    const r = p.finish();
    await flush();
    expect(await r).toEqual({ text: "words 0. words 1." });
    expect(sent.map((s) => [s.piece, s.take])).toEqual([["0", null], ["1", "t1"], ["1", "t1"]]);
  });

  it("a refusal ends the pieces and is the answer; nothing after it is sent", async () => {
    answer = (s) => (s.piece === "0" ? { status: 429, body: { error: "too many" } } : { status: 200, body: { text: "never", take: "t1" } });
    const p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(PIECE_MAX_SECONDS * 1000 + 50);
    await flush();
    const r = p.finish();
    await flush();
    expect(await r).toEqual({ error: "too many", refused: true });
    expect(sent).toHaveLength(1);
  });

  it("quiet pieces are pauses; with no words anywhere, the server's own sentence comes back", async () => {
    answer = (s) => (s.piece === "1" ? { status: 200, body: { text: "Only this.", take: "t1" } } : { status: 200, body: { text: "", note: "no sound", take: "t1" } });
    let p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(PIECE_MAX_SECONDS * 1000 + 50);
    let r = p.finish();
    await flush();
    expect(await r).toEqual({ text: "Only this." });
    answer = () => ({ status: 200, body: { text: "", note: "no sound", take: "t1" } });
    sent = [];
    p = startPieces({} as MediaStream, door)!;
    r = p.finish();
    await flush();
    expect(await r).toEqual({ error: "no sound" });
  });

  it("the person's door carries the sign-in token; cancel sends nothing and answers null", async () => {
    const p = startPieces({} as MediaStream, { path: "/api/voice/dictate", token: "tok", person: true, kind: "clip", lang: "es" })!;
    const r = p.finish();
    await flush();
    await r;
    expect(sent[0].auth).toBe("Bearer tok");
    sent = [];
    const q = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(5000);
    q.cancel();
    await flush();
    expect(sent).toEqual([]);
    expect(await q.finish()).toBeNull();
  });

  it("a take finished and then cancelled, as the shared recorder does with an empty take, closes its meter once", async () => {
    // useVoiceRecorder: run.finish(), and when the take came back empty, cancel() too. The second close used to reach
    // ctx.close() again, whose rejection nobody handled: "Cannot close a closed AudioContext." (2 Dec 2026).
    const p = startPieces({} as MediaStream, door)!;
    await vi.advanceTimersByTimeAsync(2000);
    const r = p.finish();
    p.cancel();
    await flush();
    await r;
    p.cancel();
    await flush();
    expect(closes).toBe(1);
  });

  it("answers null where the browser cannot record", () => {
    vi.stubGlobal("MediaRecorder", undefined);
    expect(startPieces({} as MediaStream, door)).toBeNull();
  });
});
