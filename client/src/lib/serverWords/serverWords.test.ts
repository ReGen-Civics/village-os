import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { ACCOUNT_WORDS } from "../../../../shared/accountRules";
import { OPEN_WORDS } from "../../../../shared/openProposals";
import { makeResolver } from "../../../../scripts/lib/refuseConstants.mjs";
import { worded } from "./install";
import { plainValues, SERVER_FAMILIES, SERVER_WORDS, serverWord } from "./words";

/**
 * THE TWO SIDES OF A REFUSAL STAY HONEST (phase 2a of the no-hard-coded-English effort; docs/I18N.md).
 *
 * The server says a refusal as `refuse(res, status, "area.what", "English", { values })` or, inside a library that
 * returns an outcome, `refusalWords("area.what", "English", { values })` (server/lib/refuse.ts). The client holds
 * one Lingui message per code (words.ts). Both sides carry the English on purpose, so this test reads the server's
 * source and fails on: a code with no client message, a client message with no code, a different English text, a
 * call it cannot read (so no code can hide in one), a `{value}` the call never passes, and one sentence under two
 * codes (a vague refusal must keep ONE code for both causes, and a second code for the same words is how that
 * gets split). Same shape as config/navWords.test.ts, which does it for the menu.
 */

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");

/**
 * The constant tables a call may take its English from, by name, when the call names a table the gate cannot read from source. (A constant a
 * call names is normally READ from the source it is declared in, below; this is the older route, kept for the two shared tables 2a used.)
 */
const CONSTANT_TABLES: Record<string, Record<string, unknown>> = { OPEN_WORDS, ACCOUNT_WORDS };

/** Reads the English a named constant comes to, from its declaration in the source (scripts/lib/refuseConstants.mjs). It never runs the server. */
const resolver = makeResolver(ROOT);

interface Call {
  file: string;
  line: number;
  code: string;
  english: string;
  /** Everything after the English up to the call's closing parenthesis: where the values and extra fields are. */
  rest: string;
}

const HELPER_CALL = /\b(refuse|refusalWords)\(/g;
/** Only a file that imports the helper is read: three routes keep a `refuse` of their own with another meaning. */
/** The first argument of `refuse`: the response, or the response with headers set (`res.set("A", "b").set("C", "d")`). `.*` with the `s` flag already takes any further `.set(...)` calls, so one optional group says the same as a repeated one and cannot backtrack exponentially. */
const RESPONSE_ARGUMENT = /^res(?:\.set\(.*\))?$/s;
const IMPORTS_HELPER = /from "[./]+\/(?:lib\/)?refuse"/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules") sourceFiles(p, out);
    } else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") && e.name !== "refuse.ts") out.push(p);
  }
  return out;
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

/**
 * The top-level arguments of the call whose `(` sits at `open`, as source text, and where its `)` is. Brackets, strings and template literals
 * are skipped over, so a comma inside `{ a, b }`, `f(x, y)` or "a, b" does not split.
 */
export function callArguments(text: string, open: number): { args: string[]; close: number } {
  const args: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
    } else if (c === "`") {
      let nest = 0;
      for (i++; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === "$" && text[i + 1] === "{") {
          nest++;
          i++;
        } else if (text[i] === "}" && nest > 0) nest--;
        else if (text[i] === "`" && nest === 0) break;
      }
    } else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      depth--;
      if (depth === 0) {
        args.push(text.slice(start, i));
        return { args: args.map((a) => a.trim()), close: i };
      }
    } else if (c === "," && depth === 1) {
      args.push(text.slice(start, i));
      start = i + 1;
    }
  }
  return { args: args.map((a) => a.trim()), close: text.length };
}

/** `"Some words"` as the string it is, or null when the argument is anything else. */
function stringLiteral(arg: string): string | null {
  if (!/^"(?:[^"\\\n]|\\.)*"$/.test(arg)) return null;
  return JSON.parse(arg) as string;
}

/** The English an argument comes to: a literal, a constant read from source, or a table this test knows. Null when it is none of them. */
function englishOf(arg: string, file: string): string | null {
  const literal = stringLiteral(arg);
  if (literal !== null) return literal;
  const read = resolver.english(path.join(ROOT, file), arg);
  if (read !== null) return read;
  const m = /^([A-Z][A-Z_]*)\.(\w+)$/.exec(arg);
  const value = m ? CONSTANT_TABLES[m[1]]?.[m[2]] : undefined;
  return typeof value === "string" ? value : null;
}

function serverCalls(): { calls: Call[]; unreadable: string[] } {
  const calls: Call[] = [];
  const unreadable: string[] = [];
  for (const file of sourceFiles(path.join(ROOT, "server"))) {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    if (!IMPORTS_HELPER.test(text)) continue;
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    for (const m of text.matchAll(HELPER_CALL)) {
      const open = m.index + m[0].length - 1;
      const { args } = callArguments(text, open);
      const at = `${rel}:${lineOf(text, m.index)}`;
      // refuse(res, status, "code", english, values?, extra?) | refusalWords("code", english, values?)
      const first = m[1] === "refuse" ? 2 : 0;
      if (m[1] === "refuse" && !RESPONSE_ARGUMENT.test(args[0] ?? "")) continue; // a `refuse` that is not this helper's (its first argument is not the response)
      const code = stringLiteral(args[first] ?? "");
      const english = args[first + 1] === undefined ? null : englishOf(args[first + 1], rel);
      if (code === null || english === null) {
        unreadable.push(at);
        continue;
      }
      calls.push({ file: rel, line: lineOf(text, m.index), code, english, rest: args.slice(first + 2).join(", ") });
    }
  }
  return { calls, unreadable };
}

/**
 * The English of a message as written. The test build compiles a message that names a value into pieces
 * (["Only ", ["left"], " left"]), so this puts the `{name}` back.
 */
function writtenEnglish(message: unknown): string {
  if (typeof message === "string") return message;
  if (!Array.isArray(message)) return "";
  return message.map((piece) => (typeof piece === "string" ? piece : Array.isArray(piece) && typeof piece[0] === "string" && piece.length === 1 ? `{${piece[0]}}` : "?")).join("");
}

const { calls, unreadable } = serverCalls();
const serverCodes = new Map<string, string>();
for (const c of calls) if (!serverCodes.has(c.code)) serverCodes.set(c.code, c.english);

describe("the server's refusals and the client's words say the same thing (phase 2a)", () => {
  it("finds the calls it is meant to guard", () => {
    expect(calls.length).toBeGreaterThanOrEqual(40);
  });

  it("can read every call: a code is a string literal, the English a literal or a named constant", () => {
    expect(unreadable, "write the code and the English at the call as literals, or add the constant table to CONSTANT_TABLES").toEqual([]);
  });

  it("every code a call names has a client message", () => {
    const missing = [...serverCodes.keys()].filter((code) => !Object.prototype.hasOwnProperty.call(SERVER_WORDS, code));
    expect(missing, "add these to client/src/lib/serverWords/words.ts, with Spanish in client/src/locales/es.d/").toEqual([]);
  });

  it("every client message has a call that sends its code", () => {
    const orphans = Object.keys(SERVER_WORDS).filter((code) => !serverCodes.has(code));
    expect(orphans, "a message nothing sends is dead words: take it out, or the call that sent it was changed").toEqual([]);
  });

  it("the English is the same on both sides, word for word", () => {
    const differ = [...serverCodes].filter(([code, english]) => SERVER_WORDS[code] && writtenEnglish(SERVER_WORDS[code].message) !== english).map(([code, english]) => `${code}: server "${english}" / client "${writtenEnglish(SERVER_WORDS[code].message)}"`);
    expect(differ).toEqual([]);
  });

  it("one code never says two things, and one sentence never sits under two codes", () => {
    const byCode = new Map<string, Set<string>>();
    const byEnglish = new Map<string, Set<string>>();
    for (const c of calls) {
      byCode.set(c.code, (byCode.get(c.code) ?? new Set()).add(c.english));
      byEnglish.set(c.english, (byEnglish.get(c.english) ?? new Set()).add(c.code));
    }
    expect([...byCode].filter(([, e]) => e.size > 1).map(([code]) => code)).toEqual([]);
    expect([...byEnglish].filter(([, c]) => c.size > 1).map(([english, c]) => `${english} -> ${[...c].join(", ")}`)).toEqual([]);
  });

  it("a day in a sentence is read in words, and nothing else is touched", () => {
    expect(plainValues({ name: "Garden 2030-01", endsOn: "2030-01-03", n: 3, list: ["2030-01-03"] })).toEqual({ name: "Garden 2030-01", endsOn: "3 January 2030", n: 3 });
  });

  it("every {value} in a sentence is passed by each call that sends it", () => {
    const lacking = calls.flatMap((c) => [...c.english.matchAll(/\{(\w+)\}/g)].filter((m) => !new RegExp(String.raw`\b${m[1]}\b`).test(c.rest)).map((m) => `${c.file}:${c.line} never passes {${m[1]}}`));
    expect(lacking).toEqual([]);
  });

  it("the families are files of lower-case letters, and each holds only its own codes, once", () => {
    const seen = new Map<string, string>();
    const problems: string[] = [];
    for (const [family, words] of Object.entries(SERVER_FAMILIES)) {
      if (!/^[a-z]+$/.test(family)) problems.push(`families/${family}.ts: a family is named in lower-case letters`);
      for (const code of Object.keys(words)) {
        if (!code.startsWith(`${family}.`)) problems.push(`${code} sits in families/${family}.ts but its first segment is not "${family}"`);
        if (seen.has(code)) problems.push(`${code} is in families/${seen.get(code)}.ts and families/${family}.ts`);
        seen.set(code, family);
      }
    }
    expect(problems, "run scripts/i18n-refuse-codemod.mjs --normalize after a merge that kept both sides of a family file").toEqual([]);
    expect(Object.keys(SERVER_WORDS).length).toBe(seen.size);
    expect(fs.readdirSync(path.join(ROOT, "client", "src", "lib", "serverWords", "families")).filter((f) => f.endsWith(".ts")).length).toBe(Object.keys(SERVER_FAMILIES).length);
  });

  it("each message says where it shows, and is named for what it is", () => {
    for (const [code, d] of Object.entries(SERVER_WORDS)) {
      expect(code, code).toMatch(/^[a-z]+(\.[a-zA-Z]+)+$/);
      expect((d as { context?: string }).context, code).toMatch(/^server message: \S/);
    }
  });
});

describe("a refusal with a code reads in the reader's language", () => {
  const d = SERVER_WORDS["auth.login.invalid"];
  const es = setupI18n({ locale: "es", messages: { es: { [d.id]: "Credenciales no validas" } } });

  it("draws the message in the language of the runtime it is given", () => {
    expect(serverWord("auth.login.invalid", undefined, es)).toBe("Credenciales no validas");
  });

  it("knows nothing about a code the table lacks, and nothing about an inherited name", () => {
    expect(serverWord("auth.somethingNew", undefined, es)).toBeNull();
    expect(serverWord("constructor", undefined, es)).toBeNull();
  });
});

describe("the response a caller reads", () => {
  const refusal = (body: unknown, status = 401, type = "application/json") => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": type } });

  it("keeps the server's English when the table already says the same, and when the code is unknown", async () => {
    const same = refusal({ error: "Invalid credentials", code: "auth.login.invalid" });
    expect(await worded(same)).toBe(same);
    const unknown = refusal({ error: "Something new", code: "auth.somethingNew" });
    expect(await worded(unknown)).toBe(unknown);
    const bare = refusal({ error: "Nothing coded" });
    expect(await worded(bare)).toBe(bare);
  });

  it("leaves a success, a body that is not JSON and a body that cannot be read alone", async () => {
    const ok = new Response(JSON.stringify({ error: "x", code: "auth.login.invalid" }), { status: 200, headers: { "content-type": "application/json" } });
    expect(await worded(ok)).toBe(ok);
    const html = refusal("<p>no</p>", 502, "text/html");
    expect(await worded(html)).toBe(html);
    const broken = refusal("{ not json", 400);
    expect(await worded(broken)).toBe(broken);
  });

  it("hands over the same response with `error` in the reader's words, and everything else as it was", async () => {
    const { i18n } = await import("@lingui/core");
    const d = SERVER_WORDS["auth.login.invalid"];
    i18n.loadAndActivate({ locale: "es", messages: { [d.id]: "Credenciales no validas" } });
    try {
      const res = await worded(refusal({ error: "Invalid credentials", code: "auth.login.invalid", field: "password" }, 403));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Credenciales no validas", code: "auth.login.invalid", field: "password" });
    } finally {
      i18n.loadAndActivate({ locale: "en", messages: {} });
    }
  });
});

describe("a call may name a constant for its English: the gate reads it from the source it is declared in", () => {
  it("reads the two shared tables to the very words the code holds (the reader is checked against the modules it stands in for)", () => {
    for (const [name, table, file] of [
      ["OPEN_WORDS", OPEN_WORDS, "shared/openProposals.ts"],
      ["ACCOUNT_WORDS", ACCOUNT_WORDS, "shared/accountRules.ts"],
    ] as const) {
      let checked = 0;
      for (const [key, value] of Object.entries(table)) {
        if (typeof value !== "string") continue;
        expect(resolver.english(path.join(ROOT, file), `${name}.${key}`), `${name}.${key}`).toBe(value);
        checked++;
      }
      expect(checked, `${name} has plain sentences to compare`).toBeGreaterThan(3);
    }
  });

  it("answers null, so the call is listed, for anything it would have to run: a function, a call in a template, a name it cannot find, a loop variable", () => {
    const source = [
      'const PLAIN = "That is gone.";',
      "const LIMIT = 5 * 2;",
      "const WORDS = { gone: PLAIN, many: `At most ${LIMIT} at once.`, fn: (n: number) => `Only ${n}`, nested: { deep: \"Deeper.\" } } as const;",
      "const SPREAD = { ...WORDS };",
      "const CALLED = `Said ${now()}`;",
    ].join("\n");
    const r = makeResolver("/x", () => source);
    const at = (expr: string) => r.english("/x/a.ts", expr);
    expect(at("PLAIN")).toBe("That is gone.");
    expect(at("WORDS.gone")).toBe("That is gone.");
    expect(at("WORDS.many")).toBe("At most 10 at once.");
    expect(at("WORDS.nested.deep")).toBe("Deeper.");
    expect(at("WORDS.fn")).toBeNull();
    expect(at("SPREAD.gone")).toBeNull();
    expect(at("CALLED")).toBeNull();
    expect(at("MISSING")).toBeNull();
    expect(at("WORDS.missing")).toBeNull();
    expect(at("pick(WORDS.gone)")).toBeNull();
  });

  it("splits a call's arguments at its own commas only, whatever sits inside brackets, strings and templates", () => {
    const text = 'refuse(res.set("A", "b, c"), tooBig ? 413 : 400, "x.y", `Only ${n} (of ${m}), left`, { n, m: f(a, b) }, { extra: [1, 2] }) + 1';
    const { args, close } = callArguments(text, text.indexOf("("));
    expect(args).toEqual(['res.set("A", "b, c")', "tooBig ? 413 : 400", '"x.y"', "`Only ${n} (of ${m}), left`", "{ n, m: f(a, b) }", "{ extra: [1, 2] }"]);
    expect(text.slice(close)).toBe(") + 1");
  });

  it("is in use: server calls name a constant, a ternary status, a header chain, and their English was read", () => {
    const named = calls.filter((c) => !new RegExp(`"${c.english.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(fs.readFileSync(path.join(ROOT, c.file), "utf8")));
    expect(named.length, "calls whose English is written by a constant, not at the call").toBeGreaterThan(100);
  });
  it("reads the response argument of a refuse call: res, or res with headers set, however many, and nothing else", () => {
    expect(RESPONSE_ARGUMENT.test("res")).toBe(true);
    expect(RESPONSE_ARGUMENT.test('res.set("Retry-After", "600")')).toBe(true);
    expect(RESPONSE_ARGUMENT.test('res.set("A", "b").set("C", "d")')).toBe(true);
    expect(RESPONSE_ARGUMENT.test("reply")).toBe(false);
    expect(RESPONSE_ARGUMENT.test("res.status(400)")).toBe(false);
    // a long run of set calls, and an unclosed one, answer at once (no exponential backtracking)
    const started = Date.now();
    expect(RESPONSE_ARGUMENT.test("res.set(" + ").set(".repeat(5000))).toBe(false);
    expect(RESPONSE_ARGUMENT.test("res" + '.set("a", "b")'.repeat(2000))).toBe(true);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
