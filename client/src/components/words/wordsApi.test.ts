/**
 * The stand-ins in wordsApi.ts, written for real for simple messages and one plural so the screens' tests are honest
 * (docs/EDIT_WORDS_SPEC.md section 4). When lane 1 merges, this file is the one place a difference shows.
 */
import { describe, expect, it } from "vitest";
import {
  editable,
  fromFields,
  plainText,
  sameShape,
  toFields,
  type Compiled,
} from "./wordsApi";

const simple: Compiled = ["Send your idea"];
const withArg: Compiled = ["Hello ", ["name"], ", welcome back"];
const withTag: Compiled = ["Read the ", "<0>", "guide", "</0>", " first"];
const plural: Compiled = [
  ["count", "plural", { one: ["#", " report"], other: ["#", " reports"] }],
];
const sentence: Compiled = [
  "You have ",
  ["count", "plural", { one: ["#", " report"], other: ["#", " reports"] }],
  " waiting",
];
const nested: Compiled = [
  ["a", "plural", { one: [["b", "select", { x: ["y"] }]], other: ["z"] }],
];

describe("editable", () => {
  it("accepts text, arguments, typed arguments and one plural", () => {
    for (const m of [
      simple,
      withArg,
      withTag,
      plural,
      sentence,
      ["Paid ", ["n", "number"], " moons"] as Compiled,
    ])
      expect(editable(m).ok).toBe(true);
  });
  it("lists the fixed parts", () => {
    const r = editable(withArg);
    expect(r.ok && r.shape.fixed).toEqual(["{name}"]);
    const t = editable(withTag);
    expect(t.ok && t.shape.fixed).toEqual(["<0>", "</0>"]);
  });
  it("refuses a branch inside a branch, and an empty message", () => {
    expect(editable(nested)).toEqual({ ok: false, why: "nested" });
    expect(editable([])).toEqual({ ok: false, why: "empty" });
  });
});

describe("toFields and fromFields", () => {
  it("gives one box for a plain message, and refuses it back unchanged", () => {
    const f = toFields(withArg, withArg);
    expect(f).toHaveLength(1);
    expect(f[0]!.text).toBe("Hello {name}, welcome back");
    expect(fromFields(f, withArg)).toMatchObject({
      ok: false,
      why: "unchanged",
    });
  });
  it("builds the compiled words from an edit, keeping a typed argument typed", () => {
    const src: Compiled = ["Paid ", ["n", "number"], " moons"];
    const r = fromFields(
      [{ key: "text", label: "", text: "You paid {n} moons today" }],
      src
    );
    expect(r).toEqual({
      ok: true,
      compiled: ["You paid ", ["n", "number"], " moons today"],
    });
  });
  it("gives a box for each branch of a plural, with the sentence around it", () => {
    const f = toFields(sentence, sentence);
    expect(f.map(x => [x.key, x.text])).toEqual([
      ["one", "You have # report waiting"],
      ["other", "You have # reports waiting"],
    ]);
    const edited = f.map(x => ({
      ...x,
      text: x.text.replace("waiting", "ready"),
    }));
    const r = fromFields(edited, sentence);
    expect(r.ok && sameShape(r.compiled, sentence).ok).toBe(true);
  });
  it("names the first problem and never throws", () => {
    expect(
      fromFields(
        [{ key: "text", label: "", text: "Hello, welcome back" }],
        withArg
      )
    ).toMatchObject({ ok: false, why: "missing_fixed", detail: "{name}" });
    expect(
      fromFields(
        [{ key: "text", label: "", text: "Hi {name} {other}" }],
        withArg
      )
    ).toMatchObject({ ok: false, why: "extra_fixed", detail: "{other}" });
    expect(
      fromFields(
        [{ key: "text", label: "", text: "Read the <0>guide first" }],
        withTag
      )
    ).toMatchObject({ ok: false, why: "broken_tag" });
    expect(
      fromFields([{ key: "text", label: "", text: "x".repeat(2001) }], simple)
    ).toMatchObject({ ok: false, why: "too_long" });
    expect(
      fromFields([{ key: "text", label: "", text: "   " }], simple)
    ).toMatchObject({ ok: false, why: "empty" });
    expect(
      fromFields([{ key: "text", label: "", text: "a\u0007b" }], simple)
    ).toMatchObject({ ok: false, why: "not_plain" });
    expect(
      fromFields([{ key: "one", label: "", text: "x" }], sentence)
    ).toMatchObject({ ok: false, why: "wrong_branches" });
  });
});

describe("plainText", () => {
  it("shows values, drops tags, and picks a plural branch", () => {
    expect(plainText(withTag)).toBe("Read the guide first");
    expect(plainText(withArg, { name: "Ana" })).toBe("Hello Ana, welcome back");
    expect(plainText(sentence, { count: 1 })).toBe("You have 1 report waiting");
    expect(plainText(sentence, { count: 5 })).toBe(
      "You have 5 reports waiting"
    );
  });
});
