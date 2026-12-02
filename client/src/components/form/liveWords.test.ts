// @vitest-environment jsdom
/**
 * THE TAKE COMES FIRST, AND LIVE WORDS NEVER BLOCK IT (components/form/dictation.ts; the lead, 30 Nov 2026).
 *
 * watchForStarvation: a recording that reads as digital silence while live words run trips it once, after its time;
 * a quiet room (noise above DIGITAL_SILENCE) never does; an audio context the browser holds suspended watches nothing.
 * startLiveWords: words arrive settled and still-heard; an engine that ends twice without listening is a silent one,
 * remembered for the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIGITAL_SILENCE, LIVE_START_MS, LOST_MS, NOTHING_YET_MS, engineSilent, forgetEngineSilent, startLiveWords, watchForStarvation } from "./dictation";

let level = 0;
let state = "running";
let resumes = 0;
let pulled = false;
/** A stream with one audio track, as getUserMedia gives it. */
const streamOf = (track: { muted?: boolean; label?: string }) => ({ getAudioTracks: () => [{ muted: false, label: "", ...track }] }) as unknown as MediaStream;
class FakeContext {
  destination = { isDestination: true };
  resume() {
    resumes += 1;
    return Promise.resolve();
  }
  createGain() {
    return { gain: { value: 1 }, connect: (to: any) => void (to?.isDestination && (pulled = true)), disconnect() {} };
  }
  get state() {
    return state;
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createAnalyser() {
    return {
      fftSize: 2048,
      getFloatTimeDomainData(buf: Float32Array) {
        buf.fill(0);
        buf[7] = level;
      },
      connect() {},
    };
  }
  // As Chrome and Edge do: a close answers a promise, and a close on a closed context rejects.
  close() {
    closes += 1;
    if (state === "closed") return Promise.reject(new Error("Cannot close a closed AudioContext."));
    state = "closed";
    return Promise.resolve();
  }
}
let closes = 0;

beforeEach(() => {
  vi.useFakeTimers();
  level = 0;
  state = "running";
  resumes = 0;
  closes = 0;
  pulled = false;
  vi.stubGlobal("AudioContext", FakeContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  forgetEngineSilent();
});

describe("watchForStarvation", () => {
  it("stopping the watch twice closes its context once (Cannot close a closed AudioContext, 2 Dec 2026)", async () => {
    const stop = watchForStarvation({} as MediaStream, 2000, () => {});
    stop();
    stop();
    await vi.advanceTimersByTimeAsync(10);
    expect(closes).toBe(1);
  });

  it("trips once when the recording reads as digital silence for its time", () => {
    const starved = vi.fn();
    const stop = watchForStarvation({} as MediaStream, 2000, starved);
    vi.advanceTimersByTime(1750);
    expect(starved).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(starved).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(starved).toHaveBeenCalledTimes(1);
    stop();
  });

  // WHAT THE SILENCE MEANS (the lead, 1 Dec 2026: "We hear no sound from your microphone" at 0:07 on a working one).
  it("a microphone that never gave a sample says so after NOTHING_YET_MS, naming the device the browser chose", () => {
    const silence = vi.fn();
    watchForStarvation(streamOf({ label: "MacBook Pro Microphone" }), 2000, () => {}, silence);
    vi.advanceTimersByTime(NOTHING_YET_MS - 500);
    expect(silence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(750);
    expect(silence).toHaveBeenCalledWith("nothingYet", "MacBook Pro Microphone");
    vi.advanceTimersByTime(30_000);
    expect(silence).toHaveBeenCalledTimes(1);
  });

  it("a pause after speech is never a dead microphone: the line waits LOST_MS, and says it was heard", () => {
    const silence = vi.fn();
    level = 0.2;
    watchForStarvation(streamOf({ label: "Headset" }), 2000, () => {}, silence);
    vi.advanceTimersByTime(3000);
    // The noise suppressor gives exact zeros while they pause: the old rule called this dead at four seconds.
    level = 0;
    vi.advanceTimersByTime(LOST_MS - 500);
    expect(silence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(750);
    expect(silence).toHaveBeenCalledWith("lost", "Headset");
  });

  it("CONTROL: speech coming back before LOST_MS says nothing", () => {
    const silence = vi.fn();
    level = 0.2;
    watchForStarvation(streamOf({}), 2000, () => {}, silence);
    vi.advanceTimersByTime(1000);
    level = 0;
    vi.advanceTimersByTime(LOST_MS - 2000);
    level = 0.2;
    vi.advanceTimersByTime(30_000);
    expect(silence).not.toHaveBeenCalled();
  });

  it("a muted track is said as muted, read from the track itself, even where the level cannot be read", () => {
    const silence = vi.fn();
    state = "suspended";
    const stream = streamOf({ muted: true, label: "USB Mic" });
    watchForStarvation(stream, 2000, () => {}, silence);
    vi.advanceTimersByTime(2250);
    expect(silence).toHaveBeenCalledWith("muted", "USB Mic");
    vi.stubGlobal("AudioContext", undefined);
    const again = vi.fn();
    watchForStarvation(streamOf({ muted: true }), 2000, () => {}, again);
    vi.advanceTimersByTime(2250);
    expect(again).toHaveBeenCalledWith("muted", null);
  });

  it("asks a suspended context to run once, and counts nothing until it does; pulls the analyser to the output", () => {
    state = "suspended";
    const silence = vi.fn();
    watchForStarvation(streamOf({}), 2000, () => {}, silence);
    vi.advanceTimersByTime(20_000);
    expect(resumes).toBe(1);
    expect(silence).not.toHaveBeenCalled();
    expect(pulled).toBe(true);
  });

  it("never trips on a quiet room: a real microphone's noise is above digital silence", () => {
    level = DIGITAL_SILENCE * 20;
    const starved = vi.fn();
    watchForStarvation({} as MediaStream, 2000, starved);
    vi.advanceTimersByTime(10_000);
    expect(starved).not.toHaveBeenCalled();
  });

  it("watches nothing while the browser holds the audio suspended (it may only stop live words, never wrongly)", () => {
    state = "suspended";
    const starved = vi.fn();
    watchForStarvation({} as MediaStream, 2000, starved);
    vi.advanceTimersByTime(10_000);
    expect(starved).not.toHaveBeenCalled();
  });
});

describe("startLiveWords", () => {
  let engines: any[] = [];
  class Engine {
    onstart: any = null;
    onresult: any = null;
    onend: any = null;
    onerror: any = null;
    constructor() {
      engines.push(this);
    }
    start() {}
    stop() {}
    abort() {}
  }
  beforeEach(() => {
    engines = [];
    vi.stubGlobal("webkitSpeechRecognition", Engine);
  });

  it("gives the settled words and those still being heard", () => {
    const words: string[] = [];
    startLiveWords({ lang: "en", onWords: (s, h) => words.push(`${s}|${h}`), onFail: () => {} });
    engines[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "we plant" }], { isFinal: true }), Object.assign([{ transcript: "the beans" }], { isFinal: false })] });
    expect(words).toEqual(["we plant|the beans"]);
  });

  it("an engine that ends twice without listening is silent, said once, and remembered for the page", () => {
    const fail = vi.fn();
    startLiveWords({ lang: "en", onWords: () => {}, onFail: fail });
    engines[0].onend();
    vi.advanceTimersByTime(200);
    engines[1].onend();
    expect(fail).toHaveBeenCalledWith("silent");
    expect(engineSilent()).toBe(true);
    // The next take does not ask it again.
    const again = vi.fn();
    expect(startLiveWords({ lang: "en", onWords: () => {}, onFail: again })).toBeNull();
    expect(again).toHaveBeenCalledWith("silent");
  });

  it("an engine that never starts listening (no event at all) is silent after LIVE_START_MS", () => {
    const fail = vi.fn();
    startLiveWords({ lang: "en", onWords: () => {}, onFail: fail });
    vi.advanceTimersByTime(LIVE_START_MS - 100);
    expect(fail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fail).toHaveBeenCalledWith("silent");
    expect(engineSilent()).toBe(true);
  });

  it("an engine that starts in time is no failure", () => {
    const fail = vi.fn();
    startLiveWords({ lang: "en", onWords: () => {}, onFail: fail });
    engines[0].onstart();
    vi.advanceTimersByTime(LIVE_START_MS * 3);
    expect(fail).not.toHaveBeenCalled();
  });

  it("with no engine at all (Firefox), says so and asks nothing", () => {
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const fail = vi.fn();
    expect(startLiveWords({ lang: "en", onWords: () => {}, onFail: fail })).toBeNull();
    expect(fail).toHaveBeenCalledWith("none");
  });
});
