import { describe, expect, it } from "vitest";
import { isOffered, mailLanguage } from "./mailLanguage";

describe("which language a platform email is written in", () => {
  it("is the first source we can write in, as it always was, when the village offers every language", () => {
    expect(mailLanguage({ member: "es", contact: "en", villageDefault: "en" })).toEqual({ language: "es", source: "member" });
    expect(mailLanguage({ contact: "es-CR" })).toEqual({ language: "es", source: "contact" });
    expect(mailLanguage({ request: "es", villageDefault: "en" })).toEqual({ language: "es", source: "request" });
    expect(mailLanguage({ villageDefault: "es" })).toEqual({ language: "es", source: "village_default" });
    expect(mailLanguage({})).toEqual({ language: "en", source: "english" });
    expect(mailLanguage({ member: "de" })).toEqual({ language: "en", source: "english" });
  });

  it("skips a language the village does not offer, source by source", () => {
    const offered = ["en"];
    expect(mailLanguage({ member: "es", contact: "es", request: "es", villageDefault: "en", offered })).toEqual({ language: "en", source: "village_default" });
    expect(mailLanguage({ member: "es", offered })).toEqual({ language: "en", source: "english" });
    // A source in a language that IS offered still wins over a later one.
    expect(mailLanguage({ member: "es", contact: "en", offered })).toEqual({ language: "en", source: "contact" });
    // A village whose default is Spanish but which no longer offers it falls to English, not to Spanish.
    expect(mailLanguage({ villageDefault: "es", offered })).toEqual({ language: "en", source: "english" });
  });

  it("keeps Spanish when the village offers it", () => {
    expect(mailLanguage({ member: "es", offered: ["en", "es"] })).toEqual({ language: "es", source: "member" });
    expect(mailLanguage({ member: "es", offered: ["es"] })).toEqual({ language: "es", source: "member" });
  });

  it("always offers English, and offers everything when no list is given", () => {
    expect(isOffered("en", [])).toBe(true);
    expect(isOffered("es", [])).toBe(false);
    expect(isOffered("es", undefined)).toBe(true);
    expect(isOffered("es", null)).toBe(true);
  });
});
