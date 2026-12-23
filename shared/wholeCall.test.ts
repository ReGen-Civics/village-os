/**
 * A note and a comment hold a whole conversation, and nothing is cut in silence (the lead, 23 Dec 2026). The rules
 * themselves, with no page and no database.
 */
import { describe, expect, it } from "vitest";
import { AGENT_NOTES_MAX, AGENT_TRANSCRIPT_MAX, readAgentNoteBody } from "./agentNotes";
import { JSON_BODY_MAX_BYTES, SPEECH_CHARS_PER_MINUTE } from "./applyLimits";
import { CONVERSATION_NOTE_MAX, NOTES_WORDS, readNoteBody } from "./conversationNotes";
import { cleanComment, COMMENT_MAX, commentOver } from "./gateCards";
import { aboutWords, FOLDED_FROM, WHOLE_CALL_MAX, OPENING_CHARS, OPENING_LINES, openingOf, readWholeCall, servedText, speakersIn, TALK_CHARS_PER_MINUTE, talkLength } from "./wholeCall";
import { inventedCall, LAST_LINE } from "./wholeCall.fixture";

const joined = (text: string) => speakersIn(text).map((p) => p.text).join("");
const names = (text: string) => Array.from(new Set(speakersIn(text).filter((p) => p.name).map((p) => p.text)));

describe("one limit, for a note, a comment and the agent's transcript", () => {
  it("is one number everywhere", () => {
    expect([CONVERSATION_NOTE_MAX, COMMENT_MAX, AGENT_TRANSCRIPT_MAX]).toEqual([WHOLE_CALL_MAX, WHOLE_CALL_MAX, WHOLE_CALL_MAX]);
    // The agent's cleaned notes are a written note with an opening line of the server's: together they still fit one.
    expect(AGENT_NOTES_MAX).toBeLessThan(CONVERSATION_NOTE_MAX);
  });

  it("holds a 45 minute call with the speakers' names, whole, the end included", () => {
    const call = inventedCall(65_000);
    for (const kept of [readNoteBody(call), readAgentNoteBody("notes", call), readAgentNoteBody("transcript", call)]) expect(kept).toEqual({ ok: true, body: call });
    expect(cleanComment(call)).toBe(call);
    expect(cleanComment(call)!.endsWith(LAST_LINE.en)).toBe(true);
    // CONTROL: the limits this replaced, 20,000 for a note and 2,000 for a comment, both stop before the end.
    for (const old of [20_000, 2_000]) expect(call.slice(0, old)).not.toContain(LAST_LINE.en);
  });

  it("refuses past the limit and says by how much; it never shortens", () => {
    expect(readWholeCall(inventedCall(WHOLE_CALL_MAX)).ok).toBe(true);
    const over = inventedCall(WHOLE_CALL_MAX + 12_400);
    expect(readNoteBody(over)).toEqual({ ok: false, error: "too_long", over: 12_400 });
    expect([cleanComment(over), commentOver(over)]).toEqual([null, 12_400]);
    expect(NOTES_WORDS.tooLong(12_400)).toContain("12,400 characters more than one note holds (200,000");
    // Empty is its own answer, never "too long".
    expect(readNoteBody(" \r\n ")).toEqual({ ok: false, error: "empty" });
    expect([cleanComment("  "), commentOver("  ")]).toEqual([null, 0]);
  });

  it("one kind of line break, the ends trimmed, and every other character as it was", () => {
    expect(readWholeCall("  Ana: hi \r\nBeto: hello\rAna:\tand…  ")).toEqual({ ok: true, body: "Ana: hi \nBeto: hello\nAna:\tand…" });
  });
});

describe("the longest text fits in one request (the server takes 1 MB)", () => {
  const bytes = (body: string) => Buffer.byteLength(JSON.stringify({ body, kind: "transcript", approvedBy: "x".repeat(200), approvalNote: "x".repeat(1200) }), "utf8");

  it("200,000 characters of Spanish with line breaks take about a quarter of it", () => {
    const spanish = inventedCall(WHOLE_CALL_MAX, "es");
    expect(spanish).toHaveLength(WHOLE_CALL_MAX);
    expect(spanish.split("\n").length).toBeGreaterThan(2_000);
    expect(bytes(spanish)).toBeLessThan(JSON_BODY_MAX_BYTES / 4);
  });

  it("and so does the heaviest writing there is: three bytes a letter, or an emoji every two units", () => {
    for (const heavy of ["語".repeat(WHOLE_CALL_MAX), "🌱".repeat(WHOLE_CALL_MAX / 2)]) {
      expect(heavy).toHaveLength(WHOLE_CALL_MAX);
      expect(bytes(heavy)).toBeLessThan(JSON_BODY_MAX_BYTES);
    }
    // CONTROL: a limit twice as high would not have fitted.
    expect(bytes("語".repeat(WHOLE_CALL_MAX * 2))).toBeGreaterThan(JSON_BODY_MAX_BYTES);
  });
});

describe("a long text is first served as its opening", () => {
  it("a short one goes whole, with no door", () => {
    const short = inventedCall(FOLDED_FROM);
    expect(servedText(short, short.length, "/x")).toEqual({ body: short });
  });

  it("a long one goes as a few whole lines that say they are not all of it, and where the rest is", () => {
    const call = inventedCall(65_000);
    // As the database hands it over: the first characters alone, and the length of the whole.
    const served = servedText(call.slice(0, FOLDED_FROM), call.length, "/door");
    expect(served.rest).toEqual({ href: "/door", chars: 65_000 });
    expect(served.body.length).toBeLessThanOrEqual(OPENING_CHARS + 1);
    expect(served.body.split("\n").filter((l) => l.trim()).length).toBe(OPENING_LINES);
    expect(served.body.endsWith("…")).toBe(true);
    expect(call.startsWith(served.body.slice(0, -1))).toBe(true);
    expect(served.body).not.toContain(LAST_LINE.en);
  });

  it("ends on a whole word, cuts one unbroken run where it stands, and never halves an emoji", () => {
    const words = openingOf("palabra ".repeat(1_000));
    expect(words).toMatch(/palabra…$/);
    expect(openingOf("x".repeat(9_000))).toBe(`${"x".repeat(OPENING_CHARS)}…`);
    const seeds = openingOf(`a${"🌱".repeat(4_000)}`);
    expect(seeds).toMatch(/^a(🌱)+…$/u);
  });
});

describe("how long it is, as a person says it", () => {
  it("is measured as the application measures a spoken answer", () => {
    expect(TALK_CHARS_PER_MINUTE).toBe(SPEECH_CHARS_PER_MINUTE);
  });

  it("minutes, then half hours", () => {
    expect(talkLength(3_100)).toEqual({ unit: "minutes", n: 3 });
    expect(talkLength(47_000)).toEqual({ unit: "minutes", n: 45 });
    expect(talkLength(65_000)).toEqual({ unit: "minutes", n: 60 });
    expect(talkLength(105_000)).toEqual({ unit: "hours", n: 1.5 });
    expect(talkLength(WHOLE_CALL_MAX)).toEqual({ unit: "hours", n: 3 });
  });

  it("words to the hundred, or to the fifty in a short text", () => {
    expect(aboutWords("word ".repeat(7_430))).toBe(7_400);
    expect(aboutWords("word\n".repeat(520))).toBe(500);
    expect(aboutWords("")).toBe(0);
  });
});

describe("who is talking", () => {
  it("finds the names, and joined the pieces are the text, character for character", () => {
    for (const language of ["en", "es"] as const) {
      const call = inventedCall(65_000, language);
      expect(joined(call)).toBe(call);
    }
    expect(names(inventedCall(8_000))).toEqual(["Speaker 1:", "Speaker 2:"]);
    const mixed = "Them: hello\n  Me: hi\r\n[00:12] Ana:\nyes\n(1:02:33) Ana: and no\nThem:\tbye\nMe: bye\n";
    expect(names(mixed)).toEqual(["Them:", "Me:", "Ana:"]);
    expect(joined(mixed)).toBe(mixed);
  });

  it("leaves alone a heading said once, an address, an hour and a long sentence with a colon", () => {
    const plain = "Budget: 500\nhttps://example.test/a\nhttps://example.test/b\n10:30 we met\n10:45 we left\nWhat we agreed on at the very end of that long call was this: rest\nWhat we agreed on at the very end of that long call was this: rest";
    expect(names(plain)).toEqual([]);
    expect(joined(plain)).toBe(plain);
  });

  it("stays quick on a text made to be slow", () => {
    const began = performance.now();
    for (const hard of [" ".repeat(WHOLE_CALL_MAX), "a".repeat(WHOLE_CALL_MAX), "[00:".repeat(WHOLE_CALL_MAX / 4), "a:\n".repeat(WHOLE_CALL_MAX / 3)]) expect(joined(hard)).toBe(hard);
    expect(performance.now() - began).toBeLessThan(3_000);
  });
});
