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
import { DIGITAL_SILENCE, LIVE_START_MS, engineSilent, forgetEngineSilent, startLiveWords, watchForStarvation } from "./dictation";

let level = 0;
let state = "running";
class FakeContext {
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
    };
  }
  close() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  level = 0;
  state = "running";
  vi.stubGlobal("AudioContext", FakeContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  forgetEngineSilent();
});

describe("watchForStarvation", () => {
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

  it("says the microphone itself gives nothing when the silence goes on as long again", () => {
    const starved = vi.fn();
    const dead = vi.fn();
    watchForStarvation({} as MediaStream, 2000, starved, dead);
    vi.advanceTimersByTime(2250);
    expect(starved).toHaveBeenCalledTimes(1);
    expect(dead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(dead).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(dead).toHaveBeenCalledTimes(1);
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
