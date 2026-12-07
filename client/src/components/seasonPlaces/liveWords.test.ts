import { describe, expect, it } from "vitest";
import { setupI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { live } from "./liveWords";

const TABLE = {
  plain: msg({ message: "Reading the season", context: "liveWords test" }),
  named: (who: string) => msg({ message: `${who} picked you.`, context: "liveWords test" }),
  figure: (n: number) => `${n}`,
  nested: { guide: msg({ message: "{name} may use your lines.", context: "liveWords test" }) },
};

function i18nIn(locale: string, messages: Record<string, string> = {}) {
  const i18n = setupI18n({ locale, messages: { [locale]: messages } });
  return i18n;
}

describe("live", () => {
  it("draws each read in the language that is active at that moment", () => {
    const i18n = i18nIn("en");
    const words = live(TABLE, i18n);
    expect(words.plain).toBe("Reading the season");
    expect(words.named("Ada")).toBe("Ada picked you.");
    expect(words.figure(3)).toBe("3");
    i18n.load("es", { [TABLE.plain.id]: "Leyendo la temporada" });
    i18n.activate("es");
    expect(words.plain).toBe("Leyendo la temporada");
  });

  it("fills the values it was given into a nested line, so a literal {name} survives for the guide's name", () => {
    const words = live(TABLE, i18nIn("en"), { name: "{name}" });
    expect(words.nested.guide).toBe("{name} may use your lines.");
  });
});
