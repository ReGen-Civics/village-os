// @vitest-environment jsdom
/**
 * THE VOICE CARD'S TAKE IN PIECES (the lead, 30 Nov 2026; components/form/dictationPieces.ts).
 *
 *   - While the server writes takes down by itself, the recorder sends the take in pieces as it records, and the
 *     finished take carries their answer (voiceWriteDownStore.ts piecesWritten); without that, it sends nothing.
 *   - Turning the switch off mid-take drops the pieces: nothing more is sent.
 *   - The write-down takes the pieces' words without sending the recording again; a refusal stands; pieces the service
 *     could not write down leave the whole recording to send, once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { TRANSCRIBE_WORDS, VOICE_TRANSCRIBE_PATH } from "@shared/voiceTranscribe";
import { useVoiceRecorder, type FinishedTake } from "./useVoiceRecorder";
import { forgetEngineSilent } from "@/components/form/dictation";
import { piecesRecording, piecesWritten, setAutoWriteDown } from "./voiceWriteDownStore";
import { forgetTranscriptionOn, sendForWords } from "./VoiceStepMore";
import type { PieceDoor } from "@/components/form/dictationPieces";

const WEBM = () => new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4])], { type: "audio/webm" });
let recorders: FakeRecorder[] = [];
class FakeRecorder {
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    recorders.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: WEBM() });
    this.onstop?.();
  }
  static isTypeSupported(t: string) {
    return t.startsWith("audio/webm");
  }
}
class FakeTrack extends EventTarget {
  stop() {}
}

let posts: FormData[] = [];
let reply: (form: FormData) => { status: number; body: unknown };
const door: PieceDoor = { path: VOICE_TRANSCRIBE_PATH, link: "join-link", kind: "take", lang: "en" };

beforeEach(() => {
  recorders = [];
  posts = [];
  reply = (f) => ({ status: 200, body: { text: f.get("piece") !== null ? "from the pieces" : "from the whole take", take: "t1" } });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  const track = new FakeTrack();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }) },
  });
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    const form = init?.body as FormData;
    posts.push(form);
    const { status, body } = reply(form);
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  cleanup();
  forgetEngineSilent();
  forgetTranscriptionOn();
  setAutoWriteDown(true);
  vi.unstubAllGlobals();
});

async function take(pieces: PieceDoor | null): Promise<FinishedTake> {
  const takes: FinishedTake[] = [];
  const hook = renderHook(() => useVoiceRecorder((t) => takes.push(t), undefined, { words: false, pieces }));
  await act(async () => hook.result.current.start());
  await act(async () => hook.result.current.stop());
  await act(async () => {});
  expect(takes).toHaveLength(1);
  return takes[0];
}

describe("the recorder", () => {
  it("records the take in pieces beside it while the server writes down, and the take carries their answer", async () => {
    const t = await take(door);
    expect(recorders).toHaveLength(2);
    const written = piecesWritten.get(t.blob);
    expect(written).toBeTruthy();
    expect(await written!.done).toEqual({ text: "from the pieces" });
    expect(posts.map((f) => [f.get("piece"), f.get("kind"), f.get("link")])).toEqual([["0", "take", "join-link"]]);
  });

  it("CONTROL: with no door, one recorder, nothing sent, nothing carried", async () => {
    const t = await take(null);
    expect(recorders).toHaveLength(1);
    expect(piecesWritten.get(t.blob)).toBeUndefined();
    expect(posts).toEqual([]);
  });

  it("the switch turned off mid-take drops the pieces: nothing is sent", async () => {
    const takes: FinishedTake[] = [];
    const hook = renderHook(() => useVoiceRecorder((t) => takes.push(t), undefined, { words: false, pieces: door }));
    await act(async () => hook.result.current.start());
    expect(piecesRecording.size).toBe(1);
    act(() => setAutoWriteDown(false));
    expect(piecesRecording.size).toBe(0);
    await act(async () => hook.result.current.stop());
    await act(async () => {});
    expect(posts).toEqual([]);
    expect(piecesWritten.get(takes[0].blob)).toBeUndefined();
  });
});

describe("the write-down", () => {
  it("takes the pieces' words and sends nothing more", async () => {
    const t = await take(door);
    const before = posts.length;
    expect(await sendForWords(t.blob, t.seconds, "join-link")).toEqual({ text: "from the pieces" });
    expect(posts).toHaveLength(before);
  });

  it("a refusal of the pieces stands: the whole recording is not sent", async () => {
    reply = () => ({ status: 429, body: { error: TRANSCRIBE_WORDS.tooMany } });
    const t = await take(door);
    expect(await sendForWords(t.blob, t.seconds, "join-link")).toEqual({ error: TRANSCRIBE_WORDS.tooMany });
    expect(posts).toHaveLength(1);
  });

  it("pieces the service could not write down leave the whole recording to send, once", async () => {
    reply = (f) => (f.get("piece") !== null ? { status: 503, body: { error: TRANSCRIBE_WORDS.unavailable, take: "t1" } } : { status: 200, body: { text: "from the whole take" } });
    const t = await take(door);
    expect(await sendForWords(t.blob, t.seconds, "join-link")).toEqual({ text: "from the whole take" });
    expect(posts.map((f) => f.get("piece"))).toEqual(["0", "0", null]);
  });
});
