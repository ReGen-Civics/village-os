import { compileMessage } from "@lingui/message-utils/compileMessage";
import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { linguiMacros } from "./linguiMacros";
import { mirrorSpans, precompileMessages, stripMirrorMessages } from "./precompileEnglish";

describe("precompileMessages: English compiled at build, so no compiler ships (spec §8 R5, R8)", () => {
  it("replaces each macro descriptor's message with Lingui's own compiled form", () => {
    const code = `i18n._({ id: "L2CVk3", message: "Skip to content" }); x({ id: "WcoXU2", message: "Your account, {firstName}", values: { firstName } })`;
    const out = precompileMessages(code);
    expect(out).toContain(`id: "L2CVk3", message: ${JSON.stringify(compileMessage("Skip to content"))}`);
    expect(out).toContain(`message: ${JSON.stringify(compileMessage("Your account, {firstName}"))}`);
    expect(out).not.toMatch(/message: "/);
  });

  it("compiles plurals, and keeps escapes and quotes intact", () => {
    const msg = `{count, plural, one {# vote} other {# votes}} for \\"Ana\\"`;
    const out = precompileMessages(`t({ id: "AbC-_9", message: "${msg}" })`);
    expect(out).toContain(JSON.stringify(compileMessage(`{count, plural, one {# vote} other {# votes}} for "Ana"`)));
  });

  it("compiles a <Trans> or <Plural> with values, which the macro emits as id, values, message", () => {
    // The shape a built chunk actually carries (TreasurySync, 2026-11-08):
    // `values` sits between `id` and `message`, and the message was left a
    // raw string, so the page printed "Paid {paidOn}" with the braces in.
    const code = `e.jsx(t,{id:"224D8v",values:{paidOn:o},message:"Paid {paidOn}",context:"treasury sync"}); e.jsx(t,{id:"Zz9_-a",values:{0:d.review.consents},message:"{0, plural, one {# person} other {# people}}"})`;
    const out = precompileMessages(code);
    expect(out).toContain(`message:${JSON.stringify(compileMessage("Paid {paidOn}"))}`);
    expect(out).toContain(JSON.stringify(compileMessage("{0, plural, one {# person} other {# people}}")));
    expect(out).not.toMatch(/message:"/);
  });

  it("compiles a descriptor whose values hold a nested object or a call", () => {
    const out = precompileMessages(`x({id:"Ab12Cd",values:{a:f({b:1}),c:g(h)},message:"{a} and {c}"})`);
    expect(out).toContain(JSON.stringify(compileMessage("{a} and {c}")));
  });

  /*
   * The macro single-quotes a message that holds a double quote, and pretty-
   * prints a JSX descriptor across lines (@lingui/vite-plugin 6.12, probed
   * 2026-11-08 on the Funding rounds page). A single-quoted message left as a
   * string renders its placeholders raw, the same defect as the values case.
   */
  it("compiles a single-quoted message, with values first", () => {
    const code = `<T {...{ id: "Loql8J", values: { allowance: allowance }, message: 'Share {allowance} "now"' }}/>`;
    const out = precompileMessages(code);
    expect(out).toContain(JSON.stringify(compileMessage(`Share {allowance} "now"`)));
    expect(out).not.toMatch(/message: ['"]/);
  });

  it("compiles a pretty-printed JSX descriptor across lines", () => {
    const code = `<Trans_ {.../*i18n*/ {
        id: "Loql8J",
        values: {
            allowance: allowance
        },
        message: "Share {allowance} now",
        context: "funding rounds"
    }}/>`;
    expect(precompileMessages(code)).toContain(`message: ${JSON.stringify(compileMessage("Share {allowance} now"))}`);
  });

  it("compiles a descriptor with JSX components between its id and message", () => {
    const code = `<T {...{ id: "AbCdE1", values: { a: a }, components: { 0: <Link href={x} className={y({ z: 1 })} /> }, message: "Read <0>{a}</0>" }}/>`;
    expect(precompileMessages(code)).toContain(JSON.stringify(compileMessage("Read <0>{a}</0>")));
  });

  it("leaves code without macro descriptors untouched", () => {
    const code = `const message = "hello"; obj({ id: "toolong1", message: "nope" })`;
    expect(precompileMessages(code)).toBe(code);
  });

  it("refuses a message that does not compile, naming it", () => {
    expect(() => precompileMessages(`t({ id: "AbCdEf", message: "{count, plural, one {x}" })`)).toThrow(/AbCdEf/);
  });
});

describe("precompileMessages with dropContext: the production build ships no context (headroom pass 5)", () => {
  it("drops a compiled descriptor's context and keeps its id, values and message", () => {
    const code = `e.jsx(t,{id:"224D8v",values:{paidOn:o},message:"Paid {paidOn}",context:"treasury sync"})`;
    expect(precompileMessages(code, undefined, undefined, true)).toBe(`e.jsx(t,{id:"224D8v",values:{paidOn:o},message:${JSON.stringify(compileMessage("Paid {paidOn}"))}})`);
  });

  it("drops it across lines in a pretty-printed JSX descriptor", () => {
    const code = `<Trans_ {.../*i18n*/ {\n        id: "Loql8J",\n        message: "Share now",\n        context: "funding rounds"\n    }}/>`;
    const out = precompileMessages(code, undefined, undefined, true);
    expect(out).not.toContain("context");
    expect(out).toContain(`message: ${JSON.stringify(compileMessage("Share now"))}\n    }}`);
  });

  it("drops it with a long message the split takes out, leaving the id alone", () => {
    const msg = "A sentence long enough that the split moves it out of the chunk.";
    const moved: string[] = [];
    const out = precompileMessages(`t({ id: "Long0a", message: "${msg}", context: "x" }); u({ id: "Long0b", message: "${msg}", context: "y", values: { a } })`, (id) => moved.push(id), undefined, true);
    expect(out).toBe(`t({ id: "Long0a" }); u({ id: "Long0b", values: { a } })`);
    expect(moved).toEqual(["Long0a", "Long0b"]);
  });

  it("drops it inside a mirror too, where the message goes", () => {
    const out = stripMirrorMessages(`mirrorOf(() => S, { h: { id: "In00aa", message: "Your task board", context: "board" } })`, undefined, true);
    expect(out).toContain(`h: { id: "In00aa" }`);
    expect(out).not.toContain("board\"");
  });

  it("drops it past the values, which `t` and `msg` write between the message and its context", () => {
    const code = `$__({ id: "RsHx5z", message: "{done} of {of} written", values: { done: a, of: f({ b: "}" }) }, context: "how far a draft is" }); next()`;
    expect(precompileMessages(code, undefined, undefined, true)).toBe(
      `$__({ id: "RsHx5z", message: ${JSON.stringify(compileMessage("{done} of {of} written"))}, values: { done: a, of: f({ b: "}" }) } }); next()`,
    );
  });

  it("drops it past the values when the message itself goes too, to a part or behind a mirror", () => {
    const msg = "{n} sentences long enough that the split moves this one out.";
    expect(precompileMessages(`t({ id: "Long0c", message: "${msg}", values: { n }, context: "x" })`, () => {}, undefined, true)).toBe(`t({ id: "Long0c", values: { n } })`);
    const mirror = `mirrorOf(() => S, { h: (n) => ({ id: "In00dd", message: "{n} tasks", values: { n }, context: "board" }) })`;
    expect(stripMirrorMessages(mirror, undefined, true)).toBe(`mirrorOf(() => S, { h: (n) => ({ id: "In00dd", values: { n } }) })`);
  });

  it("drops both when a value holds a message of its own, and still compiles the inner one", () => {
    const code = `t({ id: "Outer1", message: "Say {word}", values: { word: t({ id: "Inner1", message: "hello {who}", values: { who }, context: "inner" }) }, context: "outer" }); t({ id: "After1", message: "Next", context: "after" })`;
    const out = precompileMessages(code, undefined, undefined, true);
    expect(out).toBe(
      `t({ id: "Outer1", message: ${JSON.stringify(compileMessage("Say {word}"))}, values: { word: t({ id: "Inner1", message: ${JSON.stringify(compileMessage("hello {who}"))}, values: { who } }) } }); t({ id: "After1", message: ["Next"] })`,
    );
  });

  it("keeps a value named context when the note after it goes", () => {
    const out = precompileMessages(`x({ id: "Ab12Cd", message: "{context}", values: { context: c }, context: "a note" })`, undefined, undefined, true);
    expect(out).toContain(`values: { context: c } })`);
    expect(out).not.toContain("a note");
  });

  it("leaves a value named context inside values, and any object that is not a macro descriptor", () => {
    const code = `x({ id: "Ab12Cd", values: { context: c }, message: "{context}" }); const advice = { context: "why we ask", id: "circle" };`;
    const out = precompileMessages(code, undefined, undefined, true);
    expect(out).toContain(`values: { context: c }`);
    expect(out).toContain(`const advice = { context: "why we ask", id: "circle" };`);
  });

  it("keeps context unless asked: dev and vitest see the macro's own descriptors", () => {
    expect(precompileMessages(`t({ id: "L2CVk3", message: "Skip", context: "nav" })`)).toContain(`context: "nav"`);
  });
});

/*
 * THE MACRO'S OWN OUTPUT, not a sample of it written by hand. The first version of this rule was held only by samples, none
 * of which had the order `t` and `msg` write (id, message, values, context), so every message with a value kept its note.
 */
describe("a production build of real source, through the macro itself", () => {
  const source = `
    import { msg } from "@lingui/core/macro";
    import { Plural, Trans, useLingui } from "@lingui/react/macro";
    export const W = {
      plain: msg({ message: "Plain words", context: "NOTE one" }),
      seeds: (n) => msg({ message: \`You have \${n} seeds\`, context: "NOTE two" }),
    };
    export function Page({ who, count }) {
      const { t } = useLingui();
      return (
        <p title={t({ message: \`Hello \${who}, this one is long enough to be moved out\`, context: "NOTE three" })}>
          <Trans context="NOTE four">Hi <b>{who}</b></Trans>
          <Plural value={count} one="# seed" other="# seeds" context="NOTE five" />
        </p>
      );
    }
  `;

  /** What vite's transforms make of `source`, one after the other, with what the words list hears. */
  async function build() {
    const heard = new Map<string, string>();
    const split = { record: () => {}, forget: () => {} };
    const words = { record: (_module: string, _id: string, compiled: string, context: string) => void heard.set(compiled, context), forget: () => {} };
    // What vite hands a transform, as far as these two ask: the side it builds for, and a way to refuse.
    const vite = { environment: { config: { consumer: "client" } }, warn() {}, addWatchFile() {}, error: (e: unknown) => { throw e; } };
    let code = source;
    for (const plugin of linguiMacros(split, words).flat(5) as Plugin[]) {
      if (plugin.name === "village-precompile-english") (plugin.configResolved as (c: unknown) => void)({ command: "build", build: { ssr: false } });
      const run = typeof plugin.transform === "function" ? plugin.transform : plugin.transform?.handler;
      const made = await run?.call(vite as never, code, "/repo/client/src/pages/Sample.tsx", {} as never);
      if (made && typeof made === "object" && typeof made.code === "string") code = made.code;
    }
    return { code, heard };
  }

  it("ships no context, whatever carries it, and hands every one to the words list", async () => {
    const { code, heard } = await build();
    expect(code.match(/\bid: "[A-Za-z0-9_-]{6}"/g)).toHaveLength(5);
    expect(code).not.toContain("NOTE");
    expect(code).not.toContain("context:");
    // The values are what the reader's own words need, so each stays.
    expect(code.match(/\bvalues: \{/g)).toHaveLength(4);
    expect(Array.from(heard.values()).sort()).toEqual(["NOTE five", "NOTE four", "NOTE one", "NOTE three", "NOTE two"]);
  });
});

describe("stripMirrorMessages: a word-table mirror ships its ids, the shared table ships the English", () => {
  // The macro's output for a mirror file (client/src/i18n/wordTable.ts), with a descriptor outside the mirror too.
  const code = [
    `const NOT_SENT = { gone: { id: "Out0aa", message: "It was not sent." } };`,
    `export const M = mirrorOf(() => SHARED, { heading: { id: "In00aa", message: "Your task board" },`,
    `  count: (n) => ({ id: "In00bb", values: { n }, message: "{n, plural, one {# task} other {# tasks}}" }),`,
    `  long: { id: "In00cc", message: "A sentence long enough that the split would otherwise move it out of the chunk." } });`,
  ].join("\n");

  it("drops every message inside mirrorOf(...) and keeps the id and values", () => {
    const long: string[] = [];
    const out = stripMirrorMessages(code, (id) => long.push(id));
    expect(out).toContain(`heading: { id: "In00aa" }`);
    expect(out).toContain(`({ id: "In00bb", values: { n } })`);
    expect(out).toContain(`long: { id: "In00cc" }`);
    expect(out).not.toContain("Your task board");
    expect(out).not.toContain("plural");
    // Dropped English is not moved to a part either: the shared table already ships it. The one outside the mirror moves.
    expect(long).toEqual(["Out0aa"]);
  });

  it("keeps and compiles a descriptor outside the mirror, which has no shared entry behind it", () => {
    const out = stripMirrorMessages(code);
    expect(out).toContain(`{ id: "Out0aa", message: ${JSON.stringify(compileMessage("It was not sent."))} }`);
  });

  it("finds each mirrorOf call's span and nothing else", () => {
    const spans = mirrorSpans(code);
    expect(spans).toHaveLength(1);
    const [a, b] = spans[0];
    expect(code[a]).toBe("(");
    expect(code[b]).toBe(")");
    expect(code.slice(a + 1)).toMatch(/^\(\) => SHARED, \{ heading/);
    expect(b).toBe(code.lastIndexOf(")"));
    expect(code.indexOf("Out0aa")).toBeLessThan(a);
  });

  it("drops the messages of a map keyed by its English, whose keys ship them", () => {
    const keyed = `export const W = englishKeyed({ "Roles": { id: "Key0aa", message: "Roles" }, "The terms on offer": { id: "Key0bb", message: "The terms on offer" } });`;
    const out = stripMirrorMessages(keyed);
    expect(out).toContain(`"Roles": { id: "Key0aa" }`);
    expect(out).toContain(`"The terms on offer": { id: "Key0bb" }`);
    expect(out).not.toContain("message");
  });

  it("still refuses a mirror message that does not compile, naming it", () => {
    expect(() => stripMirrorMessages(`mirrorOf(() => S, { x: { id: "Bad0aa", message: "{n, plural, one" } })`)).toThrow(/Bad0aa/);
  });

  it("leaves a file without a mirror exactly as precompileMessages does", () => {
    const plain = `t({ id: "L2CVk3", message: "Skip to content" })`;
    expect(stripMirrorMessages(plain)).toBe(precompileMessages(plain));
  });
});
