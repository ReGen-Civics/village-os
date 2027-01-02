/**
 * A page that outlived a deploy reloads ONCE, and never loops.
 */
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  RELOAD_MARKER,
  RELOAD_WINDOW_MS,
  STOPPED_MS,
  installStaleChunkRecovery,
  LEAVING_MS,
  brokenPageLeft,
  isChunkLoadError,
  pageOutlived,
  reloadOnceForStaleChunk,
  resetStaleChunkStateForTests,
  type MarkerStore,
  type RecoveryEnv,
} from "./staleChunk";

function memoryStore(): MarkerStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

/** A clock that moves on every read, as Date.now() does, so a second read can never stand in for the first. */
function env(store: MarkerStore | null, start = 1_000_000): RecoveryEnv & { reload: Mock<() => void> } {
  let t = start;
  return { store: () => store, reload: vi.fn<() => void>(), now: () => t++ };
}

afterEach(() => resetStaleChunkStateForTests());

describe("isChunkLoadError", () => {
  it("knows each engine's words for a chunk that did not arrive", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/Map-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module: https://x/a.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/Map-abc.css"))).toBe(true);
    expect(isChunkLoadError({ name: "ChunkLoadError", message: "" })).toBe(true);
  });

  it("leaves an ordinary bug to the ordinary error page", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'name')"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe("reloadOnceForStaleChunk", () => {
  it("reloads the first time and writes the marker", () => {
    const store = memoryStore();
    const e = env(store);
    expect(reloadOnceForStaleChunk(e)).toBe(true);
    expect(e.reload).toHaveBeenCalledTimes(1);
    expect(store.data.get(RELOAD_MARKER)).toBe("1000000");
  });

  it("does not reload again after the page came back with the marker (no loop)", () => {
    const store = memoryStore();
    store.setItem(RELOAD_MARKER, String(1_000_000 - 5_000));
    const e = env(store);
    expect(reloadOnceForStaleChunk(e)).toBe(false);
    expect(e.reload).not.toHaveBeenCalled();
  });

  it("reloads again for a later deploy, once the window has passed", () => {
    const store = memoryStore();
    store.setItem(RELOAD_MARKER, String(1_000_000 - RELOAD_WINDOW_MS - 1));
    const e = env(store);
    expect(reloadOnceForStaleChunk(e)).toBe(true);
    expect(e.reload).toHaveBeenCalledTimes(1);
  });

  it("asks for one reload per page however many chunks fail", () => {
    const e = env(memoryStore());
    reloadOnceForStaleChunk(e);
    expect(reloadOnceForStaleChunk(e)).toBe(true);
    expect(e.reload).toHaveBeenCalledTimes(1);
  });

  it("never reloads when storage is missing, throws, or keeps nothing", () => {
    const none = env(null);
    expect(reloadOnceForStaleChunk(none)).toBe(false);

    const throwing = env({ getItem: () => { throw new Error("SecurityError"); }, setItem: () => {} });
    expect(reloadOnceForStaleChunk(throwing)).toBe(false);

    const forgetful = env({ getItem: () => null, setItem: () => {} });
    expect(reloadOnceForStaleChunk(forgetful)).toBe(false);

    for (const e of [none, throwing, forgetful]) expect(e.reload).not.toHaveBeenCalled();
  });
});

describe("installStaleChunkRecovery", () => {
  it("reloads on Vite's preload error, once", async () => {
    const target = new EventTarget();
    const e = env(memoryStore());
    installStaleChunkRecovery(target as unknown as Window, e);
    target.dispatchEvent(Object.assign(new Event("vite:preloadError", { cancelable: true }), { payload: new TypeError("Failed to fetch dynamically imported module") }));
    target.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    await new Promise((r) => setTimeout(r, 5));
    expect(e.reload).toHaveBeenCalledTimes(1);
  });
});

let late = false;

describe("never over somebody who is leaving: a file that did not arrive is asked about first", () => {
  const SHELL = (js: string) => `<!doctype html><html><head><script type="module" crossorigin src="/assets/${js}"></script></head><body></body></html>`;
  const fails = (e: RecoveryEnv) => {
    const target = new EventTarget();
    installStaleChunkRecovery(target as unknown as Window, e);
    target.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    return new Promise((r) => setTimeout(r, 5));
  };
  afterEach(() => vi.unstubAllGlobals());

  it("stays while the village serves this page's own build, and leaves no marker; reloads once it serves another", async () => {
    const store = memoryStore();
    const same = { ...env(store), outlived: async () => false };
    await fails(same);
    expect(same.reload).not.toHaveBeenCalled();
    expect(store.getItem(RELOAD_MARKER)).toBeNull();
    const other = { ...env(store), outlived: async () => true };
    await fails(other);
    expect(other.reload).toHaveBeenCalledTimes(1);
  });

  it("a page whose own part is missing reloads at once for another build, and for the same one only after a moment", async () => {
    vi.useFakeTimers();
    try {
      for (const [old, waits] of [[true, 0], [false, LEAVING_MS]] as const) {
        resetStaleChunkStateForTests();
        const e = { ...env(memoryStore()), outlived: async () => old };
        // The boundary is told a reload is coming, so it stays quiet.
        expect(reloadOnceForStaleChunk(e)).toBe(true);
        if (waits) await vi.advanceTimersByTimeAsync(waits - 1);
        expect(e.reload, String(old)).toHaveBeenCalledTimes(0);
        await vi.advanceTimersByTimeAsync(1);
        expect(e.reload, String(old)).toHaveBeenCalledTimes(1);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up, and says so to every broken page, when somebody types or the connection is gone by then; later failures are not left waiting", async () => {
    vi.useFakeTimers();
    try {
      for (const now of [{ typing: () => late }, { online: () => !late }]) {
        resetStaleChunkStateForTests();
        late = false;
        const e = { ...env(memoryStore()), outlived: () => new Promise<boolean>(() => {}), ...now };
        const [first, second] = [vi.fn(), vi.fn()];
        expect([reloadOnceForStaleChunk(e, first), reloadOnceForStaleChunk(e, second)]).toEqual([true, true]);
        late = true;
        await vi.advanceTimersByTimeAsync(LEAVING_MS);
        expect(e.reload).not.toHaveBeenCalled();
        expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
        late = false;
        // The marker stands, so the next one shows its card at once; never a quiet page that waits for nothing.
        expect(reloadOnceForStaleChunk(e)).toBe(false);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("a reload that was stopped leaves no empty page: the card comes, and a later failure is heard", async () => {
    vi.useFakeTimers();
    try {
      const e = { ...env(memoryStore()), outlived: async () => true };
      const gone = vi.fn();
      reloadOnceForStaleChunk(e, gone);
      await vi.advanceTimersByTimeAsync(0);
      expect(e.reload).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(STOPPED_MS);
      expect(gone).toHaveBeenCalledTimes(1);
      expect(reloadOnceForStaleChunk(e)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reload the page a person went back to", async () => {
    vi.useFakeTimers();
    try {
      const e = { ...env(memoryStore()), outlived: async () => false };
      const gone = vi.fn();
      reloadOnceForStaleChunk(e, gone);
      brokenPageLeft(gone);
      await vi.advanceTimersByTimeAsync(LEAVING_MS);
      expect([e.reload.mock.calls.length, gone.mock.calls.length]).toEqual([0, 0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads which build the village serves from its own page, and takes no answer, or another page, for the same build", async () => {
    vi.stubGlobal("document", { querySelector: () => ({ getAttribute: () => "/assets/index-AAAA.js" }) });
    const served = async (answer: () => Promise<Response>) => {
      const ask = vi.fn(answer);
      vi.stubGlobal("fetch", ask);
      const old = await pageOutlived();
      expect(ask).toHaveBeenCalledWith("/", { cache: "no-store" });
      return old;
    };
    expect(await served(async () => new Response(SHELL("index-AAAA.js")))).toBe(false);
    expect(await served(async () => new Response(SHELL("index-BBBB.js")))).toBe(true);
    expect(await served(async () => new Response("the village is starting", { status: 503 }))).toBe(false);
    expect(await served(async () => new Response("<h1>Sign in to this network</h1>"))).toBe(false);
    expect(await served(async () => { throw new TypeError("Load failed"); })).toBe(false);
  });
});

describe("offline is not an old build (performance QA sweep, resilience P2-4)", () => {
  it("never reloads while the browser says it is offline, and leaves no marker", () => {
    const store = memoryStore();
    const e = { ...env(store), online: () => false };
    expect(reloadOnceForStaleChunk(e)).toBe(false);
    expect(e.reload).not.toHaveBeenCalled();
    expect(store.getItem(RELOAD_MARKER)).toBeNull();
  });

  it("reloads once the connection is back (control)", () => {
    const e = { ...env(memoryStore()), online: () => true };
    expect(reloadOnceForStaleChunk(e)).toBe(true);
    expect(e.reload).toHaveBeenCalledTimes(1);
  });
});

describe("never under somebody who is typing", () => {
  it("leaves the page alone while a field holds words, with no marker, and reloads once nobody types", () => {
    const store = memoryStore();
    let typing = true;
    const e = { ...env(store), typing: () => typing };
    expect(reloadOnceForStaleChunk(e)).toBe(false);
    expect(e.reload).not.toHaveBeenCalled();
    expect(store.getItem(RELOAD_MARKER)).toBeNull();
    typing = false;
    expect(reloadOnceForStaleChunk(e)).toBe(true);
    expect(e.reload).toHaveBeenCalledTimes(1);
  });
});
