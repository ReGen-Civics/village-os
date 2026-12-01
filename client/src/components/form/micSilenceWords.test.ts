/**
 * THE MICROPHONE'S SILENCE, SAID (components/form/micSilenceWords.ts): one sentence per case, each saying what to do
 * and that the recording goes on, and the device named where the browser gives its name.
 */
import { describe, expect, it } from "vitest";
import { setupI18n } from "@lingui/core";
import { MIC_SILENCE_FIXED, micSilenceLine } from "./micSilenceWords";

const i18n = setupI18n({ locale: "en", messages: { en: {} } });

describe("micSilenceLine", () => {
  it("names the device the browser chose when nothing comes from it", () => {
    const line = micSilenceLine({ why: "nothingYet", device: "Built-in Microphone" }, i18n);
    expect(line).toContain("“Built-in Microphone”");
    expect(line).toContain("choose it in your browser's site settings");
    expect(micSilenceLine({ why: "nothingYet", device: null }, i18n)).toContain("this microphone");
  });

  it("says muted, and lost after it was heard, never 'no sound from your microphone'", () => {
    expect(micSilenceLine({ why: "muted", device: "USB" }, i18n)).toContain("Your microphone is muted");
    const lost = micSilenceLine({ why: "lost", device: "USB" }, i18n);
    expect(lost).toContain("We heard you earlier");
    for (const why of ["muted", "nothingYet", "lost"] as const) {
      const line = micSilenceLine({ why, device: "USB" }, i18n);
      expect(line).toContain("The recording goes on.");
      expect(line).not.toContain("We hear no sound from your microphone");
    }
  });
});

describe("compiled at build time", () => {
  it("the build compiles this file's messages (it imports the runtime), so a placeholder never shows raw", () => {
    // client/src/i18n/precompileEnglish.ts compiles only a file whose code imports the runtime; uncompiled, the
    // production page showed “{device}” raw (the browser walk, 1 Dec 2026). The same transform runs here.
    for (const d of Object.values(MIC_SILENCE_FIXED)) expect(Array.isArray(d.message)).toBe(true);
  });
});
