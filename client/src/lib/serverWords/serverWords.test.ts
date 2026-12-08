import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { ACCOUNT_WORDS } from "../../../../shared/accountRules";
import { OPEN_WORDS } from "../../../../shared/openProposals";
import { worded } from "./install";
import { SERVER_FAMILIES, SERVER_WORDS, serverWord } from "./words";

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

/** The constant tables a call may take its English from, by name. A new one is added here and nowhere else. */
const CONSTANT_TABLES: Record<string, Record<string, unknown>> = { OPEN_WORDS, ACCOUNT_WORDS };

interface Call {
  file: string;
  line: number;
  code: string;
  english: string;
  /** Everything after the English up to the call's closing parenthesis: where the values and extra fields are. */
  rest: string;
}

const STRING = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const REFUSE = new RegExp(String.raw`\brefuse\(\s*res\s*,\s*(\d{3})\s*,\s*"([A-Za-z][\w.]*)"\s*,\s*(?:${STRING}|([A-Z][A-Z_]*)\.(\w+))`, "g");
const WORDS = new RegExp(String.raw`\brefusalWords\(\s*"([A-Za-z][\w.]*)"\s*,\s*(?:${STRING}|([A-Z][A-Z_]*)\.(\w+))`, "g");
const ANY_CALL = /\b(?:refuse\(\s*res\s*,|refusalWords\()/g;
/** Only a file that imports the helper is read: three routes keep a `refuse` of their own with another meaning. */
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

/** The text after `from` up to the parenthesis that closes the call that opened just before it. */
function callRest(text: string, from: number): string {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return text.slice(from, i);
  }
  return text.slice(from);
}

function englishOf(literal: string | undefined, table: string | undefined, key: string | undefined, where: string): string {
  if (literal !== undefined) return JSON.parse(`"${literal}"`) as string;
  const value = CONSTANT_TABLES[table ?? ""]?.[key ?? ""];
  if (typeof value !== "string") throw new Error(`${where}: ${table}.${key} is not a string in a table this test knows (CONSTANT_TABLES)`);
  return value;
}

function serverCalls(): { calls: Call[]; unreadable: string[] } {
  const calls: Call[] = [];
  const unreadable: string[] = [];
  for (const file of sourceFiles(path.join(ROOT, "server"))) {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    if (!IMPORTS_HELPER.test(text)) continue;
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    const read = new Set<number>();
    for (const m of text.matchAll(REFUSE)) {
      read.add(m.index);
      const where = `${rel}:${lineOf(text, m.index)}`;
      calls.push({ file: rel, line: lineOf(text, m.index), code: m[2], english: englishOf(m[3], m[4], m[5], where), rest: callRest(text, m.index + m[0].length) });
    }
    for (const m of text.matchAll(WORDS)) {
      read.add(m.index);
      const where = `${rel}:${lineOf(text, m.index)}`;
      calls.push({ file: rel, line: lineOf(text, m.index), code: m[1], english: englishOf(m[2], m[3], m[4], where), rest: callRest(text, m.index + m[0].length) });
    }
    for (const m of text.matchAll(ANY_CALL)) if (!read.has(m.index)) unreadable.push(`${rel}:${lineOf(text, m.index)}`);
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
