import { compileMessage } from "@lingui/message-utils/compileMessage";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activateLocale, copyGet, copyReady, drainInlineCopy, i18n, loadCopy, PARTS_PER_TASK } from "./i18n";

/**
 * The runtime side of moving long English out of the lazy chunks: the preload
 * helper fetches a chunk's part before the import, the chunk reads it
 * synchronously, the part's English is registered, and English stays the
 * fallback under every language, because Lingui 6 has no fallback chain and a
 * message missing from the active catalog would otherwise render as its id.
 */

const part = (messages: Record<string, string>) => {
  const out: Record<string, unknown> = {};
  for (const [id, text] of Object.entries(messages)) out[id] = [compileMessage(text)].flat();
  return { messages: out };
};

afterEach(() => activateLocale("en", {}));

describe("copyReady and copyGet", () => {
  it("fetches every part an import needs, then each chunk reads its texts synchronously", async () => {
    const fetchPart = vi.fn(async (name: string) => ({ messages: {}, texts: [`texts of ${name}`] }));
    await copyReady(["partJJJJJJJJ", "partKKKKKKKK"], fetchPart);
    expect(fetchPart).toHaveBeenCalledTimes(2);
    expect(copyGet("partJJJJJJJJ")).toEqual(["texts of partJJJJJJJJ"]);
    expect(copyGet("partKKKKKKKK")).toEqual(["texts of partKKKKKKKK"]);
  });

  it("asks for a long list in eights, a task apart, and for a short one all at once", async () => {
    const asked: string[] = [];
    const fetchPart = async (name: string) => {
      asked.push(name);
      return { messages: {}, texts: [name] };
    };
    const pauses: Array<() => void> = [];
    const pause = () => new Promise<void>((r) => pauses.push(r));
    const turn = () => new Promise<void>((r) => setTimeout(r, 0));

    const short = Array.from({ length: PARTS_PER_TASK }, (_, i) => `partShort${String(i).padStart(3, "0")}`);
    await copyReady(short, fetchPart, pause);
    expect(asked).toEqual(short);
    expect(pauses).toHaveLength(0);

    // Parts already here cost nothing, so they do not count toward a task's eight.
    const long = [...short, ...Array.from({ length: PARTS_PER_TASK * 2 + 3 }, (_, i) => `partLong${String(i).padStart(4, "0")}`)];
    asked.length = 0;
    let done = false;
    const all = copyReady(long, fetchPart, pause).then(() => {
      done = true;
    });
    expect(asked).toHaveLength(PARTS_PER_TASK);
    for (const more of [PARTS_PER_TASK * 2, PARTS_PER_TASK * 2 + 3]) {
      await turn();
      expect(done).toBe(false);
      pauses.shift()!();
      await turn();
      expect(asked).toHaveLength(more);
    }
    await all;
    expect(pauses).toHaveLength(0);
    expect(asked).toEqual(long.slice(short.length));
    for (const name of long) expect(copyGet(name)).toEqual([name]);
  });

  it("fails the import when a part in a later group cannot be fetched", async () => {
    const names = Array.from({ length: PARTS_PER_TASK + 2 }, (_, i) => `partFail${String(i).padStart(4, "0")}`);
    const fetchPart = async (name: string) => {
      if (name === names[PARTS_PER_TASK + 1]) throw new Error(`copy part ${name}: 404`);
      return { messages: {}, texts: [name] };
    };
    await expect(copyReady(names, fetchPart, () => Promise.resolve())).rejects.toThrow("404");
  });

  it("throws a named error for a part nobody fetched, so the import fails loudly", () => {
    expect(() => copyGet("partNEVERSEEN")).toThrow("copy part partNEVERSEEN was not loaded before its chunk ran");
  });

  it("is what the built chunks and the preload helper call, on globalThis", () => {
    const g = globalThis as unknown as { __villageCopyGet: unknown; __villageCopyReady: unknown };
    expect(g.__villageCopyGet).toBe(copyGet);
    expect(typeof g.__villageCopyReady).toBe("function");
  });
});

describe("activateLocale and the page", () => {
  /** How often the page was told to draw every message again while `run` ran. */
  function told(run: () => void): number {
    let n = 0;
    const stop = i18n.on("change", () => {
      n += 1;
    });
    run();
    stop();
    return n;
  }

  it("tells nobody when the language, its words and its formats are what they already were", () => {
    activateLocale("en", {});
    expect(told(() => activateLocale("en", {}))).toBe(0);
    expect(told(() => activateLocale("en", {}, "en"))).toBe(0);
    const spanish = part({ cpyS01: "Hola" }).messages;
    activateLocale("es", spanish, "es-CR");
    expect(told(() => activateLocale("es", spanish, "es-CR"))).toBe(0);
  });

  it("control: tells the page for a new language, new words or new formats", () => {
    activateLocale("en", {});
    const spanish = part({ cpyS02: "Hola" }).messages;
    expect(told(() => activateLocale("es", spanish))).toBeGreaterThan(0);
    expect(told(() => activateLocale("es", part({ cpyS02: "Buenas" }).messages))).toBeGreaterThan(0);
    expect(i18n._({ id: "cpyS02" })).toBe("Buenas");
    activateLocale("en", {});
    expect(told(() => activateLocale("en", {}, "en-GB"))).toBeGreaterThan(0);
  });
});

describe("loadCopy and the page", () => {
  /** How often the page was told to draw every message again while `run` ran. */
  async function toldWhile(run: () => Promise<unknown>): Promise<number> {
    let told = 0;
    const stop = i18n.on("change", () => {
      told += 1;
    });
    await run();
    stop();
    return told;
  }

  it("does not draw the page again for a part whose words nothing has asked for yet", async () => {
    const told = await toldWhile(() => loadCopy("partQQQQQQQQ", async () => part({ cpyQ01: "Words for a chunk that has not run." })));
    expect(told).toBe(0);
    expect(i18n._({ id: "cpyQ01" })).toBe("Words for a chunk that has not run.");
  });

  it("draws the page again when an arriving word is one it already asked for and found nothing under", async () => {
    expect(i18n._({ id: "cpyR01" })).toBe("cpyR01");
    const told = await toldWhile(() => loadCopy("partRRRRRRRR", async () => part({ cpyR01: "Asked for before its part arrived.", cpyR02: "And one nobody asked for." })));
    expect(told).toBe(1);
    expect(i18n._({ id: "cpyR01" })).toBe("Asked for before its part arrived.");
    // Told once: the same word arriving again is already there.
    expect(await toldWhile(() => loadCopy("partSSSSSSSS", async () => part({ cpyR01: "Asked for before its part arrived." })))).toBe(0);
  });
});

describe("loadCopy", () => {
  it("registers a part's English, so the id renders as its words", async () => {
    const fetchPart = vi.fn(async () => part({ cpyA01: "A long paragraph the page used to carry inline." }));
    await loadCopy("partAAAAAAAA", fetchPart);
    expect(i18n._({ id: "cpyA01" })).toBe("A long paragraph the page used to carry inline.");
    expect(fetchPart).toHaveBeenCalledWith("partAAAAAAAA");
  });

  it("resolves to the part's plain texts, which the chunk reads its long literals from", async () => {
    const body = { ...part({ cpyG01: "A message beside the plain texts of the same chunk." }), texts: ["First long literal of the chunk.", "Second one."] };
    expect(await loadCopy("partGGGGGGGG", async () => body)).toEqual(body.texts);
    expect(await loadCopy("partHHHHHHHH", async () => part({ cpyH01: "A part written before plain texts moved too." }))).toEqual([]);
  });

  it("fetches each part once, however many chunks await it", async () => {
    const fetchPart = vi.fn(async () => part({ cpyB01: "Shared words for two chunks, loaded only once." }));
    await Promise.all([loadCopy("partBBBBBBBB", fetchPart), loadCopy("partBBBBBBBB", fetchPart)]);
    expect(fetchPart).toHaveBeenCalledTimes(1);
  });

  it("retries once, then fails the import rather than showing an id", async () => {
    const fetchPart = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(loadCopy("partCCCCCCCC", fetchPart)).rejects.toThrow("offline");
    expect(fetchPart).toHaveBeenCalledTimes(2);
    // A later visit may try again: a failure is not remembered.
    const ok = vi.fn(async () => part({ cpyC01: "Back online, and the words arrive this time." }));
    await loadCopy("partCCCCCCCC", ok);
    expect(i18n._({ id: "cpyC01" })).toBe("Back online, and the words arrive this time.");
  });
});

describe("English under every language", () => {
  it("shows the English when the active catalog lacks a long message", async () => {
    activateLocale("es", part({ cpyD01: "Traducido" }).messages);
    await loadCopy("partDDDDDDDD", async () => part({ cpyD01: "Translated already, so Spanish wins here.", cpyD02: "Nobody has translated this long paragraph yet." }));
    expect(i18n._({ id: "cpyD01" })).toBe("Traducido");
    expect(i18n._({ id: "cpyD02" })).toBe("Nobody has translated this long paragraph yet.");
  });

  it("keeps the English underneath after a switch to another language", async () => {
    await loadCopy("partEEEEEEEE", async () => part({ cpyE01: "Loaded in English before the member switched." }));
    activateLocale("es", {});
    expect(i18n._({ id: "cpyE01" })).toBe("Loaded in English before the member switched.");
    activateLocale("es", part({ cpyE01: "Ya traducido" }).messages);
    expect(i18n._({ id: "cpyE01" })).toBe("Ya traducido");
  });
});

describe("drainInlineCopy", () => {
  it("registers what boot chunks pushed before the runtime loaded, and anything pushed after", () => {
    const g = globalThis as unknown as { __villageCopyInline: { push: (m: Record<string, unknown>) => unknown } };
    g.__villageCopyInline = [part({ cpyF01: "Pushed by a boot chunk before the runtime ran." }).messages];
    drainInlineCopy();
    expect(i18n._({ id: "cpyF01" })).toBe("Pushed by a boot chunk before the runtime ran.");
    g.__villageCopyInline.push(part({ cpyF02: "Pushed by a boot chunk after the runtime ran." }).messages);
    expect(i18n._({ id: "cpyF02" })).toBe("Pushed by a boot chunk after the runtime ran.");
  });
});
