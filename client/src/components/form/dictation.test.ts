/**
 * The voice button's small copies of the shared voice contract (components/form/dictation.ts) stay equal to the
 * originals, so a sentence or a path changed in shared/ cannot leave the button saying or asking the wrong thing.
 */
import { describe, expect, it } from "vitest";
import { TRANSCRIBE_WORDS, VOICE_DICTATE_PATH, VOICE_TRANSCRIBE_PATH } from "@shared/voiceTranscribe";
import { VOICE_NOTE_MAX_SECONDS, voiceKindOfType } from "@shared/voiceNotes";
import { APPLICATION_WORDS_PATH, DICTATION_MAX_SECONDS, PERSON_WORDS_PATH, SERVER_SAYS, fileEndingOf, serverSaidOf } from "./dictation";

describe("the voice button's copies of the shared voice contract", () => {
  it("names the same doors and the same longest take", () => {
    expect(APPLICATION_WORDS_PATH).toBe(VOICE_TRANSCRIBE_PATH);
    expect(PERSON_WORDS_PATH).toBe(VOICE_DICTATE_PATH);
    expect(DICTATION_MAX_SECONDS).toBe(VOICE_NOTE_MAX_SECONDS);
  });

  it("knows every sentence it maps by the server's own words", () => {
    for (const [k, v] of Object.entries(SERVER_SAYS)) expect(v).toBe((TRANSCRIBE_WORDS as Record<string, string>)[k]);
    expect(serverSaidOf(TRANSCRIBE_WORDS.noSound)).toBe("noSound");
    expect(serverSaidOf("something new")).toBe("other");
  });

  it("names a recording's type as the server reads it", () => {
    for (const type of ["audio/webm;codecs=opus", "audio/mp4", "audio/MP4", "audio/aac", "audio/ogg;codecs=opus", ""]) expect(fileEndingOf(type)).toBe(voiceKindOfType(type));
  });
});

describe("the estimate said while a take is written down (upgrade 4, 30 Nov 2026)", () => {
  it("is an upper bound from the measured fifth of the take, said only once the wait needs words", async () => {
    const { writingEstimateSeconds } = await import("./dictation");
    // Measured on the server's own Whisper: 11 s took 3.4 s, 60 s 10.2 s, 120 s 21.6 s, 290 s 58.4 s.
    expect(writingEstimateSeconds(11)).toBeNull();
    expect(writingEstimateSeconds(30)).toBe(8);
    expect(writingEstimateSeconds(60)).toBe(14);
    expect(writingEstimateSeconds(120)).toBe(26);
    expect(writingEstimateSeconds(290)).toBe(60);
    for (const [take, took] of [[60, 10.2], [120, 21.6], [290, 58.4]]) expect(writingEstimateSeconds(take)!).toBeGreaterThanOrEqual(took);
    expect(writingEstimateSeconds(0)).toBeNull();
    expect(writingEstimateSeconds(Number.NaN)).toBeNull();
  });
});
