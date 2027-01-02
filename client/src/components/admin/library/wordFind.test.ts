/**
 * Find words and the one-key save, held to the page specs themselves (design LIBRARY.md 5.4, unit tests): every field
 * and list cell of every shipped page spec is one entry (counted from the specs at test time, never typed), a template
 * is found by its filled form, case and accents are ignored, all words rank above some, and a save or a put back
 * changes only its own key.
 */
import { describe, expect, it } from "vitest";
import { PAGE_SPECS } from "@shared/pageContent";
import { HOME_PAGE } from "@shared/pageContent/home";
import { resolvePageRaw } from "@shared/pageContent/resolve";
import { buildPageIndex, entryId, ownCount, pageEntries, type WordEntry } from "@/lib/pageWords/wordIndex";
import { findWords, normalise, onlyPhrase } from "./wordMatch";
import { withPlatformWords, withWords, withoutBlanks, wordsAt } from "@/lib/pageWords/pageSave";
import { idFromParams, wordParams } from "./LibraryPlace";

const cellsOf = () =>
  PAGE_SPECS.reduce((n, spec) => {
    const resolved = resolvePageRaw(spec, {});
    return n + spec.sections.reduce((m, s) => m + s.fields.length + (s.lists ?? []).reduce((k, l) => k + (resolved[s.id].lists[l.key]?.length ?? 0) * l.fields.length, 0), 0);
  }, 0);

describe("the word index", () => {
  it("holds one entry for every field and list cell of every page spec", () => {
    const index = buildPageIndex(PAGE_SPECS, {});
    expect(index.length).toBe(cellsOf());
    expect(index.length).toBeGreaterThan(400);
    expect(new Set(index.map((e) => e.id)).size).toBe(index.length);
  });

  it("reads an unwritten village as the platform's words, and counts what the village made its own", () => {
    expect(ownCount(buildPageIndex(PAGE_SPECS, {}))).toBe(0);
    const field = HOME_PAGE.sections[0].fields[0];
    const content = { [`page-${HOME_PAGE.id}`]: { [HOME_PAGE.sections[0].id]: { [field.key]: "Our own words" } } };
    const index = buildPageIndex(PAGE_SPECS, content);
    expect(ownCount(index)).toBe(1);
    const e = index.find((x) => x.own)!;
    expect(e.now).toBe("Our own words");
    expect(e.platform).toBe(field.default);
    expect(e.pageLabel).toBe(HOME_PAGE.label);
  });

  it("reads a section that is not an object as unwritten, never as a failure", () => {
    expect(() => buildPageIndex(PAGE_SPECS, { "page-home": "broken" })).not.toThrow();
  });
});

describe("matching a typed line", () => {
  const entry = (now: string, platform = now): WordEntry =>
    ({ ...pageEntries(HOME_PAGE, {})[0], id: now, now, platform });

  it("ignores case, accents, spacing and bold marks", () => {
    expect(normalise("  Café  **Olé**,  DÍA ")).toBe("cafe ole dia");
  });

  it("finds a template by the words a member reads", () => {
    const e = entry("Welcome to {village}, friend");
    const found = findWords([e], "welcome to willowbrook", { village: "Willowbrook" });
    expect(found).toHaveLength(1);
    expect(found[0].phrase).toBe(true);
    expect(findWords([e], "welcome to willowbrook", {}).some((m) => m.phrase)).toBe(false);
  });

  it("ranks the whole line above all the words, and all the words above some", () => {
    const phrase = entry("ask to join the village");
    const all = entry("join us and ask anything");
    const some = entry("ask a question about the gate");
    const found = findWords([some, all, phrase], "ask to join", {});
    expect(found.map((m) => m.entry.id)).toEqual([phrase.id, all.id]);
    const rough = findWords([some, all, phrase], "ask join village gate", {});
    expect(rough[0].entry.id).toBe(phrase.id);
  });

  it("opens at once only when one entry holds the whole line", () => {
    const one = findWords([entry("ask to join"), entry("something else")], "ask to join", {});
    expect(onlyPhrase(one)?.entry.id).toBe("ask to join");
    const two = findWords([entry("ask to join"), entry("please ask to join")], "ask to join", {});
    expect(onlyPhrase(two)).toBeNull();
  });

  it("finds real page words from the specs", () => {
    const index = buildPageIndex(PAGE_SPECS, {});
    const target = index.find((e) => e.field.kind !== "link" && e.platform.split(" ").length >= 5)!;
    const words = normalise(target.platform).split(" ").slice(0, 5).join(" ");
    expect(findWords(index, words, {}).some((m) => m.entry.id === target.id)).toBe(true);
  });
});

describe("saving one piece of words", () => {
  const section = HOME_PAGE.sections[0];
  const field = section.fields[0];
  const other = section.fields[1];

  it("changes only its own key and leaves every other key as it was read", () => {
    const stored = { [section.id]: { [other.key]: "kept" }, elsewhere: { x: "y" } };
    const next = withWords(HOME_PAGE, stored, { pageId: HOME_PAGE.id, sectionId: section.id, key: field.key }, "new words");
    expect(next[section.id]).toEqual({ [other.key]: "kept", [field.key]: "new words" });
    expect(next.elsewhere).toEqual({ x: "y" });
    expect(stored[section.id]).toEqual({ [other.key]: "kept" });
  });

  it("puts back by dropping the key, and drops a section left empty", () => {
    const at = { pageId: HOME_PAGE.id, sectionId: section.id, key: field.key };
    const stored = { [section.id]: { [field.key]: "ours" } };
    expect(withPlatformWords(stored, at)).toEqual({});
    expect(wordsAt(HOME_PAGE, {}, at)).toBe(field.default);
  });

  it("reads a required box left blank as the platform's words, as the Pages editor does", () => {
    const required = section.fields.find((f) => !f.optional)!;
    const doc = withoutBlanks(HOME_PAGE, { [section.id]: { [required.key]: "   " } });
    expect(doc).toEqual({});
  });

  it("writes one list cell into the list the page draws now", () => {
    const spec = PAGE_SPECS.find((s) => s.sections.some((x) => (x.lists ?? []).length))!;
    const sec = spec.sections.find((x) => (x.lists ?? []).length)!;
    const list = sec.lists![0];
    const cell = list.fields[0];
    const at = { pageId: spec.id, sectionId: sec.id, key: cell.key, list: { key: list.key, index: 0 } };
    const next = withWords(spec, {}, at, "first row, ours");
    expect(wordsAt(spec, next, at)).toBe("first row, ours");
    expect(withPlatformWords(next, at)).toEqual({});
  });
});

describe("one piece of words by its address", () => {
  it("round-trips a field and a list cell", () => {
    for (const e of buildPageIndex(PAGE_SPECS, {}).filter((_, i) => i % 37 === 0)) expect(idFromParams(wordParams(e))).toBe(e.id);
    expect(idFromParams({ page: "home" })).toBeNull();
    expect(idFromParams({ page: "a", section: "b", field: "c", list: "l", row: "x" })).toBe(entryId({ pageId: "a", sectionId: "b", key: "c" }));
  });
});
