/**
 * WHAT A PROPOSAL CHANGES, IN PLAIN WORDS (6B item 9): only what changes, field by field, named as Admin, Pages names
 * it; a long list as a count with names; and the same edits carried onto today's words.
 */
import { describe, expect, it } from "vitest";
import type { PageSpec } from "./pageContent/types";
import { PAGE_SPECS, pageDocumentProblems } from "./pageContent";
import { ROWS_ONE_BY_ONE, keyWords, pageChanges, plainChanges, rebasePage, rebasePlain } from "./approvalChanges";

const SPEC: PageSpec = {
  id: "test",
  label: "Test",
  path: "/test",
  sections: [
    {
      id: "hero",
      label: "Top of the page",
      shows: "Top",
      hideable: true,
      fields: [
        { key: "title", label: "Headline", kind: "text", max: 80, default: "Welcome" },
        { key: "lede", label: "Lede", kind: "long", max: 400, default: "A village" },
      ],
    },
    {
      id: "circles",
      label: "Circles",
      shows: "Middle",
      fields: [],
      lists: [
        {
          key: "items",
          label: "Circles",
          itemLabel: "Circle",
          titleKey: "name",
          maxItems: 30,
          fields: [
            { key: "name", label: "Name", kind: "text", max: 80, default: "" },
            { key: "heading", label: "Heading", kind: "text", max: 80, default: "" },
          ],
          default: [
            { name: "Community Advisory Council", heading: "Who we ask" },
            { name: "Care Circle", heading: "Who tends" },
          ],
        },
      ],
    },
  ],
};

describe("plain words for a page", () => {
  it("names one field that changes and leaves the rest out", () => {
    const p = pageChanges(SPEC, {}, { hero: { title: "Welcome home" } });
    expect(p).toEqual({ changes: [{ kind: "field", where: "Top of the page", field: "Headline", from: "Welcome", to: "Welcome home" }], more: 0 });
  });

  it("names a list row by its title, as the lead asked: the Council's heading changes", () => {
    const after = { circles: { items: [{ name: "Community Advisory Council", heading: "Who we listen to" }, { name: "Care Circle", heading: "Who tends" }] } };
    expect(pageChanges(SPEC, {}, after).changes).toEqual([{ kind: "field", where: "Community Advisory Council", field: "Heading", from: "Who we ask", to: "Who we listen to" }]);
  });

  it("says a row added, a row removed, and a section hidden", () => {
    const after = { hero: { hidden: true }, circles: { items: [{ name: "Care Circle", heading: "Who tends" }, { name: "Land Circle", heading: "Who plants" }] } };
    expect(pageChanges(SPEC, {}, after).changes).toEqual([
      { kind: "hidden", where: "Top of the page" },
      { kind: "added", where: "Circles", name: "Land Circle" },
      { kind: "removed", where: "Circles", name: "Community Advisory Council" },
    ]);
  });

  it("says a long list as how many changed and names them", () => {
    const rows = Array.from({ length: ROWS_ONE_BY_ONE + 2 }, (_, i) => ({ name: `Circle ${i + 1}`, heading: "x" }));
    const p = pageChanges(SPEC, {}, { circles: { items: rows } });
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0]).toMatchObject({ kind: "rows", where: "Circles", count: ROWS_ONE_BY_ONE + 4 });
    expect((p.changes[0] as { names: string[] }).names).toContain("Circle 1");
  });

  it("never quotes the stored block: no brace or bracket reaches a sentence", () => {
    for (const spec of PAGE_SPECS.slice(0, 6)) {
      const p = pageChanges(spec, {}, { [spec.sections[0].id]: { [spec.sections[0].fields[0]?.key ?? "x"]: "TEST words" } });
      for (const c of p.changes) for (const v of Object.values(c)) expect(String(v)).not.toMatch(/^[[{]/);
    }
  });
});

describe("plain words for a block no spec claims", () => {
  it("reads leaf by leaf with its keys as words, and leaves the unchanged out", () => {
    expect(keyWords("heroTitle")).toBe("hero title");
    expect(plainChanges({ a: { ctaLabel: "Go", same: "x" } }, { a: { ctaLabel: "Come in", same: "x" } }).changes).toEqual([{ kind: "field", where: "a", field: "cta label", from: "Go", to: "Come in" }]);
  });
});

describe("file again on today's words", () => {
  it("carries only the proposal's own edits onto today's block, and keeps what today changed", () => {
    const filedAgainst = {};
    const proposed = { hero: { title: "Welcome home" } };
    const today = { hero: { lede: "A village by the sea" } };
    const out = rebasePage(SPEC, filedAgainst, proposed, today);
    expect(out).toEqual({ hero: { lede: "A village by the sea", title: "Welcome home" } });
    expect(pageDocumentProblems(SPEC, out)).toEqual([]);
    expect(pageChanges(SPEC, today, out).changes).toEqual([{ kind: "field", where: "Top of the page", field: "Headline", from: "Welcome", to: "Welcome home" }]);
  });

  it("finds a list row by its name on today's list, wherever it moved, and adds and removes rows as proposed", () => {
    const proposed = { circles: { items: [{ name: "Community Advisory Council", heading: "Who we listen to" }, { name: "Land Circle", heading: "Who plants" }] } };
    // Today somebody put a new circle first and changed Care Circle's heading.
    const today = { circles: { items: [{ name: "Water Circle", heading: "Who keeps the springs" }, { name: "Community Advisory Council", heading: "Who we ask" }, { name: "Care Circle", heading: "Who cares" }] } };
    const out = rebasePage(SPEC, {}, proposed, today) as { circles: { items: Array<Record<string, string>> } };
    expect(out.circles.items).toEqual([
      { name: "Water Circle", heading: "Who keeps the springs" },
      { name: "Community Advisory Council", heading: "Who we listen to" },
      { name: "Land Circle", heading: "Who plants" },
    ]);
  });

  it("does the same leaf by leaf for a block no spec claims", () => {
    expect(rebasePlain({ a: "1", b: "2" }, { a: "1", b: "3" }, { a: "9", b: "2" })).toEqual({ a: "9", b: "3" });
  });
});
