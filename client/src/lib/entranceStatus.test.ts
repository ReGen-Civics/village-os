// @vitest-environment jsdom
/**
 * The entrance's status is asked once, and the page's own script may have asked it already (client/index.html,
 * shared/entrance.ts "THE ENTRANCE STARTS WITH THE PAGE"). That script and the route preload cannot import the
 * client, so the names they use are held here to the ones the client uses.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRANCE_EARLY_READ, ENTRANCE_HELD_REL, ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE, ENTRANCE_POSTER_REL, type EntranceStatus, GATE_HINT_COOKIE, SIGN_IN_STORE_KEY } from "@shared/entrance";
import { TOKEN_KEY } from "@/lib/gameApi";
import { endVisitHere, entranceAhead, entranceLikely, forgetEntranceStatusRead, readEntranceStatus } from "./entranceStatus";

const win = globalThis as unknown as Record<string, unknown>;
const status = { required: true, entered: false } as unknown as EntranceStatus;
const answering = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

afterEach(() => {
  forgetEntranceStatusRead();
  win[ENTRANCE_EARLY_READ] = undefined;
  document.documentElement.removeAttribute(ENTRANCE_HINT_ATTR);
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the names the shell's script uses", () => {
  const shell = fs.readFileSync(path.resolve(__dirname, "../../index.html"), "utf8");

  it("reads the sign-in from the key the client stores it under", () => {
    expect(SIGN_IN_STORE_KEY).toBe(TOKEN_KEY);
    expect(shell).toContain(`localStorage.getItem("${SIGN_IN_STORE_KEY}")`);
  });

  it("does not carry the name of the entrance's own section, which our tools find the entrance by", () => {
    // scripts/browser-smoke.mjs and scripts/applicant-journey.mjs: "[data-entrance] form" means the entrance is drawn.
    document.documentElement.setAttribute(ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE);
    document.body.innerHTML = "<main><form></form></main>";
    expect(document.querySelector("[data-entrance] form")).toBeNull();
    document.body.innerHTML = "";
  });

  it("reads the word the server writes, and leaves the read where the client takes it", () => {
    expect(shell).toContain(`getAttribute("${ENTRANCE_HINT_ATTR}") !== "${ENTRANCE_HINT_OUTSIDE}"`);
    expect(shell).toContain(`window.${ENTRANCE_EARLY_READ} = fetch("/api/entrance"`);
  });

  /** The shell's own script, found as an element, and run in a sandbox that holds only what it reads. */
  const script = Array.from(new DOMParser().parseFromString(shell, "text/html").querySelectorAll("script:not([src])"), (el) => el.textContent ?? "").find((s) => s.includes(ENTRANCE_EARLY_READ))!;

  /** On a page the server marked, with both pictures' links asleep in its head: what each link's `rel` is afterwards. */
  function run(hint: string | null): Record<string, string> {
    if (hint) document.documentElement.setAttribute(ENTRANCE_HINT_ATTR, hint);
    document.head.innerHTML = `<link rel="${ENTRANCE_POSTER_REL}" as="image" href="/still.webp"><link rel="${ENTRANCE_HELD_REL}" as="image" href="/hero.webp">`;
    vm.runInNewContext(script, { document, localStorage, fetch: globalThis.fetch, window: win });
    const rels = Object.fromEntries([...document.querySelectorAll("link")].map((l) => [l.getAttribute("href"), l.getAttribute("rel")])) as Record<string, string>;
    document.head.innerHTML = "";
    return rels;
  }

  it("wakes the still image for a visitor outside, and asks for the status", () => {
    const fetch = answering({});
    vi.stubGlobal("fetch", fetch);
    expect(run(ENTRANCE_HINT_OUTSIDE)).toEqual({ "/still.webp": "preload", "/hero.webp": ENTRANCE_HELD_REL });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(win[ENTRANCE_EARLY_READ]).toBeInstanceOf(Promise);
  });

  it("wakes the page's own picture for a signed-in member, who is shown the page, and asks nothing", () => {
    const fetch = answering({});
    vi.stubGlobal("fetch", fetch);
    localStorage.setItem(SIGN_IN_STORE_KEY, "a-token");
    expect(run(ENTRANCE_HINT_OUTSIDE)).toEqual({ "/still.webp": ENTRANCE_POSTER_REL, "/hero.webp": "preload" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("wakes nothing on a page the server did not mark", () => {
    const fetch = answering({});
    vi.stubGlobal("fetch", fetch);
    expect(run(null)).toEqual({ "/still.webp": ENTRANCE_POSTER_REL, "/hero.webp": ENTRANCE_HELD_REL });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("readEntranceStatus", () => {
  it("takes the read the page already started, and asks the server nothing more", async () => {
    const fetch = answering({});
    vi.stubGlobal("fetch", fetch);
    win[ENTRANCE_EARLY_READ] = Promise.resolve(status);
    expect(await readEntranceStatus()).toBe(status);
    expect(await readEntranceStatus()).toBe(status);
    expect(fetch).not.toHaveBeenCalled();
    // Taken once: a later page of this visit must not find a stale answer there.
    expect(win[ENTRANCE_EARLY_READ]).toBeUndefined();
  });

  it("asks the ordinary way when the page started none", async () => {
    const fetch = answering(status);
    vi.stubGlobal("fetch", fetch);
    expect(await readEntranceStatus()).toEqual(status);
    expect(await readEntranceStatus()).toEqual(status);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks once more when the early read came back empty or failed", async () => {
    for (const early of [Promise.resolve(null), Promise.reject(new Error("offline"))]) {
      forgetEntranceStatusRead();
      const fetch = answering(status);
      vi.stubGlobal("fetch", fetch);
      win[ENTRANCE_EARLY_READ] = early;
      expect(await readEntranceStatus()).toEqual(status);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("ends the old visit first, and does not believe a read the page started before that", async () => {
    document.cookie = `${GATE_HINT_COOKIE}=1`;
    endVisitHere();
    const fetch = answering(status);
    vi.stubGlobal("fetch", fetch);
    win[ENTRANCE_EARLY_READ] = Promise.resolve({ required: true, entered: true });
    expect(await readEntranceStatus()).toEqual(status);
    expect((fetch.mock.calls as unknown as [string][]).map(([url]) => url)).toEqual(["/api/visitor/me/sign-out", "/api/entrance"]);
    document.cookie = `${GATE_HINT_COOKIE}=; Max-Age=0`;
  });
});

describe("entranceAhead", () => {
  it("is true for a page behind the entrance and false for one in front of it, for a visitor the server says stands outside", () => {
    document.documentElement.setAttribute(ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE);
    expect(entranceAhead("/quests")).toBe(true);
    expect(entranceAhead("/login")).toBe(false);
    document.documentElement.removeAttribute(ENTRANCE_HINT_ATTR);
    expect(entranceAhead("/quests")).toBe(false);
  });
});

describe("entranceLikely", () => {
  it("is true only when the page said so and no sign-in is stored", () => {
    expect(entranceLikely()).toBe(false);
    document.documentElement.setAttribute(ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE);
    expect(entranceLikely()).toBe(true);
    localStorage.setItem(TOKEN_KEY, "a-token");
    expect(entranceLikely()).toBe(false);
  });
});
