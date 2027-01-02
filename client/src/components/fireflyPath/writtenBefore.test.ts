// @vitest-environment jsdom
/**
 * WORDS FROM BEFORE WE KNEW THEM (writtenBefore.ts): shown to a reader we know only when they may be theirs, and made their
 * own with everything beside them, or left exactly as they were. And words past their days, which leave the browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ kept: new Map<string, { savedAt: number; files: File[]; photo: File | null }>(), silent: false }));
vi.mock("./applyFiles", () => ({
  readFiles: async (key: string) => (db.silent ? null : (db.kept.get(key) ?? null)),
  holdsFiles: async (key: string) => (db.silent ? null : db.kept.has(key)),
  keepFiles: async (key: string, files: File[], photo: File | null) => (db.silent ? false : (files.length || photo ? db.kept.set(key, { savedAt: 1, files, photo }) : db.kept.delete(key), true)),
  forgetFiles: async (keys: string[]) => keys.forEach((k) => db.kept.delete(k)),
}));

import { draftKey, toDraft } from "./applyDraft";
import { letGoOfOld, takeAs, writtenBefore } from "./writtenBefore";

const ANA = "ana@example.test";
const BEN = "ben@example.test";
const put = (key: string, why: string, email = "", at = new Date()) =>
  window.localStorage.setItem(key, JSON.stringify(toDraft({ step: 0, reached: 1, knowUs: [], why, name: "", email, about: { based: "", languages: "", story: "" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null, payAsk: null }, rampUp: false, practical: { timeZone: "", windows: [], earliestStart: "" }, pieceSuggestions: [], attached: [] } as never, at)));
const why = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? "null")?.why ?? null;
const words = (reader: string) => writtenBefore(reader).map((u) => u.draft.why).sort();
const [NOBODYS, OWN] = [draftKey("gate", ""), draftKey("gate", "", ANA)];
const taken = { key: NOBODYS, roleId: "gate", link: "" };

beforeEach(() => {
  db.kept.clear();
  db.silent = false;
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("what a reader we know may ask for", () => {
  it("is what bears no address, or one nobody here is known by; not their own, and nothing that may be another person's", () => {
    put(NOBODYS, "no address yet");
    put(draftKey("host", ""), "another address", "work@example.test");
    put(draftKey("well", ""), "their own address", ANA);
    put(draftKey("barn", "", BEN), "Ben, signed in", BEN);
    put(draftKey("shed", ""), "Ben, before he signed in", BEN);
    put("apply-draft:v1:public:barn", "beside Ben's own");
    expect(words(ANA)).toEqual(["another address", "no address yet"]);
    // Their own words for the same role leave no doubt whose the older one may be.
    put(draftKey("mill", "", ANA), "Ana's own", ANA);
    put("apply-draft:v1:public:mill", "older, under no name");
    expect(words(ANA)).toContain("older, under no name");
  });
});

describe("the one they press", () => {
  const cv = new File(["cv"], "cv.pdf");
  it("becomes theirs, dated now, with its files and photo, in the place of any of their own for the role", async () => {
    put(NOBODYS, "before", "", new Date(Date.now() - 5 * 86_400_000));
    put(OWN, "newer", ANA, new Date(Date.now() - 60_000));
    db.kept.set(NOBODYS, { savedAt: 1, files: [cv], photo: cv });
    db.kept.set(OWN, { savedAt: 1, files: [new File(["x"], "newer.pdf")], photo: null });
    expect(await takeAs(taken, ANA)).toBe(true);
    expect([why(OWN), why(NOBODYS)]).toEqual(["before", null]);
    expect(Date.now() - Date.parse(JSON.parse(window.localStorage.getItem(OWN) as string).savedAt)).toBeLessThan(5_000);
    expect([Array.from(db.kept.keys()), db.kept.get(OWN)?.files.map((f) => f.name), db.kept.get(OWN)?.photo?.name]).toEqual([[OWN], ["cv.pdf"], "cv.pdf"]);
  });

  it("stays as it was, and says so, when this browser will not keep it under their name", async () => {
    put(NOBODYS, "before");
    db.kept.set(NOBODYS, { savedAt: 1, files: [cv], photo: null });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(await takeAs(taken, ANA)).toBe(false);
    expect([why(NOBODYS), Array.from(db.kept.keys())]).toEqual(["before", [NOBODYS]]);
  });

  it("whose files cannot be read just now opens all the same, and the old copy stays with them", async () => {
    put(NOBODYS, "before");
    db.kept.set(NOBODYS, { savedAt: 1, files: [cv], photo: null });
    db.silent = true;
    expect(await takeAs(taken, ANA)).toBe(true);
    expect([why(OWN), why(NOBODYS), db.kept.has(NOBODYS)]).toEqual(["before", "before", true]);
  });
});

describe("words past their thirty days", () => {
  it("leave this browser with their files, whoever wrote them and on whichever page; younger ones and what has no date stay", () => {
    const old = new Date(Date.now() - 31 * 86_400_000);
    const gone = [OWN, draftKey("gate", "", BEN), "apply-carried-draft:v1:public", "propose-quest-draft:by:@:"];
    for (const k of gone) put(k, "old", "", old);
    db.kept.set(OWN, { savedAt: 1, files: [new File(["x"], "old.pdf")], photo: null });
    put(NOBODYS, "young", "", new Date(Date.now() - 29 * 86_400_000));
    window.localStorage.setItem("apply-draft:v1:by:sol%40example.test:", "1");
    window.localStorage.setItem("another-page", JSON.stringify({ savedAt: old.toISOString() }));
    letGoOfOld();
    expect(Object.keys(window.localStorage).sort()).toEqual(["another-page", NOBODYS, "apply-draft:v1:by:sol%40example.test:"].sort());
    expect(db.kept.size).toBe(0);
  });
});
