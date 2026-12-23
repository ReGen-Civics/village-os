import { describe, expect, it } from "vitest";
import { languageOfRequest, pageLanguage } from "./pageLanguage";

describe("the language of a page", () => {
  it("takes the browser's saved choice first, then its first language the platform has words for", () => {
    expect(languageOfRequest({ cookie: "a=1; vos_locale=es; b=2", acceptLanguage: "en-US,en;q=0.9" })).toBe("es");
    expect(languageOfRequest({ cookie: "vos_locale=en", acceptLanguage: "es" })).toBe("en");
    expect(languageOfRequest({ cookie: "vos_locale=es-CR", acceptLanguage: undefined })).toBe("es");
    expect(languageOfRequest({ cookie: undefined, acceptLanguage: "de, es-CR;q=0.9, en;q=0.5" })).toBe("es");
    expect(languageOfRequest({ cookie: undefined, acceptLanguage: "es;q=0.4, en;q=0.8" })).toBe("en");
  });

  it("says nothing when the browser says nothing the platform has words for, so the contact's language can decide", () => {
    expect(languageOfRequest({ cookie: undefined, acceptLanguage: "de, fr;q=0.9" })).toBeNull();
    expect(languageOfRequest({ cookie: "vos_locale=xx", acceptLanguage: undefined })).toBeNull();
    expect(languageOfRequest({ cookie: undefined, acceptLanguage: undefined })).toBeNull();
  });

  it("answers in the language the page says it is drawing in, whatever else is known, and English for one the platform has no words for", async () => {
    const browser = { cookie: "vos_locale=es", acceptLanguage: "es" };
    expect(await pageLanguage(null, browser, null, "en")).toBe("en");
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: "en-US" }, null, "es")).toBe("es");
    expect(await pageLanguage(null, browser, null, "es-CR")).toBe("es");
    expect(await pageLanguage(null, browser, null, "fr")).toBe("en");
    // Nothing sent, or something that is not a language tag: the server works it out the way the client does.
    expect(await pageLanguage(null, browser, null, undefined)).toBe("es");
    expect(await pageLanguage(null, browser, null, "  ")).toBe("es");
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: "en-US" }, null, ["es"])).toBe("en");
  });

  it("asks who the link is about only at the last step, and a lookup that throws cannot break the answer", async () => {
    let asked = 0;
    const throwing = async () => {
      asked += 1;
      throw new Error("the address book is down");
    };
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: undefined }, throwing, "es")).toBe("es");
    expect(await pageLanguage(null, { cookie: "vos_locale=es", acceptLanguage: undefined }, throwing)).toBe("es");
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: "en-US" }, throwing)).toBe("en");
    expect(asked, "the page's language, the cookie and the browser each answered before anyone was asked").toBe(0);
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: "de" }, throwing)).toBe("en");
    expect(asked).toBe(1);
  });

  it("falls to English when nothing can be read at all, without a database", async () => {
    expect(await pageLanguage(null, { cookie: undefined, acceptLanguage: "de" }, null)).toBe("en");
    expect(await pageLanguage(null, { cookie: "vos_locale=es", acceptLanguage: "de" }, null)).toBe("es");
  });
});
