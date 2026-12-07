import { compileMessageOrThrow } from "@lingui/message-utils/compileMessage";
import { setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { bracketTags, unbracketTags, edgesOf, editable, fixedInBoxes, fromFields, unwrapArgs, wrapArgs, plainText, sameShape, toFields, WORDS_MAX, type Compiled } from "./uiWords";

/** What the build makes of a message: an array, whatever the compiler hands back. */
function c(message: string): Compiled {
  const out = compileMessageOrThrow(message) as unknown;
  return (typeof out === "string" ? [out] : out) as Compiled;
}
/** Through JSON, as a message travels from the build's list and from a browser. */
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const say = (compiled: Compiled, values: Record<string, unknown> = {}) => {
  const i18n = setupI18n({ locale: "en", messages: { en: { m: compiled as never } } });
  return i18n._("m", values);
};

const PLAIN = c("Sign in");
const ARGS = c("Hello {name}, you have {n, number} notes");
const TAGGED = c("Read the <0>rules</0> and <1/> go");
const PLURAL = c("{count, plural, one {# report} other {# reports}}");
const SURROUND = c("You sent {count, plural, one {# gift} other {# gifts}} to {name}");
const NESTED = c("{a, plural, one {{b, select, x {one x} other {one other}}} other {many}}");

describe("editable", () => {
  it("opens plain words, arguments, tags and one plural", () => {
    for (const m of [PLAIN, ARGS, TAGGED, PLURAL, SURROUND]) expect(editable(m).ok).toBe(true);
  });
  it("lists the parts a person must keep", () => {
    const a = editable(ARGS);
    expect(a.ok && a.shape.fixed).toEqual(["{name}", "{n}"]);
    const t = editable(TAGGED);
    expect(t.ok && t.shape.fixed).toEqual(["<0>…</0>", "<1/>"]);
  });
  it("shows a plural as one box for each branch, with the words around it", () => {
    const s = editable(SURROUND);
    expect(s.ok && s.shape.fields.map((f) => [f.key, f.text])).toEqual([
      ["pre", "You sent "],
      ["b:one", "# gift"],
      ["b:other", "# gifts"],
      ["post", " to {name}"],
    ]);
  });
  it("refuses a plural inside a plural as nested", () => {
    expect(editable(NESTED)).toEqual({ ok: false, why: "nested" });
  });
  it("refuses a message with no words in it as empty", () => {
    expect(editable(c("{n}"))).toEqual({ ok: false, why: "empty" });
    expect(editable([])).toEqual({ ok: false, why: "empty" });
  });
  it("refuses shapes it does not know, and never throws", () => {
    for (const bad of ["text", null, 5, [5], [["x", 3]], [["a", "plural", "no"]], [["a", "plural", { one: ["x"] }]], [["a", "plural", { other: "x" }]]]) {
      const r = editable(bad as never);
      expect(r.ok).toBe(false);
    }
  });
  it("refuses one name written two ways", () => {
    expect(editable([["n"], " and ", ["n", "number"]])).toEqual({ ok: false, why: "format" });
  });
});

describe("fromFields", () => {
  it("builds the new words and keeps the source's own argument whole", () => {
    const r = fromFields([{ key: "text", label: "", text: "Dear {name}, {n} notes are waiting" }], ARGS);
    expect(r.ok && say(r.compiled, { name: "Ana", n: 3 })).toBe("Dear Ana, 3 notes are waiting");
  });
  it("lets the order of arguments change", () => {
    const r = fromFields([{ key: "text", label: "", text: "{n} notes for {name}" }], ARGS);
    expect(r.ok).toBe(true);
  });
  it("refuses unchanged words", () => {
    expect(fromFields(toFields(ARGS, ARGS), ARGS)).toMatchObject({ ok: false, why: "unchanged" });
  });
  it("refuses a missing argument and names it", () => {
    expect(fromFields([{ key: "text", label: "", text: "Hello there, {n} notes" }], ARGS)).toMatchObject({ ok: false, why: "missing_fixed", detail: "{name}" });
  });
  it("refuses an argument the source does not have", () => {
    expect(fromFields([{ key: "text", label: "", text: "Hello {name} {n} {other}" }], ARGS)).toMatchObject({ ok: false, why: "extra_fixed", detail: "{other}" });
    expect(fromFields([{ key: "text", label: "", text: "Hello {name} {n} {" }], ARGS)).toMatchObject({ ok: false, why: "extra_fixed" });
  });
  it("keeps every tag the same number of times", () => {
    const f = (text: string) => fromFields([{ key: "text", label: "", text }], TAGGED);
    expect(f("Read the <0>rules</0> go")).toMatchObject({ ok: false, why: "missing_fixed", detail: "<1/>" });
    expect(f("Read the <0>rules</0> and <1/> <1/> go")).toMatchObject({ ok: false, why: "extra_fixed", detail: "<1/>" });
    expect(f("Read the <2>rules</2> <1/> <0>x</0>")).toMatchObject({ ok: false, why: "extra_fixed" });
  });
  it("refuses tags opened and closed in the wrong order", () => {
    const two = c("<0>one</0> then <1>two</1>");
    const r = fromFields([{ key: "text", label: "", text: "<0>one <1>then</0> two</1>" }], two);
    expect(r).toMatchObject({ ok: false, why: "broken_tag" });
  });
  it("treats a < that starts no tag as ordinary text", () => {
    const r = fromFields([{ key: "text", label: "", text: "Sign in <b>now</b> if 2 < 3" }], PLAIN);
    expect(r.ok && say(r.compiled)).toBe("Sign in <b>now</b> if 2 < 3");
  });
  it("writes a brace or a backslash as ordinary words when escaped", () => {
    const r = fromFields([{ key: "text", label: "", text: "Use \\{this\\} and a \\\\ slash" }], PLAIN);
    expect(r.ok && say(r.compiled)).toBe("Use {this} and a \\ slash");
    // and what a person sees round-trips
    const back = r.ok ? toFields(r.compiled, PLAIN) : [];
    expect(back[0]?.text).toBe("Use \\{this\\} and a \\\\ slash");
  });
  it("refuses control characters, a line break the source lacks, and over-long words", () => {
    const f = (text: string) => fromFields([{ key: "text", label: "", text }], PLAIN);
    expect(f("Sign\u0007 in")).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("Sign\nin")).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("Sign ‮in")).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("x".repeat(WORDS_MAX + 1))).toMatchObject({ ok: false, why: "too_long" });
    expect(f("x".repeat(WORDS_MAX))).toMatchObject({ ok: true });
  });
  it("refuses an escape the runtime would turn into a tag or a hidden character", () => {
    // @lingui/core decodes \uXXXX and \xXX in the finished sentence, after the values are put in.
    const f = (text: string, source = PLAIN) => fromFields([{ key: "text", label: "", text }], source);
    expect(f("Read \\\\x3c0>this\\\\x3c/0> first", TAGGED)).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("Sign \\\\u202E in")).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("Sign \\x3c in")).toMatchObject({ ok: false, why: "not_plain" });
    expect(f("Hello \\\\{name}, you have {n} notes", ARGS)).toMatchObject({ ok: false, why: "not_plain" });
    // A backslash that cannot become anything stays allowed.
    expect(f("Sign in \\\\ out")).toMatchObject({ ok: true });
    // and a stored row carrying one is refused by the shape check
    expect(sameShape(c("Sign \\u202E in"), PLAIN).ok).toBe(false);
  });
  it("keeps a line break where the source has one", () => {
    const m = c("Line one\nLine two");
    const r = fromFields([{ key: "text", label: "", text: "First\nSecond" }], m);
    expect(r.ok && say(r.compiled)).toBe("First\nSecond");
  });
  it("refuses empty words", () => {
    expect(fromFields([{ key: "text", label: "", text: "   " }], PLAIN)).toMatchObject({ ok: false, why: "empty" });
  });
  it("edits a plural box by box and keeps `#` as the number", () => {
    const r = fromFields(
      [
        { key: "b:one", label: "", text: "# thing to read" },
        { key: "b:other", label: "", text: "# things to read" },
      ],
      PLURAL,
    );
    expect(r.ok && say(r.compiled, { count: 1 })).toBe("1 thing to read");
    expect(r.ok && say(r.compiled, { count: 5 })).toBe("5 things to read");
  });
  it("refuses a plural with the wrong branches", () => {
    expect(fromFields([{ key: "b:other", label: "", text: "# reports" }], PLURAL)).toMatchObject({ ok: false, why: "wrong_branches" });
    expect(
      fromFields(
        [
          { key: "b:one", label: "", text: "# report" },
          { key: "b:other", label: "", text: "# reports" },
          { key: "b:many", label: "", text: "# many" },
        ],
        PLURAL,
      ),
    ).toMatchObject({ ok: false, why: "wrong_branches" });
    expect(fromFields([{ key: "text", label: "", text: "reports" }], PLURAL)).toMatchObject({ ok: false, why: "wrong_branches" });
  });
  it("keeps each branch's own arguments", () => {
    const m = c("{n, plural, one {{who} sent a gift} other {{who} and # more sent gifts}}");
    const r = fromFields(
      [
        { key: "b:one", label: "", text: "A gift came" },
        { key: "b:other", label: "", text: "{who} and # more sent gifts" },
      ],
      m,
    );
    expect(r).toMatchObject({ ok: false, why: "missing_fixed", field: "b:one", detail: "{who}" });
  });
  it("keeps the offset and exact-number branches the source has", () => {
    const m = c("{n, plural, offset:1 =0 {nobody} =1 {just you} other {you and # others}}");
    const r = fromFields(
      [
        { key: "b:0", label: "", text: "no one" },
        { key: "b:1", label: "", text: "just you" },
        { key: "b:other", label: "", text: "you and # others" },
      ],
      m,
    );
    expect(r.ok && say(r.compiled, { n: 0 })).toBe("no one");
    expect(r.ok && say(r.compiled, { n: 3 })).toBe("you and 2 others");
  });
  it("does not throw on garbage", () => {
    for (const bad of [null, undefined, "x", 4, [null], [{}], [{ key: 3, text: 4 }], [{ key: "text" }]]) {
      expect(() => fromFields(bad as never, PLAIN)).not.toThrow();
      expect(fromFields(bad as never, PLAIN).ok).toBe(false);
    }
    expect(fromFields([{ key: "text", label: "", text: "x" }], NESTED as never)).toMatchObject({ ok: false, why: "not_plain" });
  });
  it("does not let a branch named __proto__ change what a plural is", () => {
    const hostile = wire([["count", "plural", JSON.parse('{"one":["x"],"other":["y"],"__proto__":["z"]}')]]);
    expect(sameShape(hostile, PLURAL).ok).toBe(false);
    // Nor in another language, where the branches may differ from the source's.
    expect(sameShape(hostile, PLURAL, { locale: "es" }).ok).toBe(false);
    expect(editable(hostile as never)).toEqual({ ok: false, why: "format" });
  });
});

describe("another language", () => {
  it("may arrange the sentence its own way but keeps every argument and tag", () => {
    const es = { locale: "es" };
    const ok = fromFields([{ key: "text", label: "", text: "Hola {name}, tienes {n} notas" }], ARGS, es);
    expect(ok.ok).toBe(true);
    expect(fromFields([{ key: "text", label: "", text: "Hola, tienes {n} notas" }], ARGS, es)).toMatchObject({ ok: false, why: "missing_fixed" });
    expect(fromFields([{ key: "text", label: "", text: "Hola {name} {n} {x}" }], ARGS, es)).toMatchObject({ ok: false, why: "extra_fixed" });
    const tagged = c("Read the <0>rules</0> now");
    expect(fromFields([{ key: "text", label: "", text: "Lee las <0>reglas</0>" }], tagged, es).ok).toBe(true);
    expect(fromFields([{ key: "text", label: "", text: "Lee las reglas" }], tagged, es)).toMatchObject({ ok: false, why: "missing_fixed" });
  });
  it("may add branches, as long as `other` is there", () => {
    const es = { locale: "es" };
    const r = fromFields(
      [
        { key: "b:one", label: "", text: "# informe" },
        { key: "b:many", label: "", text: "# de informes" },
        { key: "b:other", label: "", text: "# informes" },
      ],
      PLURAL,
      es,
    );
    expect(r.ok && say(r.compiled, { count: 2 })).toBe("2 informes");
    expect(fromFields([{ key: "b:one", label: "", text: "# informe" }], PLURAL, es)).toMatchObject({ ok: false, why: "wrong_branches" });
  });
  it("sameShape takes the language too", () => {
    const es = fromFields([{ key: "text", label: "", text: "Hola {name}, tienes {n} notas" }], ARGS, { locale: "es" });
    expect(es.ok && sameShape(wire(es.compiled), ARGS)).toMatchObject({ ok: true });
  });
});

describe("sameShape", () => {
  it("accepts what fromFields built, after a trip through JSON", () => {
    const r = fromFields([{ key: "text", label: "", text: "Hi {name}, {n} notes" }], ARGS);
    expect(r.ok && sameShape(wire(r.compiled), ARGS)).toEqual({ ok: true });
  });
  it("refuses a typed argument that has been changed", () => {
    expect(sameShape([["name"], " ", ["n", "percent"]], ARGS)).toMatchObject({ ok: false });
    expect(sameShape([["name"], ["n", "number"], "x ", ["extra"]], ARGS)).toMatchObject({ ok: false, why: "extra_fixed" });
  });
  it("refuses things that are not words", () => {
    for (const bad of [null, "text", 5, {}, [1], [[]], [["a", "b", "c", "d"]], ["x", { evil: true }]]) {
      expect(sameShape(bad, PLAIN).ok).toBe(false);
    }
  });
  it("refuses a plural where the source has none, and the other way round", () => {
    expect(sameShape([["count", "plural", { one: ["x"], other: ["y"] }]], PLAIN)).toMatchObject({ ok: false });
    expect(sameShape(["reports"], PLURAL)).toMatchObject({ ok: false, why: "wrong_branches" });
  });
  it("refuses a lone # that is not in a plural branch's own place", () => {
    expect(sameShape(["a", "b"], PLAIN)).toEqual({ ok: true });
    expect(sameShape([["count", "plural", { one: ["a#b"], other: ["# y"] }]], PLURAL)).toMatchObject({ ok: false });
  });
  it("refuses words over the limit", () => {
    expect(sameShape(["x".repeat(WORDS_MAX + 1)], PLAIN)).toMatchObject({ ok: false, why: "too_long" });
  });
  it("answers an unchanged copy as lawful, leaving 'nothing changed' to the caller", () => {
    expect(sameShape(wire(PLAIN), PLAIN)).toEqual({ ok: true });
  });
});

describe("plainText", () => {
  it("shows arguments as {name} with no values, and leaves the tags out", () => {
    expect(plainText(TAGGED)).toBe("Read the rules and  go");
    expect(plainText(ARGS)).toBe("Hello {name}, you have {n} notes");
  });
  it("picks a plural branch for the value given", () => {
    expect(plainText(PLURAL, { count: 1 })).toBe("1 report");
    expect(plainText(PLURAL, { count: 5 })).toBe("5 reports");
    expect(plainText(PLURAL)).toBe("# reports");
  });
  it("reads a select and an offset", () => {
    const sel = c("{who, select, ana {Ana's} other {Their}} words");
    expect(plainText(sel, { who: "ana" })).toBe("Ana's words");
    expect(plainText(sel, { who: "zed" })).toBe("Their words");
    const off = c("{n, plural, offset:1 =0 {nobody} other {you and # others}}");
    expect(plainText(off, { n: 0 })).toBe("nobody");
    expect(plainText(off, { n: 3 })).toBe("you and 2 others");
  });
  it("never throws", () => {
    expect(plainText(null as never)).toBe("");
    expect(() => plainText([["a", "plural", 5]] as never)).not.toThrow();
  });
});

describe("edgesOf: the tags at the edges of a box stay out of it", () => {
  const whole = (t: string) => {
    const e = edgesOf(t);
    return e.before + e.middle + e.after;
  };
  it("keeps an icon in front of the words out of the box", () => {
    expect(edgesOf("<0/>Pick up where you left off")).toEqual({ before: "<0/>", middle: "Pick up where you left off", after: "" });
    expect(edgesOf("<0/> Pick up")).toEqual({ before: "<0/> ", middle: "Pick up", after: "" });
  });
  it("keeps a tag that wraps the whole sentence out of the box", () => {
    expect(edgesOf("<0>Open the map</0>")).toEqual({ before: "<0>", middle: "Open the map", after: "</0>" });
    expect(edgesOf("<0/><1>Go on</1><2/>")).toEqual({ before: "<0/><1>", middle: "Go on", after: "</1><2/>" });
  });
  it("leaves a tag inside the words where it is, and never takes half of a pair", () => {
    expect(edgesOf("Paid <0>here</0> today")).toEqual({ before: "", middle: "Paid <0>here</0> today", after: "" });
    expect(edgesOf("<0>Paid</0> today")).toEqual({ before: "", middle: "<0>Paid</0> today", after: "" });
    expect(edgesOf("<1/><0>Paid</0> today")).toEqual({ before: "<1/>", middle: "<0>Paid</0> today", after: "" });
  });
  it("takes nothing from a box with no words of its own", () => {
    expect(edgesOf("<0/>")).toEqual({ before: "", middle: "<0/>", after: "" });
    expect(edgesOf("<0/>{name}")).toEqual({ before: "", middle: "<0/>{name}", after: "" });
    expect(edgesOf("")).toEqual({ before: "", middle: "", after: "" });
  });
  it("gives back exactly the text it was handed", () => {
    for (const t of ["<0/>Pick up", "<0>a</0>", "x <0/>", " <0/> a <1/> ", "<0><1>a</1></0>", "a</0>", "<0>a"]) expect(whole(t)).toBe(t);
  });
  it("lists only the fixed parts still written in a box", () => {
    expect(fixedInBoxes(["<0/>"], ["Pick up where you left off"])).toEqual([]);
    expect(fixedInBoxes(["{n}", "<0>…</0>", "<1/>"], ["Paid {n} <0>here</0>"])).toEqual(["{n}", "<0>…</0>"]);
  });
});

describe("wrapArgs: a tag around one moving part shows as the part alone", () => {
  it("shows an explained word as its part, and gives its tags back exactly", () => {
    const t = "Quests pay in <0>{credits}</0> and <1>{voice}</1>.";
    const w = wrapArgs(t);
    expect(w.shown).toBe("Quests pay in {credits} and {voice}.");
    expect(unwrapArgs(w.shown, w.wraps)).toBe(t);
    expect(unwrapArgs("You earn {voice} and {credits} here.", w.wraps)).toBe("You earn <1>{voice}</1> and <0>{credits}</0> here.");
  });
  it("leaves a tag around words, and a part named twice, as they are", () => {
    expect(wrapArgs("<0>Allowances</0> refill on {date}.").shown).toBe("<0>Allowances</0> refill on {date}.");
    expect(wrapArgs("<0>{n}</0> of {n}").shown).toBe("<0>{n}</0> of {n}");
  });
  it("keeps a part the person removed removed, and the check then refuses the missing part", () => {
    const w = wrapArgs("Pay in <0>{credits}</0>.");
    expect(unwrapArgs("Pay now.", w.wraps)).toBe("Pay now.");
    expect(fromFields([{ key: "text", label: "Words", text: unwrapArgs("Pay now.", w.wraps) }], ["Pay in <0>", ["credits"], "</0>."]).ok).toBe(false);
  });
  it("round-trips through the shape check: the saved message keeps its tags", () => {
    const source = ["Quests pay in <0>", ["credits"], "</0>."] as const;
    const w = wrapArgs("Quests pay in <0>{credits}</0>.");
    const r = fromFields([{ key: "text", label: "Words", text: unwrapArgs("Every quest pays in {credits}.", w.wraps) }], source as unknown as Compiled);
    expect(r.ok && r.compiled).toEqual(["Every quest pays in <0>", ["credits"], "</0>."]);
  });
});

describe("bracketTags: a mark around words in the middle of a sentence shows as square brackets", () => {
  it("shows each plain pair as brackets and gives every tag back in order (the quests page's first sentence)", () => {
    const text = "Take a <0>Quest</0>, do the <1>work</1>, turn it in.";
    const { shown, tags } = bracketTags(text);
    expect(shown).toBe("Take a [Quest], do the [work], turn it in.");
    expect(tags).toEqual(["0", "1"]);
    expect(unbracketTags("Pick up a [Quest], do the [job], hand it in.", tags)).toBe("Pick up a <0>Quest</0>, do the <1>job</1>, hand it in.");
  });
  it("keeps the marks as written when the sentence has brackets of its own, or a pair inside a pair", () => {
    expect(bracketTags("See [1] and <0>more</0>").tags).toEqual([]);
    expect(bracketTags("A <0>b <1>c</1> d</0> e").shown).toBe("A <0>b <1>c</1> d</0> e");
  });
  it("leaves a lone mark (an icon) as it is", () => {
    expect(bracketTags("<0/> Take a <1>Quest</1>")).toEqual({ shown: "<0/> Take a [Quest]", tags: ["1"] });
  });
  it("says no way back when the brackets no longer pair up", () => {
    expect(unbracketTags("Take a Quest", ["0"])).toBeNull();
    expect(unbracketTags("Take a [Quest", ["0"])).toBeNull();
    expect(unbracketTags("[Take] a [Quest]", ["0"])).toBeNull();
    expect(unbracketTags("Take a ]Quest[", ["0"])).toBeNull();
  });
  it("round-trips through the shape check", () => {
    const source: Compiled = ["Take a <0>Quest</0>, do the work"];
    const { tags } = bracketTags(source[0] as string);
    const back = unbracketTags("Take a [Quest] and do the work", tags)!;
    expect(fromFields([{ key: "text", label: "", text: back }], source).ok).toBe(true);
  });
});
