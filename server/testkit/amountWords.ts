/**
 * A FIGURE WITH A CURRENCY OR A TOKEN, FOUND IN WORDS, for tests only. Nothing the server runs imports this file.
 *
 * `amountDetector()` answers the rule a text trips and its kind, or null. It is built from the code's own lists:
 *
 *   currencies    every code the runtime formats (`Intl.supportedValuesOf("currency")`, which `moneyWords` in
 *                 shared/seatSettings.ts asks) and every code on the daily rate list (`FX_QUOTES`, shared/money.ts)
 *   signs         the Unicode currency signs, the class `CURRENCY_SIGN` in shared/budgets.ts reads
 *   no currency   the words `moneyWords` leaves beside an amount whose currency nobody set (`NO_CURRENCY`)
 *   tokens        the names and symbols the platform ships (`ADMIN_NAMES`, the contribution and credits defaults,
 *                 `GAME_CONFIG.currency`), and any name a caller adds for its own village
 *
 * A figure counts when it stands beside one of those: "US$1,000", "1234,5 US$", "CRC 500,000", "-CRC 500,000",
 * "900 USD", "4,000 a moon (currency not set)", "2,600 Earned Equity", "Earned Equity: 2,600". Three capitals beside
 * a formatter's own space count whatever the letters are, so a code no list names is read too. A date, a count, a
 * version and a percentage do not count.
 *
 * WHAT IT CANNOT SEE: an amount said with no mark ("500 dollars", "five thousand"), a code nobody lists typed with a
 * plain space, and an amount that is a bare number. `figuresIn` is for the last: a test gives its fixture figures
 * nothing else comes near, and looks for their digits anywhere, however a formatter groups them.
 *
 * Fourteen codes are also words people write in capitals. They count only where a formatter's own space stands
 * between code and figure, so "ALL 3 roles" is a count, and the formatter's own output for that code is a figure.
 */
import { CONTRIBUTION_TOKEN_DEFAULT, CREDITS_TOKEN_DEFAULT } from "../../shared/contributionToken";
import { GAME_CONFIG } from "../../shared/gameConfig";
import { FX_BASE, FX_QUOTES } from "../../shared/money";
import { ADMIN_NAMES } from "../../shared/rewardShare";
import { NO_CURRENCY } from "../../shared/seatSettings";
import type { ToolDef } from "../lib/agentMcp";

/** The spaces a number formatter writes between a mark and a figure, made by code point so no escape is typed. */
export const NBSP = String.fromCharCode(0x00a0);
export const NNBSP = String.fromCharCode(0x202f);
const THIN = String.fromCharCode(0x2009);
const LDQUO = String.fromCharCode(0x201c);
/** The true minus a signed amount is written with (shared/valuation.ts). */
export const MINUS = String.fromCharCode(0x2212);

/** Currency codes that are also words people write in capitals. */
export const WORDS_THAT_ARE_CODES: ReadonlySet<string> = new Set(["ALL", "TOP", "TRY", "CUP", "PEN", "MOP", "SOS", "BOB", "COP", "GEL", "MAD", "RON", "BAM", "SDG"]);

/** Every currency code the code knows: the runtime's own list and the daily rate list. */
export function knownCurrencyCodes(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  const runtime = typeof intl.supportedValuesOf === "function" ? intl.supportedValuesOf("currency") : [];
  return Array.from(new Set([...runtime, ...FX_QUOTES, FX_BASE])).sort();
}

/** The token names the platform ships. Matched without regard to case. */
export const TOKEN_NAMES: readonly string[] = [
  ADMIN_NAMES.equity, ADMIN_NAMES.credits, CONTRIBUTION_TOKEN_DEFAULT, CREDITS_TOKEN_DEFAULT,
  GAME_CONFIG.currency.name, GAME_CONFIG.currency.collectiveName, GAME_CONFIG.currency.equity.name, GAME_CONFIG.currency.voice.name,
];
/** The token symbols the platform ships. Matched as written, so "1 voice note" is a count. */
export const TOKEN_SYMBOLS: readonly string[] = [GAME_CONFIG.currency.equity.symbol, GAME_CONFIG.currency.voice.symbol];

/** Marks a formatter writes that are neither a code nor a sign. */
const LETTER_MARKS = ["FCFA", `F[ ${NBSP}${NNBSP}]?CFA`, "CFPF", "FCFP", String.raw`Cg\.`];
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a figure stands beside: a currency (a sign, a code, or the words for no currency), or a token's name or symbol. */
export type AmountKind = "currency" | "token";
export interface AmountRule {
  rule: string;
  kind: AmountKind;
}
export type AmountDetector = (text: string) => AmountRule | null;

/** A function that answers the rule a text trips, or null. `villageTokenNames` adds a village's own names. */
export function amountDetector(villageTokenNames: readonly string[] = []): AmountDetector {
  const all = knownCurrencyCodes();
  const plain = all.filter((c) => !WORDS_THAT_ARE_CODES.has(c));
  const names = Array.from(new Set([...TOKEN_NAMES, ...villageTokenNames].map((n) => n.trim()).filter(Boolean))).map(escaped);
  const symbols = Array.from(new Set(TOKEN_SYMBOLS.map((n) => n.trim()).filter(Boolean))).map(escaped);
  const HARD = `[${NBSP}${NNBSP}]`;
  const SP = `[ ${NBSP}${NNBSP}${THIN}]`;
  const NUM = String.raw`\d[\d.,'${NBSP}${NNBSP}${THIN}]*`;
  // A mark stands alone: the start, a space or opening punctuation before it, never "-", "_", a letter or a digit,
  // so an id or a confirm token with a code inside it is no figure. A mark or a figure may carry its own sign, and
  // the sign has to stand alone the same way.
  const BEFORE = String.raw`(?:^|[\s${NBSP}${NNBSP}(\["'${LDQUO}:;,.])`;
  const SIGN = `[-+${MINUS}]?`;
  const AFTER = "(?![A-Za-z0-9_-])";
  const anyCode = `(?:${[...all, ...LETTER_MARKS].join("|")})`;
  const plainCode = `(?:${[...plain, ...LETTER_MARKS].join("|")})`;
  // Built with the constructor: the typecheck's language level refuses the `u` flag on a literal (shared/budgets.ts).
  const rules: Array<[string, AmountKind, RegExp]> = [
    ["a sign, then a figure", "currency", new RegExp(String.raw`\p{Sc}${SP}?\d`, "u")],
    ["a figure, then a sign", "currency", new RegExp(String.raw`\d${SP}?(?:[A-Z]{1,3})?\p{Sc}`, "u")],
    // Nobody types a formatter's space, so three capitals beside one are a code whatever list they are on.
    ["three capitals and a formatter's space, then a figure", "currency", new RegExp(String.raw`(?<![A-Za-z0-9_])[A-Z]{3}${HARD}${SIGN}\d`, "u")],
    ["a figure and a formatter's space, then three capitals", "currency", new RegExp(String.raw`\d${HARD}[A-Z]{3}${AFTER}`, "u")],
    ["a code and a formatter's space, then a figure", "currency", new RegExp(String.raw`${BEFORE}${SIGN}${anyCode}${HARD}\d`, "u")],
    ["a figure and a formatter's space, then a code", "currency", new RegExp(`${BEFORE}${SIGN}${NUM}${HARD}${anyCode}${AFTER}`, "u")],
    // "USD 900", "USD900" and "USD -5". "USD-5" is the shape of an id, and is none.
    ["a code, then a figure", "currency", new RegExp(String.raw`${BEFORE}${SIGN}${plainCode}(?:${SP}?\d|${SP}[-+${MINUS}]\d)`, "u")],
    ["a figure, then a code", "currency", new RegExp(`${BEFORE}${SIGN}${NUM}${SP}?${plainCode}${AFTER}`, "u")],
    ["a figure, and the words for no currency", "currency", new RegExp(String.raw`\d[\s\S]*${escaped(NO_CURRENCY.trim())}`, "u")],
    ["a figure, then a token's name", "token", new RegExp(`${BEFORE}${SIGN}${NUM}${SP}(?:${names.join("|")})${AFTER}`, "iu")],
    ["a figure, then a token's symbol", "token", new RegExp(`${BEFORE}${SIGN}${NUM}${SP}?(?:${symbols.join("|")})${AFTER}`, "u")],
    // The form the code's own notice of a change to token pay writes: "Earned Equity: 2,600 is now 2,000".
    ["a token's name and a colon, then a figure", "token", new RegExp(String.raw`${BEFORE}(?:${names.join("|")}):${SP}?${SIGN}\d`, "iu")],
  ];
  return (text) => {
    for (const [rule, kind, re] of rules) if (re.test(text)) return { rule, kind };
    return null;
  };
}

export interface AmountHit {
  /** Where the string sits: `moon.invoice.lines[0].basisLine`. A key that holds a figure ends " (the key)". */
  at: string;
  rule: string;
  kind: AmountKind;
  text: string;
}

/**
 * Every string in `value`, at any depth, value or key, that holds a figure with a currency or a token. A
 * `confirmToken` is an encoded payload and its signature, so its value is not read.
 */
export function amountsIn(value: unknown, detect: AmountDetector = amountDetector()): AmountHit[] {
  const hits: AmountHit[] = [];
  const note = (text: string, at: string): void => {
    const found = detect(text);
    if (found) hits.push({ at, rule: found.rule, kind: found.kind, text: text.slice(0, 160) });
  };
  const walk = (v: unknown, at: string, depth: number): void => {
    if (depth > 60) return;
    if (typeof v === "string") note(v, at);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, depth + 1));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const here = at ? `${at}.${k}` : k;
        // Some bodies key a table by the sentence itself (`said.words`, shared/saidWords.ts), so a key is read too.
        note(k, `${here} (the key)`);
        if (k !== "confirmToken") walk(x, here, depth + 1);
      }
    }
  };
  walk(value, "", 0);
  return hits;
}

/** Every number in `value` of `floor` or more, at any depth: the figures a fixture holds as money. */
export function numbersIn(value: unknown, floor: number): number[] {
  const out = new Set<number>();
  const walk = (v: unknown, depth: number): void => {
    if (depth > 60) return;
    if (typeof v === "number" && Number.isFinite(v) && Math.abs(v) >= floor) out.add(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
    else if (v && typeof v === "object") for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1);
  };
  walk(value, 0);
  return Array.from(out);
}

/** The digits of a figure however a formatter groups them: 73190462 is found in "731,904.62" and in "731 904,62". */
export function digitsOf(figure: number): RegExp {
  const between = `[.,' ${NBSP}${NNBSP}${THIN}]?`;
  return new RegExp(String(Math.trunc(Math.abs(figure))).split("").join(between));
}

/**
 * Where `value` holds one of `figures`: as a number, or as its digits in a string or a key. A `confirmToken` is
 * an encoded payload and its signature, so its value is not read.
 */
export function figuresIn(value: unknown, figures: readonly number[]): Array<{ at: string; figure: number }> {
  const marks = figures.map((n) => ({ n, re: digitsOf(n) }));
  const hits: Array<{ at: string; figure: number }> = [];
  const note = (text: string, at: string): void => {
    for (const m of marks) if (m.re.test(text)) hits.push({ at, figure: m.n });
  };
  const walk = (v: unknown, at: string, depth: number): void => {
    if (depth > 60) return;
    if (typeof v === "string") note(v, at);
    else if (typeof v === "number") note(String(v), at);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, depth + 1));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const here = at ? `${at}.${k}` : k;
        note(k, `${here} (the key)`);
        if (k !== "confirmToken") walk(x, here, depth + 1);
      }
    }
  };
  walk(value, "", 0);
  return hits;
}

/**
 * Arguments a tool accepts, read from its own schema: every required argument, and nothing else, so a write is
 * always its first call (no `confirmToken`). A required `path` is a read the connector always has.
 */
export function sampleArgs(tool: ToolDef): Record<string, unknown> {
  const schema = tool.inputSchema as { properties?: Record<string, { type?: string; enum?: unknown[] }>; required?: string[] };
  const out: Record<string, unknown> = {};
  for (const key of schema.required ?? []) {
    const p = schema.properties?.[key] ?? {};
    out[key] = key === "path" ? "/api/sessions" : Array.isArray(p.enum) && p.enum.length ? p.enum[0] : p.type === "array" ? [] : p.type === "object" ? {} : p.type === "number" ? 1 : p.type === "boolean" ? false : "x-1";
  }
  return out;
}

/** Whether this call reads: a read tool, or a tool that reads or writes by its arguments and reads with these. */
export function isReadCall(tool: ToolDef, args: Record<string, unknown>): boolean {
  return tool.kind === "read" || (typeof tool.writes === "function" && !tool.writes(args));
}
