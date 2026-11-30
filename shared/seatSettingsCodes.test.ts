/**
 * PARSESEATSETTINGS' PROBLEMS CARRY A CODE (lane ES-A, 27 Nov 2026).
 *
 * Additive: every problem and flag keeps its message word for word, and beside it the code and the values it was
 * said with, so a page can say the same sentence in the reader's language. Over a corpus built from every platform
 * preset (shared/__fixtures__/seatSettingsCorpus.ts), each problem and flag carries a code, the code's words said
 * with its values are exactly its message, and the corpus reaches every code.
 *
 * That the accepted and refused sets did not move was shown once, at the change, by running this corpus through the
 * parser as it stood before and after and comparing ok, settings, every problem's path and message, and every flag;
 * the pull request says how. This file holds the half that stays true afterwards.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { seatSettingsCorpus } from "./__fixtures__/seatSettingsCorpus";
import { SETTINGS_WORDS, parseSeatSettings, type SettingsCode, type SettingsProblem } from "./seatSettings";

function said(p: SettingsProblem): string | undefined {
  if (!p.code) return undefined;
  const words = SETTINGS_WORDS[p.code] as string | ((...a: unknown[]) => string);
  return typeof words === "function" ? words(...(p.values ?? [])) : words;
}

describe("parseSeatSettings problems carry a code", () => {
  const corpus = seatSettingsCorpus();

  it("every problem and flag says SETTINGS_WORDS[code](...values), and the corpus reaches every code", () => {
    const seen = new Set<SettingsCode>();
    let problems = 0;
    for (const { raw, newWrite } of corpus) {
      const r = parseSeatSettings(raw, { newWrite });
      for (const p of [...r.problems, ...r.flags]) {
        problems++;
        expect(p.code, `${p.path}: ${p.message}`).toBeDefined();
        expect(said(p), `${p.path} (${p.code})`).toBe(p.message);
        seen.add(p.code as SettingsCode);
      }
    }
    expect(problems).toBeGreaterThan(1000);
    expect((Object.keys(SETTINGS_WORDS) as SettingsCode[]).filter((c) => !seen.has(c)), "codes the corpus never reaches").toEqual([]);
  });

  it("the parser says nothing in its own words: every refusal goes through a code", () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, "seatSettings.ts"), "utf8");
    const body = src.slice(src.indexOf("class Reader"));
    // A refusal's second argument is a code, never a sentence or a template.
    expect(body.match(/\.refuse\([^,]+,\s*["'`][A-Z`$]/g) ?? []).toEqual([]);
    expect(body.match(/\.refuse\([^,]+,\s*`/g) ?? []).toEqual([]);
    expect(body.match(/(?:problems|flags)\.push\(\{/g) ?? [], "a problem is built by settingsProblemOf").toEqual([]);
  });
});
