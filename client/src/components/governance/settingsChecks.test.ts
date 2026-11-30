import path from "node:path";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { afterEach, describe, expect, it } from "vitest";
import { SETTINGS_WORDS, parseSeatSettings } from "@shared/seatSettings";
import { seatSettingsCorpus } from "@shared/__fixtures__/seatSettingsCorpus";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { SETTINGS_MIRROR, settingsProblemText } from "./settingsChecks";

const SAMPLES = {
  notAKey: [["nope"], ["voiceWeight"]],
  tooLong: [[300], [60]],
  outOfRange: [[0, 13], [1, 365]],
  unknownCurrency: [["XQZ"]],
};

async function spanish(): Promise<Record<string, string>> {
  const dir = path.resolve(__dirname, "../../locales");
  const es = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
  return Object.fromEntries(Object.entries(es).map(([id, m]) => [id, (m as { translation?: string }).translation ?? ""]));
}

describe("a role's settings problems in the reader's language (lane ES-A)", () => {
  afterEach(() => i18n.activate("en"));

  it("the mirror draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(SETTINGS_WORDS, SETTINGS_MIRROR, SAMPLES);
  });

  it("in English, every problem and flag across the corpus is drawn as the parser's own message", () => {
    let n = 0;
    for (const { raw, newWrite } of seatSettingsCorpus()) {
      const r = parseSeatSettings(raw, { newWrite });
      for (const p of [...r.problems, ...r.flags]) {
        n++;
        expect(settingsProblemText(p), `${p.path} (${p.code})`).toBe(p.message);
      }
    }
    expect(n).toBeGreaterThan(1000);
  });

  it("a problem with no code, or one this build does not know, is said in its own English", () => {
    expect(settingsProblemText({ message: "Something older." })).toBe("Something older.");
    expect(settingsProblemText({ message: "Something newer.", code: "notYetAThing", values: [] })).toBe("Something newer.");
  });

  it("Spanish carries every entry, read from es.po with the fragments folded in", async () => {
    const es = await spanish();
    const ids = new Set<string>();
    for (const [k, v] of Object.entries(SETTINGS_MIRROR)) {
      if (typeof v === "function") for (const args of (SAMPLES as Record<string, unknown[][]>)[k]) ids.add(((v as (...a: unknown[]) => MessageDescriptor)(...args)).id);
      else ids.add((v as MessageDescriptor).id);
    }
    expect([...ids].filter((id) => !es[id]), "add them to client/src/locales/es.d/es-a-settings-checks.po").toEqual([]);
  });

  it("speaks Spanish when the page does", async () => {
    i18n.loadAndActivate({ locale: "es", messages: await spanish() });
    const r = parseSeatSettings({ v: 1, term: { kind: "fixed", endsOn: "2027-01-01", lengthMoons: 3 }, pay: { kind: "fixed", currency: "USD", amountMinor: 100, nope: 1 } });
    const said = r.problems.map((p) => settingsProblemText(p));
    expect(said).toContain("No se pueden fijar a la vez una fecha de fin y una duración en lunas. Conserve una.");
    expect(said).toContain('"nope" no es uno de los ajustes de este grupo.');
  });
});
