/**
 * The voice button's small copies of the shared voice contract (components/form/dictation.ts) stay equal to the
 * originals, so a sentence or a path changed in shared/ cannot leave the button saying or asking the wrong thing.
 */
import { describe, expect, it } from "vitest";
import { TRANSCRIBE_WORDS, VOICE_DICTATE_PATH, VOICE_TRANSCRIBE_PATH } from "@shared/voiceTranscribe";
import { VOICE_NOTE_MAX_SECONDS, voiceKindOfType } from "@shared/voiceNotes";
import { TOKEN_KEY } from "@/lib/gameApi";
import { APPLICATION_WORDS_PATH, DICTATION_MAX_SECONDS, PERSON_WORDS_PATH, SERVER_SAYS, SIGN_IN_KEY, fileEndingOf, serverSaidOf } from "./dictation";

describe("the voice button's copies of the shared voice contract", () => {
  it("names the same doors and the same longest take", () => {
    expect(APPLICATION_WORDS_PATH).toBe(VOICE_TRANSCRIBE_PATH);
    expect(PERSON_WORDS_PATH).toBe(VOICE_DICTATE_PATH);
    expect(DICTATION_MAX_SECONDS).toBe(VOICE_NOTE_MAX_SECONDS);
    expect(SIGN_IN_KEY).toBe(TOKEN_KEY);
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
