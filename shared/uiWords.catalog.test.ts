/**
 * THE WHOLE-CATALOG TEST (docs/EDIT_WORDS_SPEC.md section 4): the rules in shared/uiWords.ts against every message
 * of the real built client, not against the handful a unit test names.
 *
 * It reads dist/i18n/en.words.json, which `pnpm build` writes (client/src/i18n/wordsList.ts). With no build it FAILS,
 * naming the command: a skipped run here would say nothing about whether a real sentence of the app can be edited.
 * A stale build is refused for the whole run by server/db/distFreshness.ts before any file loads.
 *
 * For every message: `editable` never throws. For every one that is editable: its own boxes give back `unchanged`;
 * one harmless word added to the first box gives words that pass `sameShape`, and Lingui's own formatter, given
 * sample values, says the added word and every sample value. The count of editable messages and the reasons for the
 * rest are printed, because "nearly all" is a claim that has to be read off a number.
 */
import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { editable, fromFields, plainText, sameShape, toFields, type Compiled } from "./uiWords";

const FILE = path.resolve(import.meta.dirname, "..", "dist", "i18n", "en.words.json");
const WORD = "Zqxjvk";

interface Entry {
  m: Compiled;
  c: string;
  o: string[];
}

function load(): Record<string, Entry> {
  if (!fs.existsSync(FILE)) {
    throw new Error(`dist/i18n/en.words.json is missing. Run \`pnpm build\` first: this test reads the real list of the built app, and a skipped run would prove nothing.`);
  }
  return (JSON.parse(fs.readFileSync(FILE, "utf8")) as { messages: Record<string, Entry> }).messages;
}

const COMPLEX = new Set(["plural", "select", "selectordinal"]);

/** Every argument a message uses: name, its kind, and the keys of any branch it chooses by. */
function argsOf(compiled: Compiled) {
  const out = new Map<string, { type: string | null; driver: boolean; keys: string[]; inText: boolean }>();
  const note = (name: string, patch: Partial<{ type: string | null; driver: boolean; keys: string[]; inText: boolean }>) => {
    const seen = out.get(name) ?? { type: null, driver: false, keys: [], inText: false };
    out.set(name, { ...seen, ...patch, keys: patch.keys ?? seen.keys, driver: patch.driver || seen.driver, inText: patch.inText || seen.inText });
  };
  const walk = (toks: unknown, inBranch: boolean) => {
    if (!Array.isArray(toks)) return;
    for (const t of toks) {
      if (!Array.isArray(t) || typeof t[0] !== "string") continue;
      if (COMPLEX.has(String(t[1])) && t[2] && typeof t[2] === "object") {
        const branches = t[2] as Record<string, unknown>;
        note(t[0], { type: String(t[1]), driver: true, keys: Object.keys(branches).filter((k) => k !== "offset") });
        for (const k of Object.keys(branches)) if (k !== "offset") walk(branches[k], true);
      } else note(t[0], { type: typeof t[1] === "string" ? t[1] : null, inText: true });
    }
    void inBranch;
  };
  walk(compiled, false);
  return out;
}

/** Values to try for a message: the driver of each branch choice takes every key in turn, so each branch is reached. */
function valueSets(compiled: Compiled): Array<Record<string, unknown>> {
  const args = argsOf(compiled);
  const base: Record<string, unknown> = {};
  const drivers: Array<[string, unknown[]]> = [];
  for (const [name, a] of args) {
    if (a.driver) {
      drivers.push([name, a.type === "select" ? [...a.keys, "zz"] : [0, 1, 2, 3, 5, 11, 21, 100]]);
    } else if (a.type === "date" || a.type === "time") base[name] = new Date(0);
    else if (a.type === "number" || a.type === "ordinal" || a.type === "spellout") base[name] = 7;
    else base[name] = `S_${name}`;
  }
  let sets: Array<Record<string, unknown>> = [base];
  for (const [name, choices] of drivers.slice(0, 2)) sets = sets.flatMap((s) => choices.map((v) => ({ ...s, [name]: v })));
  return sets;
}

const say = (compiled: Compiled, values: Record<string, unknown>) => setupI18n({ locale: "en", messages: { en: { m: compiled as never } } })._("m", values);

describe("every message of the built app (EDIT_WORDS_SPEC section 4)", () => {
  const messages = load();
  const ids = Object.keys(messages);

  it("has messages to test", () => {
    expect(ids.length).toBeGreaterThan(1000);
  });

  it("never throws, edits nearly all of them, and gives back each one's own words as unchanged", () => {
    const reasons: Record<string, number> = {};
    let editableCount = 0;
    const odd: string[] = [];
    for (const id of ids) {
      const m = messages[id]!.m;
      const e = editable(m);
      if (!e.ok) {
        reasons[e.why] = (reasons[e.why] ?? 0) + 1;
        continue;
      }
      editableCount++;
      const back = fromFields(toFields(m, m), m);
      if (back.ok || back.why !== "unchanged") odd.push(`${id}: ${JSON.stringify(back)}`);
    }
    // eslint-disable-next-line no-console
    console.log(`[uiWords catalog] ${editableCount} of ${ids.length} messages are editable; the rest: ${JSON.stringify(reasons)}`);
    expect(odd.slice(0, 5)).toEqual([]);
    expect(editableCount / ids.length).toBeGreaterThan(0.95);
  });

  it("with one harmless word added to the first box, passes sameShape and says the word and every sample value", () => {
    const problems: string[] = [];
    for (const id of ids) {
      const m = messages[id]!.m;
      const e = editable(m);
      if (!e.ok) continue;
      const fields = toFields(m, m).map((f) => ({ ...f }));
      fields[0]!.text = `${fields[0]!.text} ${WORD}`;
      const built = fromFields(fields, m);
      if (!built.ok) {
        problems.push(`${id}: fromFields ${JSON.stringify(built)}`);
        continue;
      }
      const same = sameShape(JSON.parse(JSON.stringify(built.compiled)), m);
      if (!same.ok) {
        problems.push(`${id}: sameShape ${JSON.stringify(same)}`);
        continue;
      }
      const args = argsOf(m);
      let shown = false;
      for (const values of valueSets(m)) {
        const out = say(built.compiled, values);
        if (!out.includes(WORD)) continue;
        shown = true;
        for (const [name, a] of args) {
          if (a.inText && !a.driver && typeof values[name] === "string" && !out.includes(values[name] as string)) problems.push(`${id}: lost the value of {${name}}: ${out}`);
        }
        break;
      }
      if (!shown) problems.push(`${id}: the added word never showed`);
      if (plainText(built.compiled).includes("undefined")) problems.push(`${id}: plainText said undefined`);
    }
    expect(problems.slice(0, 8)).toEqual([]);
  });

  it("refuses the same words with a changed argument, wherever the message has one", () => {
    let tried = 0;
    const slips: string[] = [];
    for (const id of ids) {
      const m = messages[id]!.m;
      const e = editable(m);
      if (!e.ok || e.shape.fixed.every((f) => !f.startsWith("{"))) continue;
      const first = e.shape.fixed.find((f) => f.startsWith("{"))!;
      const fields = toFields(m, m).map((f) => ({ ...f, text: f.text.split(first).join("") }));
      if (fields.every((f, i) => f.text === toFields(m, m)[i]!.text)) continue;
      // Only a message that uses that argument in one place has had its last one removed.
      if (toFields(m, m).map((f) => f.text).join("\n").split(first).length !== 2) continue;
      tried++;
      const r = fromFields(fields, m);
      if (r.ok || (r.why !== "missing_fixed" && r.why !== "empty")) slips.push(`${id}: ${JSON.stringify(r)}`);
      if (tried >= 400) break;
    }
    expect(slips.slice(0, 5)).toEqual([]);
    expect(tried).toBeGreaterThan(20);
  });
});
