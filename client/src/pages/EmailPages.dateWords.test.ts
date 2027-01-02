import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { dateWords } from "./EmailPages";

/** The date a page writes ("Paused until ...") is in the page's own language, never the browser's. */
describe("the email pages write a date in the language they are drawn in", () => {
  const before = i18n.locale;
  afterEach(() => i18n.loadAndActivate({ locale: before || "en", messages: {} }));

  it("English page, English date", () => {
    i18n.loadAndActivate({ locale: "en", messages: {} });
    expect(dateWords("2026-12-20T12:00:00Z")).toBe("December 20, 2026");
  });

  it("a Spanish page writes a Spanish date, whatever the browser's own language is", () => {
    i18n.loadAndActivate({ locale: "es", messages: {} });
    expect(dateWords("2026-12-20T12:00:00Z")).toBe("20 de diciembre de 2026");
  });
});
