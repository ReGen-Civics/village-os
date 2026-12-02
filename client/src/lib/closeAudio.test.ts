/**
 * CLOSE AN AudioContext ONCE (lib/closeAudio.ts; crash fix, 2 Dec 2026).
 *
 * The context here behaves as Chrome's and Edge's do: `close()` answers a promise, `state` reads "closed" only once
 * that promise settles, and a close on a context that is already closed REJECTS with "Cannot close a closed
 * AudioContext." rather than throwing. That rejection, unhandled, is what the crash reporter emailed.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeAudioContext } from "./closeAudio";

class ChromeLikeContext {
  state = "running";
  closes = 0;
  close(): Promise<void> {
    this.closes++;
    if (this.state === "closed") return Promise.reject(new Error("Cannot close a closed AudioContext."));
    return Promise.resolve().then(() => {
      this.state = "closed";
    });
  }
}

let unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);
beforeEach(() => {
  unhandled = [];
  process.on("unhandledRejection", onUnhandled);
});
afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
});
/** Lets settled promises run and Node report any rejection nobody handled. */
const settle = () => new Promise((r) => setTimeout(r, 10));

describe("closeAudioContext", () => {
  it("closes a context once, however many times it is asked, in the same tick or later", async () => {
    const ctx = new ChromeLikeContext();
    closeAudioContext(ctx);
    closeAudioContext(ctx);
    await settle();
    closeAudioContext(ctx);
    await settle();
    expect(ctx.closes).toBe(1);
    expect(ctx.state).toBe("closed");
    expect(unhandled).toEqual([]);
  });

  it("CONTROL: the bare double close this replaces leaves the rejection unhandled", async () => {
    const ctx = new ChromeLikeContext();
    const bare = () => {
      try {
        void ctx.close();
      } catch {
        /* the old code's catch: never reached, the failure is asynchronous */
      }
    };
    bare();
    await settle();
    bare();
    await settle();
    expect(unhandled.map((e) => (e as Error).message)).toEqual(["Cannot close a closed AudioContext."]);
  });

  it("leaves a context that already reads closed alone, and handles a close that rejects", async () => {
    const shut = new ChromeLikeContext();
    shut.state = "closed";
    closeAudioContext(shut);
    expect(shut.closes).toBe(0);
    const refusing = { state: "running", close: () => Promise.reject(new Error("Cannot close a closed AudioContext.")) };
    closeAudioContext(refusing);
    await settle();
    expect(unhandled).toEqual([]);
  });

  it("takes null, an engine without close, and an engine whose close throws", () => {
    expect(() => closeAudioContext(null)).not.toThrow();
    expect(() => closeAudioContext(undefined)).not.toThrow();
    expect(() => closeAudioContext({ state: "running" })).not.toThrow();
    expect(() =>
      closeAudioContext({
        state: "running",
        close: () => {
          throw new Error("InvalidStateError");
        },
      }),
    ).not.toThrow();
  });
});
