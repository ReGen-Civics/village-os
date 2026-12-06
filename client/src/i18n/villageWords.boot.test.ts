// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateLocale, i18n, registerEnglish } from "./i18n";
import { forgetHolder, loadMyWords, refreshDesk } from "./holderWords";
import { forgetCapabilities } from "@/lib/myCapabilities";
import { TOKEN_KEY } from "@/lib/gameApi";
import { clearMyWords, loadVillageWords, setMyWords, setVillageWords } from "./villageWords";

/**
 * BOOT (spec section 8.1): the config says which languages have published changes (`wordsVersion`),
 * and only those are fetched. A village with no changes makes no request at all. The holder's own
 * waiting words come from one read of GET /api/words-desk, asked only of a person who holds the power.
 */

/** The keys the stand-in server says this person holds; null is a visitor with no sign-in. */
const held = { value: null as ReadonlySet<string> | null };

/** A stand-in for the server's answer. A plain object, never a `new Response(new Blob(...))`. */
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as unknown as Response;
const settle = () => new Promise<void>((done) => setTimeout(done, 0));

const signIn = (keys: string[]) => {
  localStorage.setItem(TOKEN_KEY, "tok");
  held.value = new Set(keys);
};

let calls: string[];
let routes: Record<string, () => Promise<Response> | Response>;

beforeEach(() => {
  forgetHolder();
  forgetCapabilities();
  calls = [];
  routes = {};
  held.value = null;
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "/api/me/capabilities") return answer({ capabilities: [...(held.value ?? [])] });
      const route = routes[url];
      if (!route) throw new Error(`no stand-in for ${url}`);
      return route();
    }),
  );
  registerEnglish({ bt1: ["Platform one"], bt2: ["Platform two"] });
  activateLocale("en", {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  loadVillageWords(null);
  for (const locale of ["en", "es"]) {
    setVillageWords(locale, {});
    setMyWords(locale, {});
  }
  activateLocale("en", {});
});

describe("the village's published words", () => {
  it("make no request when the config has no version at all", async () => {
    loadVillageWords(undefined);
    loadVillageWords(null);
    loadVillageWords({});
    loadVillageWords({ en: null, es: null });
    await settle();
    expect(calls).toEqual([]);
  });

  it("make no request after a language is activated either, when no language has a change", async () => {
    loadVillageWords({ en: null, es: null });
    activateLocale("es", { bt1: ["Uno"] });
    await settle();
    expect(calls).toEqual([]);
  });

  it("fetch the version the config named and lay it", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ version: "aaa111", messages: { bt1: ["Village one"] } });
    loadVillageWords({ en: "aaa111", es: null });
    await settle();
    expect(calls).toEqual(["/api/words/en?v=aaa111"]);
    expect(i18n._("bt1")).toBe("Village one");
    expect(i18n._("bt2")).toBe("Platform two");
  });

  it("ask once for one version, however often the config is read", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ version: "aaa111", messages: { bt1: ["Village one"] } });
    loadVillageWords({ en: "aaa111" });
    loadVillageWords({ en: "aaa111" });
    await settle();
    loadVillageWords({ en: "aaa111" });
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("ask again when the version is a new one", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ messages: { bt1: ["First"] } });
    routes["/api/words/en?v=bbb222"] = () => answer({ messages: { bt1: ["Second"] } });
    loadVillageWords({ en: "aaa111" });
    await settle();
    loadVillageWords({ en: "bbb222" });
    await settle();
    expect(calls).toEqual(["/api/words/en?v=aaa111", "/api/words/en?v=bbb222"]);
    expect(i18n._("bt1")).toBe("Second");
  });

  it("are taken off again when a later config says nothing is published", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ messages: { bt1: ["Village one"] } });
    loadVillageWords({ en: "aaa111" });
    await settle();
    expect(i18n._("bt1")).toBe("Village one");
    loadVillageWords({ en: null });
    expect(i18n._("bt1")).toBe("Platform one");
  });

  it("do not fetch another language until it is the active one, then fetch it and lay it", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ messages: { bt2: ["Village two"] } });
    routes["/api/words/es?v=ccc333"] = () => answer({ messages: { bt1: ["Aldea uno"] } });
    loadVillageWords({ en: "aaa111", es: "ccc333" });
    await settle();
    expect(calls).toEqual(["/api/words/en?v=aaa111"]);
    activateLocale("es", { bt1: ["Uno"] });
    await settle();
    expect(calls).toEqual(["/api/words/en?v=aaa111", "/api/words/es?v=ccc333"]);
    expect(i18n._("bt1")).toBe("Aldea uno");
    expect(i18n._("bt2")).toBe("Village two");
  });

  it("fetch the active language and the English under it when the page boots in Spanish", async () => {
    activateLocale("es", {});
    routes["/api/words/en?v=aaa111"] = () => answer({ messages: {} });
    routes["/api/words/es?v=ccc333"] = () => answer({ messages: {} });
    loadVillageWords({ en: "aaa111", es: "ccc333" });
    await settle();
    expect(calls.sort()).toEqual(["/api/words/en?v=aaa111", "/api/words/es?v=ccc333"]);
  });

  it("leave the platform's words when the request fails, and say nothing to the reader", async () => {
    routes["/api/words/en?v=aaa111"] = () => {
      throw new Error("offline");
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    loadVillageWords({ en: "aaa111" });
    await settle();
    expect(i18n._("bt1")).toBe("Platform one");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("leave the platform's words when the server answers with an error or with nonsense", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ error: "no" }, false);
    loadVillageWords({ en: "aaa111" });
    await settle();
    expect(i18n._("bt1")).toBe("Platform one");
    routes["/api/words/en?v=bbb222"] = () => answer(null);
    loadVillageWords({ en: "bbb222" });
    await settle();
    expect(i18n._("bt1")).toBe("Platform one");
    routes["/api/words/en?v=ccc333"] = () => answer({ messages: "words" });
    loadVillageWords({ en: "ccc333" });
    await settle();
    expect(i18n._("bt1")).toBe("Platform one");
  });

  it("try a failed language again the next time it is activated", async () => {
    let up = false;
    routes["/api/words/es?v=ccc333"] = () => (up ? answer({ messages: { bt1: ["Aldea uno"] } }) : answer({}, false));
    loadVillageWords({ es: "ccc333" });
    activateLocale("es", { bt1: ["Uno"] });
    await settle();
    expect(i18n._("bt1")).toBe("Uno");
    up = true;
    activateLocale("en", {});
    activateLocale("es", { bt1: ["Uno"] });
    await settle();
    expect(i18n._("bt1")).toBe("Aldea uno");
  });
});

describe("the holder's waiting words", () => {
  const desk = (mine: unknown) => () => answer({ on: true, mine });

  it("are not asked for when nobody is signed in: no request at all", async () => {
    await loadMyWords();
    expect(calls).toEqual([]);
  });

  it("are not asked for by a person who does not hold the power: the desk is never called", async () => {
    signIn(["quests.review"]);
    await loadMyWords();
    expect(calls).toEqual(["/api/me/capabilities"]);
  });

  it("cost a member who does not hold the power nothing on the next page load in the same tab", async () => {
    signIn(["quests.review"]);
    await loadMyWords();
    // A reload: every module starts fresh, the tab's storage stays.
    vi.resetModules();
    const fresh = await import("./holderWords");
    await fresh.loadMyWords();
    expect(calls).toEqual(["/api/me/capabilities"]);
    expect(fresh.getHolder().may).toBe("no");
    // Another sign-in in the same tab is asked again.
    localStorage.setItem(TOKEN_KEY, "another-token");
    await fresh.loadMyWords();
    expect(calls).toEqual(["/api/me/capabilities", "/api/me/capabilities"]);
  });

  it("are asked afresh for a holder on every page load", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: {} });
    await loadMyWords();
    vi.resetModules();
    const fresh = await import("./holderWords");
    await fresh.loadMyWords();
    expect(calls.filter((c) => c === "/api/words-desk")).toHaveLength(2);
  });

  it("are not asked for when the server will not say what the person holds", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] } });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => answer({}, false));
    await loadMyWords();
    expect(calls).not.toContain("/api/words-desk");
  });

  it("are read once from the words desk for a holder, and laid", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] }, es: {} });
    await loadMyWords();
    expect(calls).toEqual(["/api/me/capabilities", "/api/words-desk"]);
    expect(i18n._("bt1")).toBe("Waiting one");
  });

  it("are laid over the village's live ones", async () => {
    signIn(["story.tell"]);
    setVillageWords("en", { bt1: ["Live one"] });
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] } });
    await loadMyWords();
    expect(i18n._("bt1")).toBe("Waiting one");
  });

  it("drop a language the desk no longer lists when they are read again", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] } });
    await loadMyWords();
    routes["/api/words-desk"] = desk({});
    await refreshDesk();
    expect(i18n._("bt1")).toBe("Platform one");
  });

  it("keep what is laid when the desk answers with an error, and say nothing", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] } });
    await loadMyWords();
    routes["/api/words-desk"] = () => answer({ error: "no" }, false);
    await expect(refreshDesk()).resolves.toBeNull();
    expect(i18n._("bt1")).toBe("Waiting one");
  });

  it("go when the person signs out", async () => {
    signIn(["story.tell"]);
    routes["/api/words-desk"] = desk({ en: { bt1: ["Waiting one"] } });
    await loadMyWords();
    clearMyWords();
    expect(i18n._("bt1")).toBe("Platform one");
  });

  it("never reach a visitor: the public fetch does not ask the desk", async () => {
    routes["/api/words/en?v=aaa111"] = () => answer({ messages: {} });
    loadVillageWords({ en: "aaa111" });
    await settle();
    expect(calls.some((c) => c.includes("words-desk"))).toBe(false);
  });
});
