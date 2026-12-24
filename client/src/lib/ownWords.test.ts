// @vitest-environment jsdom
/** Words kept in a browser several people use: each of them finds their own, and nobody is handed another's by name. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropWords, keepWords, ownWords } from "./ownWords";

const BASE = "a-form-draft";
const stored = () => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, JSON.parse(localStorage.getItem(k) as string).say]));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("words kept for whoever wrote them", () => {
  it("each reader finds their own, and somebody signed out finds none of theirs", () => {
    expect(keepWords(BASE, "ana@example.test", { say: "Ana's" })).toBe(true);
    expect(keepWords(BASE, "ben@example.test", { say: "Ben's" })).toBe(true);
    expect(ownWords(BASE, "ana@example.test")).toMatchObject({ words: { say: "Ana's" }, own: true });
    expect(ownWords(BASE, "ben@example.test")).toMatchObject({ words: { say: "Ben's" }, own: true });
    expect(ownWords(BASE, "")).toBeNull();
    expect(ownWords(BASE, "rowan@example.test")).toBeNull();
  });

  it("words with no name on them are offered as not proven anybody's, to a reader who has none and may be offered them", () => {
    keepWords(BASE, "", { say: "somebody's", email: "ana@example.test" });
    expect(ownWords(BASE, "")).toMatchObject({ key: BASE, own: false });
    expect(ownWords(BASE, "ana@example.test", (w) => w.email === "ana@example.test")).toMatchObject({ own: false });
    expect(ownWords(BASE, "ben@example.test", (w) => w.email === "ben@example.test")).toBeNull();
    keepWords(BASE, "ana@example.test", { say: "Ana's" });
    expect(ownWords(BASE, "ana@example.test")?.words.say).toBe("Ana's");
  });

  it("clearing takes the reader's own and the ones they were offered, and nobody else's", () => {
    keepWords(BASE, "", { say: "somebody's" });
    keepWords(BASE, "ana@example.test", { say: "Ana's" });
    keepWords(BASE, "ben@example.test", { say: "Ben's" });
    dropWords(BASE, "ana@example.test", ownWords(BASE, "ana@example.test"));
    expect(Object.values(stored())).toEqual(["somebody's", "Ben's"]);
    // Rowan has none of their own, so they were offered the ones with no name on them.
    dropWords(BASE, "rowan@example.test", ownWords(BASE, "rowan@example.test"));
    expect(Object.values(stored())).toEqual(["Ben's"]);
  });

  it("says so when this browser did not take them, and reads what is no words as none", () => {
    localStorage.setItem(BASE, "\"a line\"");
    expect(ownWords(BASE, "")).toBeNull();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(keepWords(BASE, "", { say: "lost" })).toBe(false);
  });
});
