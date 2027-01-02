import { compileMessageOrThrow } from "@lingui/message-utils/compileMessage";
import type { Plugin } from "vite";

/**
 * Compile each English source message at BUILD time (internal spec i18n,
 * §8 R5 and R8).
 *
 * The Lingui macro leaves `{ id: "abc123", message: "Sign in" }` in the code.
 * Rendering a string message needs Lingui's ICU compiler in the browser:
 * 19.5 KB minified on the first page, measured 2026-11-06, which is most of
 * what the whole framework costs. Lingui's runtime skips the compiler for a
 * message that is already compiled (an array, not a string; @lingui/core
 * `I18n._`), so this replaces each macro message with Lingui's own compiled
 * form, using the same compiler, here in Node. The browser then never needs
 * a compiler: catalogs from the server arrive compiled too.
 *
 * The match is the macro's exact output shape: a 6-character id followed by a
 * message, double-quoted, or single-quoted when it holds a double quote
 * (found 2026-11-08 on the Funding rounds page, where such a message
 * rendered its placeholders raw). A message that does not compile fails the build and
 * names its id, the same strictness the catalog build applies to translations.
 */
const ID = /\bid:\s*"[A-Za-z0-9_-]{6}",\s*/g;
const MESSAGE = /^message:\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/;
/** The macro's `context` field, with the comma before it. */
const CONTEXT_AFTER = /^\s*,\s*context:\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/;
const VALUES = /^(?:values|components):\s*\{/;
const VALUES_AFTER = /^\s*,\s*(?:values|components):\s*\{/;

/**
 * The end of a balanced `{ ... }` starting at `open` (the index of its `{`),
 * skipping string literals, or -1 when it never closes. The macro emits
 * `values` between `id` and `message` for a <Trans> or <Plural> with
 * variables (`{id:"224D8v",values:{paidOn:o},message:"Paid {paidOn}"}`), and
 * a value can be any expression, so a regex cannot step over it safely.
 */
function closeOf(code: string, open: number): number {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      for (i++; i < code.length && code[i] !== ch; i++) if (code[i] === "\\") i++;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * The `context` of the descriptor whose message ends at `from`: where it starts (its comma) and ends, and its literal.
 *
 * A message with no value has it straight after the message, and so does a <Trans>, whose values come first. `t` and
 * `msg` write a message that carries a value as `{ id, message, values, context }`, so the values are stepped over here.
 */
function contextOf(code: string, from: number): { start: number; end: number; literal: string } | null {
  let at = from;
  for (let guard = 0; guard < 2; guard++) {
    const v = VALUES_AFTER.exec(code.slice(at));
    if (!v) break;
    const close = closeOf(code, at + v[0].length - 1);
    if (close < 0) return null;
    at = close + 1;
  }
  const m = CONTEXT_AFTER.exec(code.slice(at));
  return m ? { start: at, end: at + m[0].length, literal: m[1] } : null;
}

/** The text a JS string literal holds, double- or single-quoted. */
function literalText(literal: string): string {
  if (literal.startsWith('"')) return JSON.parse(literal) as string;
  // Single-quoted: unescape \' and escape each bare " so JSON can read the rest.
  let json = "";
  const body = literal.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\" && body[i + 1] === "'") {
      json += "'";
      i++;
    } else if (c === "\\") {
      json += c + (body[i + 1] ?? "");
      i++;
    } else {
      json += c === '"' ? '\\"' : c;
    }
  }
  return JSON.parse(`"${json}"`) as string;
}

function compiledLiteral(literal: string, head: string): string {
  const message = literalText(literal);
  let compiled;
  try {
    compiled = compileMessageOrThrow(message);
  } catch (err) {
    const id = /"([A-Za-z0-9_-]{6})"/.exec(head)?.[1];
    // i18n-ok: a build error for a developer, never shown on a page
    throw new Error(`Lingui message ${id} does not compile ("${message}"): ${(err as Error).message}`);
  }
  // A plain message compiles to itself; wrap it so the runtime sees "already compiled".
  return JSON.stringify(typeof compiled === "string" ? [compiled] : compiled);
}

/**
 * What counts as long English: a chunk that holds any gets a part (copySplit.ts).
 */
export const LONG_MESSAGE_CHARS = 40;

/**
 * English at least this long leaves a lazy chunk when the build splits copy. It was LONG_MESSAGE_CHARS until 2 Jan 2027,
 * and a message from 20 to 39 characters still left `,message:[x[12]]` behind, because its words moved as a plain string:
 * 6,552 of those on de9913ad, 108 KB. Whole, it leaves its id. Measured there: members' files 7932 to 7732 KB, admin's 2220
 * to 2096, and what a page waits for (its files with their parts, gzipped) about half a percent more, for the ids written twice.
 */
export const MOVED_MESSAGE_CHARS = 12;

/**
 * Compile every macro message in `code`. With `onLong` (the production build
 * only, see copySplit.ts), a message of MOVED_MESSAGE_CHARS or more is taken
 * OUT of its descriptor instead, leaving `{ id }`, and handed to `onLong` with
 * its compiled form as JSON. The runtime then finds it by id in the English
 * the chunk loads before it runs.
 *
 * With `dropContext` (the production build only, headroom pass 5, 27 Nov 2026)
 * each descriptor's `context` goes too. Lingui hashes message and context into
 * the id when the macro runs, and from then on everything finds a message by
 * that id: `I18n._` in @lingui/core reads no context once a descriptor has an
 * id (only its runtime macro does, to make an id when none was given), and
 * neither @lingui/react nor client/src/i18n reads one at all. Extraction reads
 * the source, so en.po and es.po keep every context. On af52730e the field was
 * about 14,000 descriptors and 240 KB of shipped JS. That pass looked for it
 * only straight after the message, so every `t` and `msg` that carries a value
 * went on shipping it (see contextOf): 3,697 descriptors on 23 Dec 2026.
 */
export function precompileMessages(
  code: string,
  onLong?: (id: string, compiledJson: string, short: boolean) => void,
  dropAt?: (index: number) => boolean,
  dropContext = false,
  onMessage?: (id: string, compiledJson: string, context: string) => void,
): string {
  let out = "";
  let last = 0;
  /** Contexts still to leave out, past the values that stand between them and their message. */
  const cuts: Array<[number, number]> = [];
  /** The code from the end of the last piece to `to`, without those. Values can hold a descriptor of their own, so the nearest goes first. */
  const upTo = (to: number): string => {
    let piece = "";
    cuts.sort((a, b) => a[0] - b[0]);
    while (cuts.length > 0 && cuts[0]![0] < to) {
      const [start, end] = cuts.shift()!;
      piece += code.slice(last, start);
      last = end;
    }
    piece += code.slice(last, to);
    last = to;
    return piece;
  };
  ID.lastIndex = 0;
  for (let m = ID.exec(code); m; m = ID.exec(code)) {
    const head = m[0];
    let at = m.index + head.length;
    // Step over `values: {...},` and `components: {...},` if the macro put them first.
    for (let guard = 0; guard < 2; guard++) {
      const v = VALUES.exec(code.slice(at));
      if (!v) break;
      const close = closeOf(code, at + v[0].length - 1);
      if (close < 0) break;
      const comma = /^\s*,\s*/.exec(code.slice(close + 1));
      if (!comma) break;
      at = close + 1 + comma[0].length;
    }
    const msg = MESSAGE.exec(code.slice(at));
    if (!msg) continue;
    const literalStart = at + msg[0].length - msg[1].length;
    const literalEnd = literalStart + msg[1].length;
    const context = contextOf(code, literalEnd);
    // Where the message's own fields end: after `, context: <literal>` when that goes too (see dropContext).
    const fieldsEnd = dropContext && context?.start === literalEnd ? context.end : literalEnd;
    // Compiled even when dropped, so a message that does not compile still fails the build.
    const compiled = compiledLiteral(msg[1], head);
    // Every message the build sees, whether it stays, moves to a part or is dropped for a mirror: the words list (wordsList.ts).
    onMessage?.(/"([A-Za-z0-9_-]{6})"/.exec(head)![1], compiled, context ? literalText(context.literal) : "");
    const drop = dropAt?.(m.index) ?? false;
    const chars = literalText(msg[1]).length;
    if (drop || (onLong && chars >= MOVED_MESSAGE_CHARS)) {
      // `head` matched ID, so it holds Lingui's 6-character hashed id. An
      // explicit `id:` of another shape never matches ID and is never split.
      // A dropped message goes nowhere: its shared English table ships it.
      if (!drop) onLong!(/"([A-Za-z0-9_-]{6})"/.exec(head)![1], compiled, chars < LONG_MESSAGE_CHARS);
      // Drop `message: <literal>` and one comma beside it: the one after when
      // another field follows, else the one before it.
      const after = /^\s*,\s*/.exec(code.slice(fieldsEnd));
      if (after) {
        out += upTo(at);
        last = fieldsEnd + after[0].length;
      } else {
        out += upTo(at).replace(/,\s*$/, "");
        last = fieldsEnd;
      }
    } else {
      out += upTo(literalStart) + compiled;
      last = fieldsEnd;
    }
    if (dropContext && context && context.start > literalEnd) cuts.push([context.start, context.end]);
    ID.lastIndex = last;
  }
  return last === 0 ? code : out + upTo(code.length);
}

/**
 * The spans of every `mirrorOf(...)` and `englishKeyed(...)` call in `code`,
 * from its `(` to its `)`.
 *
 * Inside them each descriptor repeats English that already ships: a mirror's
 * shared table, or the map's own keys (client/src/i18n/wordTable.ts, THE
 * ENGLISH SHIPS ONCE), and `drawWords` / `drawKeyed` fall back to it for any
 * id the catalog lacks. So the production build drops each `message` inside
 * these spans and keeps only the id. Only inside them: a descriptor anywhere
 * else in the same file has nothing behind it and keeps its English.
 */
export function mirrorSpans(code: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const call = /\b(?:mirrorOf|englishKeyed)\s*\(/g;
  for (let m = call.exec(code); m; m = call.exec(code)) {
    const open = m.index + m[0].length - 1;
    const close = closeOf(code, open);
    if (close < 0) continue;
    spans.push([open, close]);
    call.lastIndex = close;
  }
  return spans;
}

/** Drop every macro message inside a `mirrorOf(...)` or `englishKeyed(...)` call, compile the rest (see mirrorSpans). */
export function stripMirrorMessages(
  code: string,
  onLong?: (id: string, compiledJson: string, short: boolean) => void,
  dropContext = false,
  onMessage?: (id: string, compiledJson: string, context: string) => void,
): string {
  const spans = mirrorSpans(code);
  if (spans.length === 0) return precompileMessages(code, onLong, undefined, dropContext, onMessage);
  return precompileMessages(code, onLong, (at) => spans.some(([a, b]) => at > a && at < b), dropContext, onMessage);
}

/** Where every message the build compiles is collected, per module, for dist/i18n/en.words.json (wordsList.ts). */
export interface WordsListSink {
  record(moduleId: string, id: string, compiledJson: string, context: string): void;
  forget(moduleId: string): void;
}

/** Where the build's split English is collected, per module (copySplit.ts). */
export interface LongCopySink {
  /** `short`: under LONG_MESSAGE_CHARS, so the chunk plan still counts it (CopyCollector.shortWords). */
  record(moduleId: string, id: string, compiledJson: string, short?: boolean): void;
  /** A module's earlier messages, dropped when the module is transformed again. */
  forget(moduleId: string): void;
}

/**
 * `split` moves long English out of the chunks, in a production BUILD only.
 * `vite dev` and vitest never pass it and never split, so a component test
 * renders its English inline with no provider and no fetch.
 */
export function precompileEnglish(split?: LongCopySink, words?: WordsListSink): Plugin {
  let building = false;
  return {
    name: "village-precompile-english",
    enforce: "pre",
    configResolved(config) {
      building = config.command === "build" && !config.build.ssr;
    },
    transform(code, id) {
      if (!/\.[jt]sx?$/.test(id.split("?")[0]) || id.includes("node_modules")) return null;
      if (!code.includes("message:")) return null;
      // Only code the macro produced: it imports the runtime. A file that
      // merely contains descriptor-shaped text (this plugin's own tests) is left alone.
      if (!/from\s*["'](?:@lingui\/core|@\/i18n\/runtime)["']/.test(code)) return null;
      const sink = building ? split : undefined;
      const list = building ? words : undefined;
      sink?.forget(id);
      list?.forget(id);
      const onMessage = list ? (msgId: string, compiled: string, context: string) => list.record(id, msgId, compiled, context) : undefined;
      const onLong = sink ? (msgId: string, compiled: string, short: boolean) => sink.record(id, msgId, compiled, short) : undefined;
      // A production build drops a mirror's English (mirrorSpans) and every context (precompileMessages); dev and vitest keep both.
      const out = building ? stripMirrorMessages(code, onLong, true, onMessage) : precompileMessages(code, onLong, undefined, false, onMessage);
      return out === code ? null : { code: out, map: null };
    },
  };
}
