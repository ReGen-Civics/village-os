// @vitest-environment jsdom
/**
 * THE AUTOSAVE, WHEN A SAVE GOES WRONG IN THE WORST WAY. It throws at once, it never answers, or it answers after the
 * page is gone. Each time the page can say so, nothing typed is lost, the next save is not kept waiting, and nobody
 * goes round and round: a call that comes while a save is on its way is handed that save's answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { AUTOSAVE, useAutosave, type SaveResult, type Send } from "./useAutosave";

const lands: Send = async () => ({ ok: true });
const never: Send = () => new Promise<SaveResult>(() => {});
/** The groups the nth save sent, in the order they were changed. */
const sent = (send: ReturnType<typeof vi.fn<Send>>, n: number) => Array.from(send.mock.calls[n][0]).sort();

const PAUSE = AUTOSAVE.delayMs;

function draw(first: Send) {
  const send = vi.fn<Send>(first);
  return { send, ...renderHook(() => useAutosave(send)) };
}
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  AUTOSAVE.delayMs = PAUSE;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a save that throws at once", () => {
  it("did not save, and the next one carries the same words", async () => {
    const { send, result } = draw(() => {
      throw new Error("thrown before any answer could come");
    });
    act(() => result.current.touch("season"));
    let landed: boolean | null = null;
    await act(async () => void (landed = await result.current.flush()));
    expect(landed).toBe(false);
    expect(result.current.status).toBe("failed");

    send.mockImplementation(lands);
    await act(async () => void (landed = await result.current.flush()));
    expect(landed).toBe(true);
    expect(result.current.status).toBe("saved");
    expect(sent(send, 1)).toEqual(["season"]);
  });
});

describe("a save that never answers", () => {
  it("is given up on after a while, for everybody who was waiting on it", async () => {
    const { send, result } = draw(never);
    act(() => result.current.touch("roles"));
    const heard: boolean[] = [];
    act(() => {
      // Next, pressed three times by somebody nothing happens for.
      for (let press = 0; press < 3; press += 1) void result.current.flush().then((ok) => heard.push(ok));
    });
    await pass(AUTOSAVE.giveUpMs - 1);
    expect(result.current.status).toBe("saving");
    expect(heard).toEqual([]);
    await pass(1);
    expect(result.current.status).toBe("failed");
    expect(heard).toEqual([false, false, false]);
    // One save, however often it was asked for, and its request is called off.
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1].aborted).toBe(true);
  });

  it("locks out no later save: the next change goes, with what never landed", async () => {
    const { send, result } = draw(never);
    act(() => result.current.touch("roles"));
    await pass(PAUSE + AUTOSAVE.giveUpMs);
    expect(result.current.status).toBe("failed");
    send.mockImplementation(lands);
    act(() => result.current.touch("season"));
    await pass(PAUSE);
    expect(result.current.status).toBe("saved");
    expect(sent(send, 1)).toEqual(["roles", "season"]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("a save that answers after the page is gone", () => {
  it("still sends what was typed meanwhile, once, and says nothing to nobody", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const answers: Array<(r: SaveResult) => void> = [];
    const { send, result, unmount } = draw(() => new Promise<SaveResult>((answer) => answers.push(answer)));
    act(() => result.current.touch("roles"));
    await pass(PAUSE);
    expect(sent(send, 0)).toEqual(["roles"]);
    act(() => result.current.touch("season"));
    unmount();

    answers[0]({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(sent(send, 1)).toEqual(["season"]);
    answers[1]({ ok: true });
    await vi.advanceTimersByTimeAsync(AUTOSAVE.giveUpMs * 2);
    expect(send).toHaveBeenCalledTimes(2);
    expect(said).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("leaving with words that did not save", () => {
  it("tries once more on the way out, and asks before the tab closes", async () => {
    const { send, result, unmount } = draw(async () => ({ ok: false, error: "The save did not land." }));
    const closing = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(closing()).toBe(false);
    act(() => result.current.touch("season"));
    await pass(PAUSE);
    expect(result.current.status).toBe("failed");
    expect(closing()).toBe(true);
    send.mockImplementation(lands);
    unmount();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(sent(send, 1)).toEqual(["season"]);
    // Everything has landed, and the page that asked is gone.
    expect(closing()).toBe(false);
  });
});

describe("saves and the people who ask for them", () => {
  it("sends what changed while a save was on its way right after it, in one more save", async () => {
    const answers: Array<(r: SaveResult) => void> = [];
    const { send, result } = draw(() => new Promise<SaveResult>((answer) => answers.push(answer)));
    act(() => result.current.touch("roles"));
    await pass(PAUSE);
    act(() => {
      result.current.touch("season");
      result.current.touch("settings");
      result.current.touch("season");
    });
    let landed: boolean | null = null;
    act(() => void result.current.flush().then((ok) => (landed = ok)));
    await act(async () => answers[0]({ ok: true }));
    // Whoever asked hears nothing until everything typed so far has gone.
    expect(landed).toBeNull();
    expect(result.current.status).toBe("saving");
    expect(sent(send, 1)).toEqual(["season", "settings"]);
    await act(async () => answers[1]({ ok: true }));
    expect(landed).toBe(true);
    expect(result.current.status).toBe("saved");
    await pass(PAUSE);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("has nothing to send when nothing changed, and still sends the change that comes after", async () => {
    const { send, result } = draw(lands);
    let landed: boolean | null = null;
    await act(async () => void (landed = await result.current.flush()));
    expect(landed).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
    act(() => result.current.touch("settings"));
    await act(async () => void (landed = await result.current.flush()));
    expect(landed).toBe(true);
    expect(sent(send, 0)).toEqual(["settings"]);
  });
});
