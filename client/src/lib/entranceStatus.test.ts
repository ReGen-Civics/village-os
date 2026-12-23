// @vitest-environment jsdom
/**
 * The entrance's status is asked once, and the page's own script may have asked it already (client/index.html,
 * shared/entrance.ts "THE ENTRANCE STARTS WITH THE PAGE"). That script and the route preload cannot import the
 * client, so the names they use are held here to the ones the client uses.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRANCE_EARLY_READ, ENTRANCE_HELD_ATTR, ENTRANCE_HELD_SIZES_ATTR, ENTRANCE_HELD_SRCSET_ATTR, ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE, ENTRANCE_POSTER_ATTR, SIGN_IN_STORE_KEY, type EntranceStatus } from "@shared/entrance";
import { TOKEN_KEY } from "@/lib/gameApi";
import { entranceAhead, entranceLikely, forgetEntranceStatusRead, readEntranceStatus } from "./entranceStatus";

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

  it("reads the attributes the server writes, and leaves the read where the client takes it", () => {
    expect(shell).toContain(`getAttribute("${ENTRANCE_HINT_ATTR}") !== "${ENTRANCE_HINT_OUTSIDE}"`);
    expect(shell).toContain(`getAttribute("${ENTRANCE_POSTER_ATTR}")`);
    for (const held of [ENTRANCE_HELD_ATTR, ENTRANCE_HELD_SRCSET_ATTR, ENTRANCE_HELD_SIZES_ATTR]) expect(shell, held).toContain(`getAttribute("${held}")`);
    expect(shell).toContain(`window.${ENTRANCE_EARLY_READ} = fetch("/api/entrance"`);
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
