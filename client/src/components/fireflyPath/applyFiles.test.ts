// @vitest-environment jsdom
/**
 * THE FILES AND PHOTO BESIDE THE WORDS (applyFiles.ts): they never outlive them, and "Forget my answers on this device"
 * takes the reader's own (unfinished.ts `forgetMine`). The browser's own database is stood in for by the few calls these make.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetFiles, holdsFiles, keepFiles, readFiles } from "./applyFiles";
import { FILES_DB } from "./draftKeyStart";
import { forgetMine } from "./unfinished";

let store: Map<string, any>;
beforeEach(() => {
  store = new Map();
  const answer = (result: unknown) => {
    const r: any = { result };
    queueMicrotask(() => r.onsuccess?.());
    return r;
  };
  const objectStore = () => ({
    getAllKeys: () => answer(Array.from(store.keys())),
    get: (k: string) => answer(store.get(k)),
    put: (v: unknown, k: string) => answer(void store.set(k, v)),
    delete: (k: string) => answer(void store.delete(k)),
  });
  const transaction = () => {
    const tx: any = { objectStore };
    setTimeout(() => tx.oncomplete?.(), 0);
    return tx;
  };
  const named = (name: string) => expect(name).toBe(FILES_DB);
  vi.stubGlobal("indexedDB", { open: (name: string) => (named(name), answer({ transaction, close: () => undefined })), deleteDatabase: (name: string) => (named(name), answer(store.clear())) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const words = (key: string) => window.localStorage.setItem(key, "{}");
const cv = new File(["cv"], "cv.pdf");
const me = new File(["me"], "me.webp");

describe("files kept beside an unsent proposal", () => {
  it("come back with its photo while its words are here", async () => {
    words("gate");
    expect(await keepFiles("gate", [cv], me)).toBe(true);
    expect(await readFiles("gate")).toMatchObject({ files: [cv], photo: me });
  });

  it("are handed over as copies held in memory, whole, and one this browser can no longer read is left out", async () => {
    words("gate");
    const lost = new File(["x"], "lost.pdf");
    vi.spyOn(lost, "arrayBuffer").mockRejectedValue(new DOMException("gone", "NotReadableError"));
    await keepFiles("gate", [cv, lost], me);
    const back = await readFiles("gate");
    expect(back?.files.map((f) => [f.name, f.size, f.lastModified])).toEqual([["cv.pdf", 2, cv.lastModified]]);
    expect(back?.files[0]).not.toBe(cv);
    expect(new TextDecoder().decode(await back?.files[0].arrayBuffer())).toBe("cv");
    expect([back?.photo?.name, back?.photo === me]).toEqual(["me.webp", false]);
  });

  it("this browser says whether any are kept under a name, and nothing when its database does not answer", async () => {
    words("gate");
    await keepFiles("gate", [cv], null);
    expect([await holdsFiles("gate"), await holdsFiles("host")]).toEqual([true, false]);
    vi.stubGlobal("indexedDB", { open: () => { throw new DOMException("lost", "UnknownError"); } });
    expect(await holdsFiles("gate")).toBeNull();
  });

  it("go when the words are gone, whichever proposal is read next, and are never handed over", async () => {
    words("gate");
    words("host");
    await keepFiles("gate", [cv], me);
    await keepFiles("host", [cv], me);
    window.localStorage.removeItem("host");
    expect(await readFiles("host")).toBeNull();
    window.localStorage.removeItem("gate");
    await readFiles("another");
    expect(store.size).toBe(0);
  });

  it("forgetting one leaves the others whose words are here, and takes the ones left behind", async () => {
    for (const k of ["gate", "host", "well"]) {
      words(k);
      await keepFiles(k, [cv], null);
    }
    window.localStorage.removeItem("well");
    await forgetFiles(["gate"]);
    expect(Array.from(store.keys())).toEqual(["host"]);
  });

  describe("\"Forget my answers on this device\"", () => {
    const ANA = "ana@example.test", BEN = "ben@example.test", by = (who: string) => `by:${encodeURIComponent(who)}:`;
    /** Everything kept here, with the address on it. */
    const kept: Record<string, string> = {
      [`apply-draft:v1:${by(ANA)}public:gate`]: ANA,
      [`apply-draft:v1:${by(BEN)}public:gate`]: BEN,
      "apply-draft:v1:by:@:public:host": "",
      "apply-draft:v1:public:well": BEN,
      "apply-carried-draft:v1:public": ANA,
      [`apply-carried-draft:v1:${by(BEN)}public`]: BEN,
      [`propose-quest-draft:${by(ANA)}`]: "",
      "propose-quest-draft": BEN,
      "another-page": BEN,
    };
    const forgets = async (reader: string) => {
      window.localStorage.clear();
      for (const [k, email] of Object.entries(kept)) window.localStorage.setItem(k, JSON.stringify({ email }));
      for (const k of Object.keys(kept).filter((x) => x.startsWith("apply-draft"))) await keepFiles(k, [cv], null);
      const keys = forgetMine(reader, "propose-quest-draft");
      await forgetFiles(keys);
      return Object.keys(kept).filter((k) => window.localStorage.getItem(k) === null).sort();
    };

    it("takes the reader's words and files, and what bears no name and no address; another person's stay", async () => {
      expect(await forgets(BEN)).toEqual([`apply-draft:v1:${by(BEN)}public:gate`, "apply-draft:v1:by:@:public:host", "apply-draft:v1:public:well", `apply-carried-draft:v1:${by(BEN)}public`, "propose-quest-draft"].sort());
      expect(Array.from(store.keys())).toEqual([`apply-draft:v1:${by(ANA)}public:gate`]);
    });

    it("signed out, takes what nobody we knew wrote, and leaves what bears the address of somebody known here", async () => {
      expect(await forgets("")).toEqual(["apply-draft:v1:by:@:public:host"]);
      expect(store.size).toBe(3);
    });
  });

  it("go after thirty days", async () => {
    words("gate");
    await keepFiles("gate", [cv], null, Date.now() - 31 * 86_400_000);
    expect(await readFiles("gate")).toBeNull();
    expect(store.size).toBe(0);
  });
});
