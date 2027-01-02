import { describe, expect, it } from "vitest";
import { KNOWN_AUTONYMS, LOCALES, autonym } from "./i18nLocales";

/** What `autonym` computes for a tag it does not already know. */
const fromIntl = (tag: string) => {
  const name = new Intl.DisplayNames([tag], { type: "language" }).of(tag)!;
  return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
};

describe("a language's own name", () => {
  it("starts knowing every offered language, by exactly the name Intl gives it", () => {
    expect(Object.keys(KNOWN_AUTONYMS).sort()).toEqual(LOCALES.map((l) => l.tag).sort());
    for (const { tag } of LOCALES) expect(KNOWN_AUTONYMS[tag]).toBe(fromIntl(tag));
  });

  it("answers a known language without asking, and any other from Intl", () => {
    expect(autonym("es")).toBe("Español");
    expect(autonym("fr")).toBe(fromIntl("fr"));
    expect(autonym("fr")).toBe("Français");
  });

  it("answers the tag itself when Intl has no name for it", () => {
    expect(autonym("not a tag")).toBe("not a tag");
  });
});
