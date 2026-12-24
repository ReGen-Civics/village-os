/** The door's refusals: every sentence in both languages, and the Spanish says usted (server/lib/entranceWords.ts). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRANCE_WORDS, type EntranceWords } from "./entranceWords";

const lines = (w: EntranceWords): string[] => Object.values(w).flatMap((v) => (typeof v === "function" ? [v(1), v(3)] : [v]));

describe("what the door says when it cannot let somebody on", () => {
  it("has a Spanish sentence of its own for every English one", () => {
    const [en, es] = [lines(ENTRANCE_WORDS.en), lines(ENTRANCE_WORDS.es)];
    expect(es).toHaveLength(en.length);
    es.forEach((line, i) => {
      expect(line).not.toBe(en[i]);
      expect(line).toMatch(/[.]$/);
    });
    expect(ENTRANCE_WORDS.es.codeWrong(3)).toContain("3 intentos");
  });

  it("says usted, never tú", () => {
    for (const line of lines(ENTRANCE_WORDS.es)) {
      expect(line).not.toMatch(/\b(tu|tus|te|ti|contigo|tú)\b/i);
      expect(line).not.toMatch(/\b(escribe tu|intenta|pide|revisa|presiona(?!r)|respira|pega|usa|responde sí)\b/i);
    }
  });

  it("marks every Spanish line for a native ear", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "entranceWords.ts"), "utf8");
    const table = source.slice(source.indexOf("const es: EntranceWords = {"), source.indexOf("export const ENTRANCE_WORDS"));
    const words = table.split("\n").filter((l) => /^ {2}\w+:/.test(l));
    expect(words).toHaveLength(Object.keys(ENTRANCE_WORDS.es).length);
    for (const l of words) expect(l).toMatch(/\/\/ needs-native-review$/);
  });
});
